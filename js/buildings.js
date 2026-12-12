// 建物の形: 時代ごとの建物（小屋・家・大きな建物・工場・れんがの家・ビル）と、
// 城壁・橋・焚き火を描く。炎・煙・ビルの上の灯は、現実の時刻から毎フレーム描く。
// 位置 (x, y) は足もと（画面の座標）、s は大きさの基準（奥ほど小さい）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";

const P = CONFIG.world.palette;
const MOTION = CONFIG.world.motion;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const HUNTING = 0;
const FARMING = 1;
const CITY = 2;
const INDUSTRY = 3;

// 奥へ向かう向き（右上）。横の面と屋根は、奥行きの長さだけこの向きにのばす
export const SIDE_X = 0.75;
export const SIDE_Y = -0.42;

const darker = (color, t) => mixColor(color, 0x000000, t);
const lighter = (color, t) => mixColor(color, 0xffffff, t);

// 決まった数から作る 0〜1 の数（窓の明かりの並びなどに使う）
export function hash(...values) {
  const sum = values.reduce(
    (total, n, i) => total + n * (12.9898 + i * 78.233),
    0,
  );
  const x = Math.sin(sum) * 43758.5453;
  return x - Math.floor(x);
}

// 雪をかぶせる（雪の量 snow が多いほど白い）
export function snowOn(g, points, snow) {
  if (snow > 0.05) g.poly(points).fill({ color: P.snow, alpha: snow });
}

// 箱（正面・横・上の3つの面）。x0 は正面の左端、y は足もと、d は奥行き
export function box(g, { x0, y, w, d, h, front, side, top, snow }) {
  const sx = d * SIDE_X;
  const sy = d * SIDE_Y;
  g.rect(x0, y - h, w, h).fill(front);
  g.poly([
    x0 + w,
    y,
    x0 + w + sx,
    y + sy,
    x0 + w + sx,
    y + sy - h,
    x0 + w,
    y - h,
  ]).fill(side);
  const roof = [
    x0,
    y - h,
    x0 + w,
    y - h,
    x0 + w + sx,
    y - h + sy,
    x0 + sx,
    y - h + sy,
  ];
  g.poly(roof).fill(top);
  snowOn(g, roof, snow);
}

// 窓を格子に並べる。lit（0〜1）の割合で明かりがつく。face が "side" なら横の面に並べる
function windows(g, b, { x0, y, w, d, h, rows, cols, face, lit, floor }) {
  const { s, seed } = b;
  const sx = d * SIDE_X;
  const sy = d * SIDE_Y;
  const size = Math.max(1, s * 0.07);
  for (let row = 0; row < rows; row++) {
    const wy = y - h + floor * (row + 0.35);
    for (let col = 0; col < cols; col++) {
      const f = (col + 0.5) / cols;
      const on = hash(seed * 997, row, col, face === "side" ? 1 : 0) < lit;
      const color = on ? P.light : P.window;
      if (face === "side") {
        g.rect(
          x0 + w + sx * f - size / 2,
          wy + sy * f,
          size,
          floor * 0.42,
        ).fill(on ? color : darker(color, 0.25));
      } else {
        g.rect(x0 + w * f - size / 2, wy, size, floor * 0.42).fill(color);
      }
    }
  }
}

