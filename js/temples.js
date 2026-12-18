// 神殿と祭壇の形: 時代ごとの神殿（祠・石の神殿・大聖堂）と、善い神のあいだの光、
// 人々が神を恐れているあいだの、使われなくなった神殿の見た目と恐れの祭壇を描く。
// 位置 (x, y) は足もと（画面の座標）、s は大きさの基準（奥ほど小さい）。
// 神殿は g に、光は glow（色を足して明るくする Graphics）に描く。
// 光の明るさは、評判と現実の時刻から毎フレーム決める（templeGlow）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { SIDE_X, SIDE_Y, box, hash, snowOn } from "./buildings.js";
import { moodOf } from "./faith.js";

const P = CONFIG.world.palette;
const FAITH = CONFIG.faith;
const TEMPLE = FAITH.temple;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const CITY = 2;
const INDUSTRY = 3;

// 戸口や窓からもれる光
const LIT = { color: TEMPLE.light, alpha: 0.85 };
// 使われなくなった神殿の、壁のひび
const CRACK = 0x1d1a20;

const darker = (color, t) => mixColor(color, 0x000000, t);
const lighter = (color, t) => mixColor(color, 0xffffff, t);

// 切妻の建物: 正面に三角の壁があり、右奥へ屋根と横の壁がのびる（戸口や窓は描かない）。
// 戻り値は正面の左端 x0 と、正面の三角のてっぺんの x（ax）
function gable(g, { x, y, w, d, h, roofH, wall, roof, snow }) {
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
  return { x0, ax };
}

// 鳥居: 2本の柱と2本の横木。いちばん上の笠木は、両端が少し反る
function torii(g, { x, y, s }) {
  const half = s * 0.16; // 柱のあいだの半分
  const h = s * 0.46;
  const post = Math.max(1, s * 0.045);
  for (const px of [x - half, x + half]) {
    g.rect(px - post / 2, y - h, post, h).fill(P.shrine);
  }
  const reach = half + s * 0.05;
  g.rect(x - reach, y - h * 0.78, reach * 2, Math.max(1, s * 0.035)).fill(
    P.shrine,
  );
  const top = y - h;
  const end = half + s * 0.1;
  g.poly([
    x - end,
    top - s * 0.07,
    x,
    top - s * 0.025,
    x + end,
    top - s * 0.07,
    x + end - s * 0.02,
    top + s * 0.005,
    x,
    top + s * 0.035,
    x - end + s * 0.02,
    top + s * 0.005,
  ]).fill(P.shrine);
  g.moveTo(x - end, top - s * 0.07)
    .lineTo(x, top - s * 0.025)
    .lineTo(x + end, top - s * 0.07)
    .stroke({ width: Math.max(1, s * 0.03), color: P.shrineRoof });
}

// 祠（狩りと農耕の時代）: 石の台の上の小さな社と、その左手前に立つ鳥居。戸口から光がもれる
function shrine(g, glow, { x, y, s, snow }) {
  const base = { w: s * 0.46, d: s * 0.34, h: s * 0.08 };
  box(g, {
    x0: x - (base.w + base.d * SIDE_X) / 2,
    y,
    ...base,
    front: P.shrineBase,
    side: darker(P.shrineBase, 0.25),
    top: lighter(P.shrineBase, 0.12),
    snow,
  });
  // 社: 台の上の、奥行きのまんなかに建てる
  const d = s * 0.24;
  const h = s * 0.22;
  const roofH = s * 0.2;
  const foot = y - base.h + ((base.d - d) / 2) * SIDE_Y;
  const w = s * 0.3;
  const { x0, ax } = gable(g, {
    x,
    y: foot,
    w,
    d,
    h,
    roofH,
    wall: P.shrine,
    roof: P.shrineRoof,
    snow,
  });
  const door = [ax - s * 0.06, foot - h * 0.8, s * 0.12, h * 0.8];
  g.rect(...door).fill(P.door);
  glow.rect(...door).fill(LIT);
  // 鳥居は社の正面の手前（この絵では、手前は左下）に立てる
  const ahead = s * 0.42;
  torii(g, { x: ax - ahead * SIDE_X, y: foot - ahead * SIDE_Y, s });
  return {
    top: foot - h - roofH,
    width: base.w + base.d * SIDE_X,
    door,
    face: [x0, foot - h, w, h],
  };
}

