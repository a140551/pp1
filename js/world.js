// 世界の見た目の組み立て: 海と大陸（continent.js）・地面・山・森・川・畑・道（land.js）・
// 建物（buildings.js）・神殿（temples.js）・人（people.js）を重ねて、世界（scene）に置く。
// 世界はカメラ（camera.js）で拡大・縮小して動かす。見せる広さ（段階）は時代で広がる。
// 季節（世界年の暦）で色が変わり、大地の見た目と時代と建物の数と人口（文明のようす）で町が変わる。
// 発明した技術で、風車・帆船・線路と汽車・宇宙港（machines.js）が現れる。
// 地形は乱数の種から作る（planet.js）。炎・煙・灯・神殿の光・人の歩き・川のきらめき・風車の羽根・
// 帆船・汽車・ロケットは、現実の時刻から位置や明るさを計算する（フレーム数は数えない）。
// 時計の針は、世界の暦の時刻を指す。
// 町は都市ごとに作り、変わった都市だけを作り直す。画面に見えていない都市は隠し、
// 遠くから見るときは、人と煙を出さない。
// 近代からは地球全体を見せる: ほかの大陸・氷・昼と夜・航路（earth.js）を世界に足し、
// 遠くから見るときは、丸い地球（globe.js）に代える（近づくと、平らな世界地図に戻る）。
// 未来からは宇宙（space.js）を後ろに置き、もっと遠くから見るときは太陽系・銀河・宇宙全体を見せる。
// 宇宙の中を自由に動かす操作（カメラから受け取る）は、宇宙に渡す。ほかの天体を見ているあいだは、
// 平らな地図に代えず、大地も選べない
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import {
  cityCount,
  overseasCount,
  roadPoint,
  roadsAt,
  routesAt,
  shareAmong,
  sitesInLook,
  townsAt,
} from "./map.js";
import { isoTreesIn, natureOf } from "./planet.js";
import { makeUrban } from "./urban.js";
import { makeRelief } from "./relief.js";
import { createGround } from "./ground.js";
import {
  drawFarmsAndRoads,
  drawNature,
  drawRiver,
  drawShimmer,
  makeGround,
  roadColor,
} from "./land.js";
import { areaRect, createContinent } from "./continent.js";
import { createEarth } from "./earth.js";
import { createGlobe } from "./globe.js";
import { createSpace } from "./space.js";
import { cosmosAt, makeCosmos, wholeOf } from "./cosmos.js";
import { sunPoint } from "./earth.js";
import { makePeople, movePeople, peopleCount } from "./people.js";
import {
  drawRocket,
  drawSails,
  drawShip,
  drawSpaceport,
  drawTrain,
  drawWindmill,
  shipAt,
  spotNear,
  trainAt,
} from "./machines.js";
import { handsAt } from "./clock.js";
import { actsWithin, recentActs } from "./interventions.js";
import { drawEffects } from "./effects.js";
import {
  beaconAlpha,
  drawBeacon,
  drawBridge,
  drawCampfire,
  drawClockHands,
  drawFlames,
  drawGate,
  drawSmoke,
  drawWall,
  hash,
} from "./buildings.js";
import { drawAltar, drawTemple, templeGlow } from "./temples.js";
import {
  drawLot,
  drawLotRuin,
  drawStreets,
  campPlace,
  drawBlockTrees,
  drawCampGround,
  drawTownWall,
  lotDepth,
  seasonName,
} from "./town.js";
import { moodOf } from "./faith.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const STAGES = WORLD.stages;
const EARTH = WORLD.earth;
const SPACE = WORLD.space;
const RELIEF = WORLD.relief;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const HUNTING = 0; // 焚き火と小屋
const CITY = 2; // 城壁・大きな建物・道
const INDUSTRY = 3; // 工場（神殿は大聖堂になる）
const MODERN = 4; // ビル

// 時代の番号（config の eras の順）
const CONTEMPORARY = 5; // 現代（市街地が畑に代わる）
const FUTURE = 6; // 未来（宇宙港）
const MACHINES = WORLD.machines;

// 木と山を描く入れ物の名前（下から順）: 影と幹・針葉樹と山・針葉樹の雪・広葉樹の葉・花・広葉樹の雪
const NATURE_LAYERS = [
  "under",
  "evergreen",
  "snow",
  "canopy",
  "blossom",
  "frost",
];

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
    crops: seasonal(colors.crops, p, (a, b, t) => a.map((color, k) => mixColor(color, b[k], t))),
    snow: seasonal(colors.snow, p, mixNumber),
    blossom: seasonal(colors.blossom, p, mixNumber),
  };
}

// 時代 era（番号）のときの、見せる広さ（config の stages）の番号
function stageOf(era) {
  let stage = 0;
  STAGES.forEach((s, i) => {
    if (era >= s.from) stage = i;
  });
  return stage;
}

// 2つの長方形が重なるか
// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// 世界の部品 obj の写し（Graphics は描いた形を、Sprite は絵を分け合う。見た目の色・濃さ・位置・
// 型抜きも写す。隠しているものは写さない）。丸い地球の表面の絵を作るのに使う
function copyOf(obj) {
  let copy;
  if (obj instanceof PIXI.Graphics) copy = new PIXI.Graphics(obj.context);
  else if (obj instanceof PIXI.Sprite) copy = new PIXI.Sprite(obj.texture);
  else {
    copy = new PIXI.Container();
    for (const child of obj.children) {
      if (!child.visible) continue;
      const c = copyOf(child);
      copy.addChild(c);
      if (obj.mask === child) copy.mask = c;
    }
  }
  copy.position.copyFrom(obj.position);
  copy.scale.copyFrom(obj.scale);
  copy.tint = obj.tint;
  copy.alpha = obj.alpha;
  copy.blendMode = obj.blendMode;
  return copy;
}

function intersects(a, b) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

// 地図の座標 u・v を世界の座標に直す関数と、木・建物・人の大きさの基準（unit）。
// 世界の座標は、はじまりの土地の左上を (0, 0) とし、カメラで動かす前の位置。
// アイソメの大地では、高い所はそのぶん上に描くので、立っている所の高さ（lift）だけ y を引く
let lift = () => 0;
const view = {
  unit: REGION.unit,
  toWorld: (u, v) => ({
    x: u * REGION.width,
    y: v * REGION.height - lift(u, v),
  }),
  // 高さで持ち上げない位置（範囲の大きさを測るときに使う）
  flat: (u, v) => ({ x: u * REGION.width, y: v * REGION.height }),
  size: () => REGION.unit,
};