// 狩りの時代: 皮を張った円すいの小屋か、わらぶきの丸い小屋
function hut(g, { x, y, s, seed, snow }) {
  if (seed < 0.55) {
    const half = s * 0.36;
    const top = y - s * 0.9;
    g.poly([x - half, y, x, top, x, y]).fill(P.hide);
    g.poly([x, y, x, top, x + half, y]).fill(darker(P.hide, 0.2));
    g.moveTo(x - s * 0.13, top - s * 0.13)
      .lineTo(x + s * 0.05, top + s * 0.07)
      .moveTo(x + s * 0.13, top - s * 0.13)
      .lineTo(x - s * 0.05, top + s * 0.07)
      .stroke({ width: Math.max(1, s * 0.05), color: P.pole });
    g.poly([x - s * 0.1, y, x, y - s * 0.32, x + s * 0.1, y]).fill(P.door);
    snowOn(
      g,
      [x - s * 0.11, top + s * 0.28, x, top, x + s * 0.11, top + s * 0.28],
      snow,
    );
    return;
  }
  const dome = (rx, ry, from = 0, to = Math.PI) => {
    const points = [];
    for (let i = 0; i <= 16; i++) {
      const a = from + ((to - from) * i) / 16;
      points.push(x - rx * Math.cos(a), y - ry * Math.sin(a));
    }
    return points;
  };
  g.poly(dome(s * 0.42, s * 0.5)).fill(P.thatch);
  g.poly(dome(s * 0.42, s * 0.5, Math.PI / 2, Math.PI)).fill(
    darker(P.thatch, 0.15),
  );
  for (const k of [0.35, 0.68]) {
    const half = s * 0.42 * Math.sqrt(1 - k * k);
    g.moveTo(x - half, y - s * 0.5 * k)
      .lineTo(x + half, y - s * 0.5 * k)
      .stroke({ width: Math.max(1, s * 0.03), color: darker(P.thatch, 0.3) });
  }
  g.poly(dome(s * 0.11, s * 0.22)).fill(P.door);
  snowOn(g, dome(s * 0.3, s * 0.5, Math.PI * 0.22, Math.PI * 0.78), snow);
}

// 切妻の家: 正面に三角の壁があり、右奥へ屋根と横の壁がのびる
function gableHouse(g, b, { w, d, h, roofH, wall, roof }) {
  const { x, y, s, snow } = b;
  const sx = d * SIDE_X;
  const sy = d * SIDE_Y;
  const x0 = x - (w + sx) / 2;
  const ax = x0 + w / 2;
  const ay = y - h - roofH;
  const leftRoof = [x0, y - h, ax, ay, ax + sx, ay + sy, x0 + sx, y - h + sy];
  const rightRoof = [
    ax,
    ay,
    ax + sx,
    ay + sy,
    x0 + w + sx,
    y - h + sy,
    x0 + w,
    y - h,
  ];
  g.poly(leftRoof).fill(lighter(roof, 0.12));
  snowOn(g, leftRoof, snow);
  g.poly([
    x0 + w,
    y,
    x0 + w + sx,
    y + sy,
    x0 + w + sx,
    y + sy - h,
    x0 + w,
    y - h,
  ]).fill(darker(wall, 0.22));
  g.poly(rightRoof).fill(roof);
  snowOn(g, rightRoof, snow);
  g.poly([x0, y, x0 + w, y, x0 + w, y - h, ax, ay, x0, y - h]).fill(wall);
  g.moveTo(x0 - w * 0.05, y - h + roofH * 0.1)
    .lineTo(ax, ay)
    .lineTo(x0 + w + w * 0.05, y - h + roofH * 0.1)
    .stroke({ width: Math.max(1, s * 0.06), color: darker(roof, 0.2) });
  g.rect(
    ax - s * 0.07,
    y - Math.min(h, s * 0.24),
    s * 0.14,
    Math.min(h, s * 0.24),
  ).fill(P.door);
  const wx = x0 + w + sx * 0.5;
  g.rect(wx - s * 0.05, y + sy * 0.5 - h * 0.7, s * 0.1, s * 0.1).fill(P.light);
}

// 都市の見た目のまんなかの大きな建物: 段の上に柱が並び、三角の屋根がのる
function hall(g, { x, y, s, snow }) {
  const sx = s * 0.6;
  const sy = s * -0.34;
  const side = [x + s * 0.7, y - s * 0.2, x + s * 0.7 + sx, y - s * 0.2 + sy];
  g.poly([
    ...side,
    x + s * 0.7 + sx,
    y - s * 0.86 + sy,
    x + s * 0.7,
    y - s * 0.86,
  ]).fill(darker(P.stone, 0.3));
  const roofSide = [
    x,
    y - s * 1.18,
    x + sx,
    y - s * 1.18 + sy,
    x + s * 0.76 + sx,
    y - s * 0.86 + sy,
    x + s * 0.76,
    y - s * 0.86,
  ];
  g.poly(roofSide).fill(darker(P.tile, 0.12));
  snowOn(g, roofSide, snow);
  g.rect(x - s * 0.8, y - s * 0.1, s * 1.6, s * 0.1).fill(
    darker(P.stone, 0.25),
  );
  g.rect(x - s * 0.7, y - s * 0.2, s * 1.4, s * 0.1).fill(
    darker(P.stone, 0.12),
  );
  g.rect(x - s * 0.62, y - s * 0.74, s * 1.24, s * 0.54).fill(
    darker(P.stone, 0.5),
  );
  for (let i = 0; i < 6; i++) {
    const cx = x - s * 0.56 + (i * s * 1.12) / 5;
    g.rect(cx - s * 0.055, y - s * 0.74, s * 0.11, s * 0.54).fill(P.stone);
  }
  g.rect(x - s * 0.7, y - s * 0.86, s * 1.4, s * 0.12).fill(
    lighter(P.stone, 0.1),
  );
  const roof = [
    x - s * 0.76,
    y - s * 0.86,
    x + s * 0.76,
    y - s * 0.86,
    x,
    y - s * 1.18,
  ];
  g.poly(roof).fill(P.tile);
  snowOn(g, roof, snow);
}

