// 大地の見た目: 地面・山・森・川・畑・道と、川のきらめきを描く。
// 地面・山・森・川は、地形（planet.js）から一度だけ描く。季節で変わる色（大地・木の葉・川）は、
// 灰色の濃淡で描いておき、季節の色を掛け合わせて（tint）変える（描き直さない）。
// 畑と道は、時代（era）や季節の色（look）が変わったときに描き直す。
// 位置は世界の座標（カメラで動かす前）。view は地図の座標を世界の座標に直す関数を持つ（world.js）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { riverAt, roadPoint, ROADS } from "./map.js";
import { inArea } from "./interventions.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const FARMING = 1; // 畑
const CITY = 2; // 道

// 明るさ k（0〜1）の灰色。季節の色を掛けると、その色を k の明るさにしたものになる
function grey(k) {
  const c = Math.round(255 * Math.min(1, Math.max(0, k)));
  return (c << 16) | (c << 8) | c;
}

// 描く範囲（世界の座標）
function extentRect() {
  const { width, height, extent } = REGION;
  return {
    x: extent.u[0] * width,
    y: extent.v[0] * height,
    width: (extent.u[1] - extent.u[0]) * width,
    height: (extent.v[1] - extent.v[0]) * height,
  };
}

// ----- 地面と川（一度だけ描く） -----

// Graphics g をぼかして、描く範囲の大きさの絵（テクスチャ）にし、絵を貼った部品（Sprite）を返す。
// 半透明の丸をたくさん重ねた地面は、毎フレーム塗ると重いので、一度だけ絵にしておく
// （ぼんやりした模様なので、粗い絵でよい。細かさとぼかしの強さは config の terrain）
function bake(renderer, g) {
  const frame = extentRect();
  g.filters = [
    new PIXI.BlurFilter({
      strength: WORLD.terrain.blur,
      quality: 4,
      resolution: WORLD.terrain.bake,
    }),
  ];
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(frame.x, frame.y, frame.width, frame.height),
    resolution: WORLD.terrain.bake,
  });
  g.destroy();
  const sprite = new PIXI.Sprite(texture);
  sprite.position.set(frame.x, frame.y);
  sprite.width = frame.width;
  sprite.height = frame.height;
  return sprite;
}

// 地面（季節の色を掛ける）と、乾いた草のまだら（雪が積もると隠す）と、山のふもとの岩肌
// （季節で変えない）を、絵にして返す: { ground, dry, rocks }。
// 地面は少し暗い灰色で塗り、その上に明るい所と暗い所のまだらを重ねる
export function makeGround(renderer, nature) {
  const ground = new PIXI.Graphics();
  const dry = new PIXI.Graphics();
  const rocks = new PIXI.Graphics();
  // ぼかすと端が薄くなるので、描く範囲より少し広く塗る
  const { x, y, width, height } = extentRect();
  const pad = WORLD.terrain.blur * 4;
  ground
    .rect(x - pad, y - pad, width + pad * 2, height + pad * 2)
    .fill(grey(0.88));
  for (const p of nature.patches) {
    const color = grey(0.88 + 0.12 * p.tone);
    ground.ellipse(p.x, p.y, p.r, p.r * 0.75).fill({ color, alpha: 0.7 });
    if (p.dry > 0.05) {
      dry
        .ellipse(p.x, p.y, p.r * 0.8, p.r * 0.6)
        .fill({ color: WORLD.dryGrass, alpha: 0.45 * p.dry });
    }
    if (p.rock > 0.05) {
      rocks
        .ellipse(p.x, p.y, p.r, p.r * 0.75)
        .fill({ color: WORLD.highland, alpha: Math.min(1, p.rock * 1.2) });
    }
  }
  return {
    ground: bake(renderer, ground),
    dry: bake(renderer, dry),
    rocks: bake(renderer, rocks),
  };
}