// 石の神殿（都市の見た目）: 3段に積んだ石の台と、正面の階段と、てっぺんの小さな社。
// 社の戸口から光がもれる
function steppedTemple(g, glow, { x, y, s, snow }) {
  const stone = P.sandstone;
  const tiers = [
    [1.0, 0.64],
    [0.74, 0.48],
    [0.5, 0.32],
  ]; // 下から順に、段の [幅, 奥行き]（s が基準）
  const th = s * 0.2; // 1段の高さ
  // 台の底の、奥行きのまんなかの高さ。どの段も、ここを中心にそろえて積む
  const mid = y + ((s * tiers[0][1]) / 2) * SIDE_Y;
  // 奥行き d の箱を、高さ lift に置いたときの、正面の足もとの高さと左端
  const frontY = (d, lift) => mid - (d / 2) * SIDE_Y - lift;
  const leftX = (w, d) => x - (w + d * SIDE_X) / 2;
  const joint = { width: Math.max(1, s * 0.02), color: darker(stone, 0.12) };
  tiers.forEach(([wk, dk], i) => {
    const w = s * wk;
    const d = s * dk;
    const x0 = leftX(w, d);
    const ty = frontY(d, th * i);
    box(g, {
      x0,
      y: ty,
      w,
      d,
      h: th,
      front: stone,
      side: darker(stone, 0.25),
      top: lighter(stone, 0.15),
      snow,
    });
    // 石を積んだ目地
    g.moveTo(x0, ty - th / 2)
      .lineTo(x0 + w, ty - th / 2)
      .stroke(joint);
  });
  // 正面の階段: いちばん下の段の正面のまんなかから、いちばん上の段の正面の上の端まで
  const [w0, d0] = tiers[0].map((k) => s * k);
  const [w2, d2] = tiers[2].map((k) => s * k);
  const bottomX = leftX(w0, d0) + w0 / 2;
  const topX = leftX(w2, d2) + w2 / 2;
  const topY = frontY(d2, th * 3);
  const half = s * 0.09;
  g.poly([
    bottomX - half,
    y,
    bottomX + half,
    y,
    topX + half * 0.8,
    topY,
    topX - half * 0.8,
    topY,
  ]).fill(lighter(stone, 0.28));
  for (let k = 1; k < 10; k++) {
    const t = k / 10;
    const cx = bottomX + (topX - bottomX) * t;
    const cy = y + (topY - y) * t;
    const step = half * (1 - 0.2 * t);
    g.moveTo(cx - step, cy)
      .lineTo(cx + step, cy)
      .stroke(joint);
  }
  // てっぺんの社と、ひさしの出た平らな屋根
  const hw = s * 0.28;
  const hd = s * 0.2;
  const hh = s * 0.17;
  const hx = leftX(hw, hd);
  const hy = frontY(hd, th * 3);
  box(g, {
    x0: hx,
    y: hy,
    w: hw,
    d: hd,
    h: hh,
    front: lighter(stone, 0.05),
    side: darker(stone, 0.28),
    top: stone,
    snow,
  });
  const rw = s * 0.36;
  const rd = s * 0.26;
  const rh = s * 0.05;
  box(g, {
    x0: leftX(rw, rd),
    y: frontY(rd, th * 3 + hh),
    w: rw,
    d: rd,
    h: rh,
    front: darker(stone, 0.1),
    side: darker(stone, 0.35),
    top: lighter(stone, 0.1),
    snow,
  });
  const door = [hx + hw / 2 - s * 0.045, hy - hh * 0.75, s * 0.09, hh * 0.75];
  g.rect(...door).fill(P.door);
  glow.rect(...door).fill(LIT);
  // ひびを入れる所: 下の2段の正面
  const faceTop = frontY(s * tiers[1][1], th) - th;
  return {
    top: frontY(rd, th * 3 + hh + rh) + rd * SIDE_Y,
    width: w0 + d0 * SIDE_X,
    door,
    face: [leftX(w0, d0), faceTop, w0, y - faceTop],
  };
}