// 工場: のこぎり屋根の長い建物と、奥の煙突。戻り値は煙の出る所
function factory(g, b) {
  const { x, y, s, snow } = b;
  const w = s * 1.0;
  const d = s * 0.55;
  const h = s * 0.36;
  const sx = d * SIDE_X;
  const sy = d * SIDE_Y;
  const x0 = x - (w + sx) / 2;
  box(g, {
    x0,
    y,
    w,
    d,
    h,
    front: P.brick,
    side: darker(P.brick, 0.25),
    top: P.roof,
    snow,
  });
  const cx = x0 + w * 0.2 + sx * 0.7;
  const cy = y - h + sy * 0.7;
  const cw = s * 0.13;
  const ch = s * 0.95;
  g.rect(cx - cw / 2, cy - ch, cw, ch).fill(darker(P.brick, 0.1));
  g.rect(cx - cw / 2, cy - ch + s * 0.08, cw, s * 0.05).fill(
    lighter(P.brick, 0.3),
  );
  g.rect(cx - cw * 0.65, cy - ch - s * 0.03, cw * 1.3, s * 0.05).fill(P.roof);
  const teeth = 3;
  const th = s * 0.2;
  for (let i = 0; i < teeth; i++) {
    const xa = x0 + (i * w) / teeth;
    const xb = xa + w / teeth;
    const tooth = [xa, y - h, xb, y - h - th, xb, y - h];
    g.poly(tooth).fill(darker(P.roof, 0.1));
    snowOn(g, tooth, snow * 0.8);
    g.moveTo(xb, y - h)
      .lineTo(xb, y - h - th)
      .stroke({ width: Math.max(1, s * 0.05), color: P.glass });
  }
  for (let i = 0; i < 5; i++) {
    g.rect(x0 + w * (0.07 + i * 0.19), y - h * 0.75, w * 0.08, h * 0.45).fill(
      darker(P.glass, 0.35),
    );
  }
  return { smoke: { x: cx, y: cy - ch - s * 0.03 } };
}

// れんがの集合住宅（3〜4階）。明かりのついた窓が少しある
function apartment(g, b) {
  const { x, y, s, seed, snow } = b;
  const floors = 3 + Math.floor(seed * 2);
  const floor = s * 0.24;
  const w = s * 0.5;
  const d = s * 0.42;
  const h = floors * floor + s * 0.06;
  const x0 = x - (w + d * SIDE_X) / 2;
  const wall = seed < 0.5 ? P.brick : mixColor(P.brick, P.stone, 0.35);
  box(g, {
    x0,
    y,
    w,
    d,
    h,
    front: wall,
    side: darker(wall, 0.25),
    top: P.roof,
    snow,
  });
  const grid = { x0, y, w, d, h, rows: floors, lit: 0.3, floor };
  windows(g, b, { ...grid, cols: 2, face: "front" });
  windows(g, b, { ...grid, cols: 2, face: "side" });
}

