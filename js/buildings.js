// 建物の形: 時代ごとの建物（小屋・家・日干しれんがの家と段のある神殿・石の家と城・しっくいの家と
// 市庁舎と時計・工場・れんがの家・ビル・ガラスのドーム）と、城壁・橋・焚き火を描く。
// 炎・煙・ビルの上の灯・時計の針は、毎フレーム描く（炎・煙・灯は現実の時刻、針は世界の暦の時刻から）。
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

// 時代の番号（config の eras の順）
const ANCIENT = 1; // 古代
const MEDIEVAL = 2; // 中世
const FUTURE = 6; // 未来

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

// 切妻の家: 正面に三角の壁があり、右奥へ屋根と横の壁がのびる。timber なら正面に柱と梁を見せる
function gableHouse(g, b, { w, d, h, roofH, wall, roof, timber = false }) {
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
  if (timber) {
    g.moveTo(x0, y)
      .lineTo(x0, y - h)
      .moveTo(x0 + w, y)
      .lineTo(x0 + w, y - h)
      .moveTo(x0, y - h * 0.5)
      .lineTo(x0 + w, y - h * 0.5)
      .moveTo(x0, y - h)
      .lineTo(x0 + w, y - h)
      .moveTo(x0, y - h * 0.5)
      .lineTo(x0 + w * 0.3, y - h)
      .moveTo(x0 + w, y - h * 0.5)
      .lineTo(x0 + w * 0.7, y - h)
      .stroke({ width: Math.max(1, s * 0.035), color: P.timber });
  }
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

// 古代の都市の日干しれんがの家: 平らな屋根の箱。屋根のふちを少し立ち上げ、ところどころ屋上に小部屋をのせる
function mudHouse(g, b) {
  const { x, y, s, seed, snow } = b;
  const w = s * (0.46 + 0.14 * seed);
  const d = s * (0.4 + 0.15 * seed);
  const h = s * (0.26 + 0.08 * hash(seed * 31));
  const x0 = x - (w + d * SIDE_X) / 2;
  const wall = mixColor(P.mudBrick, P.mudTop, 0.3 * hash(seed * 7));
  const look = { front: wall, side: darker(wall, 0.22), top: P.mudTop, snow };
  box(g, { x0, y, w, d, h, ...look });
  g.rect(x0, y - h - s * 0.03, w, s * 0.03).fill(lighter(wall, 0.08));
  if (seed > 0.55) {
    // 屋上の小部屋（屋根の奥のほうに立てる）
    box(g, {
      x0: x0 + d * 0.35 * SIDE_X + w * 0.08,
      y: y - h + d * 0.35 * SIDE_Y,
      w: w * 0.42,
      d: d * 0.5,
      h: s * 0.16,
      ...look,
    });
  }
  g.rect(x0 + w * 0.3, y - s * 0.17, s * 0.1, s * 0.17).fill(P.door);
  g.rect(x0 + w * 0.66, y - h * 0.72, s * 0.07, s * 0.06).fill(P.door);
}

// 古代の都市のまんなかの、段のある神殿: 日干しれんがの台を3段重ね、正面のまんなかに階段、
// いちばん上に小さな祠をのせる
function ziggurat(g, b) {
  const { x, y, s, snow } = b;
  const inset = 0.16; // 1段ごとに、前後左右をこの割合だけ狭める
  const h = s * 0.24;
  let w = s * 1.5;
  let d = s * 0.95;
  let x0 = x - (w + d * SIDE_X) / 2;
  let foot = y;
  for (let k = 0; k < 3; k++) {
    const color = lighter(P.mudBrick, 0.05 * k);
    box(g, {
      x0,
      y: foot,
      w,
      d,
      h,
      front: color,
      side: darker(color, 0.25),
      top: P.mudTop,
      snow,
    });
    // 正面の階段
    const cx = x0 + w / 2;
    g.rect(cx - s * 0.1, foot - h, s * 0.2, h).fill(lighter(color, 0.18));
    for (let j = 1; j < 4; j++) {
      g.moveTo(cx - s * 0.1, foot - (h * j) / 4)
        .lineTo(cx + s * 0.1, foot - (h * j) / 4)
        .stroke({ width: Math.max(1, s * 0.02), color: darker(color, 0.15) });
    }
    x0 += w * inset + d * inset * SIDE_X;
    foot += -h + d * inset * SIDE_Y;
    w *= 1 - 2 * inset;
    d *= 1 - 2 * inset;
  }
  // いちばん上の祠（青い焼きれんがの帯）
  const sw = s * 0.34;
  const sd = s * 0.24;
  const sx0 = x0 + (w - sw) / 2 + (d - sd) * 0.5 * SIDE_X;
  const sy = foot + (d - sd) * 0.5 * SIDE_Y;
  box(g, {
    x0: sx0,
    y: sy,
    w: sw,
    d: sd,
    h: s * 0.22,
    front: lighter(P.mudBrick, 0.2),
    side: P.mudBrick,
    top: P.mudTop,
    snow,
  });
  g.rect(sx0, sy - s * 0.2, sw, s * 0.04).fill(0x3f6f9f);
  g.rect(sx0 + sw * 0.38, sy - s * 0.13, sw * 0.24, s * 0.13).fill(P.door);
}

// 城壁の上の凹凸（胸壁）: 幅 w の上のふち（左端 x0、高さ top）に、小さな石を並べる
function battlements(g, x0, top, w, s, color) {
  const n = Math.max(3, Math.round(w / (s * 0.12)) | 1);
  const step = w / n;
  for (let k = 0; k < n; k += 2) {
    g.rect(x0 + k * step, top - s * 0.07, step, s * 0.07).fill(color);
  }
}

// 丸い塔（足もと x・y、半径 r、高さ h）と、とがった屋根
function turret(g, { x, y, r, h, stone, roof, snow }) {
  g.rect(x - r, y - h, r * 2, h).fill(stone);
  g.rect(x + r * 0.2, y - h, r * 0.8, h).fill(darker(stone, 0.22));
  g.ellipse(x, y, r, r * 0.35).fill(darker(stone, 0.22));
  g.rect(x - r * 0.15, y - h * 0.62, r * 0.3, r * 0.7).fill(P.door);
  const cone = [x - r * 1.18, y - h, x, y - h - r * 2.4, x + r * 1.18, y - h];
  g.poly(cone).fill(roof);
  g.poly([x, y - h - r * 2.4, x + r * 1.18, y - h, x + r * 0.2, y - h]).fill(
    darker(roof, 0.2),
  );
  snowOn(
    g,
    [
      x - r * 0.5,
      y - h - r * 1.4,
      x,
      y - h - r * 2.4,
      x + r * 0.5,
      y - h - r * 1.4,
    ],
    snow,
  );
}

// 中世の都市のまんなかの城: 四角い天守と、前の左右の丸い塔。上のふちに胸壁、左の塔に旗
function castle(g, b) {
  const { x, y, s, snow } = b;
  const stone = P.castle;
  const w = s * 0.78;
  const d = s * 0.62;
  const h = s * 0.95;
  const x0 = x - (w + d * SIDE_X) / 2;
  box(g, {
    x0,
    y,
    w,
    d,
    h,
    front: stone,
    side: darker(stone, 0.25),
    top: darker(stone, 0.12),
    snow,
  });
  battlements(g, x0, y - h, w, s, stone);
  for (const f of [0.28, 0.72]) {
    g.rect(x0 + w * f - s * 0.03, y - h * 0.72, s * 0.06, s * 0.15).fill(
      P.door,
    );
  }
  g.rect(x0 + w * 0.4, y - s * 0.26, w * 0.2, s * 0.26).fill(P.door);
  const look = { r: s * 0.15, h: h * 0.85, stone, roof: P.slate, snow };
  turret(g, { ...look, x: x0 + s * 0.02, y: y + s * 0.02 });
  turret(g, { ...look, x: x0 + w - s * 0.02, y: y + s * 0.02 });
  // 旗
  const top = y + s * 0.02 - h * 0.85 - s * 0.15 * 2.4;
  g.moveTo(x0 + s * 0.02, top)
    .lineTo(x0 + s * 0.02, top - s * 0.3)
    .stroke({ width: Math.max(1, s * 0.025), color: P.timber });
  g.poly([
    x0 + s * 0.02,
    top - s * 0.3,
    x0 + s * 0.24,
    top - s * 0.24,
    x0 + s * 0.02,
    top - s * 0.18,
  ]).fill(0xb03a35);
}

// 近世の都市のまんなかの市庁舎: しっくいの壁と瓦の屋根の大きな建物と、正面のまんなかに立つ塔。
// 機械式時計を発明していたら（clock）、塔に時計の文字盤を付ける。戻り値は { clock: 針の位置 }
function townHall(g, b) {
  const { x, y, s, snow, clock } = b;
  gableHouse(g, b, {
    w: s * 1.2,
    d: s * 0.62,
    h: s * 0.5,
    roofH: s * 0.32,
    wall: P.plaster,
    roof: P.tile,
    timber: true,
  });
  // 塔（建物の前に立つ）
  const tw = s * 0.32;
  const td = s * 0.3;
  const th = s * 1.4;
  const tx0 = x - (tw + td * SIDE_X) / 2;
  const ty = y + s * 0.04;
  box(g, {
    x0: tx0,
    y: ty,
    w: tw,
    d: td,
    h: th,
    front: lighter(P.plaster, 0.05),
    side: darker(P.plaster, 0.2),
    top: P.tile,
    snow,
  });
  const sx = td * SIDE_X;
  const sy = td * SIDE_Y;
  const apex = { x: tx0 + (tw + sx) / 2, y: ty - th + sy / 2 - s * 0.5 };
  const front = [tx0, ty - th, tx0 + tw, ty - th, apex.x, apex.y];
  const side = [tx0 + tw, ty - th, tx0 + tw + sx, ty - th + sy, apex.x, apex.y];
  g.poly(side).fill(darker(P.slate, 0.2));
  g.poly(front).fill(P.slate);
  snowOn(g, front, snow * 0.8);
  g.rect(tx0 + tw * 0.38, ty - s * 0.24, tw * 0.24, s * 0.24).fill(P.door);
  if (!clock) {
    g.rect(tx0 + tw * 0.35, ty - th + s * 0.12, tw * 0.3, s * 0.14).fill(
      P.door,
    );
    return {};
  }
  const r = tw * 0.36;
  const cx = tx0 + tw / 2;
  const cy = ty - th + s * 0.2;
  g.circle(cx, cy, r)
    .fill(P.clockFace)
    .stroke({ width: Math.max(1, r * 0.12), color: P.timber });
  for (let k = 0; k < 12; k += 3) {
    const a = (k * Math.PI) / 6;
    g.circle(
      cx + Math.sin(a) * r * 0.78,
      cy - Math.cos(a) * r * 0.78,
      Math.max(0.6, r * 0.08),
    ).fill(P.hands);
  }
  return { clock: { x: cx, y: cy, r } };
}

// 時計の針（毎フレーム描き直す）。hands は clock.js の handsAt（速すぎて見えない針は null）
export function drawClockHands(g, { x, y, r }, hands) {
  const hand = (angle, length, width) => {
    if (angle === null) return;
    g.moveTo(x, y)
      .lineTo(x + Math.sin(angle) * length, y - Math.cos(angle) * length)
      .stroke({ width, color: P.hands, cap: "round" });
  };
  hand(hands.hour, r * 0.55, Math.max(1, r * 0.16));
  hand(hands.minute, r * 0.85, Math.max(0.8, r * 0.1));
  g.circle(x, y, Math.max(0.6, r * 0.1)).fill(P.hands);
}

// 未来のガラスのドーム: 白い輪の土台に、半分の楕円のガラス。中に木々が透け、光の筋が入る
function dome(g, b) {
  const { x, y, s, seed, snow } = b;
  const rx = s * (0.42 + 0.2 * seed);
  const ry = rx * 0.4;
  const h = rx * 0.95;
  const cy = y - ry;
  g.ellipse(x, cy, rx * 1.08, ry * 1.08).fill(P.domeRim);
  for (let k = 0; k < 4; k++) {
    g.circle(
      x + (hash(seed * 13, k) - 0.5) * rx * 1.1,
      cy - h * (0.1 + 0.3 * hash(seed * 17, k)),
      s * 0.09,
    ).fill(0x5f9f62);
  }
  const glass = [];
  for (let i = 0; i <= 20; i++) {
    const a = (Math.PI * i) / 20;
    glass.push(x - rx * Math.cos(a), cy - h * Math.sin(a));
  }
  for (let i = 1; i < 20; i++) {
    const a = (Math.PI * i) / 20;
    glass.push(x + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  g.poly(glass).fill({ color: P.dome, alpha: 0.55 });
  const line = { width: Math.max(1, s * 0.025), color: 0xffffff, alpha: 0.5 };
  // 正面に見える2本の経線（土台の手前から、てっぺんまで）
  for (const k of [-0.5, 0.5]) {
    const depth = ry * Math.sqrt(1 - k * k);
    for (let i = 0; i <= 12; i++) {
      const t = (Math.PI / 2) * (i / 12);
      const px = x + k * rx * Math.cos(t);
      const py = cy + depth * Math.cos(t) - h * Math.sin(t);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
  }
  g.stroke(line);
  g.ellipse(x - rx * 0.38, cy - h * 0.6, rx * 0.12, h * 0.2).fill({
    color: 0xffffff,
    alpha: 0.45,
  });
  snowOn(
    g,
    [x - rx * 0.5, cy - h * 0.86, x, cy - h, x + rx * 0.5, cy - h * 0.86],
    snow * 0.7,
  );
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

// 大地の見た目と時代と区画に合わせて建物を1つ描く。
// b は { era（大地の見た目）, age（時代の番号）, clock（機械式時計を発明したか）, index（都市の中で
// 中心から何番目か）, x, y, s, seed, r, extra, snow }。
// 戻り値は動くものの位置: { smoke }（煙突）や { beacon }（赤い灯）や { clock }（時計の針）
export function drawBuilding(g, b) {
  const { era, age, index, s, seed } = b;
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
    // 古代: 日干しれんがの家と、まんなかに段のある神殿
    if (age <= ANCIENT) {
      if (index === 0) ziggurat(g, b);
      else mudHouse(g, b);
      return {};
    }
    // 中世: 石の家と、まんなかに城。近世から: しっくいの家と、まんなかに市庁舎
    const medieval = age === MEDIEVAL;
    if (index === 0) {
      if (!medieval) return townHall(g, b);
      castle(g, b);
      return {};
    }
    const h = seed < 0.3 ? s * 0.62 : s * 0.42;
    gableHouse(g, b, {
      w: s * 0.5,
      d: s * (0.55 + 0.2 * seed),
      h,
      roofH: s * 0.22,
      wall: medieval ? P.stone : P.plaster,
      roof: P.tile,
      timber: !medieval,
    });
    return {};
  }
  if (era === INDUSTRY) {
    if (index % 4 === 2) return factory(g, b);
    apartment(g, b);
    return {};
  }
  // 未来: 低い店の区画と、ところどころの区画を、ガラスのドームにする
  if (
    age >= FUTURE &&
    index > 0 &&
    (index % 4 === 3 || (b.r > 0.62 && seed < 0.35))
  ) {
    dome(g, b);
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
