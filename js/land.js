// 大地の見た目: 地平線の向こうの山・大地・川・畑・道と、川のきらめきを描く。
// 色は季節の色（look）で変わり、畑と道は時代（era）が進むと現れる。
// view は画面の中の大地の位置と大きさ（world.js が作る）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { riverAt, roadPoint, ROADS, PATCHES } from "./map.js";
import { inArea } from "./interventions.js";

const WORLD = CONFIG.world;
const HAZE = CONFIG.color.skyBottom; // 遠くをかすませる色（地平線の空の色）

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const FARMING = 1; // 畑
const CITY = 2; // 道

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

// 地平線の向こうの山（遠くは青く、近くは季節の色を少しかすませる）
function drawHills({ g, view, look }) {
  const { width, height, horizon } = view;
  const near = mixColor(look.ground, HAZE, 0.55);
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
    g.poly(points).fill(color);
  }
}

// 奥行き v での大地の色（手前ほど少し暗い）
function groundAt(look, v) {
  return mixColor(look.ground, 0x000000, 0.3 * v);
}

// 大地: 帯を重ねて、色を少しずつ変える。その上に、明るい所と暗い所のまだらを置く
function drawGround({ g, view, look }) {
  const { width, horizon, ground } = view;
  const count = 40;
  const edges = bandEdges(horizon, ground, count);
  for (let i = 0; i < count; i++) {
    const color = groundAt(look, (i + 0.5) / count);
    g.rect(0, edges[i], width, edges[i + 1] - edges[i]).fill(color);
  }
  for (const patch of PATCHES) {
    const { x, y } = view.toScreen(patch.u, patch.v);
    const rx = patch.size * width * view.depth(patch.v);
    const toward = patch.tone > 0 ? 0xffffff : 0x000000;
    const color = mixColor(groundAt(look, patch.v), toward, 0.045);
    g.ellipse(x, y, rx, rx * 0.2).fill(color);
  }
}

// 川の形（両岸の点を並べた多角形）。extra(v) の分だけ太らせる
function riverShape(view, extra) {
  const left = [];
  const right = [];
  for (let i = 0; i <= 60; i++) {
    const v = i / 60;
    const river = riverAt(v);
    const half = river.half + extra(v);
    const l = view.toScreen(river.u - half, v);
    const r = view.toScreen(river.u + half, v);
    left.push(l.x, l.y);
    right.unshift(r.x, r.y);
  }
  return [...left, ...right];
}

// 川: 岸の土を少し広めに塗り、その上に水を塗る（冬は岸にも雪が積もる）
function drawRiver({ g, view, look }) {
  const bank = mixColor(WORLD.bank, look.ground, 0.25 + 0.6 * look.snow);
  g.poly(riverShape(view, (v) => 0.003 + 0.01 * v)).fill(bank);
  g.poly(riverShape(view, () => 0)).fill(look.water);
}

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
  const corners = field.points.map(([pu, pv]) => view.toScreen(pu, pv));
  g.poly(corners.flatMap((p) => [p.x, p.y]))
    .fill(fill)
    .stroke({ width: 1, color: mixColor(fill, 0x000000, 0.25) });
  // 角は [川側の奥, 川側のまんなか, 川側の手前, 外側の手前, 外側のまんなか, 外側の奥]
  const [in0, , in1, out1, , out0] = corners;
  const lerp = (p, q, t) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t];
  const rows = fertile ? 8 : 5;
  for (let k = 1; k < rows; k++) {
    const t = k / rows;
    g.moveTo(...lerp(in0, in1, t)).lineTo(...lerp(out0, out1, t));
  }
  const crop = tint(look.crop);
  g.stroke({
    width: Math.max(1, view.size(field.points[0][1]) * 0.06),
    color: fertile ? mixColor(crop, WORLD.richCrop, 0.45 * bare) : crop,
  });
}

// 道の色（時代で変わり、冬は雪で白っぽくなる）。橋の上の道にも使う
export function roadColor(look, era) {
  const { road } = WORLD.palette;
  const color = road[Math.min(era - CITY, road.length - 1)];
  return mixColor(color, look.ground, look.snow * 0.55);
}

// 道の一部（道の上の位置 from〜to）。手前ほど太い
function drawRoad({ g, view, look, era }, road, from, to) {
  const [u1, v1] = roadPoint(road, from);
  const [u2, v2] = roadPoint(road, to);
  const a = view.toScreen(u1, v1);
  const b = view.toScreen(u2, v2);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) return;
  const nx = -(b.y - a.y) / length;
  const ny = (b.x - a.x) / length;
  const ha = view.size(v1) * WORLD.roadWidth;
  const hb = view.size(v2) * WORLD.roadWidth;
  g.poly([
    a.x + nx * ha,
    a.y + ny * ha,
    b.x + nx * hb,
    b.y + ny * hb,
    b.x - nx * hb,
    b.y - ny * hb,
    a.x - nx * ha,
    a.y - ny * ha,
  ]).fill(roadColor(look, era));
}

// 地面をすべて描き直す。town は都市ごとの建物の区画と畑（map.js の townAt）、
// wet は畑を潤している雨、rich は畑の実りを増やしている洪水（interventions.js の actsWithin）
export function drawLand(g, view, look, era, town, wet, rich) {
  const scene = { g, view, look, era, wet, rich };
  g.clear();
  drawHills(scene);
  drawGround(scene);
  drawRiver(scene);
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

// 川のきらめき（毎フレーム描き直す）: 光の筋が川下（手前）へゆっくり流れていく。
// 位置は現実の時刻 nowMs から計算する。凍った川は光らない
export function drawShimmer(g, view, look, nowMs) {
  g.clear();
  const strength = 1 - look.snow;
  if (strength < 0.05) return;
  const count = 16;
  for (let k = 0; k < count; k++) {
    const v = (k / count + nowMs / 60000) % 1;
    const river = riverAt(v);
    const side = 0.5 * Math.sin(k * 2.3);
    const { x, y } = view.toScreen(river.u + river.half * side, v);
    const length = view.unit * view.depth(v) * 0.5;
    const alpha = 0.4 * Math.sin(Math.PI * v) * strength;
    g.moveTo(x - length / 2, y)
      .lineTo(x + length / 2, y)
      .stroke({
        width: Math.max(1, view.depth(v) * 1.5),
        color: 0xffffff,
        alpha,
      });
  }
}
