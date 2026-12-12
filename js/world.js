// 世界の見た目の組み立て: 地面・山・森・川・畑・道（land.js）・建物（buildings.js）・
// 神殿（temples.js）・人（people.js）を重ねて、世界（scene）に置く。世界はカメラ（camera.js）で
// 拡大・縮小して動かす。季節（世界年の暦）で色が変わり、大地の見た目と建物の数（文明のようす）で
// 町が変わる。地形は乱数の種から作る（planet.js）。炎・煙・灯・神殿の光・人の歩き・川のきらめきは、
// 現実の時刻から位置や明るさを計算する（フレーム数は数えない）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { roadPoint, sitesInLook, townAt, ROADS } from "./map.js";
import { makeTerrain, natureOf } from "./planet.js";
import {
  drawFarmsAndRoads,
  drawNature,
  drawRiver,
  drawShimmer,
  makeGround,
  roadColor,
} from "./land.js";
import { makePeople, movePeople, peopleCount } from "./people.js";
import { actsWithin, recentActs } from "./interventions.js";
import { drawEffects } from "./effects.js";
import {
  beaconAlpha,
  drawBeacon,
  drawBridge,
  drawBuilding,
  drawCampfire,
  drawFlames,
  drawGate,
  drawRuin,
  drawSmoke,
  drawWall,
} from "./buildings.js";
import { drawAltar, drawTemple, templeGlow } from "./temples.js";
import { moodOf } from "./faith.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const HUNTING = 0; // 焚き火と小屋
const CITY = 2; // 城壁・大きな建物・道
const INDUSTRY = 3; // 工場（神殿は大聖堂になる）

function mixNumber(a, b, t) {
  return a + (b - a) * t;
}

// 季節ごとの値 [春, 夏, 秋, 冬] を、季節のめぐりの進み具合 p（0〜1。0 が春の初めの3月1日。
// clock.js の seasonPhase）に合わせてつなぐ。
// それぞれの値は季節のまんなか（春 0.125・夏 0.375・秋 0.625・冬 0.875）のもので、
// 季節の変わり目（0.25 など）でちょうど半分ずつになる
function seasonal(values, p, mix) {
  const x = ((((p - 0.125) % 1) + 1) % 1) * 4;
  const i = Math.floor(x);
  const t = x - i;
  return mix(values[i], values[(i + 1) % 4], t * t * (3 - 2 * t));
}

// 季節のめぐりの進み具合 p での、大地・木の葉・川・畑の色と、雪と花の量
function seasonLook(p) {
  const colors = WORLD.seasonColors;
  return {
    ground: seasonal(colors.ground, p, mixColor),
    foliage: seasonal(colors.foliage, p, mixColor),
    water: seasonal(colors.water, p, mixColor),
    field: seasonal(colors.field, p, mixColor),
    crop: seasonal(colors.crop, p, mixColor),
    snow: seasonal(colors.snow, p, mixNumber),
    blossom: seasonal(colors.blossom, p, mixNumber),
  };
}

// 地図の座標 u・v を世界の座標に直す関数と、木・建物・人の大きさの基準（unit）。
// 世界の座標は、はじまりの土地の左上を (0, 0) とし、カメラで動かす前の位置
const view = {
  unit: REGION.unit,
  toWorld: (u, v) => ({ x: u * REGION.width, y: v * REGION.height }),
  size: () => REGION.unit,
};

