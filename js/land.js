// 大地の見た目: はじまりの土地の地面・山・森と、川・畑・道と、川のきらめきを描く
// （大陸の海と、遠くから見るときの地面・森・山は continent.js）。
// 地面・山・森・川は、地形（planet.js）から一度だけ描く。季節で変わる色（大地・木の葉・川）は、
// 灰色の濃淡で描いておき、季節の色を掛け合わせて（tint）変える（描き直さない）。
// 畑と道は、時代（era）や季節の色（look）が変わったときに描き直す。
// 位置は世界の座標（カメラで動かす前）。view は地図の座標を世界の座標に直す関数を持つ（world.js）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { RIVERS, riverAt, roadPoint } from "./map.js";
import { inArea } from "./interventions.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const CONTINENT = WORLD.continent;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const FARMING = 1; // 畑
const CITY = 2; // 道

// 明るさ k（0〜1）の灰色。季節の色を掛けると、その色を k の明るさにしたものになる
export function grey(k) {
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

// Graphics g をぼかして、範囲 frame（世界の座標。省くと描く範囲）の大きさの絵（テクスチャ）にし、
// 絵を貼った部品（Sprite）を返す。半透明の丸をたくさん重ねた地面は、毎フレーム塗ると重いので、
// 一度だけ絵にしておく（ぼんやりした模様なので、粗い絵でよい）。
// resolution は絵の細かさ、blur はぼかす強さ（省くと config の terrain の bake と blur）
export function bake(
  renderer,
  g,
  frame = extentRect(),
  resolution = WORLD.terrain.bake,
  blur = WORLD.terrain.blur,
) {
  g.filters = [new PIXI.BlurFilter({ strength: blur, quality: 4, resolution })];
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(frame.x, frame.y, frame.width, frame.height),
    resolution,
  });
  g.destroy();
  const sprite = new PIXI.Sprite(texture);
  sprite.position.set(frame.x, frame.y);
  sprite.width = frame.width;
  sprite.height = frame.height;
  return sprite;
}