// 川の形（両岸の点を並べた多角形。世界の座標）。extra(v) の分だけ太らせる
function riverShape(extra) {
  const { width, height, extent } = REGION;
  const [top, bottom] = [extent.v[0] - 0.02, extent.v[1] + 0.02];
  const left = [];
  const right = [];
  for (let i = 0; i <= 160; i++) {
    const v = top + ((bottom - top) * i) / 160;
    const river = riverAt(v);
    const half = river.half + extra(v);
    left.push((river.u - half) * width, v * height);
    right.unshift((river.u + half) * width, v * height);
  }
  return [...left, ...right];
}

// 川: 岸の土（季節の色を混ぜた色を掛ける）と、水（季節の色を掛ける。まんなかは深く、少し暗い）
export function drawRiver(bank, water) {
  bank.poly(riverShape(() => 0.006)).fill(0xffffff);
  water.poly(riverShape(() => 0)).fill(0xffffff);
  water.poly(riverShape((v) => -riverAt(v).half * 0.55)).fill(grey(0.86));
}

// ----- 山と森（一度だけ描く） -----

// 山: 日の当たる左の面と、影の右の面。高い山の頂には雪（一年中残る）。
// 地面に落ちる影は under に描く
function drawPeak(g, under, p) {
  const { rock, peakSnow } = WORLD;
  const apex = [p.x + p.w * p.lean, p.y - p.h];
  const left = [p.x - p.w, p.y];
  const right = [p.x + p.w, p.y];
  const foot = [p.x + p.w * (0.2 + p.lean * 0.4), p.y]; // 光と影の境目のすそ
  under
    .ellipse(p.x + p.w * 0.35, p.y, p.w * 1.1, p.w * 0.28)
    .fill({ color: 0x000000, alpha: 0.16 });
  g.poly([...left, ...apex, ...foot]).fill(rock[0]);
  g.poly([...foot, ...apex, ...right]).fill(rock[1]);
  // 頂から q へ向かう線の上の、t（0 頂〜1 q）の点
  const along = (q, t) => [
    apex[0] + (q[0] - apex[0]) * t,
    apex[1] + (q[1] - apex[1]) * t,
  ];
  // 岩のすじ（頂から日の当たる面を下る2本）
  g.moveTo(...along(left, 0.2))
    .lineTo(...along([(left[0] + foot[0]) / 2, p.y], 0.85))
    .moveTo(...along(foot, 0.15))
    .lineTo(...along([(foot[0] * 2 + left[0]) / 3, p.y], 0.7))
    .stroke({ width: 1.5, color: rock[1], alpha: 0.55 });
  if (!p.snow) return;
  const k = 0.36; // 頂から雪のふちまで（すそまでを 1 とする）
  const mid = along([(left[0] + foot[0]) / 2, p.y], k * 0.75);
  g.poly([...apex, ...along(left, k), ...mid, ...along(foot, k * 1.15)]).fill(
    peakSnow[0],
  );
  g.poly([...apex, ...along(foot, k * 1.15), ...along(right, k * 0.8)]).fill(
    peakSnow[1],
  );
}

// 針葉樹: 三角の葉を3段重ねる（左は日が当たって明るく、右は暗い）。冬に積もる雪は snow に描く
function drawConifer(g, snow, tree) {
  const s = REGION.unit * tree.size;
  const { x, y } = tree;
  const lit = mixColor(WORLD.evergreen, 0xffffff, 0.1 + 0.1 * tree.tone);
  const dark = mixColor(WORLD.evergreen, 0x000000, 0.22);
  for (let k = 0; k < 3; k++) {
    const top = y - s * (1.55 - k * 0.36);
    const half = s * (0.2 + k * 0.09);
    const bottom = top + s * 0.56;
    g.poly([x, top, x - half, bottom, x, bottom]).fill(lit);
    g.poly([x, top, x, bottom, x + half, bottom]).fill(dark);
    const cap = top + s * 0.22;
    snow
      .poly([x, top, x - half * 0.42, cap, x + half * 0.42, cap])
      .fill(WORLD.palette.snow);
  }
}