// ビル: まんなかの区画ほど高い。区画からあふれた分（extra）だけ、さらに高くなる。
// 外側の区画には、ところどころ低い店を建てる。戻り値は赤い灯の位置（高いビルだけ）
function tower(g, b) {
  const { x, y, s, seed, r, extra, snow } = b;
  if (r > 0.62 && seed < 0.35) {
    const w = s * 0.56;
    const d = s * 0.46;
    const h = s * 0.42;
    const x0 = x - (w + d * SIDE_X) / 2;
    box(g, {
      x0,
      y,
      w,
      d,
      h,
      front: 0xe6e4df,
      side: 0xc2c0bb,
      top: 0x9fa3a8,
      snow,
    });
    g.rect(x0 + w * 0.08, y - h * 0.62, w * 0.84, h * 0.28).fill(P.light);
    return {};
  }
  const tall =
    (0.9 + 2.3 * (1 - r) ** 1.3 + 0.7 * seed) * (1 + Math.min(extra, 0.6));
  const h = s * tall;
  const w = s * (0.42 + 0.16 * seed);
  const d = s * 0.36;
  const x0 = x - (w + d * SIDE_X) / 2;
  const wall = P.tower[Math.floor(seed * 7) % P.tower.length];
  box(g, {
    x0,
    y,
    w,
    d,
    h,
    front: wall,
    side: darker(wall, 0.28),
    top: darker(wall, 0.45),
    snow,
  });
  const floor = Math.max(s * 0.16, h / 22);
  const grid = {
    x0,
    y,
    w,
    d,
    h,
    rows: Math.floor((h - s * 0.1) / floor),
    lit: 0.45,
    floor,
  };
  windows(g, b, { ...grid, cols: 3, face: "front" });
  windows(g, b, { ...grid, cols: 2, face: "side" });
  if (tall < 2.2) return {};
  return {
    beacon: {
      x: x0 + (w + d * SIDE_X) / 2,
      y: y - h + (d * SIDE_Y) / 2 - s * 0.05,
    },
  };
}

// 時代と区画に合わせて建物を1つ描く。
// b は { era, index（都市の中で中心から何番目か）, x, y, s, seed, r, extra, snow }。
// 戻り値は動くものの位置: { smoke }（煙突）や { beacon }（赤い灯）
export function drawBuilding(g, b) {
  const { era, index, s, seed } = b;
  if (era === HUNTING) {
    hut(g, b);
    return {};
  }
  if (era === FARMING) {
    const wide = 0.9 + 0.25 * seed;
    gableHouse(g, b, {
      w: s * 0.5 * wide,
      d: s * (0.5 + 0.3 * seed),
      h: s * 0.32,
      roofH: s * 0.26,
      wall: P.wood,
      roof: P.thatch,
    });
    return {};
  }
  if (era === CITY) {
    if (index === 0) {
      hall(g, b);
      return {};
    }
    const h = seed < 0.3 ? s * 0.62 : s * 0.42;
    gableHouse(g, b, {
      w: s * 0.5,
      d: s * (0.55 + 0.2 * seed),
      h,
      roofH: s * 0.22,
      wall: P.stone,
      roof: P.tile,
    });
    return {};
  }
  if (era === INDUSTRY) {
    if (index % 4 === 2) return factory(g, b);
    apartment(g, b);
    return {};
  }
  return tower(g, b);
}

// 焼けたり壊れたりして、まだ建て直されていない建物の跡: 土台と、残った柱・崩れた梁・がれき。
// cause が "flood"（水に流された）なら泥と壊れた壁、そうでなければ（火事）焦げた灰と柱。
// 土台の大きさは、その時代の建物に合わせる
export function drawRuin(g, { era, x, y, s, seed, cause, snow }) {
  const flooded = cause === "flood";
  const ground = flooded ? P.mud : P.ash;
  const remains = flooded ? P.wreck : P.charred;
  const wide = era === HUNTING ? 0.42 : era >= INDUSTRY ? 0.56 : 0.5;
  const w = s * wide;
  const d = s * 0.5;
  const sx = d * SIDE_X;
  const sy = d * SIDE_Y;
  const x0 = x - (w + sx) / 2;
  const corners = [
    [x0, y],
    [x0 + w, y],
    [x0 + w + sx, y + sy],
    [x0 + sx, y + sy],
  ];
  g.poly(corners.flat()).fill(ground);
  snowOn(g, corners.flat(), snow * 0.7);
  // 灰やがれきの山
  for (let i = 0; i < 4; i++) {
    const t = hash(seed, i, 4);
    const k = hash(seed, i, 5);
    g.ellipse(x0 + w * t + sx * k, y + sy * k, s * 0.08, s * 0.035).fill(
      lighter(ground, 0.25),
    );
  }
  // 残った柱（奥の角から描く。いくつかは倒れている）と、崩れて斜めになった梁
  for (const i of [3, 2, 0, 1]) {
    if (hash(seed, i, 1) < 0.3) continue;
    const [px, py] = corners[i];
    const h = s * (0.12 + 0.28 * hash(seed, i, 2));
    g.moveTo(px, py).lineTo(px + s * 0.04 * (hash(seed, i, 3) - 0.5), py - h);
  }
  g.moveTo(x0 + w * 0.1, y - s * 0.03).lineTo(
    x0 + w * 0.75 + sx * 0.5,
    y + sy * 0.5 - s * 0.2,
  );
  g.stroke({ width: Math.max(1.2, s * 0.055), color: remains, cap: "round" });
}