// 大聖堂（工業の時代から）: 奥へ長い身廊（切妻の屋根）と、正面の左右の尖塔。
// 正面にばら窓と尖った戸口、横に縦長の窓があり、そこから光がもれる
function cathedral(g, glow, { x, y, s, snow }) {
  const stone = P.cathedral;
  const w = s * 0.62;
  const d = s * 1.05;
  const h = s * 0.56;
  const roofH = s * 0.34;
  const { x0, ax } = gable(g, {
    x,
    y,
    w,
    d,
    h,
    roofH,
    wall: stone,
    roof: P.slate,
    snow,
  });
  // 身廊の横の、縦長の窓
  for (const f of [0.38, 0.6, 0.82]) {
    const wx = x0 + w + d * SIDE_X * f;
    const wy = y + d * SIDE_Y * f;
    const pane = [wx - s * 0.025, wy - h * 0.78, s * 0.05, h * 0.46];
    g.rect(...pane).fill(darker(P.window, 0.1));
    glow.rect(...pane).fill(LIT);
  }
  // 正面の左右の塔と、その上の尖塔（四角すい）。塔は正面の壁より少し手前に出す
  const tw = s * 0.2;
  const td = s * 0.22;
  const tH = s * 1.0;
  const ty = y + s * 0.02;
  let top = ty;
  for (const tx of [x0 - s * 0.04, x0 + w - tw + s * 0.04]) {
    box(g, {
      x0: tx,
      y: ty,
      w: tw,
      d: td,
      h: tH,
      front: lighter(stone, 0.06),
      side: darker(stone, 0.25),
      top: darker(stone, 0.1),
      snow: 0,
    });
    const sx = td * SIDE_X;
    const sy = td * SIDE_Y;
    const apex = [tx + (tw + sx) / 2, ty - tH + sy / 2 - s * 0.44];
    g.poly([tx, ty - tH, tx + tw, ty - tH, ...apex]).fill(P.spire);
    g.poly([tx + tw, ty - tH, tx + tw + sx, ty - tH + sy, ...apex]).fill(
      darker(P.spire, 0.3),
    );
    const pane = [tx + tw / 2 - s * 0.03, ty - tH * 0.72, s * 0.06, s * 0.17];
    g.rect(...pane).fill(P.window);
    glow.rect(...pane).fill(LIT);
    top = Math.min(top, apex[1]);
  }
  // ばら窓（正面の三角の中）と、尖った戸口
  const rose = [ax, y - h - roofH * 0.25, s * 0.08];
  g.circle(...rose)
    .fill(P.window)
    .stroke({ width: Math.max(1, s * 0.02), color: darker(stone, 0.2) });
  glow.circle(...rose).fill(LIT);
  const dw = s * 0.065;
  const dh = s * 0.2;
  const door = [
    ax - dw,
    y,
    ax - dw,
    y - dh,
    ax,
    y - dh - dw * 1.3,
    ax + dw,
    y - dh,
    ax + dw,
    y,
  ];
  g.poly(door).fill(P.door);
  glow.poly(door).fill(LIT);
  return {
    top,
    width: w + s * 0.08 + d * SIDE_X,
    door: [ax - dw, y - dh - dw * 1.3, dw * 2, dh + dw * 1.3],
    face: [x0 + tw - s * 0.04, y - h, w - tw * 2 + s * 0.08, h],
  };
}

// まわりの光: 神殿を包む、だ円を重ねたぼんやりした光と、足もとの光だまり
function halo(glow, { x, y, s }, top, width) {
  const height = y - top;
  const cy = y - height * 0.45;
  for (let i = 0; i < 6; i++) {
    const k = 1 - i / 6;
    glow
      .ellipse(x, cy, width * (0.45 + 0.5 * k), height * (0.45 + 0.4 * k))
      .fill({ color: TEMPLE.glow, alpha: 0.05 });
  }
  glow
    .ellipse(x, y, width * 0.8, s * 0.2)
    .fill({ color: TEMPLE.glow, alpha: 0.12 });
}

// 使われなくなった神殿（人々が神を恐れているあいだ）: 全体を暗くし（色を掛け合わせる）、
// 戸口を板でふさぎ、壁にひびを入れ、足もとに崩れた石を転がす。
// door は戸口、face はひびを入れる壁（どちらも [左, 上, 幅, 高さ]）。seed で神殿ごとに変える
function abandon(g, { x, y, s, seed }, door, face) {
  g.tint = TEMPLE.abandoned;
  const [dx, dy, dw, dh] = door;
  g.moveTo(dx, dy)
    .lineTo(dx + dw, dy + dh)
    .moveTo(dx + dw, dy)
    .lineTo(dx, dy + dh)
    .stroke({ width: Math.max(1, s * 0.035), color: P.wood });
  const [fx, fy, fw, fh] = face;
  for (let k = 0; k < 2; k++) {
    let cx = fx + fw * (0.2 + 0.6 * hash(seed, k, 1));
    let cy = fy + fh * 0.05;
    g.moveTo(cx, cy);
    for (let j = 1; j <= 4; j++) {
      cx += fw * 0.12 * (hash(seed, k, j + 1) - 0.5);
      cy += fh * 0.16;
      g.lineTo(cx, cy);
    }
  }
  g.stroke({ width: Math.max(0.8, s * 0.02), color: CRACK });
  for (let k = 0; k < 3; k++) {
    const rx = x + s * 0.9 * (hash(seed, k, 9) - 0.5);
    g.ellipse(rx, y + s * 0.02, s * 0.05, s * 0.028).fill(P.shrineBase);
  }
}

