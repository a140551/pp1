// 世界の見た目: 地平線から下の大地・丘・川・木と、都市（建物・畑・道・人）を描く。
// 季節（世界年の小数部分）で色が変わり、時代と建物の数（文明のようす）で町が変わる。
// 炎・煙・灯・人の歩き・川のきらめきは、現実の時刻から位置を計算する（フレーム数は数えない）
import { CONFIG } from "./config.js";
import { yearProgress } from "./clock.js";
import { mixColor } from "./draw.js";
import {
  riverAt,
  roadPoint,
  sitesInEra,
  shareAmong,
  townAt,
  ROADS,
  TREES,
  PATCHES,
} from "./map.js";
import {
  beaconAlpha,
  drawBeacon,
  drawBridge,
  drawBuilding,
  drawCampfire,
  drawFlames,
  drawGate,
  drawSmoke,
  drawWall,
  hash,
} from "./buildings.js";

const WORLD = CONFIG.world;

// 時代の番号（spec の表の順）
const HUNTING = 0; // 焚き火と小屋
const FARMING = 1; // 畑と家
const CITY = 2; // 城壁・大きな建物・道

function mixNumber(a, b, t) {
  return a + (b - a) * t;
}

// 季節ごとの値 [春, 夏, 秋, 冬] を、1年の進み具合 p（0〜1）に合わせてつなぐ。
// それぞれの値は季節のまんなか（春 0.125・夏 0.375・秋 0.625・冬 0.875）のもので、
// 季節の変わり目（0.25 など）でちょうど半分ずつになる
function seasonal(values, p, mix) {
  const x = ((((p - 0.125) % 1) + 1) % 1) * 4;
  const i = Math.floor(x);
  const t = x - i;
  return mix(values[i], values[(i + 1) % 4], t * t * (3 - 2 * t));
}

// 1年の進み具合 p での、大地・木の葉・川・畑の色と、雪と花の量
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

// 人口から、画面に出す人の数を決める（人口が多いほど増えるが、上限がある）
function peopleCount(population) {
  const { min, max, perLog, base } = WORLD.people;
  const count = Math.round(perLog * Math.log(population / base));
  return Math.min(max, Math.max(min, count));
}

// 広葉樹の花の位置（葉の中心からのずれ。木の大きさを 1 とする）
const BLOSSOM_SPOTS = [
  [-0.3, -0.74],
  [0.3, -0.76],
  [-0.12, -1.08],
  [0.14, -1.1],
  [0, -0.86],
  [-0.22, -0.92],
  [0.24, -0.94],
];

// 山の稜線の高さ（0〜1）。2つの波を重ねて、なだらかな起伏にする
function ridge(u, a, b) {
  const wave = (k, shift) => Math.sin(2 * Math.PI * (k * u + shift));
  return 0.5 + 0.3 * wave(1.1, a) + 0.2 * wave(2.7, b);
}

// 帯の境目の位置（整数にそろえて、すき間も重なりもないようにする）
function bandEdges(top, height, count) {
  const edges = [];
  for (let i = 0; i <= count; i++) {
    edges.push(Math.round(top + (height * i) / count));
  }
  return edges;
}