// 城壁の一部。points は足もとの点 { x, y, h（壁の高さ）, s } の並び。
// inner が true なら奥の半分（こちらから見えるのは内側の面なので、少し暗い）
export function drawWall(g, points, inner, snow) {
  const face = inner ? darker(P.wall, 0.2) : P.wall;
  const outline = [];
  for (const p of points) outline.push(p.x, p.y);
  for (const p of [...points].reverse()) outline.push(p.x, p.y - p.h);
  g.poly(outline).fill(face);
  const top = lighter(mixColor(P.wall, P.snow, snow), 0.15);
  g.moveTo(points[0].x, points[0].y - points[0].h);
  for (const p of points.slice(1)) g.lineTo(p.x, p.y - p.h);
  g.stroke({ width: Math.max(1, points[0].s * 0.07), color: top });
  for (const p of points.slice(1)) {
    g.rect(
      p.x - p.s * 0.05,
      p.y - p.h - p.s * 0.08,
      p.s * 0.1,
      p.s * 0.08,
    ).fill(top);
  }
}

// 城壁の門（道が出ていく所の暗いアーチ）
export function drawGate(g, { x, y, h, s }) {
  const half = s * 0.14;
  const points = [x - half, y, x - half, y - h * 0.5];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (Math.PI * i) / 8;
    points.push(x + half * Math.cos(a), y - h * 0.5 + half * Math.sin(a));
  }
  points.push(x + half, y);
  g.poly(points).fill(P.door);
}

// 橋: a・b は両岸の足もと（道のまんなかの線）。deck は道の色、water は川の色
export function drawBridge(g, { a, b, s, deck, water, snow }) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  let nx = -(b.y - a.y) / length;
  let ny = (b.x - a.x) / length;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const half = s * CONFIG.world.roadWidth * 1.15;
  const thick = s * 0.2;
  const back = [
    a.x - nx * half,
    a.y - ny * half,
    b.x - nx * half,
    b.y - ny * half,
  ];
  const front = [
    a.x + nx * half,
    a.y + ny * half,
    b.x + nx * half,
    b.y + ny * half,
  ];
  const mid = {
    x: (front[0] + front[2]) / 2,
    y: (front[1] + front[3]) / 2 + thick,
  };
  const arch = [];
  for (let i = 0; i <= 12; i++) {
    const t = (Math.PI * i) / 12;
    arch.push(
      mid.x - length * 0.3 * Math.cos(t),
      mid.y + s * 0.22 * Math.sin(t),
    );
  }
  g.poly(arch).fill(darker(water, 0.35));
  g.poly([...back, front[2], front[3], front[0], front[1]]).fill(deck);
  g.poly([
    front[0],
    front[1],
    front[2],
    front[3],
    front[2],
    front[3] + thick,
    front[0],
    front[1] + thick,
  ]).fill(P.wall);
  const rail = lighter(mixColor(P.wall, P.snow, snow), 0.1);
  for (const [x1, y1, x2, y2] of [back, front]) {
    g.moveTo(x1, y1 - s * 0.12)
      .lineTo(x2, y2 - s * 0.12)
      .stroke({ width: Math.max(1, s * 0.05), color: rail });
    for (let i = 0; i <= 4; i++) {
      const px = x1 + ((x2 - x1) * i) / 4;
      const py = y1 + ((y2 - y1) * i) / 4;
      g.moveTo(px, py)
        .lineTo(px, py - s * 0.12)
        .stroke({ width: Math.max(1, s * 0.04), color: rail });
    }
  }
}