// はじまりの土地の、地面のまだら（季節の色を掛ける）と、乾いた草のまだら（雪が積もると隠す）と、
// 山のふもとの岩肌（季節で変えない）を、絵にして返す: { ground, dry, rocks }。
// 地面の下塗り（少し暗い灰色）は大陸の地面（continent.js）にまかせ、ここでは明るい所と暗い所の
// まだらだけを描く。描く範囲の端で切れるまだらは描かない（大陸の地面のまだらと、境目なくつなぐ）
export function makeGround(renderer, nature) {
  const ground = new PIXI.Graphics();
  const dry = new PIXI.Graphics();
  const rocks = new PIXI.Graphics();
  const { x, y, width, height } = extentRect();
  const pad = WORLD.terrain.blur * 2;
  const inside = (p) =>
    p.x - p.r - pad > x &&
    p.x + p.r + pad < x + width &&
    p.y - p.r - pad > y &&
    p.y + p.r + pad < y + height;
  for (const p of nature.patches.filter(inside)) {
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

// 川 river が流れている上下の範囲 [源, 海に注ぐ所]（大陸を描く範囲の中）
function riverSpan(river) {
  const [top, bottom] = CONTINENT.extent.v;
  return [Math.max(top, river.source), Math.min(bottom, river.mouth)];
}

// 川 river の形（両岸の点を並べた多角形。世界の座標）。extra(at) の分だけ太らせる
// （at は riverAt の戻り値）
function riverShape(river, extra) {
  const { width, height } = REGION;
  const [top, bottom] = riverSpan(river);
  const steps = Math.ceil((bottom - top) * 90);
  const left = [];
  const right = [];
  for (let i = 0; i <= steps; i++) {
    const v = top + ((bottom - top) * i) / steps;
    const at = riverAt(v, river);
    const half = at.half + extra(at);
    left.push((at.u - half) * width, v * height);
    right.unshift((at.u + half) * width, v * height);
  }
  return [...left, ...right];
}

// すべての川: 岸の土（季節の色を混ぜた色を掛ける）と、水（季節の色を掛ける。まんなかは深く、少し暗い）
export function drawRiver(bank, water) {
  for (const river of RIVERS) {
    bank.poly(riverShape(river, () => 0.006)).fill(0xffffff);
    water.poly(riverShape(river, () => 0)).fill(0xffffff);
    water.poly(riverShape(river, (at) => -at.half * 0.55)).fill(grey(0.86));
  }
}

// ----- 山と森（一度だけ描く） -----

// 山: 日の当たる左の面と、影の右の面。高い山の頂には雪（一年中残る）。
// 地面に落ちる影は under に描く
export function drawPeak(g, under, p) {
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
// rough が true なら、丸を角の少ない多角形で描く（たくさんの木を軽く描く）
function drawBroadleaf(canopy, blossom, frost, tree, rough) {
  const s = REGION.unit * tree.size;
  const { x, y } = tree;
  const tone = 0.08 * tree.tone;
  const round = (g, cx, cy, rx, ry, sides) =>
    rough
      ? g.poly(ringPoints(cx, cy, rx, ry, sides))
      : g.ellipse(cx, cy, rx, ry);
  const crown = (cx, cy, r) => round(canopy, cx, cy, r, r, 10);
  crown(x + s * 0.13, y - s * 0.6, s * 0.34).fill(grey(0.64 + tone));
  crown(x - s * 0.04, y - s * 0.72, s * 0.36).fill(grey(0.86 + tone));
  crown(x - s * 0.15, y - s * 0.84, s * 0.17).fill(grey(1));
  round(frost, x - s * 0.06, y - s * 0.84, s * 0.24, s * 0.15, 8).fill(
    WORLD.palette.snow,
  );
  for (let k = 0; k < 4; k++) {
    const a = tree.tone * 6 + k * 1.7;
    const bx = x - s * 0.04 + Math.cos(a) * s * 0.22;
    const by = y - s * 0.72 + Math.sin(a) * s * 0.2;
    round(blossom, bx, by, s * 0.08, s * 0.08, 5).fill(WORLD.blossom);
  }
}

// 中心 (cx, cy)・半径 rx, ry の楕円に沿った、sides 個の角の点（[x, y, x, y, …]）
function ringPoints(cx, cy, rx, ry, sides) {
  const points = [];
  for (let k = 0; k < sides; k++) {
    const a = (2 * Math.PI * k) / sides;
    points.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return points;
}

// 木と山を描き直す（大地の見た目 look が変わったときだけ）。layers は描く所:
// under（木と山の影・木の幹）、evergreen（針葉樹と山。季節で変えない）、
// snow（針葉樹に積もる雪。冬だけ見せる）、canopy（広葉樹の葉。季節の色を掛ける）、
// blossom（花。春だけ見せる）、frost（広葉樹に積もる雪。冬だけ見せる）。nature は planet.js の natureOf。
// 人が住む所が広がって切り開かれた所の木（tree.cleared が look 以下）は描かない
// rough が true なら、丸を角の少ない多角形で描く（大陸の区画の、たくさんの木を軽く描く）
export function drawNature(layers, nature, look, rough = false) {
  const { under, evergreen, snow, canopy, blossom, frost } = layers;
  for (const g of Object.values(layers)) g.clear();
  const trees = nature.trees.filter((tree) => tree.cleared > look);
  for (const tree of trees) {
    const s = REGION.unit * tree.size;
    const [sx, sy, rx, ry] = [
      tree.x + s * 0.16,
      tree.y - s * 0.02,
      s * 0.4,
      s * 0.14,
    ];
    if (rough) under.poly(ringPoints(sx, sy, rx, ry, 8));
    else under.ellipse(sx, sy, rx, ry);
    under.fill({ color: 0x000000, alpha: 0.22 });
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
    if (!tree.conifer) drawBroadleaf(canopy, blossom, frost, tree, rough);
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

// 道の上の位置 from〜to を、地図の上で長さ step より短い区間に分けて draw(区間の始まり, 終わり) を呼ぶ
// （アイソメの大地では、区間の端ごとに地面の高さに置くので、長い道も地面に沿う）
function eachPiece(road, from, to, draw, step = 0.012) {
  const [u1, v1] = roadPoint(road, from);
  const [u2, v2] = roadPoint(road, to);
  const n = Math.max(1, Math.ceil(Math.hypot(u2 - u1, v2 - v1) / step));
  for (let k = 0; k < n; k++) {
    draw(from + ((to - from) * k) / n, from + ((to - from) * (k + 1)) / n);
  }
}

// 道の一部（道の上の位置 from〜to）
function drawRoad(scene, road, from, to) {
  eachPiece(road, from, to, (a, b) => drawRoadPiece(scene, road, a, b));
}

function drawRoadPiece({ g, view, look, era }, road, from, to) {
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

// 線路の一部（道の上の位置 from〜to）: 道のまんなかに、枕木と2本のレールを重ねる
function drawRails(scene, road, from, to) {
  eachPiece(road, from, to, (a, b) => drawRailsPiece(scene, road, a, b));
}

function drawRailsPiece({ g, view }, road, from, to) {
  const a = view.toWorld(...roadPoint(road, from));
  const b = view.toWorld(...roadPoint(road, to));
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) return;
  const half = view.unit * WORLD.roadWidth;
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const nx = -uy;
  const ny = ux;
  const { rail, tie } = WORLD.palette;
  const step = half * 0.9;
  for (let d = step / 2; d < length; d += step) {
    const cx = a.x + ux * d;
    const cy = a.y + uy * d;
    g.moveTo(cx - nx * half * 0.75, cy - ny * half * 0.75).lineTo(
      cx + nx * half * 0.75,
      cy + ny * half * 0.75,
    );
  }
  g.stroke({ width: Math.max(1, half * 0.28), color: tie });
  for (const side of [-0.42, 0.42]) {
    g.moveTo(a.x + nx * half * side, a.y + ny * half * side).lineTo(
      b.x + nx * half * side,
      b.y + ny * half * side,
    );
  }
  g.stroke({ width: Math.max(1, half * 0.14), color: rail });
}

// 畑と道をすべて描き直す。town は都市ごとの建物の区画と畑（map.js の townsAt）、
// wet は畑を潤している雨、rich は畑の実りを増やしている洪水（interventions.js の actsWithin）、
// roads は今ある道（map.js の roadsAt）、rail は道に線路を重ねるか（鉄道を発明したか）
export function drawFarmsAndRoads(
  g,
  view,
  look,
  era,
  town,
  wet,
  rich,
  roads,
  rail = false,
) {
  const scene = { g, view, look, era, wet, rich };
  g.clear();
  if (era >= FARMING) {
    for (const part of town) {
      for (const field of part.fields) drawField(scene, field);
    }
  }
  if (era >= CITY) {
    // 川の上は道を描かず、橋を架ける（橋は world.js が置く）
    for (const road of roads) {
      let from = 0;
      for (const bridge of road.bridges) {
        drawRoad(scene, road, from, bridge.from);
        from = bridge.to;
      }
      drawRoad(scene, road, from, 1);
    }
  }
  if (rail) {
    for (const road of roads) {
      let from = 0;
      for (const bridge of road.bridges) {
        drawRails(scene, road, from, bridge.from);
        from = bridge.to;
      }
      drawRails(scene, road, from, 1);
    }
  }
}

// 川のきらめき（毎フレーム描き直す）: 光の筋が川下（下）へゆっくり流れていく。
// 位置は現実の時刻 nowMs から計算する。凍った川は光らない。
// rect（世界の座標）の外の筋は描かない
export function drawShimmer(g, view, look, nowMs, rect) {
  g.clear();
  const strength = 1 - look.snow;
  if (strength < 0.05) return;
  const length = view.unit * 0.5;
  const outside = (x, y) =>
    x < rect.x ||
    x > rect.x + rect.width ||
    y < rect.y ||
    y > rect.y + rect.height;
  for (const river of RIVERS) {
    const [top, bottom] = riverSpan(river);
    // 筋の数と流れる速さは、川の長さによらず同じ密度・同じ速さにする
    const count = Math.round(22 * (bottom - top));
    const periodMs = (150000 * (bottom - top)) / 1.8;
    for (let k = 0; k < count; k++) {
      const t = (k / count + nowMs / periodMs) % 1;
      const v = top + (bottom - top) * t;
      const at = riverAt(v, river);
      const side = 0.5 * Math.sin(k * 2.3);
      const { x, y } = view.toWorld(at.u + at.half * side, v);
      if (outside(x, y)) continue;
      const alpha = 0.4 * Math.sin(Math.PI * t) * strength;
      g.moveTo(x - length / 2, y)
        .lineTo(x + length / 2, y)
        .stroke({ width: 1.5, color: 0xffffff, alpha });
    }
  }
}