// 広葉樹の葉（季節の色を掛ける）: 影の側・まんなか・日の当たる所の3つの丸。
// 花は blossom に、冬に積もる雪は frost に描く
function drawBroadleaf(canopy, blossom, frost, tree) {
  const s = REGION.unit * tree.size;
  const { x, y } = tree;
  const tone = 0.08 * tree.tone;
  canopy.circle(x + s * 0.13, y - s * 0.6, s * 0.34).fill(grey(0.64 + tone));
  canopy.circle(x - s * 0.04, y - s * 0.72, s * 0.36).fill(grey(0.86 + tone));
  canopy.circle(x - s * 0.15, y - s * 0.84, s * 0.17).fill(grey(1));
  frost
    .ellipse(x - s * 0.06, y - s * 0.84, s * 0.24, s * 0.15)
    .fill(WORLD.palette.snow);
  for (let k = 0; k < 4; k++) {
    const a = tree.tone * 6 + k * 1.7;
    blossom
      .circle(
        x - s * 0.04 + Math.cos(a) * s * 0.22,
        y - s * 0.72 + Math.sin(a) * s * 0.2,
        s * 0.08,
      )
      .fill(WORLD.blossom);
  }
}

// 木と山を描き直す（大地の見た目 look が変わったときだけ）。layers は描く所:
// under（木と山の影・木の幹）、evergreen（針葉樹と山。季節で変えない）、
// snow（針葉樹に積もる雪。冬だけ見せる）、canopy（広葉樹の葉。季節の色を掛ける）、
// blossom（花。春だけ見せる）、frost（広葉樹に積もる雪。冬だけ見せる）。nature は planet.js の natureOf。
// 人が住む所が広がって切り開かれた所の木（tree.cleared が look 以下）は描かない
export function drawNature(layers, nature, look) {
  const { under, evergreen, snow, canopy, blossom, frost } = layers;
  for (const g of Object.values(layers)) g.clear();
  const trees = nature.trees.filter((tree) => tree.cleared > look);
  for (const tree of trees) {
    const s = REGION.unit * tree.size;
    under
      .ellipse(tree.x + s * 0.16, tree.y - s * 0.02, s * 0.4, s * 0.14)
      .fill({ color: 0x000000, alpha: 0.22 });
    under
      .rect(tree.x - s * 0.05, tree.y - s * 0.42, s * 0.1, s * 0.42)
      .fill(WORLD.trunk);
  }
  // 針葉樹と山は、上（奥）から順に混ぜて描く
  const tall = [
    ...nature.peaks.map((peak) => ({ y: peak.y, peak })),
    ...trees
      .filter((tree) => tree.conifer)
      .map((tree) => ({ y: tree.y, tree })),
  ].sort((a, b) => a.y - b.y);
  for (const item of tall) {
    if (item.peak) drawPeak(evergreen, under, item.peak);
    else drawConifer(evergreen, snow, item.tree);
  }
  for (const tree of trees) {
    if (!tree.conifer) drawBroadleaf(canopy, blossom, frost, tree);
  }
}

// ----- 畑と道（変わったときに描き直す） -----