// アイソメの大地の木の探し方: source(rect, look) は、根もと（地面の高さで持ち上げる前の世界の座標）が
// rect の中にある木の並び（planet.js の isoTreesIn。stride 倍の間隔に間引く）。人が住む所が広がって
// 切り開かれた木は look で除く
function makeTreeSource(terrain) {
  return (rect, look, stride) =>
    isoTreesIn(terrain, rect, stride).filter((t) => t.cleared > look);
}

// 世界を作って舞台に置く。terrain は地形（planet.js の makeTerrain。大陸の川と都市は
// map.js の seedMap で足しておく）。戻り値は { scene, bounds, layout, update, toMap, toScreen,
// globeShare（カメラの倍率で、丸い地球を見せる濃さ）, inSpace（宇宙を遠くから見ているか、ほかの天体を
// 見ていて、大地を選べないか）, spaceShare（宇宙を見せている割合。0〜1）,
// spaceZoom・spaceGrab・spacePan・spaceDrop・spaceAuto（宇宙の中を自由に動かす操作。space.js の
// zoomAt・grab・pan・drop・auto。宇宙を見せていないときは何もせず false） }
export function createWorld(app, terrain) {
  // 世界: カメラで拡大・縮小して動かす入れ物（中の部品は押せない。押したことは舞台が受け取る）
  const scene = new PIXI.Container({ isRenderGroup: true });
  scene.eventMode = "none";
  // アイソメの地形（高さ）と大地の見た目。木・建物・人は、立っている所の高さに置く
  const relief = makeRelief(terrain);
  lift = relief.heightAt;
  const liftXY = (x, y) =>
    relief.heightAt(x / REGION.width, y / REGION.height);
  // はじまりの土地の地形（山は高さのある大地が受け持つので、山の形は描かない）
  const scenery = natureOf(terrain);
  scenery.peaks = [];
  // アイソメの大地の木（地面の高さで持ち上げる前の場所で、区画ごとに探す）
  const treeSource = makeTreeSource(terrain);
  // 市街地（近代から。平野に街区の格子を広げる）
  const urban = makeUrban(terrain, relief.heightAt);
  const iso = createGround(app, relief, terrain.seed, treeSource, urban);
  for (const tree of scenery.trees) tree.y -= liftXY(tree.x, tree.y);
  // はじまりの土地の地面のまだら（季節の色を掛ける）・乾いた草・岩肌（どちらも一度だけ絵にしたもの）
  const { ground, dry, rocks } = makeGround(app.renderer, scenery);
  // 川岸と川（季節の色を掛ける）
  const bank = new PIXI.Graphics();
  const water = new PIXI.Graphics();
  // 畑と道: 季節が1段階進んだとき、町が変わったときに描き直す
  const land = new PIXI.Graphics();
  // 川のきらめき: 毎フレーム描き直す
  const shimmer = new PIXI.Graphics();
  // 木と山: 種類ごとの入れ物（季節の色と量は入れ物に掛ける）に、はじまりの土地の分（home。
  // 大地の見た目が変わったときに描き直す）と、大陸の区画の分（continent.js が足す）を入れる。
  // 遠くから見るときは、全体（natureGroup）を薄くして、大陸の森のまだらと山に代える
  const natureGroup = new PIXI.Container();
  const nature = {};
  const home = {};
  for (const name of NATURE_LAYERS) {
    nature[name] = new PIXI.Container();
    nature[name].sortableChildren = true;
    home[name] = new PIXI.Graphics();
    nature[name].addChild(home[name]);
    natureGroup.addChild(nature[name]);
  }
  // 大陸: 海・砂浜・遠くから見るときの地面と森と山
  const continent = createContinent(app.renderer, terrain, nature, liftXY);
  // 同じ種類の部品をまとめる入れ物（季節の色や濃さは入れ物に掛ける。ほかの大陸の部品も、
  // 近代になったら earth.js がここに足す）
  const group = (...items) => {
    const c = new PIXI.Container();
    if (items.length > 0) c.addChild(...items);
    return c;
  };
  const seaGroup = group(continent.deep, continent.sea); // 海
  const groundGroup = group(continent.ground, ground); // 地面のまだら（季節の色）
  const dryGroup = group(continent.dry, dry); // 乾いた草（雪が積もると隠す）
  const rocksGroup = group(continent.rocks, rocks); // 岩肌
  const sandGroup = group(continent.sand); // 砂浜
  const cityGroup = group(); // 遠くから見るときの市街地（近代から earth.js が描く）
  const peaksGroup = group(continent.peaks); // 遠くから見るときの山
  // 陸の地面（陸の形で型抜きし、海の上には描かない）
  const soil = new PIXI.Container();
  soil.addChild(
    groundGroup,
    dryGroup,
    rocksGroup,
    continent.forests,
    cityGroup,
    continent.mask,
  );
  soil.mask = continent.mask;
  // 地球の部品を置く所（近代になったら earth.js の部品を入れる）: 氷・航路と船・夜と明かりと飛行機
  const iceSlot = new PIXI.Container();
  const routeSlot = new PIXI.Container();
  const skySlot = new PIXI.Container();
  // 地面の上に立つもの（建物・城壁・橋・人・炎・煙）。
  // 足もとが手前（画面の下）にあるものほど、あとに描く（zIndex に足もとの高さを入れる）
  const things = new PIXI.Container();
  things.sortableChildren = true;
  // 介入の演出（雨など）: 毎フレーム描き直す
  const effects = new PIXI.Graphics();
  scene.addChild(
    seaGroup,
    soil,
    sandGroup,
    iceSlot,
    bank,
    water,
    iso.view,
    land,
    shimmer,
    iso.trees,
    peaksGroup,
    continent.homePeaks,
    routeSlot,
    natureGroup,
    things,
    effects,
    skySlot,
  );
  app.stage.addChild(scene);
  let earth = null; // 地球の世界地図（近代になってから作る）
  let earthDone = false; // ほかの大陸と氷を作り終えたか
  let globe = null; // 丸い地球（近代になってから作る）
  let globeAlpha = 0; // 丸い地球を見せる濃さ（1 なら丸い地球だけ、0 なら平らな地図だけ）
  let bakeDirty = true; // 丸い地球の表面を描き直すか（季節の色が変わったときなど）
  let bakedAt = -Infinity; // 丸い地球の表面を描いた現実の時刻
  let bakedLook = null; // 丸い地球の表面に描いた季節の色（大まかに。細かな違いでは描き直さない）
  let globeShown = 0; // カメラの倍率で決まる、丸い地球の割合（宇宙で地球が小さくなっても薄めない）
  // 宇宙（未来になってから作る）。並び（銀河・宇宙全体）は、この世界の乱数の種で決める
  const cosmos = makeCosmos(terrain.seed);
  let space = null;
  let level = 0; // 宇宙で見せる広さの番号（cosmos.js の cosmosAt）
  let isoAlpha = 1; // アイソメの大地を見せる濃さ（1 ならアイソメだけ、0 なら平らな世界地図だけ）
  let spaceAway = 0; // 宇宙を見せている割合（0〜1。評判の光を薄くするのに使う）
  let farOut = false; // 宇宙を遠くから見ていて、大地を選べないか
  let room = null; // 上の表示と下の枠のあいだ { top, bottom }（宇宙のまんなかに使う）
  // 川を描く（一度だけ）
  drawRiver(bank, water);

  let look = null; // 今の季節の色（季節の段階のまんなか。畑・橋に使う）
  let lookStep = null; // look の季節の段階
  let snow = 0; // 建物と城壁に積もる雪（look の雪を 4 段階にまとめたもの）
  let painted = null; // 掛けている季節の色（大地・木の葉・川）
  let era = HUNTING; // 今の大地の見た目
  let age = 0; // 今の時代の番号
  // 発明した技術で決まる町のようす: { mill（風車）, clock（時計）, ships（帆船）, rail（線路と汽車）,
  // port（宇宙港） }。styleKey はその目印（変わったら、町と畑と道を作り直す）
  let style = {};
  let styleKey = "";
  let roadsNow = []; // 今ある道（map.js の roadsAt）
  let traffic = null; // 帆船と汽車 { key, ships: [{ g, k }], trains: [{ g, road, i }] }
  let stage = 0; // 今の見せる広さ（config の stages の番号）
  let natureDrawn = false; // はじまりの土地の木と山を描いたか
  let homeCount = 1; // 町のうち、はじまりの土地の都市の数（町の並びの先頭にある）
  let ruins = new Map(); // 焼けたり壊れたりした建物の区画（→ その介入の記録）
  let temples = []; // 神殿の建っている都市の番号（はじまりの土地の都市の順）
  let reputation = 0; // 今の神の評判（神殿の光の明るさに使う）
  let fear = false; // 人々が神を恐れているか（評判が −40 以下。祭壇と、使われなくなった神殿）
  let landKey = null; // 描いてある畑と道と橋の「季節の段階・時代・建物の数・都市の数・畑」
  let crowdKey = null; // 作ってある人の「時代・都市ごとの人の数」
  let shownKey = null; // 見せている都市と、人と煙を出しているか
  let live = true; // 近くから見ていて、人を歩かせ、煙を出すか
  let pieces = []; // 町の都市ごとの部品（町の並びの順）
  let bridges = null; // 橋の部品
  let current = null; // 今作っている部品
  let people = []; // 歩く人

  // 建物（城壁・焚き火も）の大きさの基準
  function buildingSize() {
    return REGION.unit * WORLD.buildingScale;
  }

  // 見せる範囲（fit）と、カメラが見せてよい範囲（extent）。どちらも世界の座標。
  // stage は今の見せる広さの番号（変わったら、カメラは新しい全体へ引いていく）。
  // 地球の段階（globe）では、「全体」で丸い地球（直径は画面の短いほうの辺の config の globe.size 倍）
  // が収まるよう、はじまりの土地を中心にした正方形を fit にする。
  // 宇宙の段階（space）では、「全体」で今の見せる広さ（太陽系・銀河・宇宙全体）が収まる倍率に
  // なるよう fit を決める（そのときの地球の半径が、画面で config の space.view × 画面の短いほうの辺
  // ÷ 収める半径（ER）になる）。宇宙で見せる広さが変わったときも、stage が変わる（小数で足す）。
  // globeScale は、丸い地球を「全体」で見せるときの倍率（カメラが、それより遠くで速く拡大する）。
  // maxScale は、ほかの天体を見ているときの、近づける倍率の上限（地球を見ているときはない）
  function bounds() {
    const { fit, extent, globe: round, space: far } = STAGES[stage];
    const area = areaRect(extent);
    if (!round)
      return { stage, fit: areaRect(fit), extent: area, globe: false };
    const home = view.toWorld(0.5, 0.4);
    let side = area.width / Math.PI / EARTH.globe.size;
    if (far) {
      const { radius } = wholeOf(level, cosmos);
      side =
        (CONFIG.camera.fitMargin * area.width * radius) /
        (2 * Math.PI * SPACE.view);
      const screenSide = Math.min(app.screen.width, app.screen.height);
      const maxR = space ? space.maxR(screenSide) : Infinity;
      return {
        stage: stage + level / 10,
        fit: {
          x: home.x - side / 2,
          y: home.y - side / 2,
          width: side,
          height: side,
        },
        extent: area,
        globe: true,
        space: true,
        globeScale: (Math.PI * EARTH.globe.size * screenSide) / area.width,
        maxScale: Number.isFinite(maxR)
          ? (2 * Math.PI * maxR) / area.width
          : undefined,
      };
    }
    return {
      stage,
      fit: {
        x: home.x - side / 2,
        y: home.y - side / 2,
        width: side,
        height: side,
      },
      extent: area,
      globe: true,
    };
  }

  // 画面に見えている範囲（世界の座標）
  function viewRect() {
    const s = scene.scale.x;
    return {
      x: -scene.position.x / s,
      y: -scene.position.y / s,
      width: app.screen.width / s,
      height: app.screen.height / s,
    };
  }

  // ----- 地面の上に立つもの -----

  // 部品（都市1つ分の建物など）を作る。key は作ったときの目印、
  // box はその広がり（世界の座標。null ならいつも見せる）
  function newPiece(key, box) {
    return {
      key,
      box,
      shown: true,
      items: [], // things に置いたもの
      layer: null, // 町の動かないもの（建物・城壁・通り・木）をまとめて、絵として覚えておく入れ物
      cacheRes: 0, // layer を絵にした細かさ
      fire: null, // 焚き火の炎
      smokes: [], // 煙突の煙
      beacons: [], // ビルの上の赤い灯
      glows: [], // 神殿の光
      altars: [], // 恐れの祭壇の炎
      clocks: [], // 時計の針
      sails: [], // 風車の羽根
      rockets: [], // 宇宙港のロケット
    };
  }

  function destroyPiece(piece) {
    if (!piece) return;
    for (const g of piece.items) g.destroy();
    piece.layer?.destroy({ children: true });
  }

  // 町の動かないものの入れ物を、カメラの倍率 scale に合う細かさの絵にする（倍率が大きく変わったら
  // 描き直す）。絵の大きさは、config の town.cacheMax 点まで。
  // again が false なら、もう絵にしてある町は描き直さない（描き直しは重いので、1フレームに1つまで）。
  // 描き直したら true を返す
  function cacheTown(piece, scale, again = true) {
    const { layer } = piece;
    if (!layer || !layer.visible) return false;
    const dpr = app.renderer.resolution;
    const size = piece.layerSize || 1;
    const want = Math.min(scale * dpr * WORLD.town.cacheSharp, WORLD.town.cacheMax / size);
    const ratio = piece.cacheRes ? want / piece.cacheRes : 0;
    if (ratio > 0.7 && ratio < 1.5) return false;
    if (piece.cacheRes && !again) return false;
    if (piece.cacheRes) layer.cacheAsTexture(false);
    layer.cacheAsTexture({ resolution: want, antialias: true });
    const redone = Boolean(piece.cacheRes);
    piece.cacheRes = want;
    return redone;
  }

  // 都市 site の町の広がり（世界の座標）。高い建物の分、上に広くとる
  function townBox(site) {
    const s = buildingSize();
    const reach = WORLD.cities.clearing;
    const a = view.toWorld(site.u - site.rx * reach, site.v - site.ry * reach);
    const b = view.toWorld(site.u + site.rx * reach, site.v + site.ry * reach);
    return {
      x: a.x - s,
      y: a.y - s * 8,
      width: b.x - a.x + s * 2,
      height: b.y - a.y + s * 9,
    };
  }

  // 動かないものを1つ、今作っている部品に置く。z は足もとの高さ（手前ほど大きく、あとに描かれる）。
  // 町を作っているあいだは、町の入れ物（絵として覚えておく）に置く
  function addFixture(z) {
    const g = new PIXI.Graphics();
    g.zIndex = z;
    if (current.layer) {
      current.layer.addChild(g);
    } else {
      things.addChild(g);
      current.items.push(g);
    }
    return g;
  }

  // 毎フレーム描き直すもの（炎・煙・灯・時計の針・羽根・ロケット・神殿の光）を1つ置く
  function addMoving(z) {
    const g = new PIXI.Graphics();
    g.zIndex = z;
    things.addChild(g);
    current.items.push(g);
    return g;
  }

  // 狩りの時代の焚き火（野営地のまんなか）。炎は毎フレーム描き直す
  // 大きさはアイソメの見本の焚き火（町の建物と同じ倍率）に合わせ、煙をのぼらせる
  function addCampfire(site) {
    const { x, y } = view.toWorld(site.u, site.v);
    const s = WORLD.town.scale * 10;
    drawCampfire(addFixture(y), { x, y, s });
    current.fire = { g: addMoving(y + 0.01), x, y, s };
    current.smokes.push({ g: addMoving(y + 0.02), x, y: y - s * 0.5, s: s * 1.6, seed: 0.37 });
  }

  // 城壁: 都市を輪で囲み、道が出ていく所に門をあける。
  // 輪を小さく分けて、それぞれを足もとの高さで並べる（奥の半分は建物より先に、
  // 手前の半分は建物よりあとに描かれる）
  function addWalls(site) {
    const { radius, height } = WORLD.wall;
    const half = 12; // 半周を何個に分けるか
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
    for (let i = 0; i < half * 2; i++) {
      const a0 = (Math.PI * i) / half;
      const a1 = (Math.PI * (i + 1)) / half;
      const inner = i >= half; // 奥の半分（角度 180°〜360°）
      const points = [0, 1, 2, 3].map((j) => pointAt(a0 + ((a1 - a0) * j) / 3));
      const ys = points.map((p) => p.y);
      const g = addFixture(inner ? Math.min(...ys) : Math.max(...ys));
      drawWall(g, points, inner, snow);
      for (const gate of gates) {
        if (gate >= a0 && gate < a1) drawGate(g, pointAt(gate));
      }
    }
  }

  // 橋（道が川を渡る所）を置き直す。roads は今ある道（map.js の roadsAt）
  function buildBridges(roads) {
    destroyPiece(bridges);
    bridges = newPiece(null, null);
    current = bridges;
    for (const road of roads) {
      for (const bridge of road.bridges) {
        const [u1, v1] = roadPoint(road, bridge.from);
        const [u2, v2] = roadPoint(road, bridge.to);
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
    const glow = addMoving(y + 0.02);
    glow.blendMode = "add";
    const seed = place.seed ?? 0.5; // 町の手前の大聖堂は区画ではないので、決まった値
    drawTemple(g, glow, { era, x, y, s, seed, snow, abandoned: fear });
    current.glows.push(glow);
  }

  // 恐れの祭壇（町の右手前）と、その上で燃える赤い炎（毎フレーム描き直す）
  function addAltar(site) {
    const { u, v } = CONFIG.faith.altar;
    const au = site.u + u * site.rx;
    const av = site.v + v * site.ry;
    const { x, y } = view.toWorld(au, av);
    const s = buildingSize();
    const flame = drawAltar(addFixture(y), { x, y, s, snow });
    current.altars.push({ g: addMoving(y + 0.01), ...flame });
  }

  // 町の i 番目の都市 part（map.js の townsAt の1つ）の部品の目印。
  // 変わったときだけ、その都市を作り直す
  function townKey(i, part) {
    const lost = part.places.filter((place) => ruins.has(place));
    const homeTown = i < homeCount;
    return [
      era,
      styleKey,
      roadsNow.length, // 門の場所
      snow,
      part.places.length,
      part.extra.toFixed(3),
      lost.map((place) => place.seed).join(","),
      homeTown && temples.includes(i),
      homeTown && fear,
    ].join(" ");
  }

  // 町の i 番目の都市の建物・神殿・祭壇・城壁・焚き火を置く（部品を返す）。
  // 神殿と恐れの祭壇は、はじまりの土地の都市にだけ建つ
  function buildTown(i, part, key) {
    const { site, places, extra } = part;
    const piece = newPiece(key, townBox(site));
    current = piece;
    piece.layer = new PIXI.Container();
    piece.layer.sortableChildren = true;
    const homeTown = i < homeCount;
    if (era === HUNTING) {
      drawCampGround(addFixture, site, { view, count: part.places.length });
      addCampfire(site);
    }
    if (era === CITY) {
      // 城を建てたら、そのまわりの木を除く円を覚えておく
      piece.clearing = drawTownWall(addFixture, site, places, roadsNow, { age, view, castle: i === 0 });
    }
    if (style.mill) addMachine(site, i, "windmill");
    if (style.port && i === 0) addMachine(site, i, "spaceport");
    if (fear && homeTown) addAltar(site);
    // 神殿が焼けたり壊れたりしているあいだは、ほかの建物と同じ跡を描く
    const temple = homeTown && temples.includes(i) ? templePlace(site) : null;
    if (temple && !ruins.has(temple)) addTemple(temple);
    // 通りと広場（地面の上。建物より先に描く）
    drawStreets(addFixture(-1e7), site, places, { era, age, view });
    const season = seasonName(snow);
    drawBlockTrees(addFixture, site, places, { era, age, view, season });
    places.forEach((lot, index) => {
      if (lot === temple && !ruins.has(lot)) return;
      // 狩りの時代は、区画のかわりに焚き火を囲む輪にテントを張る
      const place = era === HUNTING ? campPlace(site, lot, index, places.length) : lot;
      const y = lotDepth(view, place);
      const s = buildingSize();
      const { seed } = place;
      if (ruins.has(lot)) {
        const cause = ruins.get(lot).type; // 焼けたか、水に流されたか
        drawLotRuin(addFixture(y), place, { view, cause });
        return;
      }
      const moving = drawLot(addFixture(y), place, {
        era,
        age,
        clock: style.clock,
        index,
        extra,
        season,
        view,
      });
      if (moving.smoke) {
        const g = addMoving(y + 0.01);
        piece.smokes.push({ g, ...moving.smoke, s, seed });
      }
      if (moving.beacon) {
        const g = addMoving(y + 0.01);
        drawBeacon(g, { ...moving.beacon, s });
        piece.beacons.push({ g, seed });
      }
      if (moving.clock) {
        piece.clocks.push({ g: addMoving(y + 0.01), ...moving.clock });
      }
    });
    // 町の入れ物は、町のいちばん奥の高さで重ねる（人と動くものは、その上に描く）
    const bounds = piece.layer.getLocalBounds();
    piece.layer.zIndex = bounds.y;
    piece.layerSize = Math.max(bounds.width, bounds.height);
    things.addChild(piece.layer);
    current = null;
    return piece;
  }

  // 都市 site（町の i 番目）のそばの畑のあいだに、風車か宇宙港を置く（kind は config の machines の名前）。
  // 動く部分（風車の羽根・ロケット）は、毎フレーム描き直す
  function addMachine(site, i, kind) {
    const s = buildingSize();
    const seed = hash(i + 1, kind.length);
    const spot = spotNear(site, roadsNow, MACHINES[kind].ring, seed, s * 0.7);
    if (!spot) return;
    const { x, y } = view.toWorld(spot.u, spot.v);
    if (kind === "windmill") {
      const { sails } = drawWindmill(addFixture(y), { x, y, s, snow });
      current.sails.push({ g: addMoving(y + 0.01), ...sails, seed });
    } else {
      const { rocket } = drawSpaceport(addFixture(y), { x, y, s, snow });
      current.rockets.push({ g: addMoving(y + 0.01), ...rocket, s, seed });
    }
  }

  // 帆船と汽車を、町のようすか道が変わったときだけ作り直す
  function buildTraffic() {
    const key = `${styleKey} ${roadsNow.length}`;
    if (traffic?.key === key) return;
    if (traffic) {
      for (const item of [...traffic.ships, ...traffic.trains])
        item.g.destroy();
    }
    traffic = { key, ships: [], trains: [] };
    const add = () => things.addChild(new PIXI.Graphics());
    if (style.ships) {
      for (let k = 0; k < MACHINES.ships.count; k++) {
        traffic.ships.push({ g: add(), k });
      }
    }
    if (style.rail) {
      roadsNow.forEach((road, i) => traffic.trains.push({ g: add(), road, i }));
    }
  }

  // 帆船と汽車を、現実の時刻 nowMs の場所に描き直す。近くから見ているときだけ描き、
  // rect（画面に見えている範囲。世界の座標）の外のものは描かない
  function moveTraffic(nowMs, rect) {
    const s = buildingSize();
    const inside = (p) =>
      p.x > rect.x - s * 2 &&
      p.x < rect.x + rect.width + s * 2 &&
      p.y > rect.y - s * 2 &&
      p.y < rect.y + rect.height + s * 2;
    for (const ship of traffic.ships) {
      ship.g.clear();
      const at = live ? shipAt(ship.k, nowMs) : null;
      const p = at ? view.toWorld(at.u, at.v) : null;
      ship.g.visible = Boolean(p && inside(p));
      if (!ship.g.visible) continue;
      ship.g.zIndex = p.y;
      drawShip(ship.g, { ...p, s, back: at.back });
    }
    for (const train of traffic.trains) {
      const { road, i, g } = train;
      g.clear();
      const cars = live ? trainAt(road, i, nowMs).cars : [];
      const points = cars.map((car) => view.toWorld(car.u, car.v));
      g.visible = points.some(inside);
      if (!g.visible) continue;
      // 足もとがいちばん手前の車両の高さで重ねる。橋の上では、橋より手前に描く
      let z = Math.max(...points.map((p) => p.y));
      for (const bridge of road.bridges) {
        if (!cars.some((car) => car.t >= bridge.from && car.t <= bridge.to)) {
          continue;
        }
        const a = view.toWorld(...roadPoint(road, bridge.from));
        const b = view.toWorld(...roadPoint(road, bridge.to));
        z = Math.max(z, (a.y + b.y) / 2 + 0.02);
      }
      g.zIndex = z;
      const a = view.toWorld(...road.a);
      const b = view.toWorld(...road.b);
      drawTrain(g, { points, a, b, s, modern: era >= MODERN });
    }
  }

  // 都市の部品を見せるか隠すか（煙は、近くから見ているときだけ）
  function showPiece(piece, shown) {
    piece.shown = shown;
    for (const g of piece.items) g.visible = shown;
    if (piece.layer) piece.layer.visible = shown;
    for (const smoke of piece.smokes) smoke.g.visible = shown && live;
  }

  // 人を、数が変わったときだけ作り直す（作り直したら true）。はじまりの土地の都市には、
  // 人口から決めた人数を分け、大陸の都市には、建物の数から決めた人数（config の cities.people）を置く
  function buildPeople(civ, towns) {
    const crowd = peopleCount(civ.population);
    const counts = shareAmong(sitesInLook(era), crowd);
    const [few, many] = WORLD.cities.people;
    const groups = towns.map((part, i) => ({
      site: part.site,
      town: i,
      home: i < homeCount,
      count:
        i < homeCount
          ? counts[i]
          : Math.min(many, Math.max(few, Math.round(part.places.length / 4))),
    }));
    const key = `${era} ${age} ${groups.map((g) => g.count).join(",")}`;
    if (key === crowdKey) return false;
    crowdKey = key;
    for (const person of people) person.g.destroy();
    people = makePeople(things, view, era, groups, age);
    return true;
  }

  // 町 towns（map.js の townsAt）から、時代 age の市街地にかかる畑を除いたもの（現代からは市街地が畑に代わる）
  function withoutUrbanFields(towns, age) {
    const covered = ([u, v]) => urban.covered(u * REGION.width, v * REGION.height, age);
    return towns.map((part) => {
      const fields = part.fields.filter((field) => {
        const n = field.points.length;
        const middle = [
          field.points.reduce((sum, p) => sum + p[0], 0) / n,
          field.points.reduce((sum, p) => sum + p[1], 0) / n,
        ];
        return !covered(middle) && !field.points.some(covered);
      });
      return { ...part, fields };
    });
  }

  // ----- 地球 -----

  // 地球の世界地図と丸い地球を作る（近代に入ったとき、一度だけ）
  function startEarth() {
    earth = createEarth(app.renderer, terrain, urban, {
      city: cityGroup,
      sea: seaGroup,
      mask: continent.mask,
      ground: groundGroup,
      dry: dryGroup,
      rocks: rocksGroup,
      broadleaf: continent.broadleaf,
      conifers: continent.conifers,
      sand: sandGroup,
      peaks: peaksGroup,
    });
    iceSlot.addChild(earth.ice);
    routeSlot.addChild(earth.routes, earth.ships);
    skySlot.addChild(earth.night, earth.lights, earth.planes);
    globe = createGlobe(app);
    app.stage.addChildAt(globe.view, app.stage.getChildIndex(scene) + 1);
  }

  // 丸い地球の表面にする、世界地図の写し（海・陸の地面と森・砂浜・氷・山。遠くから見る姿）
  function globeSource() {
    const source = new PIXI.Container();
    for (const part of [seaGroup, soil, sandGroup, iceSlot, peaksGroup]) {
      source.addChild(copyOf(part));
    }
    source.addChild(copyOf(continent.homePeaks));
    return source;
  }

  // 宇宙で、ほかの天体を見ているか（そのあいだは、平らな地図に代えず、大地も選べない）
  function awayFromEarth() {
    return Boolean(STAGES[stage].space && space && !space.earthFocused());
  }

  // 丸い地球を見せる濃さ: 地球の半径が画面の短いほうの辺の config の globe.fade[0] 倍までは
  // 丸い地球だけ、fade[1] 倍からは平らな地図だけ（そのあいだは重ねて、だんだん入れ替える）。
  // 宇宙でほかの天体を見ているあいだは、いつも 1
  function globeShare(scale) {
    if (awayFromEarth()) return 1;
    const { u } = EARTH.extent;
    const radius = (scale * (u[1] - u[0]) * REGION.width) / (2 * Math.PI);
    const side = Math.min(app.screen.width, app.screen.height);
    const [from, to] = EARTH.globe.fade;
    return 1 - smooth((radius / side - from) / (to - from));
  }

  // アイソメの大地を見せる濃さ: 地球の段階では、地球の半径が画面の短いほうの辺の
  // config の relief.globeFade[0] 倍までは平らな世界地図だけ、[1] 倍からはアイソメだけ。
  // ほかの段階では、いつもアイソメ
  function isoShare(scale) {
    if (!STAGES[stage].globe) return 1;
    const { u } = EARTH.extent;
    const radius = (scale * (u[1] - u[0]) * REGION.width) / (2 * Math.PI);
    const side = Math.min(app.screen.width, app.screen.height);
    const [from, to] = RELIEF.globeFade;
    return smooth((radius / side - from) / (to - from));
  }

  // 宇宙（未来から）: 太陽系・銀河・宇宙全体を描き、丸い地球を置く画面の位置を返す
  // （地球の半径の画面の点 R。丸い地球が小さすぎるときは、宇宙が地球を点で描く）
  function updateSpace({ nowMs, year, sun, civ, R }) {
    if (!space) {
      space = createSpace(app, cosmos, terrain.seed);
      app.stage.addChildAt(space.view, app.stage.getChildIndex(scene));
    }
    space.view.visible = globeShown > 0.001;
    if (!space.view.visible) return null;
    const side = Math.min(app.screen.width, app.screen.height);
    // 丸い地球の上で、太陽が真上にある所の向き（前のフレームの地球の向きで）
    let facing = null;
    if (sun) {
      const { lon, lat } = sunPoint(sun);
      facing = globe.facing(lon, lat);
    }
    const placed = space.update({
      R,
      side,
      area: room,
      worldYear: year,
      nowMs,
      progress: cosmosAt(civ),
      level,
      reputation,
      facing,
    });
    return placed.earth;
  }

  // 毎フレーム: 地球の世界地図（ほかの大陸と氷を、1フレームに1つずつ作る）と、昼と夜・航路を描き、
  // 丸い地球を回す。季節の色が変わったら、丸い地球の表面を（間をあけて）描き直す。
  // 宇宙の段階では、宇宙を描き、丸い地球を宇宙の中の地球の位置に置く
  function updateEarth({ nowMs, year, sun, civ, towns, rect, scale, detail }) {
    const { globe: round, space: far } = STAGES[stage];
    if (round && !earth) startEarth();
    if (!earth) return;
    if (!earthDone) {
      earthDone = earth.build();
      bakeDirty = true;
    }
    // 遠くから見るときの市街地（描き終えたら、丸い地球の表面も描き直す）
    if (earth.paintCities(civ.current.era)) bakeDirty = true;
    globeShown = round ? globeShare(scale) : 0;
    globeAlpha = globeShown;
    scene.visible = globeShown < 0.999;
    // 宇宙: 地球の半径の画面の点 R が小さくなったら、丸い地球を薄くし、宇宙の点に代える
    const side = Math.min(app.screen.width, app.screen.height);
    const R = (scale * areaRect(EARTH.extent).width) / (2 * Math.PI);
    let at = null;
    if (far) {
      at = updateSpace({ nowMs, year, sun, civ, R });
      const [small, big] = SPACE.dot;
      globeAlpha *= smooth((R - small) / (big - small));
      // 地球が画面の外にあるときは、丸い地球を描かない
      const { width, height } = app.screen;
      const margin = R * 1.3;
      const outside =
        at &&
        (at.x < -margin ||
          at.x > width + margin ||
          at.y < -margin ||
          at.y > height + margin);
      if (outside) globeAlpha = 0;
      const away = awayFromEarth();
      spaceAway = away ? 1 : 1 - smooth((R / side - 0.12) / (0.3 - 0.12));
      farOut = away || R / side < 0.2;
    } else {
      if (space) space.view.visible = false;
      spaceAway = 0;
      farOut = false;
    }
    if (scene.visible) {
      earth.update({
        rect,
        scale,
        nowMs,
        sun: round ? sun : null,
        towns,
        era: round ? civ.current.era : 0,
        detail,
        list: routesAt(civ),
      });
    }
    const middle = scene.toLocal({
      x: app.screen.width / 2,
      y: app.screen.height / 2,
    });
    globe.update({
      alpha: globeAlpha,
      scale,
      center: { u: middle.x / REGION.width, v: middle.y / REGION.height },
      sun,
      shade: sun ? earth.nightOf(sun) : null,
      towns,
      nowMs,
      at,
      space: Boolean(far),
    });
    const due = nowMs - bakedAt >= EARTH.globe.rebakeMs;
    // ほかの大陸を作っている途中でも描く（作り終えるまで、間をあけて描き直す）
    if (globeAlpha > 0.001 && bakeDirty && due) {
      globe.bake(globeSource());
      bakeDirty = false;
      bakedAt = nowMs;
    }
  }

  // ----- 毎フレーム -----

  // 季節の色を、大地・木の葉・川に掛ける（季節のめぐりの進み具合 progress。変わったときだけ）
  function paint(progress) {
    const now = seasonLook(progress);
    const key = [now.ground, now.foliage, now.water, now.snow, now.blossom];
    if (painted && key.every((value, i) => value === painted[i])) return;
    painted = key;
    // 丸い地球の表面に写るのは、大地・木の葉・雪。目で見てわかるほど変わったときだけ描き直す
    const coarse = (color) => color & 0xf8f8f8;
    const globeLook = `${coarse(now.ground)} ${coarse(now.foliage)} ${Math.round(now.snow * 50)}`;
    if (globeLook !== bakedLook) {
      bakedLook = globeLook;
      bakeDirty = true;
    }
    groundGroup.tint = now.ground;
    dryGroup.alpha = 1 - now.snow;
    water.tint = now.water;
    bank.tint = mixColor(WORLD.bank, now.ground, 0.25 + 0.6 * now.snow);
    nature.canopy.tint = now.foliage;
    continent.broadleaf.tint = now.foliage;
    nature.snow.alpha = now.snow;
    nature.snow.visible = now.snow > 0.02;
    nature.blossom.alpha = now.blossom;
    nature.blossom.visible = now.blossom > 0.02;
    nature.frost.alpha = now.snow;
    nature.frost.visible = now.snow > 0.02;
  }

  // 動くもの（川のきらめき・炎・煙・赤い灯・神殿の光・祭壇の炎・風車の羽根・ロケット・帆船・汽車・
  // 人・介入の演出）を、現実の時刻 nowMs に合わせる。時計の針は、世界年 year の暦の時刻を指す
  // （倍率 rate で速すぎて見えない針は描かない）。見えていない都市のものは動かさず、遠くから見るときは、
  // 煙と帆船と汽車と人も動かさない。rect は画面に見えている範囲（世界の座標）
  function animate({ nowMs, acts, rect, year, rate }) {
    drawShimmer(shimmer, view, look, nowMs, rect);
    drawEffects(effects, view, recentActs(acts, nowMs), nowMs, ruins);
    const glowAlpha = templeGlow(nowMs, reputation);
    const hands = handsAt(year, rate);
    for (const piece of pieces) {
      if (!piece.shown) continue;
      for (const clock of piece.clocks) {
        drawClockHands(clock.g.clear(), clock, hands);
      }
      for (const sail of piece.sails) {
        drawSails(sail.g.clear(), sail, nowMs, sail.seed);
      }
      for (const rocket of piece.rockets) {
        drawRocket(rocket.g.clear(), rocket, nowMs, rocket.seed);
      }
      if (piece.fire) drawFlames(piece.fire.g.clear(), piece.fire, nowMs);
      for (const altar of piece.altars) {
        const colors = WORLD.palette.fearFire;
        drawFlames(altar.g.clear(), { ...altar, colors }, nowMs);
      }
      for (const glow of piece.glows) glow.alpha = glowAlpha;
      for (const beacon of piece.beacons) {
        beacon.g.alpha = beaconAlpha(nowMs, beacon.seed);
      }
      if (!live) continue;
      for (const smoke of piece.smokes) {
        drawSmoke(smoke.g.clear(), smoke, nowMs, smoke.seed);
      }
    }
    if (traffic) moveTraffic(nowMs, rect);
    if (live) {
      const walking = people.filter((person) => pieces[person.town]?.shown);
      movePeople(walking, view, nowMs);
    }
  }

  // 毎フレーム: 季節が1段階進んだか、大地の見た目か建物の数か都市の数か、潤ったり実りが
  // 増えたりしている畑が変わったら、畑と道と橋を描き直す。都市ごとに、建物の数か、焼けたり
  // 壊れたりした建物か、神殿か、人々が神を恐れているか、建物に積もる雪が変わったら、
  // その都市を作り直す。人の数が変わったら人を作り直す。
  // そのあと、カメラの倍率と画面に見えている範囲に合わせて、遠くから見るときの森と、
  // 1本ずつの木を入れ替え、見えている都市だけを見せて、動くものを動かす。
  // year は今の世界年、season は季節のめぐりの進み具合（clock.js の seasonPhase。0〜1。
  // 季節が速すぎて見えないときは null）、acts は介入（interventions.js の allActs）、
  // lost は焼けたり壊れたりした建物（interventions.js の ruinsAt）、faith は神のようす
  // （faith.js の faithAt）、templeTimes は都市ごとの神殿が建った時点（faith.js の templeTimes）、
  // sun は太陽（clock.js の sunAt。昼と夜が速すぎて見えないときは null）、rate は今の倍率
  function update({
    nowMs,
    year,
    rate,
    season,
    sun,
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
    if (step !== lookStep) {
      // 段階のまんなかの色で描く
      lookStep = step;
      look = seasonLook((step + 0.5) / WORLD.seasonSteps);
    }
    snow = Math.round(look.snow * 4) / 4;
    stage = stageOf(civ.current.era);
    level = STAGES[stage].space ? cosmosAt(civ).level : 0;
    // 人が住む所が広がったら、はじまりの土地の切り開かれた森を描き直す
    if (civ.look !== era || !natureDrawn) drawNature(home, scenery, civ.look);
    natureDrawn = true;
    era = civ.look;
    homeCount = sitesInLook(era).length;
    // 時代と、発明した技術で決まる町のようす
    age = civ.current.era;
    const has = new Set(civ.inventions.map((invention) => invention.tech.id));
    style = {
      mill: era === CITY && has.has("mill"),
      clock: has.has("clock"),
      ships: era === CITY && has.has("sailing"),
      rail: has.has("railway"),
      port: age >= FUTURE,
    };
    styleKey = `${age} ${Object.values(style).map(Number).join("")}`;
    const towns = townsAt(civ);
    const roads = roadsAt(civ);
    roadsNow = roads;
    // 市街地は、今ある都市のまわりに広げる
    urban.setCities(cityCount(civ), overseasCount(civ));
    // 畑と道と橋
    const { rain, flood } = CONFIG.interventions.types;
    const wet = actsWithin(acts, "rain", year, rain.wet);
    const { after, years } = flood.harvest;
    const rich = actsWithin(acts, "flood", year, years, after);
    const fieldKey = [...wet, ...rich].map((a) => a.type + a.t).join(",");
    const count = `${cityCount(civ)},${overseasCount(civ)}`;
    const key = `${step} ${era} ${age} ${civ.buildings} ${count} ${fieldKey} ${style.rail}`;
    if (key !== landKey) {
      landKey = key;
      drawFarmsAndRoads(
        land,
        view,
        look,
        era,
        age,
        age >= CONTEMPORARY ? withoutUrbanFields(towns, age) : towns,
        wet,
        rich,
        roads,
        style.rail,
      );
      buildBridges(roads);
    }
    // 町: 神殿が建っている都市は、もう建っていて、今も人が住んでいる所
    ruins = lost;
    temples = sitesInLook(era)
      .map((site, i) => i)
      .filter((i) => templeTimes[i] !== null && templeTimes[i] <= year);
    fear = moodOf(faith.reputation) === "bad";
    reputation = faith.reputation;
    let rebuilt = false;
    // 町を作り直すのは、見えている都市だけ。1フレームに使う時間を区切り、残りは次のフレームに回す
    // （見えていない都市は、空の部品にしておき、見えたときに作る）
    const seen = viewRect();
    const started = performance.now();
    towns.forEach((part, i) => {
      const k = townKey(i, part);
      if (pieces[i]?.key === k) return;
      const box = townBox(part.site);
      if (!intersects(box, seen)) {
        if (pieces[i]?.key === `later ${k}`) return;
        destroyPiece(pieces[i]);
        pieces[i] = newPiece(`later ${k}`, box);
        rebuilt = true;
        return;
      }
      if (pieces[i] && performance.now() - started > WORLD.town.budgetMs) return;
      destroyPiece(pieces[i]);
      pieces[i] = buildTown(i, part, k);
      rebuilt = true;
    });
    while (pieces.length > towns.length) {
      destroyPiece(pieces.pop());
      rebuilt = true;
    }
    if (buildPeople(civ, towns)) rebuilt = true;
    buildTraffic();
    // 近づき具合と、見えている都市
    const rect = viewRect();
    const scale = scene.scale.x;
    const extent = areaRect(STAGES[stage].extent);
    const detail = continent.update({ rect, scale, stage: extent });
    natureGroup.alpha = detail * (1 - isoShare(scale));
    natureGroup.visible = natureGroup.alpha > 0.01;
    // アイソメの大地と、平らな地面（地球の段階で引いたときの世界地図）を入れ替える
    isoAlpha = isoShare(scale);
    const flatAlpha = 1 - isoAlpha;
    for (const part of [seaGroup, soil, sandGroup, bank, water, iceSlot]) {
      part.alpha = flatAlpha;
      part.visible = flatAlpha > 0.001;
    }
    peaksGroup.alpha = flatAlpha;
    peaksGroup.visible = flatAlpha > 0.001;
    continent.homePeaks.alpha *= flatAlpha;
    continent.homePeaks.visible &&= flatAlpha > 0.001;
    iso.view.alpha = isoAlpha;
    iso.view.visible = isoAlpha > 0.001;
    iso.trees.alpha = isoAlpha;
    iso.trees.visible = iso.view.visible;
    if (iso.view.visible && scene.visible) {
      iso.setClearings(pieces.flatMap((piece) => (piece?.clearing ? [piece.clearing] : [])));
      iso.update({ rect, scale, extent, progress, rate, look: era, age });
    }
    const close = scale >= WORLD.continent.live;
    const shown = pieces.map((piece) => intersects(piece.box, rect));
    const visible = `${shown.map(Number).join("")} ${close}`;
    if (rebuilt || visible !== shownKey) {
      shownKey = visible;
      live = close;
      pieces.forEach((piece, i) => showPiece(piece, shown[i]));
      for (const person of people) {
        person.g.visible = live && shown[person.town];
      }
    }
    // 倍率が変わったときの町の絵の描き直しは、1フレームに1つずつ（はじめて絵にする町は、すぐ）
    let redone = false;
    for (const piece of pieces) {
      if (piece && cacheTown(piece, scale, !redone)) redone = true;
    }
    updateEarth({ nowMs, year, sun, civ, towns, rect, scale, detail });
    if (scene.visible) animate({ nowMs, acts, rect, year, rate });
  }

  // 画面の位置 (x, y) を、地図の座標 { u, v } に直す（今見せてよい範囲の外なら null）。
  // 丸い地球を見せているときは、球の上の位置から求める。宇宙を遠くから見ているときは null
  function toMap(x, y) {
    if (farOut) return null;
    if (globe && globeShown >= 0.5) return globe.toMap(x, y);
    let p = scene.toLocal({ x, y });
    // アイソメでは、高さを考えて、押した所に見えている地面を求める
    if (isoAlpha >= 0.5) p = relief.groundAt(p.x, p.y);
    const u = p.x / REGION.width;
    const v = p.y / REGION.height;
    const { extent } = STAGES[stage];
    const inside =
      u >= extent.u[0] &&
      u <= extent.u[1] &&
      v >= extent.v[0] &&
      v <= extent.v[1];
    return inside ? { u, v } : null;
  }

  // 地図の座標 u・v を、画面の位置 { x, y } に直す（丸い地球を見せているときは、球の上の位置）
  function toScreen(u, v) {
    if (globe && globeShown >= 0.5) return globe.toScreen(u, v);
    return scene.toGlobal(view.toWorld(u, v));
  }

  // 画面の大きさが変わったとき: 上の表示と下の枠のあいだ newArea { top, bottom } を覚える
  function layout(newArea) {
    room = newArea;
  }

  // 宇宙を見せているか（宇宙の中を自由に動かす操作を、宇宙に渡すか）
  function spaceShown() {
    return Boolean(STAGES[stage].space && space && space.view.visible);
  }

  return {
    scene,
    bounds,
    layout,
    update,
    toMap,
    toScreen,
    globeShare,
    inSpace: () => farOut,
    spaceShare: () => spaceAway,
    spaceZoom: (point, factor, centred) =>
      spaceShown() && space.zoomAt(point, factor, centred),
    spaceGrab: (point, force) => spaceShown() && space.grab(point, force),
    spacePan: (point) => space?.pan(point),
    spaceDrop: () => space?.drop(),
    spaceAuto: () => space?.auto(),
  };
}