// 時代に合わせて神殿を1つ描く（g に神殿、glow に光）。b は { era, x, y, s, seed, snow, abandoned }。
// 焚き火と小屋・村の見た目は祠、都市の見た目は石の神殿、工業の見た目からは大聖堂。
// abandoned が true なら、使われなくなった見た目にする
export function drawTemple(g, glow, b) {
  let shape = shrine;
  if (b.era === CITY) shape = steppedTemple;
  if (b.era >= INDUSTRY) shape = cathedral;
  const { top, width, door, face } = shape(g, glow, b);
  halo(glow, b, top, width);
  if (b.abandoned) abandon(g, b, door, face);
}

// 恐れの祭壇: 奥に2本の黒い立石、手前に黒い石の2段の台と、その正面の赤い印。
// 台の上で赤い炎が燃える（炎は毎フレーム描く）。戻り値は炎の位置と大きさ { x, y, s }
export function drawAltar(g, { x, y, s, snow }) {
  const stone = P.altar;
  const w = s * 0.5;
  const d = s * 0.36;
  const bh = s * 0.07;
  const x0 = x - (w + d * SIDE_X) / 2;
  // 立石（台の奥の左右）: 正面と、右の細い横の面
  for (const f of [0.12, 0.88]) {
    const sx = x0 + w * f + d * SIDE_X * 0.85;
    const sy = y + d * SIDE_Y * 0.85;
    const sw = s * 0.08;
    const sh = s * (0.46 + 0.1 * f);
    g.poly([
      sx - sw / 2,
      sy,
      sx + sw / 2,
      sy,
      sx + sw / 2,
      sy - sh,
      sx,
      sy - sh - sw * 0.7,
      sx - sw / 2,
      sy - sh,
    ]).fill(lighter(stone, 0.06));
    g.poly([
      sx + sw / 2,
      sy,
      sx + sw * 0.9,
      sy - sw * 0.22,
      sx + sw * 0.9,
      sy - sh - sw * 0.22,
      sx + sw / 2,
      sy - sh,
    ]).fill(darker(stone, 0.35));
  }
  box(g, {
    x0,
    y,
    w,
    d,
    h: bh,
    front: lighter(stone, 0.08),
    side: darker(stone, 0.3),
    top: lighter(stone, 0.16),
    snow,
  });
  // 上の段: 下の段の上の、奥行きのまんなかに置く
  const uw = s * 0.32;
  const ud = s * 0.22;
  const uh = s * 0.15;
  const uy = y - bh + ((d - ud) / 2) * SIDE_Y;
  const ux0 = x - (uw + ud * SIDE_X) / 2;
  box(g, {
    x0: ux0,
    y: uy,
    w: uw,
    d: ud,
    h: uh,
    front: stone,
    side: darker(stone, 0.3),
    top: lighter(stone, 0.12),
    snow: 0,
  });
  g.circle(ux0 + uw / 2, uy - uh * 0.5, s * 0.035).fill(P.fearFire[0]);
  return { x, y: uy - uh + (ud / 2) * SIDE_Y, s: s * 0.55 };
}

// 神殿の光の明るさ（0〜1）: 善い神のあいだだけ光り（評判が高いほど明るい）、
// 現実の時刻 t（ミリ秒）に合わせて、ゆっくり明滅する
export function templeGlow(t, reputation) {
  if (moodOf(reputation) !== "good") return 0;
  const k = (reputation - FAITH.good) / (FAITH.limit - FAITH.good);
  const pulse = 0.75 + 0.25 * Math.sin((2 * Math.PI * t) / TEMPLE.glowMs);
  return (0.65 + 0.35 * Math.min(1, k)) * pulse;
}