// 焚き火の動かない部分（石の輪と薪）
export function drawCampfire(g, { x, y, s }) {
  for (let i = 0; i < 7; i++) {
    const a = (2 * Math.PI * i) / 7;
    g.ellipse(
      x + s * 0.24 * Math.cos(a),
      y + s * 0.08 * Math.sin(a),
      s * 0.06,
      s * 0.04,
    ).fill(0x8b8f94);
  }
  g.moveTo(x - s * 0.16, y + s * 0.02)
    .lineTo(x + s * 0.16, y - s * 0.03)
    .moveTo(x - s * 0.14, y - s * 0.03)
    .lineTo(x + s * 0.15, y + s * 0.03)
    .stroke({ width: Math.max(1.5, s * 0.07), color: P.pole });
}

// 炎（毎フレーム描き直す）。t は現実の時刻（ミリ秒）。炎の高さはいくつかの波を重ねてゆらす。
// colors は炎の色 [外側, 内側]（なければ焚き火の色）
export function drawFlames(g, { x, y, s, colors = P.fire }, t) {
  const sec = t / 1000;
  const glow = 0.16 + 0.05 * Math.sin(sec * 7.3) + 0.03 * Math.sin(sec * 13.1);
  g.ellipse(x, y, s * 0.9, s * 0.3).fill({ color: colors[0], alpha: glow });
  const tongues = [
    { dx: -0.09, w: 0.09, f: 6.1, p: 0 },
    { dx: 0.09, w: 0.09, f: 7.7, p: 1.7 },
    { dx: 0, w: 0.12, f: 5.3, p: 3.1 },
  ];
  for (const { dx, w, f, p } of tongues) {
    const fh =
      s *
      (0.42 + 0.1 * Math.sin(sec * f + p) + 0.05 * Math.sin(sec * f * 2.3 + p));
    const cx = x + s * dx + s * 0.02 * Math.sin(sec * f * 0.7 + p);
    const flame = (k) => [
      cx - s * w * k,
      y,
      cx - s * w * k * 0.4,
      y - fh * k * 0.6,
      cx + s * 0.02 * Math.sin(sec * f),
      y - fh * k,
      cx + s * w * k * 0.4,
      y - fh * k * 0.6,
      cx + s * w * k,
      y,
    ];
    g.poly(flame(1)).fill(colors[0]);
    g.poly(flame(0.55)).fill(colors[1]);
  }
  for (let i = 0; i < 2; i++) {
    const k = (sec / 1.3 + i * 0.5) % 1;
    g.circle(
      x + s * 0.12 * Math.sin(sec * 2 + i * 3),
      y - s * (0.5 + 0.7 * k),
      Math.max(0.8, s * 0.025),
    ).fill({
      color: colors[1],
      alpha: 1 - k,
    });
  }
}

// 煙突の煙（毎フレーム描き直す）。煙の玉が昇りながら大きく、薄くなって、少し右へ流れる。
// offset（0〜1）で煙突ごとに出るタイミングをずらす
export function drawSmoke(g, { x, y, s }, t, offset) {
  const puffs = 6;
  for (let i = 0; i < puffs; i++) {
    const k = (t / MOTION.smokeMs + i / puffs + offset) % 1;
    const px = x + s * (0.5 * k * k + 0.06 * Math.sin(k * 9 + i));
    const py = y - s * 1.1 * k;
    const alpha = 0.5 * (1 - k) * Math.min(1, k * 6);
    g.circle(px, py, s * (0.07 + 0.2 * k)).fill({ color: P.smoke, alpha });
  }
}

// ビルの上の赤い灯（位置に小さな赤い点と、まわりのぼんやりした光）
export function drawBeacon(g, { x, y, s }) {
  g.circle(x, y, Math.max(2.5, s * 0.14)).fill({ color: P.beacon, alpha: 0.3 });
  g.circle(x, y, Math.max(1, s * 0.05)).fill(P.beacon);
}

// 赤い灯の明るさ（0〜1）: 周期の初めに少しだけ光る。offset（0〜1）でビルごとにずらす
export function beaconAlpha(t, offset) {
  const k = (t / MOTION.beaconMs + offset) % 1;
  return k < 0.18 ? Math.sin((Math.PI * k) / 0.18) : 0;
}