// 畑: 季節の色で塗り、川から外へ向かううねを並べる。
// 雨で潤っている畑（wet の雨の範囲に入る畑）は、濃く、緑がかった色にする。
// 実りが増えている畑（rich の洪水の範囲に入る畑）は、うねを多く、作物を黄金色寄りにする
function drawField({ g, view, look, wet, rich }, field) {
  const n = field.points.length;
  const u = field.points.reduce((sum, p) => sum + p[0], 0) / n;
  const v = field.points.reduce((sum, p) => sum + p[1], 0) / n;
  const moist = wet.some((act) => inArea(act, u, v));
  const fertile = rich.some((act) => inArea(act, u, v));
  const bare = 1 - look.snow * 0.7; // 雪が積もるほど、色の違いを弱める
  const tint = (color) =>
    moist ? mixColor(color, WORLD.wetField, 0.35 * bare) : color;
  const fill = tint(look.field);
  const corners = field.points.map(([pu, pv]) => view.toWorld(pu, pv));
  g.poly(corners.flatMap((p) => [p.x, p.y]))
    .fill(fill)
    .stroke({ width: 1, color: mixColor(fill, 0x000000, 0.25) });
  // 角は [川側の上, 川側のまんなか, 川側の下, 外側の下, 外側のまんなか, 外側の上]
  const [in0, , in1, out1, , out0] = corners;
  const lerp = (p, q, t) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t];
  const rows = fertile ? 8 : 5;
  for (let k = 1; k < rows; k++) {
    const t = k / rows;
    g.moveTo(...lerp(in0, in1, t)).lineTo(...lerp(out0, out1, t));
  }
  const crop = tint(look.crop);
  g.stroke({
    width: Math.max(1, view.unit * 0.06),
    color: fertile ? mixColor(crop, WORLD.richCrop, 0.45 * bare) : crop,
  });
}

// 道の色（時代で変わり、冬は雪で白っぽくなる）。橋の上の道にも使う
export function roadColor(look, era) {
  const { road } = WORLD.palette;
  const color = road[Math.min(era - CITY, road.length - 1)];
  return mixColor(color, look.ground, look.snow * 0.55);
}

// 道の一部（道の上の位置 from〜to）
function drawRoad({ g, view, look, era }, road, from, to) {
  const a = view.toWorld(...roadPoint(road, from));
  const b = view.toWorld(...roadPoint(road, to));
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) return;
  const half = view.unit * WORLD.roadWidth;
  const nx = (-(b.y - a.y) / length) * half;
  const ny = ((b.x - a.x) / length) * half;
  g.poly([
    a.x + nx,
    a.y + ny,
    b.x + nx,
    b.y + ny,
    b.x - nx,
    b.y - ny,
    a.x - nx,
    a.y - ny,
  ]).fill(roadColor(look, era));
}

// 畑と道をすべて描き直す。town は都市ごとの建物の区画と畑（map.js の townAt）、
// wet は畑を潤している雨、rich は畑の実りを増やしている洪水（interventions.js の actsWithin）
export function drawFarmsAndRoads(g, view, look, era, town, wet, rich) {
  const scene = { g, view, look, era, wet, rich };
  g.clear();
  if (era >= FARMING) {
    for (const part of town) {
      for (const field of part.fields) drawField(scene, field);
    }
  }
  if (era >= CITY) {
    // 川の上は道を描かず、橋を架ける（橋は world.js が置く）
    for (const road of ROADS) {
      if (!road.bridge) {
        drawRoad(scene, road, 0, 1);
        continue;
      }
      drawRoad(scene, road, 0, road.bridge.from);
      drawRoad(scene, road, road.bridge.to, 1);
    }
  }
}

// 川のきらめき（毎フレーム描き直す）: 光の筋が川下（下）へゆっくり流れていく。
// 位置は現実の時刻 nowMs から計算する。凍った川は光らない
export function drawShimmer(g, view, look, nowMs) {
  g.clear();
  const strength = 1 - look.snow;
  if (strength < 0.05) return;
  const [top, bottom] = REGION.extent.v;
  const count = 40;
  const length = view.unit * 0.5;
  for (let k = 0; k < count; k++) {
    const t = (k / count + nowMs / 150000) % 1;
    const v = top + (bottom - top) * t;
    const river = riverAt(v);
    const side = 0.5 * Math.sin(k * 2.3);
    const { x, y } = view.toWorld(river.u + river.half * side, v);
    const alpha = 0.4 * Math.sin(Math.PI * t) * strength;
    g.moveTo(x - length / 2, y)
      .lineTo(x + length / 2, y)
      .stroke({ width: 1.5, color: 0xffffff, alpha });
  }
}