// 世界を作って舞台に置く。戻り値は { layout, update }
export function createWorld(app) {
  // 地面（大地・川・畑・道）: 季節が1段階進んだとき、町が変わったとき、
  // 画面の大きさが変わったときに描き直す
  const land = new PIXI.Graphics();
  // 川のきらめき: 毎フレーム描き直す
  const shimmer = new PIXI.Graphics();
  // 地面の上に立つもの（木・建物・城壁・橋・人・炎・煙）。
  // 足もとが手前（画面の下）にあるものほど、あとに描く（zIndex に足もとの高さを入れる）
  const things = new PIXI.Container();
  things.sortableChildren = true;
  // かすみ: 地平線の空の色を、手前に向かって透明にしていく
  const haze = new PIXI.Graphics();
  app.stage.addChild(land, shimmer, things, haze);
  const hazeColor = CONFIG.color.skyBottom;
  const hazeGradient = new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [0, 0.25, 0.5, 0.75, 1].map((offset) => ({
      offset,
      color: new PIXI.Color(hazeColor).setAlpha(0.55 * (1 - offset) ** 2),
    })),
  });

  let view = null; // 画面の中の大地の位置と大きさ
  let look = null; // 今の季節の色
  let era = HUNTING; // 今の時代
  let town = []; // 都市ごとの建物の区画と畑
  let drawnKey = null; // 描いてある「季節の段階・時代・建物の数」
  let crowdKey = null; // 作ってある「時代・人の数」
  let fixtures = []; // 地面の上の動かないもの
  let fire = null; // 焚き火の炎
  let smokes = []; // 煙突の煙
  let beacons = []; // ビルの上の赤い灯
  let people = []; // 歩く人

  // u・v を画面の位置に直す
  function toScreen(u, v) {
    return { x: u * view.width, y: view.horizon + v * view.ground };
  }

  // 奥ほど小さく描くための倍率
  function depth(v) {
    return 0.45 + 0.75 * v;
  }

  // 奥行き v での、木や道の大きさの基準
  function size(v) {
    return view.unit * depth(v);
  }

  // 奥行き v での、建物（城壁・焚き火も）の大きさの基準
  function buildingSize(v) {
    return size(v) * WORLD.buildingScale;
  }

  // 画面の大きさに合わせて大地の位置を決める。top は上の表示の下の端。
  // 戻り値は地平線の高さ（空はそこまで描く）
  function layout(top) {
    const { width, height } = app.screen;
    const horizon = Math.round(
      Math.max(top + WORLD.horizonGap, height * WORLD.horizonMin),
    );
    const ground = height - horizon;
    // 木や建物の大きさの基準（狭い画面でも小さくなりすぎないようにする）
    const unit = Math.min(Math.max(width / 42, 13), ground / 16);
    view = { width, height, horizon, ground, unit };
    // 遠くのものほど、地平線の空の色にかすませる（奥行き 0.4 まで届く）
    haze
      .clear()
      .rect(0, horizon, width, ground * 0.4)
      .fill(hazeGradient);
    drawnKey = null; // 次のフレームで描き直す
    crowdKey = null;
    return horizon;
  }

  // ----- 地面 -----

  // 地平線の向こうの山（遠くは青く、近くは季節の色を少しかすませる）
  function drawHills() {
    const { width, height, horizon } = view;
    const near = mixColor(look.ground, hazeColor, 0.55);
    const layers = [
      { color: WORLD.farHills, size: height * 0.055, a: 0.15, b: 0.6 },
      { color: near, size: height * 0.03, a: 0.55, b: 0.1 },
    ];
    for (const { color, size: rise, a, b } of layers) {
      const points = [0, horizon];
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        points.push(u * width, horizon - rise * ridge(u, a, b));
      }
      points.push(width, horizon);
      land.poly(points).fill(color);
    }
  }

  // 奥行き v での大地の色（手前ほど少し暗い）
  function groundAt(v) {
    return mixColor(look.ground, 0x000000, 0.3 * v);
  }

  // 大地: 帯を重ねて、色を少しずつ変える。その上に、明るい所と暗い所のまだらを置く
  function drawGround() {
    const { width, horizon, ground } = view;
    const count = 40;
    const edges = bandEdges(horizon, ground, count);
    for (let i = 0; i < count; i++) {
      const color = groundAt((i + 0.5) / count);
      land.rect(0, edges[i], width, edges[i + 1] - edges[i]).fill(color);
    }
    for (const patch of PATCHES) {
      const { x, y } = toScreen(patch.u, patch.v);
      const rx = patch.size * width * depth(patch.v);
      const toward = patch.tone > 0 ? 0xffffff : 0x000000;
      const color = mixColor(groundAt(patch.v), toward, 0.045);
      land.ellipse(x, y, rx, rx * 0.2).fill(color);
    }
  }

  // 川の形（両岸の点を並べた多角形）。extra(v) の分だけ太らせる
  function riverShape(extra) {
    const left = [];
    const right = [];
    for (let i = 0; i <= 60; i++) {
      const v = i / 60;
      const river = riverAt(v);
      const half = river.half + extra(v);
      const l = toScreen(river.u - half, v);
      const r = toScreen(river.u + half, v);
      left.push(l.x, l.y);
      right.unshift(r.x, r.y);
    }
    return [...left, ...right];
  }

  // 川: 岸の土を少し広めに塗り、その上に水を塗る（冬は岸にも雪が積もる）
  function drawRiver() {
    const bank = mixColor(WORLD.bank, look.ground, 0.25 + 0.6 * look.snow);
    land.poly(riverShape((v) => 0.003 + 0.01 * v)).fill(bank);
    land.poly(riverShape(() => 0)).fill(look.water);
  }

  // 畑: 季節の色で塗り、川から外へ向かううねを並べる
  function drawField(field) {
    const corners = field.points.map(([u, v]) => toScreen(u, v));
    land
      .poly(corners.flatMap((p) => [p.x, p.y]))
      .fill(look.field)
      .stroke({ width: 1, color: mixColor(look.field, 0x000000, 0.25) });
    // 角は [川側の奥, 川側のまんなか, 川側の手前, 外側の手前, 外側のまんなか, 外側の奥]
    const [in0, , in1, out1, , out0] = corners;
    const lerp = (p, q, t) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t];
    for (let k = 1; k < 5; k++) {
      land.moveTo(...lerp(in0, in1, k / 5)).lineTo(...lerp(out0, out1, k / 5));
    }
    land.stroke({
      width: Math.max(1, size(field.points[0][1]) * 0.06),
      color: look.crop,
    });
  }

  // 道の色（時代で変わり、冬は雪で白っぽくなる）
  function roadColor() {
    const { road } = WORLD.palette;
    const color = road[Math.min(era - CITY, road.length - 1)];
    return mixColor(color, look.ground, look.snow * 0.55);
  }

  // 道の一部（道の上の位置 from〜to）。手前ほど太い
  function drawRoad(road, from, to) {
    const [u1, v1] = roadPoint(road, from);
    const [u2, v2] = roadPoint(road, to);
    const a = toScreen(u1, v1);
    const b = toScreen(u2, v2);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1) return;
    const nx = -(b.y - a.y) / length;
    const ny = (b.x - a.x) / length;
    const ha = size(v1) * WORLD.roadWidth;
    const hb = size(v2) * WORLD.roadWidth;
    land
      .poly([
        a.x + nx * ha,
        a.y + ny * ha,
        b.x + nx * hb,
        b.y + ny * hb,
        b.x - nx * hb,
        b.y - ny * hb,
        a.x - nx * ha,
        a.y - ny * ha,
      ])
      .fill(roadColor());
  }

  function drawLand() {
    land.clear();
    drawHills();
    drawGround();
    drawRiver();
    if (era >= FARMING) {
      for (const part of town) part.fields.forEach(drawField);
    }
    if (era >= CITY) {
      // 川の上は道を描かず、橋を架ける
      for (const road of ROADS) {
        if (!road.bridge) {
          drawRoad(road, 0, 1);
          continue;
        }
        drawRoad(road, 0, road.bridge.from);
        drawRoad(road, road.bridge.to, 1);
      }
    }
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

  // 木: 広葉樹は季節で葉の色が変わる（春は花、秋は紅葉、冬は雪）。
  // 針葉樹は一年中緑で、冬は先に雪が積もる。index は木の番号（花の散る順をずらす）
  function drawTree(g, tree, index) {
    const { x, y } = toScreen(tree.u, tree.v);
    const s = size(tree.v) * tree.size;
    g.ellipse(x, y, s * 0.42, s * 0.1).fill({ color: 0x000000, alpha: 0.18 });
    g.rect(x - s * 0.06, y - s * 0.5, s * 0.12, s * 0.5).fill(WORLD.trunk);
    if (tree.evergreen) {
      for (let k = 0; k < 3; k++) {
        const top = y - s * (1.7 - k * 0.38);
        const half = s * (0.26 + k * 0.1);
        const bottom = top + s * 0.62;
        g.poly([x, top, x - half, bottom, x + half, bottom]).fill(
          WORLD.evergreen,
        );
        if (look.snow > 0.05) {
          const cap = top + s * 0.25;
          const capHalf = half * 0.4;
          g.poly([x, top, x - capHalf, cap, x + capHalf, cap]).fill({
            color: 0xf4f7fb,
            alpha: look.snow,
          });
        }
      }
    } else {
      const shade = mixColor(look.foliage, 0x000000, 0.15);
      g.circle(x - s * 0.22, y - s * 0.72, s * 0.3).fill(shade);
      g.circle(x + s * 0.24, y - s * 0.74, s * 0.3).fill(shade);
      g.circle(x, y - s * 0.95, s * 0.4).fill(look.foliage);
      // 花は数で表す（色を混ぜると、桃色と緑のあいだで灰色になるため）。
      // 花の量が減ると、木ごとに違う順で1つずつ散っていく
      BLOSSOM_SPOTS.forEach(([dx, dy], k) => {
        const order = ((k + 0.5) / BLOSSOM_SPOTS.length + index * 0.37) % 1;
        if (order < look.blossom) {
          g.circle(x + s * dx, y + s * dy, s * 0.17).fill(WORLD.blossom);
        }
      });
    }
  }

  // 狩りの時代の焚き火（野営地のまんなか）。炎は毎フレーム描き直す
  function addCampfire(site) {
    const { x, y } = toScreen(site.u, site.v);
    const s = buildingSize(site.v);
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
      const { x, y } = toScreen(site.u + radius * site.rx * Math.cos(angle), v);
      const s = buildingSize(v);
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
      const a = toScreen(u1, v1);
      const b = toScreen(u2, v2);
      const s = size((v1 + v2) / 2);
      drawBridge(addFixture((a.y + b.y) / 2), {
        a,
        b,
        s,
        deck: roadColor(),
        water: look.water,
        snow: look.snow,
      });
    }
  }

  // 木・建物・城壁・橋・焚き火を置き直す
  function buildThings() {
    for (const g of fixtures) g.destroy();
    fixtures = [];
    fire = null;
    smokes = [];
    beacons = [];
    TREES.forEach((tree, index) => {
      drawTree(addFixture(toScreen(tree.u, tree.v).y), tree, index);
    });
    for (const { site, places, extra } of town) {
      if (era === HUNTING) addCampfire(site);
      if (era === CITY) addWalls(site);
      places.forEach((place, index) => {
        const { x, y } = toScreen(place.u, place.v);
        const s = buildingSize(place.v);
        const { seed, r } = place;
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
    }
    if (era >= CITY) addBridges();
  }

  // ----- 人 -----

  // 人の形（足もとを原点に、奥行き 1 の大きさで描く。置くときに奥行きで縮める）
  function drawPerson(g, cloth, skin) {
    const u = view.unit * WORLD.people.scale;
    const legs = mixColor(cloth, 0x000000, 0.45);
    g.ellipse(0, 0, u * 0.065, u * 0.02).fill({ color: 0x000000, alpha: 0.22 });
    g.rect(-u * 0.04, -u * 0.085, u * 0.03, u * 0.085).fill(legs);
    g.rect(u * 0.01, -u * 0.085, u * 0.03, u * 0.085).fill(legs);
    g.roundRect(-u * 0.052, -u * 0.2, u * 0.104, u * 0.125, u * 0.025).fill(
      cloth,
    );
    g.circle(0, -u * 0.235, u * 0.04).fill(skin);
  }

  // 人を作り直す（時代・人の数・画面の大きさが変わったとき）。
  // 人は都市のまわりを行き来する。狩りの時代は焚き火のそばにも集まり、
  // 道ができると道を行き来する人も出る（橋のある道は使わない）
  function makePeople(count) {
    for (const person of people) person.g.destroy();
    people = [];
    const sites = sitesInEra(era);
    const counts = shareAmong(sites, count);
    const roads = era >= CITY ? ROADS.filter((road) => !road.bridge) : [];
    const { clothes, skin } = WORLD.people;
    const { walkMs } = WORLD.motion;
    const colors = clothes[Math.min(era, clothes.length - 1)];
    let n = 0;
    sites.forEach((site, i) => {
      for (let k = 0; k < counts[i]; k++, n++) {
        const h = (j) => hash(n + 1, j);
        const person = {
          site,
          period: walkMs[0] + (walkMs[1] - walkMs[0]) * h(1),
          phase: h(2),
          angle: 2 * Math.PI * h(3),
          amp: 0.3 + 0.4 * h(4), // 行き来する角度の幅
          r: 1.2 + 0.25 * h(5), // 都市の中心からの距離（城壁の外）
          g: new PIXI.Graphics(),
        };
        if (era === HUNTING && k < Math.ceil(counts[i] * 0.4)) {
          person.r = 0.18 + 0.16 * h(5); // 焚き火のそば
          person.amp = 0.12 + 0.15 * h(4);
        } else if (era === HUNTING) {
          person.r = 0.95 + 0.5 * h(5);
          person.amp = 0.4 + 0.5 * h(4);
        } else if (roads.length > 0 && n % 3 === 2) {
          person.road = roads[n % roads.length];
          person.t0 = 0.12 + 0.2 * h(6);
          person.t1 = person.t0 + 0.25 + 0.3 * h(7);
        }
        const cloth = colors[Math.floor(h(8) * colors.length)];
        drawPerson(person.g, cloth, skin[Math.floor(h(9) * skin.length)]);
        things.addChild(person.g);
        people.push(person);
      }
    });
  }

  // 人を歩かせる: 行って戻る動きを、現実の時刻から計算する
  function movePeople(nowMs) {
    const { stepMs } = WORLD.motion;
    for (const person of people) {
      const phase = 2 * Math.PI * (nowMs / person.period + person.phase);
      const swing = Math.sin(phase);
      let u;
      let v;
      if (person.road) {
        const t = person.t0 + (person.t1 - person.t0) * (0.5 + 0.5 * swing);
        [u, v] = roadPoint(person.road, t);
      } else {
        const { site } = person;
        const angle = person.angle + person.amp * swing;
        u = site.u + person.r * site.rx * Math.cos(angle);
        v = site.v + person.r * site.ry * Math.sin(angle);
      }
      const { x, y } = toScreen(u, v);
      const k = depth(v);
      // 歩くたびに少し上下する（行き来の端で向きを変えるときは止まる。
      // 一歩のタイミングは人ごとにずらす）
      const moving = Math.abs(Math.cos(phase));
      const stride = (Math.PI * nowMs) / stepMs + person.phase * 10;
      const bob = Math.abs(Math.sin(stride)) * moving * view.unit * 0.03 * k;
      person.g.position.set(x, y - bob);
      person.g.scale.set(k);
      person.g.zIndex = y;
    }
  }

  // ----- 毎フレームの動き -----

  // 川のきらめき: 光の筋が川下（手前）へゆっくり流れていく。凍った川は光らない
  function drawShimmer(nowMs) {
    shimmer.clear();
    const strength = 1 - look.snow;
    if (strength < 0.05) return;
    const count = 16;
    for (let k = 0; k < count; k++) {
      const v = (k / count + nowMs / 60000) % 1;
      const river = riverAt(v);
      const side = 0.5 * Math.sin(k * 2.3);
      const { x, y } = toScreen(river.u + river.half * side, v);
      const length = view.unit * depth(v) * 0.5;
      const alpha = 0.4 * Math.sin(Math.PI * v) * strength;
      shimmer
        .moveTo(x - length / 2, y)
        .lineTo(x + length / 2, y)
        .stroke({ width: Math.max(1, depth(v) * 1.5), color: 0xffffff, alpha });
    }
  }

  function animate(nowMs) {
    drawShimmer(nowMs);
    if (fire) drawFlames(fire.g.clear(), fire, nowMs);
    for (const smoke of smokes) {
      drawSmoke(smoke.g.clear(), smoke, nowMs, smoke.seed);
    }
    for (const beacon of beacons) {
      beacon.g.alpha = beaconAlpha(nowMs, beacon.seed);
    }
    movePeople(nowMs);
  }

  // 毎フレーム: 季節が1段階進んだか、時代か建物の数が変わったら描き直し、
  // 人の数が変わったら人を作り直す。そのあと、動くものを動かす
  function update({ nowMs, worldYear, civ }) {
    if (!view) return;
    const step = Math.floor(yearProgress(worldYear) * WORLD.seasonSteps);
    const key = `${step} ${civ.current.era} ${civ.buildings}`;
    if (key !== drawnKey) {
      drawnKey = key;
      // 段階のまんなかの色で描く
      look = seasonLook((step + 0.5) / WORLD.seasonSteps);
      era = civ.current.era;
      town = townAt(era, civ.buildings);
      drawLand();
      buildThings();
    }
    const crowd = peopleCount(civ.population);
    if (`${era} ${crowd}` !== crowdKey) {
      crowdKey = `${era} ${crowd}`;
      makePeople(crowd);
    }
    animate(nowMs);
  }

  return { layout, update };
}