// 世界を作って舞台に置く。seed は乱数の種（地形を決める）。
// 戻り値は { scene, bounds, update, toMap, toScreen }
export function createWorld(app, seed) {
  // 世界: カメラで拡大・縮小して動かす入れ物（中の部品は押せない。押したことは舞台が受け取る）
  const scene = new PIXI.Container({ isRenderGroup: true });
  scene.eventMode = "none";
  // 地形を乱数の種から作る
  const scenery = natureOf(makeTerrain(seed));
  // 地面（季節の色を掛ける）・岩肌（どちらも一度だけ絵にしたもの）・川岸と川（季節の色を掛ける）
  const { ground, dry, rocks } = makeGround(app.renderer, scenery);
  const bank = new PIXI.Graphics();
  const water = new PIXI.Graphics();
  // 畑と道: 季節が1段階進んだとき、町が変わったときに描き直す
  const land = new PIXI.Graphics();
  // 川のきらめき: 毎フレーム描き直す
  const shimmer = new PIXI.Graphics();
  // 木と山（大地の見た目が変わったときに描き直す）: 影と幹・針葉樹と山・針葉樹の雪・
  // 広葉樹の葉・花・広葉樹の雪
  const nature = {
    under: new PIXI.Graphics(),
    evergreen: new PIXI.Graphics(),
    snow: new PIXI.Graphics(),
    canopy: new PIXI.Graphics(),
    blossom: new PIXI.Graphics(),
    frost: new PIXI.Graphics(),
  };
  // 地面の上に立つもの（建物・城壁・橋・人・炎・煙）。
  // 足もとが手前（画面の下）にあるものほど、あとに描く（zIndex に足もとの高さを入れる）
  const things = new PIXI.Container();
  things.sortableChildren = true;
  // 介入の演出（雨など）: 毎フレーム描き直す
  const effects = new PIXI.Graphics();
  scene.addChild(
    ground,
    dry,
    rocks,
    bank,
    water,
    land,
    shimmer,
    nature.under,
    nature.evergreen,
    nature.snow,
    nature.canopy,
    nature.blossom,
    nature.frost,
    things,
    effects,
  );
  app.stage.addChild(scene);
  // 川を描く（一度だけ）
  drawRiver(bank, water);

  let look = null; // 今の季節の色（季節の段階のまんなか。畑・建物の雪に使う）
  let painted = null; // 掛けている季節の色（大地・木の葉・川）
  let era = HUNTING; // 今の大地の見た目
  let natureDrawn = false; // 木と山を描いたか
  let town = []; // 都市ごとの建物の区画と畑
  let ruins = new Map(); // 焼けたり壊れたりした建物の区画（→ その介入の記録）
  let temples = []; // 神殿の建っている都市の番号（SITES の順）
  let reputation = 0; // 今の神の評判（神殿の光の明るさに使う）
  let fear = false; // 人々が神を恐れているか（評判が −40 以下。祭壇と、使われなくなった神殿）
  let drawnKey = null; // 描いてある「季節の段階・時代・建物の数」
  let crowdKey = null; // 作ってある「時代・人の数」
  let fixtures = []; // 地面の上の動かないもの
  let fire = null; // 焚き火の炎
  let smokes = []; // 煙突の煙
  let beacons = []; // ビルの上の赤い灯
  let glows = []; // 神殿の光
  let altars = []; // 恐れの祭壇の炎
  let people = []; // 歩く人

  // 建物（城壁・焚き火も）の大きさの基準
  function buildingSize() {
    return REGION.unit * WORLD.buildingScale;
  }

  // 見せる範囲（fit: はじまりの土地）と、描く範囲（extent）。どちらも世界の座標
  function bounds() {
    const { width, height, extent } = REGION;
    return {
      fit: { x: 0, y: 0, width, height },
      extent: {
        x: extent.u[0] * width,
        y: extent.v[0] * height,
        width: (extent.u[1] - extent.u[0]) * width,
        height: (extent.v[1] - extent.v[0]) * height,
      },
    };
  }

  // ----- 地面の上に立つもの -----

  // 動かないものを1つ置く。z は足もとの高さ（手前ほど大きく、あとに描かれる）
  function addFixture(z) {
    const g = new PIXI.Graphics();
    g.zIndex = z;
    things.addChild(g);
    fixtures.push(g);
    return g;
  }

  // 狩りの時代の焚き火（野営地のまんなか）。炎は毎フレーム描き直す
  function addCampfire(site) {
    const { x, y } = view.toWorld(site.u, site.v);
    const s = buildingSize();
    drawCampfire(addFixture(y), { x, y, s });
    fire = { g: addFixture(y + 0.01), x, y, s };
  }

  // 城壁: 都市を輪で囲み、道が出ていく所に門をあける。
  // 輪を小さく分けて、それぞれを足もとの高さで並べる（奥の半分は建物より先に、
  // 手前の半分は建物よりあとに描かれる）
  function addWalls(site) {
    const { radius, height } = WORLD.wall;
    const pieces = 12; // 半周を何個に分けるか
    const pointAt = (angle) => {
      const v = site.v + radius * site.ry * Math.sin(angle);
      const u = site.u + radius * site.rx * Math.cos(angle);
      const { x, y } = view.toWorld(u, v);
      const s = buildingSize();
      return { x, y, s, h: s * height };
    };
    const gates = site.gates.map(
      (gate) => ((gate % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
    );
    for (let i = 0; i < pieces * 2; i++) {
      const a0 = (Math.PI * i) / pieces;
      const a1 = (Math.PI * (i + 1)) / pieces;
      const inner = i >= pieces; // 奥の半分（角度 180°〜360°）
      const points = [0, 1, 2, 3].map((j) => pointAt(a0 + ((a1 - a0) * j) / 3));
      const ys = points.map((p) => p.y);
      const g = addFixture(inner ? Math.min(...ys) : Math.max(...ys));
      drawWall(g, points, inner, look.snow);
      for (const gate of gates) {
        if (gate >= a0 && gate < a1) drawGate(g, pointAt(gate));
      }
    }
  }

  // 橋（道が川を渡る所）
  function addBridges() {
    for (const road of ROADS) {
      if (!road.bridge) continue;
      const [u1, v1] = roadPoint(road, road.bridge.from);
      const [u2, v2] = roadPoint(road, road.bridge.to);
      const a = view.toWorld(u1, v1);
      const b = view.toWorld(u2, v2);
      const s = view.unit;
      drawBridge(addFixture((a.y + b.y) / 2), {
        a,
        b,
        s,
        deck: roadColor(look, era),
        water: look.water,
        snow: look.snow,
      });
    }
  }

  // 神殿を建てる所: 野営地では奥のまんなかの小屋の所、村や都市では決まった区画
  // （config の temple.lot）で、そこに建つはずの小屋や家の代わりに建てる。
  // 工業の時代からの大聖堂は、高い建物に隠れないよう、町の手前（区画の外）に建てる
  function templePlace(site) {
    const { lot, front } = CONFIG.faith.temple;
    if (era === HUNTING) return site.camp[0];
    if (era < INDUSTRY) return site.lots[lot];
    return { u: site.u, v: site.v + front * site.ry };
  }

  // 神殿と、その手前に重ねる光（色を足して明るくする）を置く。
  // 人々が神を恐れているあいだは、使われなくなった見た目にする
  function addTemple(place) {
    const { x, y } = view.toWorld(place.u, place.v);
    const s = buildingSize();
    const g = addFixture(y);
    const glow = addFixture(y + 0.02);
    glow.blendMode = "add";
    const seed = place.seed ?? 0.5; // 町の手前の大聖堂は区画ではないので、決まった値
    drawTemple(g, glow, {
      era,
      x,
      y,
      s,
      seed,
      snow: look.snow,
      abandoned: fear,
    });
    glows.push(glow);
  }

  // 恐れの祭壇（町の右手前）と、その上で燃える赤い炎（毎フレーム描き直す）
  function addAltar(site) {
    const { u, v } = CONFIG.faith.altar;
    const au = site.u + u * site.rx;
    const av = site.v + v * site.ry;
    const { x, y } = view.toWorld(au, av);
    const s = buildingSize();
    const flame = drawAltar(addFixture(y), { x, y, s, snow: look.snow });
    altars.push({ g: addFixture(y + 0.01), ...flame });
  }

  // 建物・神殿・祭壇・城壁・橋・焚き火を置き直す
  function buildThings() {
    for (const g of fixtures) g.destroy();
    fixtures = [];
    fire = null;
    smokes = [];
    beacons = [];
    glows = [];
    altars = [];
    town.forEach(({ site, places, extra }, i) => {
      if (era === HUNTING) addCampfire(site);
      if (era === CITY) addWalls(site);
      if (fear) addAltar(site);
      // 神殿が焼けたり壊れたりしているあいだは、ほかの建物と同じ跡を描く
      const temple = temples.includes(i) ? templePlace(site) : null;
      if (temple && !ruins.has(temple)) addTemple(temple);
      places.forEach((place, index) => {
        if (place === temple && !ruins.has(place)) return;
        const { x, y } = view.toWorld(place.u, place.v);
        const s = buildingSize();
        const { seed, r } = place;
        if (ruins.has(place)) {
          const cause = ruins.get(place).type; // 焼けたか、水に流されたか
          drawRuin(addFixture(y), {
            era,
            x,
            y,
            s,
            seed,
            cause,
            snow: look.snow,
          });
          return;
        }
        const building = { era, index, x, y, s, seed, r, extra };
        const moving = drawBuilding(addFixture(y), {
          ...building,
          snow: look.snow,
        });
        if (moving.smoke) {
          smokes.push({ g: addFixture(y + 0.01), ...moving.smoke, s, seed });
        }
        if (moving.beacon) {
          const g = addFixture(y + 0.01);
          drawBeacon(g, { ...moving.beacon, s });
          beacons.push({ g, seed });
        }
      });
    });
    if (era >= CITY) addBridges();
  }

  // ----- 毎フレーム -----

  // 季節の色を、大地・木の葉・川に掛ける（季節のめぐりの進み具合 progress。変わったときだけ）
  function paint(progress) {
    const now = seasonLook(progress);
    const key = [now.ground, now.foliage, now.water, now.snow, now.blossom];
    if (painted && key.every((value, i) => value === painted[i])) return;
    painted = key;
    ground.tint = now.ground;
    dry.alpha = 1 - now.snow;
    water.tint = now.water;
    bank.tint = mixColor(WORLD.bank, now.ground, 0.25 + 0.6 * now.snow);
    nature.canopy.tint = now.foliage;
    nature.snow.alpha = now.snow;
    nature.snow.visible = now.snow > 0.02;
    nature.blossom.alpha = now.blossom;
    nature.blossom.visible = now.blossom > 0.02;
    nature.frost.alpha = now.snow;
    nature.frost.visible = now.snow > 0.02;
  }

  // 動くもの（川のきらめき・炎・煙・赤い灯・神殿の光・祭壇の炎・人・介入の演出）を、
  // 現実の時刻 nowMs に合わせる
  function animate(nowMs, acts) {
    drawShimmer(shimmer, view, look, nowMs);
    drawEffects(effects, view, recentActs(acts, nowMs), nowMs, ruins);
    if (fire) drawFlames(fire.g.clear(), fire, nowMs);
    for (const altar of altars) {
      const colors = WORLD.palette.fearFire;
      drawFlames(altar.g.clear(), { ...altar, colors }, nowMs);
    }
    const glowAlpha = templeGlow(nowMs, reputation);
    for (const glow of glows) {
      glow.alpha = glowAlpha;
      glow.visible = glowAlpha > 0;
    }
    for (const smoke of smokes) {
      drawSmoke(smoke.g.clear(), smoke, nowMs, smoke.seed);
    }
    for (const beacon of beacons) {
      beacon.g.alpha = beaconAlpha(nowMs, beacon.seed);
    }
    movePeople(people, view, nowMs);
  }

  // 毎フレーム: 季節が1段階進んだか、大地の見た目か建物の数か、潤ったり実りが増えたりしている畑か、
  // 焼けたり壊れたりした建物か、神殿か、人々が神を恐れているかが変わったら描き直し、
  // 人の数が変わったら人を作り直す。
  // そのあと、動くものを動かす。year は今の世界年、season は季節のめぐりの
  // 進み具合（clock.js の seasonPhase。0〜1。季節が速すぎて見えないときは null）、
  // acts は介入（interventions.js の allActs）、lost は焼けたり壊れたりした建物
  // （interventions.js の ruinsAt）、faith は神のようす（faith.js の faithAt）、
  // templeTimes は都市ごとの神殿が建った時点（faith.js の templeTimes）
  function update({
    nowMs,
    year,
    season,
    civ,
    acts,
    ruins: lost,
    faith,
    templeTimes,
  }) {
    const progress = season ?? WORLD.fastSeason;
    paint(progress);
    const step = Math.min(
      WORLD.seasonSteps - 1,
      Math.floor(progress * WORLD.seasonSteps),
    );
    const { rain, flood } = CONFIG.interventions.types;
    const wet = actsWithin(acts, "rain", year, rain.wet);
    const { after, years } = flood.harvest;
    const rich = actsWithin(acts, "flood", year, years, after);
    const fieldKey = [...wet, ...rich].map((a) => a.type + a.t).join(",");
    const ruinKey = [...lost.keys()].map((place) => place.seed).join(",");
    // 神殿が建っている都市: もう建っていて、今も人が住んでいる所
    const standing = sitesInLook(civ.look)
      .map((site, i) => i)
      .filter((i) => templeTimes[i] !== null && templeTimes[i] <= year);
    const feared = moodOf(faith.reputation) === "bad";
    const key = `${step} ${civ.look} ${civ.buildings} ${fieldKey} ${ruinKey} ${standing} ${feared}`;
    if (key !== drawnKey) {
      drawnKey = key;
      // 段階のまんなかの色で描く
      look = seasonLook((step + 0.5) / WORLD.seasonSteps);
      // 人が住む所が広がったら、切り開かれた森を描き直す
      if (civ.look !== era || !natureDrawn)
        drawNature(nature, scenery, civ.look);
      natureDrawn = true;
      era = civ.look;
      town = townAt(era, civ.buildings);
      ruins = lost;
      temples = standing;
      fear = feared;
      drawFarmsAndRoads(land, view, look, era, town, wet, rich);
      buildThings();
    }
    reputation = faith.reputation;
    const crowd = peopleCount(civ.population);
    if (`${era} ${crowd}` !== crowdKey) {
      crowdKey = `${era} ${crowd}`;
      for (const person of people) person.g.destroy();
      people = makePeople(things, view, era, crowd);
    }
    animate(nowMs, acts);
  }

  // 画面の位置 (x, y) を、地図の座標 { u, v } に直す（描く範囲の外なら null）
  function toMap(x, y) {
    const p = scene.toLocal({ x, y });
    const u = p.x / REGION.width;
    const v = p.y / REGION.height;
    const { extent } = REGION;
    const inside =
      u >= extent.u[0] &&
      u <= extent.u[1] &&
      v >= extent.v[0] &&
      v <= extent.v[1];
    return inside ? { u, v } : null;
  }

  // 地図の座標 u・v を、画面の位置 { x, y } に直す
  function toScreen(u, v) {
    return scene.toGlobal(view.toWorld(u, v));
  }

  return { scene, bounds, update, toMap, toScreen };
}
