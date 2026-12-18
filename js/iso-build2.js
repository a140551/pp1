// アイソメの建物の形 2（アイソメの見本 samp/mockups-iso の写し。座標と描く道具は iso.js）
// 建物の形（追加）: 時代ごとの建物の種類をふやす。どれも区画 (u0,v0)-(u1,v1) の内側に建て、地面の高さ Z に立てる
// 見える面は手前の左（V = v1）と手前の右（U = u1）。奥のものから先に描く
import { P, rr, rnd, pick, mix, fp, fpRaw, ell, ln, lnp, quad, box3, roof, wing, cyl, wall, shadow, litFace, tint, NIGHT, LIGHTS } from "./iso.js";
import { faceV, faceU, windows, smoke, chimney, car, person, mansard } from "./iso-build.js";
import * as X from "./iso-extra.js";

const along = (u0, v0, u1, v1) => (u1 - u0 >= v1 - v0 ? 1 : 7);

// ごつごつした小山（岩・ボタ山・土の山）
export function mound(g, U, V, Z, r, h, c) {
  const n = 9;
  const base = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832;
    const k = rr(0.8, 1.15);
    base.push([U + Math.cos(a) * r * k, V + Math.sin(a) * r * k]);
  }
  const ap = [U - r * 0.15, V - r * 0.15, Z + h];
  for (let i = 0; i < n; i++) {
    const a = base[i];
    const b = base[(i + 1) % n];
    // 面の向き（外向きの法線と、上向きの成分）
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const mx = (a[0] + b[0]) / 2 - ap[0];
    const my = (a[1] + b[1]) / 2 - ap[1];
    let nx = ey;
    let ny = -ex;
    if (nx * mx + ny * my < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (nx + ny < -0.2 * Math.hypot(nx, ny)) continue;
    const L = Math.hypot(mx, my) || 1;
    fp(g, [...P(a[0], a[1], Z), ...P(b[0], b[1], Z), ...P(ap[0], ap[1], ap[2])], litFace(c, nx / L, ny / L, (r / h) * 0.9));
  }
}

// ===== 古代 =====
// 中庭のある日干し煉瓦の家（奥と左に棟、手前は低い塀）
export function courtyardHouse(g, u0, v0, u1, v1, Z, c = 0xc8a070) {
  const d = Math.min(u1 - u0, v1 - v0) * 0.36;
  const h = rr(3.8, 4.6);
  const top = mix(c, 0xffffff, 0.25);
  shadow(g, u0, v0, u1, v1, Z, h);
  box3(g, u0, v0, u1, v0 + d, Z, Z + h, c, top);
  box3(g, u0, v0 + d, u0 + d, v1, Z, Z + h, c, top);
  quad(g, u0 + d, v0 + d, u1, v1, Z + 0.05, mix(c, 0x8a7a50, 0.35));
  const [x, y] = P(u0 + d + (u1 - u0 - d) * 0.45, v0 + d + (v1 - v0 - d) * 0.4, Z);
  ell(g, x, y - 1.2, 1.5, 1.1, 0x5a8a3a);
  ell(g, x - 0.4, y - 1.6, 0.8, 0.6, 0x7aaa4a);
  faceV(g, u0 + d * 0.25, u0 + d * 0.7, v1, Z, Z + 2.4, 0x3a2416);
  faceU(g, u1, v0 + d * 0.3, v0 + d * 0.62, Z + 2, Z + 3, 0x2a1c12, 0.8);
  // 手前の低い塀と戸口
  box3(g, u0 + d, v1 - 0.8, u1, v1, Z, Z + 1.8, c, top);
  box3(g, u1 - 0.8, v0 + d, u1, v1 - 0.8, Z, Z + 1.8, mix(c, 0x101820, 0.12), top);
  faceV(g, u0 + d + 1.2, u0 + d + 2.8, v1, Z, Z + 1.8, 0x3a2416);
  // 屋上の日よけ
  if (rnd() < 0.6) fp(g, [...P(u0 + 1, v0 + 1, Z + h + 2), ...P(u0 + 4, v0 + 1, Z + h + 2), ...P(u0 + 4, v0 + d - 1, Z + h + 1.5), ...P(u0 + 1, v0 + d - 1, Z + h + 1.5)], 0xd8c08a, 0.9);
}
// 焼き物の窯（ドームの窯・火の口・つぼ）
export function kiln(g, U, V, Z) {
  for (let k = 0; k < 4; k++) cyl(g, U - 3.2 + k * 1.4, V - 3.4, 0.55, Z, 1.2, pick([0xb86a3a, 0xa85a2a, 0xc88a5a]), null, "flat");
  cyl(g, U, V, 2.6, Z, 2, 0xb07a52, null, "dome", 0xa06a42);
  faceV(g, U - 0.7, U + 0.7, V + 2.55, Z, Z + 1.3, 0x2a1408);
  const [x, y] = P(U, V + 2.6, Z + 0.5);
  ell(g, x, y, 0.8, 0.45, 0xffa040, 0.95);
  ell(g, x, y, 2.2, 1.1, 0xff8a30, 0.22);
  smoke(g, U, V, Z + 5.4, 6, 0xcfcfcf, 0.8);
}
// 井戸（石の輪・水・木の枠と桶）
export function well(g, U, V, Z) {
  cyl(g, U, V, 1.4, Z, 1.1, 0x9a9080, null, null);
  const [x, y] = P(U, V, Z + 1.1);
  ell(g, x, y, 1.2, 0.6, 0x1a2a30);
  const a = P(U - 1.3, V + 0.2, Z);
  const b = P(U - 1.3, V + 0.2, Z + 3.4);
  const c = P(U + 1.3, V - 0.2, Z);
  const d = P(U + 1.3, V - 0.2, Z + 3.4);
  ln(g, 0.5, 0x5a3a20, 1, ...a, ...b);
  ln(g, 0.5, 0x5a3a20, 1, ...c, ...d);
  ln(g, 0.5, 0x5a3a20, 1, ...b, ...d);
  const m = P(U, V, Z + 3.4);
  ln(g, 0.25, 0x3a2a1a, 0.9, m[0], m[1], m[0], m[1] + 2.2);
  g.rect(m[0] - 0.45, m[1] + 2.2, 0.9, 0.8).fill({ color: tint(0x7a5a3a) });
}
// 見張りのやぐら（4本の柱と台と屋根）
export function watchTower(g, U, V, Z, h = 9) {
  shadow(g, U - 2, V - 2, U + 2, V + 2, Z, h + 3);
  for (const [a, b] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) ln(g, 0.6, 0x5a3a20, 1, ...P(U + a, V + b, Z), ...P(U + a * 0.75, V + b * 0.75, Z + h));
  ln(g, 0.35, 0x4a2e18, 0.8, ...P(U - 1.7, V + 1.7, Z), ...P(U + 1.4, V + 1.4, Z + h * 0.6));
  ln(g, 0.35, 0x4a2e18, 0.8, ...P(U + 1.7, V + 1.7, Z), ...P(U + 1.4, V - 1.4, Z + h * 0.6));
  box3(g, U - 2, V - 2, U + 2, V + 2, Z + h, Z + h + 0.9, 0x7a5a38);
  for (const [a, b] of [[-1.8, 1.8], [1.8, 1.8], [1.8, -1.8]]) ln(g, 0.4, 0x5a3a20, 1, ...P(U + a, V + b, Z + h + 0.9), ...P(U + a, V + b, Z + h + 2.6));
  cyl(g, U, V, 2.3, Z + h + 2.6, 0.4, 0x8a6a48, null, "cone", 0xc8a85a);
}
// 長屋（低い壁と大きな草ぶきの屋根）
export function longhouse(g, u0, v0, u1, v1, Z) {
  const h = 2.4;
  const c = pick([0x9a7a52, 0x8a6a48, 0xa88a60]);
  shadow(g, u0, v0, u1, v1, Z, h + 4);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  if (u1 - u0 >= v1 - v0) faceV(g, u0 + (u1 - u0) * 0.45, u0 + (u1 - u0) * 0.58, v1, Z, Z + 2.1, 0x2a1c12);
  else faceU(g, u1, v0 + (v1 - v0) * 0.42, v0 + (v1 - v0) * 0.56, Z, Z + 2.1, 0x2a1c12);
  roof(g, u0, v0, u1, v1, Z + h, along(u0, v0, u1, v1), c, pick([0xc0a060, 0xb89a58, 0xc8a868]));
  smoke(g, (u0 + u1) / 2, (v0 + v1) / 2, Z + h + 4.5, 4, 0xd0d0d0, 0.6);
}

// ===== 中世・近世 =====
// 宿屋（石の1階に木組みの上の階が張り出す。看板）
export function inn(g, u0, v0, u1, v1, Z) {
  const fl = 3.3;
  const h = 3 * fl;
  const c = pick([0xeadcc0, 0xf0e6d0, 0xe8d4b0]);
  shadow(g, u0, v0, u1, v1, Z, h + 5);
  box3(g, u0, v0, u1 - 0.6, v1 - 0.6, Z, Z + fl, 0xb0a28a);
  box3(g, u0, v0, u1, v1, Z + fl, Z + h, c);
  const bc = 0x4a3020;
  for (let k = 0; k <= 4; k++) {
    const u = u0 + ((u1 - u0) * k) / 4;
    ln(g, 0.6, bc, 0.9, ...P(u, v1, Z + fl), ...P(u, v1, Z + h));
    const v = v1 - ((v1 - v0) * k) / 4;
    ln(g, 0.6, bc, 0.8, ...P(u1, v, Z + fl), ...P(u1, v, Z + h));
  }
  ln(g, 0.6, bc, 0.9, ...P(u0, v1, Z + 2 * fl), ...P(u1, v1, Z + 2 * fl));
  ln(g, 0.6, bc, 0.8, ...P(u1, v1, Z + 2 * fl), ...P(u1, v0, Z + 2 * fl));
  windows(g, u0, v0, u1, v1, Z + fl, Z + h, { fl, cw: 2.8, c: 0x2a3442, lit: 0.6 });
  windows(g, u0, v0, u1 - 0.6, v1 - 0.6, Z, Z + fl, { fl, cw: 3.4, c: 0x2a2418, lit: 0.7 });
  faceV(g, u0 + (u1 - u0) * 0.4, u0 + (u1 - u0) * 0.58, v1 - 0.6, Z, Z + 2.6, 0x3a2618);
  roof(g, u0, v0, u1, v1, Z + h, along(u0, v0, u1, v1), c, pick([0x8a3a24, 0x6a4a3a, 0x9a5a3a]));
  // 看板（腕木につるす）とたる
  ln(g, 0.4, 0x2a1a10, 1, ...P(u0 + 1.2, v1, Z + fl + 1.2), ...P(u0 + 1.2, v1 + 2.2, Z + fl + 1.2));
  const s = P(u0 + 1.2, v1 + 1.8, Z + fl - 0.2);
  g.rect(s[0] - 0.9, s[1] - 1.2, 1.8, 1.4).fill({ color: tint(0xc8a040) });
  cyl(g, u1 - 1.4, v1 - 1.6, 0.6, Z, 1.2, 0x7a5232, null, null);
}
// 鍛冶屋（石の小屋・開いた作業場の炉の火・煙突の煙）
export function smithy(g, u0, v0, u1, v1, Z) {
  const h = 4;
  const c = pick([0xa89e8a, 0x9a907c, 0xb4a890]);
  shadow(g, u0, v0, u1, v1, Z, h + 3);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  const m0 = u0 + (u1 - u0) * 0.2;
  const m1 = u0 + (u1 - u0) * 0.75;
  faceV(g, m0, m1, v1, Z, Z + 3, 0x1e1610);
  const f = P((m0 + m1) / 2, v1, Z + 0.9);
  ell(g, f[0], f[1], 1.2, 0.6, 0xff9a40, 0.95);
  ell(g, f[0], f[1], 2.6, 1.3, 0xff8a30, 0.25);
  roof(g, u0, v0, u1, v1, Z + h, along(u0, v0, u1, v1), c, 0x5a5048);
  const cu = u0 + 1.4;
  const cv = v0 + 1.4;
  const top = Z + h + Math.min(u1 - u0, v1 - v0) * 0.5 + 2.4;
  box3(g, cu - 0.8, cv - 0.8, cu + 0.8, cv + 0.8, Z + h, top, 0x7a6a5a);
  smoke(g, cu, cv, top + 1, 7, 0x8a8a8a, 1);
}
// 納屋（板張りの大きな納屋と、X の筋かいの大戸）
export function barn(g, u0, v0, u1, v1, Z) {
  const c = pick([0x9a3a2a, 0x8a5a3a, 0x7a6a50, 0xa04a32]);
  const h = 4.6;
  shadow(g, u0, v0, u1, v1, Z, h + 6);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  const longU = u1 - u0 >= v1 - v0;
  if (longU) {
    for (let u = u0 + 1; u < u1; u += 1.2) ln(g, 0.25, 0x2a1a10, 0.3, ...P(u, v1, Z), ...P(u, v1, Z + h));
    const d0 = u0 + (u1 - u0) * 0.36;
    const d1 = u0 + (u1 - u0) * 0.64;
    faceV(g, d0, d1, v1, Z, Z + h * 0.85, mix(c, 0x101010, 0.25));
    ln(g, 0.4, 0xe8e0d0, 0.8, ...P(d0, v1, Z), ...P(d1, v1, Z + h * 0.85));
    ln(g, 0.4, 0xe8e0d0, 0.8, ...P(d1, v1, Z), ...P(d0, v1, Z + h * 0.85));
  } else {
    const d0 = v0 + (v1 - v0) * 0.36;
    const d1 = v0 + (v1 - v0) * 0.64;
    faceU(g, u1, d0, d1, Z, Z + h * 0.85, mix(c, 0x101010, 0.45));
    ln(g, 0.4, 0xe8e0d0, 0.7, ...P(u1, d1, Z), ...P(u1, d0, Z + h * 0.85));
    ln(g, 0.4, 0xe8e0d0, 0.7, ...P(u1, d0, Z), ...P(u1, d1, Z + h * 0.85));
  }
  roof(g, u0, v0, u1, v1, Z + h, longU ? 1 : 7, c, pick([0x5a5048, 0x6a5a4a, 0x4a4a50]));
}
// ギルドホール（石の3階・1階のアーケード・段のある破風）
export function guildHall(g, u0, v0, u1, v1, Z) {
  const c = pick([0xc8b89a, 0xb8a88a, 0xd0c0a0]);
  const fl = 4;
  const h = 3 * fl;
  shadow(g, u0, v0, u1, v1, Z, h + 8);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  const n = Math.max(3, Math.round((u1 - u0) / 3.2));
  for (let k = 0; k < n; k++) {
    const a = u0 + ((u1 - u0) * (k + 0.15)) / n;
    const b = u0 + ((u1 - u0) * (k + 0.85)) / n;
    fp(g, [...P(a, v1, Z), ...P(b, v1, Z), ...P(b, v1, Z + 2.4), ...P((a + b) / 2, v1, Z + 3.3), ...P(a, v1, Z + 2.4)], 0x2a2418, 0.9);
  }
  windows(g, u0, v0, u1, v1, Z + fl, Z + h, { fl, cw: 2.6, c: 0x2a3442, tall: 0.6, lit: 0.5 });
  roof(g, u0, v0, u1 - 1.4, v1, Z + h, 1, c, 0x6a5a50);
  const mv = (v0 + v1) / 2;
  const W = (v1 - v0) / 2;
  const gh = W * 1.1;
  const st = 4;
  for (let s = 0; s < st; s++) {
    const w = W * (1 - s / st);
    const z0 = Z + h + (gh * s) / st;
    const z1 = Z + h + (gh * (s + 1)) / st;
    fp(g, [...P(u1, mv + w, z0), ...P(u1, mv - w, z0), ...P(u1, mv - w, z1), ...P(u1, mv + w, z1)], mix(c, 0x101820, 0.4));
  }
  faceU(g, u1, mv - 0.7, mv + 0.7, Z + h + gh * 0.3, Z + h + gh * 0.62, 0x2a3442);
  // 旗
  const [x, y] = P(u1, mv, Z + h + gh);
  ln(g, 0.35, 0x3a3a3a, 1, x, y, x, y - 5);
  fp(g, [x, y - 5, x + 3, y - 4.2, x, y - 3.4], pick([0xc0392b, 0x2a5aa0, 0xe0a030]));
}
// 段のある破風の家（手前の左の面が破風）
export function stepGableHouse(g, u0, v0, u1, v1, Z) {
  const c = pick([0xa8553a, 0x9a4a32, 0xb87a5a, 0xd8c8a8, 0x8a6a5a, 0xe0d0b0]);
  const fl = 3.3;
  const h = (rnd() < 0.5 ? 3 : 2) * fl;
  shadow(g, u0, v0, u1, v1, Z, h + 6);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  windows(g, u0, v0, u1, v1, Z, Z + h, { fl, cw: 2.3, c: 0x2a3442, fr: 0xf0e8d8, tall: 0.55, lit: 0.5 });
  faceV(g, u0 + (u1 - u0) * 0.38, u0 + (u1 - u0) * 0.62, v1, Z, Z + 2.6, 0x3a2618);
  roof(g, u0, v0, u1, v1 - 1.3, Z + h, 7, c, pick([0x5a4a48, 0x8a3a24, 0x4a5058]));
  const mu = (u0 + u1) / 2;
  const Wd = (u1 - u0) / 2;
  const gh = Wd * 1.25;
  const st = 4;
  for (let s = 0; s < st; s++) {
    const w = Wd * (1 - s / st);
    const z0 = Z + h + (gh * s) / st;
    const z1 = Z + h + (gh * (s + 1)) / st;
    fp(g, [...P(mu - w, v1, z0), ...P(mu + w, v1, z0), ...P(mu + w, v1, z1), ...P(mu - w, v1, z1)], mix(c, 0xffffff, 0.06));
  }
  faceV(g, mu - 0.5, mu + 0.5, v1, Z + h + gh * 0.25, Z + h + gh * 0.55, 0x2a3442);
  ln(g, 0.4, 0x3a2a1a, 1, ...P(mu, v1, Z + h + gh * 0.72), ...P(mu, v1 + 1.4, Z + h + gh * 0.72));
}
// 館と庭園（奥に館と両側の棟、手前に刈り込みの庭と噴水）
export function manor(g, u0, v0, u1, v1, Z, season = "summer") {
  const W = u1 - u0;
  const D = v1 - v0;
  const c = pick([0xe8dcc0, 0xf0e4cc, 0xd8c8a8]);
  const rc = pick([0x4a5560, 0x5a4a48, 0x3f4a55]);
  const gv0 = v0 + D * 0.46;
  const win = season === "winter";
  quad(g, u0, gv0, u1, v1, Z + 0.05, win ? 0xe0e6ea : 0x5f9a42);
  const mu = (u0 + u1) / 2;
  const mv = gv0 + (v1 - gv0) / 2;
  quad(g, mu - 1, gv0, mu + 1, v1, Z + 0.08, 0xd8ccaa);
  quad(g, u0 + 1, mv - 0.8, u1 - 1, mv + 0.8, Z + 0.08, 0xd8ccaa);
  for (const [a, b] of [[u0 + 2, mu - 2], [mu + 2, u1 - 2]])
    for (const [cq, dq] of [[gv0 + 1.8, mv - 1.8], [mv + 1.8, v1 - 1.8]]) {
      if (b - a < 2 || dq - cq < 2) continue;
      box3(g, a, cq, b, dq, Z, Z + 0.8, 0x3f7a32, 0x4f8a3a);
      quad(g, a + 0.8, cq + 0.8, b - 0.8, dq - 0.8, Z + 0.82, win ? 0xe8eef2 : pick([0xc85a6a, 0xe0b040, 0x7a5aa0, 0xd88aa0]));
    }
  const [fx, fy] = P(mu, mv, Z + 0.4);
  ell(g, fx, fy, 2.4, 1.2, 0xd0ccc0);
  ell(g, fx, fy, 1.7, 0.85, win ? 0xc8dce8 : 0x5a9ac0);
  ln(g, 0.5, 0xeaf6ff, 0.8, fx, fy, fx, fy - 2.4);
  const o = { st: 1, fl: 4.2, cw: 2.6, lit: 0.4, gc: 0x2a3442 };
  const bh = 8.5;
  const bv1 = gv0 - 1;
  wing(g, u0 + 1, v0 + 1, u0 + W * 0.26, bv1 + 3, Z, bh - 2, c, o, 2, rc);
  wing(g, u0 + W * 0.26, v0 + 1, u1 - W * 0.26, bv1, Z, bh, c, o, 2, rc);
  faceV(g, mu - 1.2, mu + 1.2, bv1, Z, Z + 3.4, 0x3a2a1c);
  fp(g, [...P(mu - 3, bv1 + 0.2, Z + bh - 1), ...P(mu + 3, bv1 + 0.2, Z + bh - 1), ...P(mu, bv1 + 0.2, Z + bh + 2)], mix(c, 0xffffff, 0.2));
  wing(g, u1 - W * 0.26, v0 + 1, u1 - 1, bv1 + 3, Z, bh - 2, c, o, 2, rc);
}
// ドームの教会（十字の形・交差部の高い胴と丸屋根・正面の破風）
export function domeChurch(g, u0, v0, u1, v1, Z, c = pick([0xe8dcc4, 0xf0e8d8, 0xd8ccb4])) {
  const W = u1 - u0;
  const D = v1 - v0;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const h = 10;
  const rc = 0x5a6a78;
  const nv0 = mv - D * 0.22;
  const nv1 = mv + D * 0.22;
  const tu0 = mu - W * 0.16;
  const tu1 = mu + W * 0.16;
  shadow(g, u0, v0, u1, v1, Z, h + 20);
  const o = { st: 4, fl: h * 0.75, cw: 3.4, lit: 0.45, gc: 0x34405a };
  wing(g, tu0, v0, tu1, nv0, Z, h, c, o, 7, rc);
  wing(g, u0, nv0, u1, nv1, Z, h, c, o, 1, rc);
  wing(g, tu0, nv1, tu1, v1, Z, h, c, o, 7, rc);
  // 正面の破風と戸口（手前の右）
  fp(g, [...P(u1, nv1, Z + h), ...P(u1, nv0, Z + h), ...P(u1, mv, Z + h + 4)], mix(c, 0xffffff, 0.15));
  faceU(g, u1, mv - 1.4, mv + 1.4, Z, Z + 4.4, 0x3a2a1c);
  // 交差部の胴と丸屋根と頂の塔
  const r = D * 0.2;
  const zb = Z + h + D * 0.22 * 0.8;
  cyl(g, mu, mv, r, zb, 4, c, { fl: 4, lit: 0.4, gc: 0x34405a }, "dome", 0x6a9a96);
  const [x, y] = P(mu, mv, zb + 4);
  const tz = y - r * 1.414;
  g.rect(x - 0.8, tz - 2.6, 1.6, 2.6).fill({ color: tint(mix(c, 0xffffff, 0.2)) });
  fp(g, [x - 1.1, tz - 2.6, x + 1.1, tz - 2.6, x, tz - 5], 0x6a9a96);
  ln(g, 0.4, 0xe8d8a0, 1, x, tz - 5, x, tz - 7.5);
}

// ===== 近代 =====
// 百貨店（5階・店先のひさし・角の丸屋根の塔・看板）
export function deptStore(g, u0, v0, u1, v1, Z) {
  const c = pick([0xe8dcc8, 0xd8c8a8, 0xc8b49a, 0xe0d0c0]);
  const fl = 4;
  const h = 5 * fl;
  shadow(g, u0, v0, u1, v1, Z, h + 6);
  const o = { st: 4, fl, cw: 3, lit: 0.5, gc: 0x2a3442, sh: true };
  wall(g, u0, u1, v1, v1, Z, Z + h, mix(c, 0xffffff, 0.1), o);
  wall(g, u1, u1, v1, v0, Z, Z + h, mix(c, 0x101820, 0.5), o);
  quad(g, u0, v0, u1, v1, Z + h, mix(c, 0xffffff, 0.35));
  box3(g, u0 - 0.3, v1 - 0.6, u1 + 0.3, v1 + 0.3, Z + h - 0.8, Z + h + 0.4, mix(c, 0xffffff, 0.2));
  box3(g, u1 - 0.6, v0 - 0.3, u1 + 0.3, v1 + 0.3, Z + h - 0.8, Z + h + 0.4, mix(c, 0x101820, 0.3));
  cyl(g, u1 - 3, v1 - 3, 3, Z + h, 4.5, c, { fl: 4.5, lit: 0.5, gc: 0x2a3442 }, "dome", 0x5a8a7a);
  const [x, y] = P(u0 + (u1 - u0) * 0.45, v1 + 0.4, Z + h - 2.6);
  g.rect(x - 5, y - 1.2, 10, 2.4).fill({ color: tint(pick([0x8a2a2a, 0x2a4a7a, 0x2a6a4a])) });
  g.rect(x - 4, y - 0.4, 8, 0.6).fill({ color: tint(0xf0e0b0) });
}
// 発電所（奥に並ぶ煙突と、大きな煉瓦の建屋）
export function powerStation(g, u0, v0, u1, v1, Z) {
  const n = 3;
  for (let k = 0; k < n; k++) chimney(g, u0 + 4 + (k * (u1 - u0 - 8)) / (n - 1), v0 + 2.5, Z, 36, true);
  wing(g, u0, v0 + 5, u1, v1, Z, 13, 0x9a5a42, { st: 4, fl: 6.5, cw: 3, lit: 0.3, gc: 0x2a3442 }, 1, 0x5a5a60);
}

// ===== 現代 =====
// ガラスのオフィス（低い基壇の上にガラスの箱。縦の桟・屋上のヘリポートか冠）
export function glassOffice(g, u0, v0, u1, v1, Z, h = 40) {
  const gc = pick([0x3a6a8a, 0x2a5a7a, 0x4a7a9a, 0x3a5a6a, 0x5a8aa0, 0x2a6a6a]);
  shadow(g, u0, v0, u1, v1, Z, h);
  box3(g, u0, v0, u1, v1, Z, Z + 4, 0x8a9098);
  faceV(g, u0 + 2, u1 - 2, v1, Z + 0.3, Z + 3.2, 0x2a3a4a, 0.85);
  const a0 = u0 + 1;
  const a1 = u1 - 1;
  const b0 = v0 + 1;
  const b1 = v1 - 1;
  wall(g, a0, a1, b1, b1, Z + 4, Z + h, mix(gc, 0xffffff, 0.15), { st: 2, fl: 3.6, cw: 3, lit: 0.25, gc: mix(gc, 0x0a1a2a, 0.4) });
  wall(g, a1, a1, b1, b0, Z + 4, Z + h, mix(gc, 0x101820, 0.45), { st: 2, fl: 3.6, cw: 3, lit: 0.25, gc: mix(gc, 0x0a1a2a, 0.6) });
  for (let u = a0 + 2.2; u < a1 - 0.5; u += 2.2) ln(g, 0.3, 0xdfe8ee, 0.45, ...P(u, b1, Z + 4), ...P(u, b1, Z + h));
  for (let v = b0 + 2.2; v < b1 - 0.5; v += 2.2) ln(g, 0.3, 0xa8b8c4, 0.35, ...P(a1, v, Z + 4), ...P(a1, v, Z + h));
  // 空の映り込み
  fp(g, [...P(a0, b1, Z + h * 0.55), ...P(a0 + (a1 - a0) * 0.45, b1, Z + h), ...P(a0 + (a1 - a0) * 0.7, b1, Z + h), ...P(a0, b1, Z + h * 0.2)], 0xffffff, 0.1);
  quad(g, a0, b0, a1, b1, Z + h, mix(gc, 0xffffff, 0.5));
  const [x, y] = P((a0 + a1) / 2, (b0 + b1) / 2, Z + h + 0.1);
  if (rnd() < 0.5) {
    ell(g, x, y, Math.min(a1 - a0, b1 - b0) * 0.5, Math.min(a1 - a0, b1 - b0) * 0.25, 0x4a5058);
    ln(g, 0.5, 0xffffff, 0.9, x - 1.2, y - 0.6, x - 1.2, y + 0.6);
    ln(g, 0.5, 0xffffff, 0.9, x + 1.2, y - 0.6, x + 1.2, y + 0.6);
    ln(g, 0.5, 0xffffff, 0.9, x - 1.2, y, x + 1.2, y);
  } else {
    box3(g, a0 + 2, b0 + 2, a1 - 2, b1 - 2, Z + h, Z + h + 2.5, 0x9aa4ac);
    ln(g, 0.6, 0xdde4ea, 0.9, x, y, x, y - 12);
  }
}
// 段々の塔（3段に細くなり、頂に尖塔）
export function setbackTower(g, u0, v0, u1, v1, Z, h = 60) {
  const c = pick([0xd8d0c0, 0xc8c0b0, 0xb8b0a0, 0xe0d8c8, 0xc8b8a0]);
  shadow(g, u0, v0, u1, v1, Z, h + 10);
  let a = u0;
  let b = v0;
  let cc = u1;
  let d = v1;
  let z = Z;
  for (const f of [0.45, 0.32, 0.23]) {
    const th = h * f;
    const o = { st: 1, fl: 3.4, cw: 2, lit: 0.3, gc: 0x2a3442 };
    wall(g, a, cc, d, d, z, z + th, mix(c, 0xffffff, 0.1), o);
    wall(g, cc, cc, d, b, z, z + th, mix(c, 0x101820, 0.5), o);
    for (let u = a + 1.6; u < cc - 0.5; u += 3.2) ln(g, 0.4, mix(c, 0xffffff, 0.3), 0.6, ...P(u, d, z), ...P(u, d, z + th));
    quad(g, a, b, cc, d, z + th, mix(c, 0xffffff, 0.35));
    z += th;
    const ia = (cc - a) * 0.17;
    const ib = (d - b) * 0.17;
    a += ia;
    cc -= ia;
    b += ib;
    d -= ib;
  }
  const ap = P((a + cc) / 2, (b + d) / 2, z + h * 0.28);
  fp(g, [...P(a, d, z), ...P(cc, d, z), ...ap], mix(c, 0xffffff, 0.2));
  fp(g, [...P(cc, d, z), ...P(cc, b, z), ...ap], mix(c, 0x101820, 0.35));
}
// ホテル（基壇とプール・バルコニーの線・屋上の看板）
export function hotel(g, u0, v0, u1, v1, Z) {
  const c = pick([0xf0ece4, 0xe8e0d0, 0xd8e0e8, 0xf0e0d0]);
  const h = rr(30, 46);
  const sv0 = v0 + (v1 - v0) * 0.12;
  const sv1 = v0 + (v1 - v0) * 0.5;
  shadow(g, u0, v0, u1, v1, Z, h);
  box3(g, u0, v0, u1, v1, Z, Z + 4, 0xb8b4ac);
  const o = { st: 1, fl: 3.2, cw: 2.2, lit: 0.45, gc: 0x3a4a5a };
  wall(g, u0 + 2, u1 - 2, sv1, sv1, Z + 4, Z + h, mix(c, 0xffffff, 0.1), o);
  wall(g, u1 - 2, u1 - 2, sv1, sv0, Z + 4, Z + h, mix(c, 0x101820, 0.5), o);
  for (let z = Z + 7.2; z < Z + h - 1; z += 3.2) ln(g, 0.5, 0xffffff, 0.6, ...P(u0 + 2, sv1 + 0.4, z), ...P(u1 - 2, sv1 + 0.4, z));
  quad(g, u0 + 2, sv0, u1 - 2, sv1, Z + h, mix(c, 0xffffff, 0.4));
  quad(g, u0 + 2, sv1 + 2, u1 - 2, v1 - 2, Z + 4.05, 0xd8d4c8);
  quad(g, u0 + 4, sv1 + 4, u1 - 6, v1 - 4, Z + 4.1, NIGHT.on ? 0x2a7aa0 : 0x4ab8d8);
  for (let k = 0; k < 4; k++) {
    const [x, y] = P(u1 - 4, sv1 + 4 + k * 2.4, Z + 4.2);
    fp(g, [x - 1, y, x + 1, y - 0.5, x + 1.4, y + 0.2, x - 0.6, y + 0.7], 0xf0f0f0);
  }
  const [x, y] = P((u0 + u1) / 2, sv1, Z + h + 1.6);
  g.rect(x - 4.5, y - 1.4, 9, 2.4).fill({ color: tint(pick([0xc8302a, 0x2a4a8a, 0xd0a030])) });
}
// コンビニ（平屋・色の帯・ガラスの店先・駐車場と車）
export function conbini(g, u0, v0, u1, v1, Z) {
  const [c1, c2] = pick([[0x2a8a4a, 0xf0a020], [0x2a5ab0, 0xffffff], [0xe03a2a, 0xf0c020]]);
  const bu1 = u0 + (u1 - u0) * 0.58;
  quad(g, bu1, v0, u1, v1, Z + 0.05, 0x6a6e74);
  for (let v = v0 + 2.6; v < v1 - 1; v += 2.8) ln(g, 0.3, 0xffffff, 0.7, ...P(bu1 + 1, v, Z + 0.06), ...P(u1 - 1.5, v, Z + 0.06));
  const h = 4.2;
  shadow(g, u0, v0, bu1, v1, Z, h);
  box3(g, u0, v0, bu1, v1, Z, Z + h, 0xf0f0ec);
  faceV(g, u0, bu1, v1, Z + h - 1.3, Z + h - 0.55, c1);
  faceV(g, u0, bu1, v1, Z + h - 0.55, Z + h, c2);
  faceU(g, bu1, v0, v1, Z + h - 1.3, Z + h - 0.55, mix(c1, 0x101820, 0.3));
  faceU(g, bu1, v0, v1, Z + h - 0.55, Z + h, mix(c2, 0x101820, 0.3));
  faceU(g, bu1, v0 + 1, v1 - 1, Z + 0.3, Z + 2.8, NIGHT.on ? 0xfff0c0 : 0x9ac8e0, 0.9);
  faceV(g, u0 + 1, bu1 - 1, v1, Z + 0.3, Z + 2.8, NIGHT.on ? 0xfff0c0 : 0xbfe0f0, 0.9);
  for (let k = 0; k < 2; k++) if (rnd() < 0.8) car(g, (bu1 + u1) / 2, v0 + 4 + k * 5.6, Z, true);
}
// 電波塔（細い柱・展望台・赤白のアンテナ）
export function tvTower(g, U, V, Z, h = 95) {
  shadow(g, U - 4, V - 4, U + 4, V + 4, Z, h * 0.5);
  cyl(g, U, V, 3.4, Z, 6, 0xb8bcc0, null, null);
  cyl(g, U, V, 1.7, Z + 6, h * 0.66, 0xe8ecef, null, null);
  cyl(g, U, V, 5.2, Z + 6 + h * 0.66, 3.6, 0xd8dce0, { fl: 3.6, lit: 0.6, gc: 0x2a3a4a }, null);
  cyl(g, U, V, 1.1, Z + 9.6 + h * 0.66, h * 0.12, 0xe8ecef, null, null);
  const zt = Z + 9.6 + h * 0.78;
  const n = 6;
  for (let k = 0; k < n; k++) {
    const a = P(U, V, zt + (k * h * 0.2) / n);
    const b = P(U, V, zt + ((k + 1) * h * 0.2) / n);
    ln(g, 0.8 - k * 0.08, k % 2 ? 0xffffff : 0xd0302a, 1, ...a, ...b);
  }
  if (NIGHT.on) {
    const [x, y] = P(U, V, zt + h * 0.2);
    ell(g, x, y, 1.2, 1.2, 0xff4030);
    LIGHTS.push([x - 1, y - 1, x + 1, y - 1, x + 1, y + 1, x - 1, y + 1]);
  }
}
// 陸上競技場（トラック・芝・奥のスタンド）
export function sportsField(g, u0, v0, u1, v1, Z, season = "summer") {
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const ru = (u1 - u0) / 2 - 1;
  const rv = (v1 - v0) / 2 - 1;
  const oval = (r1, r2) => {
    const p = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * 6.2832;
      const s = Math.abs(Math.cos(a)) > 0.6 ? 1 : 0.94;
      p.push(...P(mu + Math.cos(a) * r1, mv + Math.sin(a) * r2 * s, Z + 0.06));
    }
    return p;
  };
  quad(g, u0, v0, u1, v1, Z + 0.04, season === "winter" ? 0xdde4ea : 0x6aa048);
  fp(g, oval(ru, rv), 0xb85a3a);
  fp(g, oval(ru - 2.6, rv - 2.6), season === "winter" ? 0xe4eaee : 0x5a9a3a);
  for (const k of [0.8, 1.6]) {
    const p = oval(ru - k, rv - k);
    lnp(g, [...p, p[0], p[1]], 0.18, 0xffffff, 0.55);
  }
  const p = oval(ru - 2.6, rv - 2.6);
  lnp(g, [...p, p[0], p[1]], 0.25, 0xffffff, 0.7);
  ln(g, 0.25, 0xffffff, 0.7, ...P(mu, mv - rv + 2.6, Z + 0.07), ...P(mu, mv + rv - 2.6, Z + 0.07));
  // 奥のスタンド（段）
  for (let k = 0; k < 3; k++) box3(g, mu - ru * 0.55, v0 - 0.5 + k * 1.1, mu + ru * 0.55, v0 + 0.6 + k * 1.1, Z, Z + 3 - k, mix(0x9aa0a8, 0xffffff, k * 0.1));
  fp(g, [...P(mu - ru * 0.55, v0 - 0.5, Z + 5), ...P(mu + ru * 0.55, v0 - 0.5, Z + 5), ...P(mu + ru * 0.55, v0 + 2.2, Z + 4.2), ...P(mu - ru * 0.55, v0 + 2.2, Z + 4.2)], 0xe8ecef, 0.95);
}

// ===== 谷の奥（道の行き先）=====
// 石切り場（奥ほど高い段に切った岩と、切り出した石・人）
export function quarry(g, u0, v0, u1, v1, Z) {
  const st = 4;
  const D = v1 - v0;
  for (let k = 0; k < st; k++) {
    const a = v0 + (D * 0.6 * k) / st;
    const b = v0 + (D * 0.6 * (k + 1)) / st;
    box3(g, u0 + k * 0.8, a, u1 - k * 0.5, b, Z, Z + (st - k) * 2.2, mix(0xcfc2a4, 0x8a7a60, k * 0.08), mix(0xe0d4b8, 0xffffff, 0.1));
  }
  quad(g, u0, v0 + D * 0.6, u1, v1, Z + 0.05, 0xc8bc9c);
  for (let k = 0; k < 6; k++) {
    const u = rr(u0 + 1.5, u1 - 3);
    const v = rr(v0 + D * 0.66, v1 - 2);
    box3(g, u, v, u + rr(1.6, 2.6), v + rr(1.2, 1.8), Z, Z + rr(1, 1.6), 0xd8cab0);
  }
  for (let k = 0; k < 2; k++) {
    const u = rr(u0 + 2, u1 - 2);
    const v = rr(v0 + D * 0.7, v1 - 1);
    person(g, u, v, Z, pick([0xe0d0b0, 0x8a5a3a]));
  }
}
// 鉱山（岩の山に木の枠の坑口・ボタ山・小屋・トロッコの線路）
export function mineEntrance(g, U, V, Z) {
  mound(g, U - 2, V - 4, Z, 8, 9, 0x8a7e6e);
  const a = P(U - 1.4, V + 2.6, Z);
  const b = P(U + 1.4, V + 2.6, Z);
  const c = P(U + 1.4, V + 2.6, Z + 3.4);
  const d = P(U - 1.4, V + 2.6, Z + 3.4);
  fp(g, [...a, ...b, ...c, ...d], 0x14100c);
  ln(g, 0.7, 0x6a4a2a, 1, ...a, ...d);
  ln(g, 0.7, 0x6a4a2a, 1, ...b, ...c);
  ln(g, 0.8, 0x6a4a2a, 1, d[0] - 0.6, d[1], c[0] + 0.6, c[1]);
  for (const f of [-0.45, 0.45]) ln(g, 0.35, 0x5a5048, 0.9, ...P(U + f, V + 2.6, Z + 0.05), ...P(U + f, V + 11, Z + 0.05));
  box3(g, U - 0.9, V + 7, U + 0.9, V + 8.6, Z + 0.3, Z + 1.5, 0x6a5040);
  mound(g, U + 8, V + 2, Z, 4.2, 3.6, 0x5a5650);
  box3(g, U - 9, V + 3, U - 4, V + 7, Z, Z + 3.2, 0x8a6a48);
  roof(g, U - 9, V + 3, U - 4, V + 7, Z + 3.2, 1, 0x8a6a48, 0x5a5048);
}
// 立坑（鉄骨の櫓と車輪・巻き上げ小屋と煙突・ボタ山）
export function pithead(g, U, V, Z) {
  chimney(g, U - 9, V - 6, Z, 26, true);
  wing(g, U - 11, V - 4, U - 3, V + 4, Z, 7, 0x9a5a42, { st: 1, fl: 3.5, cw: 2.4, lit: 0.3, gc: 0x2a3442 }, 1, 0x4a4a50);
  const h = 17;
  const c = 0x3a3e44;
  for (const [a, b] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) ln(g, 0.7, c, 1, ...P(U + a, V + b, Z), ...P(U + a * 0.35, V + b * 0.35, Z + h));
  for (let k = 1; k < 4; k++) {
    const z = Z + (h * k) / 4;
    const s = 2.6 * (1 - (0.65 * k) / 4);
    lnp(g, [...P(U - s, V + s, z), ...P(U + s, V + s, z), ...P(U + s, V - s, z)], 0.45, c, 0.9);
  }
  ln(g, 0.7, c, 1, ...P(U - 4, V, Z + 6), ...P(U, V, Z + h));
  const [x, y] = P(U, V, Z + h + 1.8);
  g.circle(x, y, 2.4).stroke({ width: 0.6, color: tint(c) });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI;
    ln(g, 0.3, c, 0.9, x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, x - Math.cos(a) * 2.4, y - Math.sin(a) * 2.4);
  }
  mound(g, U + 9, V + 5, Z, 6, 7, 0x3e3c3a);
}
// 天文台（白い丸屋根とスリット・研究棟・小さな丸屋根）
export function observatory(g, U, V, Z) {
  wing(g, U - 10, V - 3, U - 3, V + 3, Z, 4.2, 0xe8ecef, { st: 1, fl: 4, cw: 2.2, lit: 0.5, gc: 0x2a3a4a }, 0, 0xc0c4c8);
  const r = 4.4;
  cyl(g, U + 1, V, r, Z, 5.2, 0xe8ecef, null, "dome", 0xf4f6f8);
  const [x, y] = P(U + 1, V, Z + 5.2);
  const R = r * 1.414;
  fp(g, [x - 0.2, y - R, x + 1.4, y - R + 0.2, x + 2.4, y - R * 0.2, x + 0.8, y - R * 0.15], 0x26323e);
  cyl(g, U - 5, V + 6.5, 2.2, Z, 3, 0xe8ecef, null, "dome", 0xf4f6f8);
  ln(g, 0.5, 0xc8ccd0, 1, ...P(U - 8, V + 7, Z), ...P(U - 8, V + 7, Z + 9));
}

// ----- 城壁の門楼と水門 -----
// 壁の面（alongU なら V = 一定の面、そうでなければ U = 一定の面）に、(s, z) の点で多角形を貼る
function facePoly(g, alongU, f, pts, c, a = 1) {
  fp(g, pts.flatMap(([s, z]) => (alongU ? P(s, f, z) : P(f, s, z))), c, a);
}
function faceLine(g, alongU, f, pts, w, c, a = 1) {
  lnp(g, pts.flatMap(([s, z]) => (alongU ? P(s, f, z) : P(f, s, z))), w, c, a);
}
// 半円のアーチの形（s の中心 sc、幅 aw、足元 z0、てっぺん z0 + ah）
function archPts(sc, aw, z0, ah) {
  const r = aw / 2;
  const zs = z0 + ah - r;
  const pts = [[sc - r, z0], [sc - r, zs]];
  for (let k = 1; k < 12; k++) {
    const t = Math.PI - (Math.PI * k) / 12;
    pts.push([sc + r * Math.cos(t), zs + r * Math.sin(t)]);
  }
  pts.push([sc + r, zs], [sc + r, z0]);
  return pts;
}
// 門の塔: 道をまたぐ四角い石の塔。まわりの城壁と塔に合わせて飾りは少なく、同じ石と屋根の色にする
// （アーチの通路・上げた落とし格子の歯・小さな窓・狭間・四角すいの屋根）
export function gateHouse(g, a, b, Z, rw = 3, c = 0xb4aa94, rc = 0x5a4a44, h = 12.5, td) {
  const alongU = a[1] === b[1];
  const L = Math.abs(alongU ? b[0] - a[0] : b[1] - a[1]);
  // 奥行きの半分（ないときは正方形）
  const t = td ?? L / 2;
  const u0 = alongU ? Math.min(a[0], b[0]) : a[0] - t;
  const u1 = alongU ? Math.max(a[0], b[0]) : a[0] + t;
  const v0 = alongU ? a[1] - t : Math.min(a[1], b[1]);
  const v1 = alongU ? a[1] + t : Math.max(a[1], b[1]);
  const f = alongU ? v1 : u1;
  const s0 = alongU ? u0 : v0;
  const s1 = alongU ? u1 : v1;
  const sc = (s0 + s1) / 2;
  const cf = alongU ? c : mix(c, 0x101820, 0.4);
  const fe = alongU ? u1 : v1;
  const e0 = alongU ? v0 : u0;
  const e1 = alongU ? v1 : u1;
  const zt = Z + h;
  shadow(g, u0, v0, u1, v1, Z, h + L * 0.6);
  box3(g, u0, v0, u1, v1, Z - 1, zt, c, mix(c, 0xffffff, 0.2));
  // 石積みの横線（城壁と同じ）
  for (let z = Z + 1.5; z < zt; z += 1.6) {
    faceLine(g, alongU, f, [[s0, z], [s1, z]], 0.35, 0x5a5040, 0.35);
    faceLine(g, !alongU, fe, [[e0, z], [e1, z]], 0.35, 0x3a3428, 0.3);
  }
  // 通路（丸いアーチ）と、上げた落とし格子の歯、奥の出口の明るさ
  const aw = Math.min(L - 3.2, Math.max(3.6, rw + 1.6));
  const ah = Math.min(h * 0.55, aw * 0.5 + 3.4);
  facePoly(g, alongU, f, archPts(sc, aw + 0.9, Z, ah + 0.45), mix(cf, 0xffffff, 0.14));
  facePoly(g, alongU, f, archPts(sc, aw, Z, ah), 0x1c1812);
  facePoly(g, alongU, f, archPts(sc + aw * 0.1, aw * 0.5, Z, ah * 0.6), 0x4a5a3a, 0.45);
  {
    const r = aw / 2;
    const zs = Z + ah - r;
    for (let s = sc - r + 0.5; s < sc + r - 0.3; s += 0.75) {
      const zz = zs + Math.sqrt(Math.max(0, r * r - (s - sc) * (s - sc))) - 0.1;
      faceLine(g, alongU, f, [[s, zz], [s, zz - 1.1]], 0.3, 0x3a3226, 0.9);
    }
  }
  // 小さな窓（正面のまんなかに1つと左右に矢狭間、端の面にも矢狭間）
  facePoly(g, alongU, f, archPts(sc, 0.9, zt - 4.2, 1.9), 0x1c1812);
  if (L > 12) for (const ds of [-L * 0.32, L * 0.32]) faceLine(g, alongU, f, [[sc + ds, zt - 5.8], [sc + ds, zt - 3.8]], 0.45, 0x1c1812, 1);
  {
    const em = (e0 + e1) / 2;
    faceLine(g, !alongU, fe, [[em, zt - 5.5], [em, zt - 3.6]], 0.45, 0x1c1812, 1);
  }
  // 狭間（城壁と同じ大きさの凸）と、四角すいの屋根
  const merlons = (ua, va, ub, vb) => {
    const len = Math.hypot(ub - ua, vb - va);
    const n = Math.max(3, Math.floor(len / 1.6) | 1);
    for (let k = 0; k < n; k += 2) {
      const pa = [ua + ((ub - ua) * k) / n, va + ((vb - va) * k) / n];
      const pb = [ua + ((ub - ua) * (k + 1)) / n, va + ((vb - va) * (k + 1)) / n];
      const du = ua === ub ? 0.4 : 0;
      const dv = va === vb ? 0.4 : 0;
      box3(g, Math.min(pa[0], pb[0]) - du, Math.min(pa[1], pb[1]) - dv, Math.max(pa[0], pb[0]) + du, Math.max(pa[1], pb[1]) + dv, zt, zt + 1.2, c);
    }
  };
  merlons(u0, v0 + 0.4, u1, v0 + 0.4);
  merlons(u0 + 0.4, v0, u0 + 0.4, v1);
  // 屋根: 正方形なら四角すい、長ければ棟が壁に沿う寄棟（見える2つの面だけ）
  {
    const i = 1.1;
    const iu0 = u0 + i;
    const iu1 = u1 - i;
    const iv0 = v0 + i;
    const iv1 = v1 - i;
    const lu = iu1 - iu0 >= iv1 - iv0;
    const hd = (lu ? iv1 - iv0 : iu1 - iu0) / 2;
    const zr = zt + hd * 1.85;
    const mu = (iu0 + iu1) / 2;
    const mv = (iv0 + iv1) / 2;
    const ra = lu ? [Math.min(mu, iu0 + hd), mv] : [mu, Math.min(mv, iv0 + hd)];
    const rb = lu ? [Math.max(mu, iu1 - hd), mv] : [mu, Math.max(mv, iv1 - hd)];
    const lit = mix(rc, 0xffffff, 0.15);
    const dark = mix(rc, 0x101820, 0.35);
    if (lu) {
      fp(g, [...P(iu0, iv1, zt), ...P(iu1, iv1, zt), ...P(rb[0], rb[1], zr), ...P(ra[0], ra[1], zr)], lit);
      fp(g, [...P(iu1, iv1, zt), ...P(iu1, iv0, zt), ...P(rb[0], rb[1], zr)], dark);
    } else {
      fp(g, [...P(iu0, iv1, zt), ...P(iu1, iv1, zt), ...P(rb[0], rb[1], zr)], lit);
      fp(g, [...P(iu1, iv1, zt), ...P(iu1, iv0, zt), ...P(ra[0], ra[1], zr), ...P(rb[0], rb[1], zr)], dark);
    }
    ln(g, 0.6, mix(rc, 0xffffff, 0.4), 0.7, ...P(iu1, iv1, zt), ...P(rb[0], rb[1], zr));
    ln(g, 0.6, mix(rc, 0xffffff, 0.3), 0.7, ...P(ra[0], ra[1], zr), ...P(rb[0], rb[1], zr));
  }
  merlons(u0, v1 - 0.4, u1, v1 - 0.4);
  merlons(u1 - 0.4, v0, u1 - 0.4, v1);
}
// 水門: 川の上をまたぐ石のアーチの壁（両岸の塔のあいだ）。下を水が流れる
export function waterGate(g, a, b, Zw, Ztop, c = 0xb4aa94) {
  const alongU = a[1] === b[1];
  const t = 1.1;
  const s0 = alongU ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]);
  const s1 = alongU ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
  const L = s1 - s0;
  const n = Math.max(1, Math.round(L / 7));
  const fc = alongU ? a[1] : a[0];
  const box = (sA, sB, z0, z1, col) =>
    alongU ? box3(g, sA, fc - t, sB, fc + t, z0, z1, col, mix(col, 0xffffff, 0.2)) : box3(g, fc - t, sA, fc + t, sB, z0, z1, col, mix(col, 0xffffff, 0.2));
  const zb = Math.max(Zw + 3.6, Ztop - 4.2);
  const cf = alongU ? c : mix(c, 0x101820, 0.4);
  const f = fc + t;
  // 橋脚（水の上に出た所に、水切りの明るい筋）
  for (let k = 1; k < n; k++) {
    const s = s0 + (L * k) / n;
    box(s - 0.9, s + 0.9, Zw - 0.6, zb, mix(c, 0x404030, 0.15));
    faceLine(g, alongU, f, [[s - 1.2, Zw + 0.1], [s + 1.2, Zw + 0.1]], 0.6, 0xeaf6ff, 0.6);
  }
  // 上の壁と、アーチのふち
  box(s0, s1, zb, Ztop, c);
  for (let k = 0; k < n; k++) {
    const sa = s0 + (L * k) / n + (k ? 0.9 : 0);
    const sb = s0 + (L * (k + 1)) / n - (k < n - 1 ? 0.9 : 0);
    const sm = (sa + sb) / 2;
    const r = (sb - sa) / 2;
    const pts = [];
    for (let j = 0; j <= 12; j++) {
      const th = Math.PI - (Math.PI * j) / 12;
      pts.push([sm + r * Math.cos(th), zb - 1.8 + Math.sin(th) * 1.8]);
    }
    // アーチの下の陰
    facePoly(g, alongU, f, [...pts, [sb, zb], [sa, zb]], cf);
    faceLine(g, alongU, f, pts, 0.45, mix(cf, 0xffffff, 0.3), 0.9);
  }
  for (let z = zb + 1.4; z < Ztop; z += 1.6) faceLine(g, alongU, f, [[s0, z], [s1, z]], 0.35, 0x5a5040, 0.3);
  // 胸壁
  for (let s = s0 + 0.4; s < s1 - 0.8; s += 3.2)
    alongU ? box3(g, s, fc + t - 0.8, s + 1.6, fc + t, Ztop, Ztop + 1.2, c) : box3(g, fc + t - 0.8, s, fc + t, s + 1.6, Ztop, Ztop + 1.2, c);
}

// ----- 産業時代の町並み（街区ごとに向き・色・階数・屋根を変える） -----
export const BRICKS = [0xa8553a, 0x9a4a32, 0xb8754a, 0x8a5a40, 0xc8a070, 0xb06a4a, 0x7a4a38];
export const RENDERS = [0xe0d4bc, 0xd8c8a8, 0xe8dcc8, 0xc8b8a0, 0xd0c4b4, 0xb8c0b8];
export const SLATES = [0x4a4a52, 0x3e4656, 0x55505a, 0x5a4a44, 0x8a4a32];
// 通りに面した面（alongU なら V = v1、そうでなければ U = u1）に四角を貼る
function sface(g, alongU, u1, v1, a, b, z0, z1, c, al = 1) {
  if (alongU) faceV(g, a, b, v1, z0, z1, c, al);
  else faceU(g, u1, a, b, z0, z1, c, al);
}
// 長屋: 通りに沿って家を並べる。o = { alongU, c, rc, floors, roofT("cont" 棟が続く / "gable" 1軒ずつ切妻 / "mansard" / "flat"), unit, bay, shops, vary }
export function terrace(g, u0, v0, u1, v1, Z, o = {}) {
  const alongU = o.alongU ?? u1 - u0 >= v1 - v0;
  const s0 = alongU ? u0 : v0;
  const L = alongU ? u1 - u0 : v1 - v0;
  const n = Math.max(1, Math.round(L / (o.unit ?? 5.6)));
  const c0 = o.c ?? pick(BRICKS);
  const rc = o.rc ?? pick(SLATES);
  const fl = 3.2;
  const floors = o.floors ?? 2;
  const roofT = o.roofT ?? "cont";
  const trim = o.trim ?? mix(c0, 0xffffff, 0.6);
  const door = o.door ?? pick([0x3a2618, 0x2a4a3a, 0x6a2a24, 0x2a3a5a, 0x1e2a22]);
  const hs = [];
  for (let k = 0; k < n; k++) {
    const a = s0 + (L * k) / n;
    const b = s0 + (L * (k + 1)) / n;
    const w = b - a;
    const [hu0, hv0, hu1, hv1] = alongU ? [a, v0, b, v1] : [u0, a, u1, b];
    const fk = floors + (o.vary && roofT !== "cont" && rnd() < 0.3 ? 1 : 0);
    const h = fk * fl + 0.7;
    hs.push(h);
    const c = o.each ? pick(o.each) : mix(c0, rnd() < 0.5 ? 0xffffff : 0x201810, rr(0, 0.06));
    shadow(g, hu0, hv0, hu1, hv1, Z, h + 3);
    box3(g, hu0, hv0, hu1, hv1, Z, Z + h, c);
    const shop = o.shops && ((k === n - 1 && o.shops >= 0.25) || rnd() < o.shops);
    if (shop) {
      // 1階の店（大きなガラスと日よけ）
      const aw = pick([0x2a5a3a, 0x8a2a24, 0x2a3a6a, 0xc89030, 0x5a3a5a]);
      sface(g, alongU, hu1, hv1, a + 0.3, b - 0.3, Z + 0.3, Z + 2.5, 0x1e2834, 0.9);
      sface(g, alongU, hu1, hv1, a + 0.2, b - 0.2, Z + 2.5, Z + 3.1, aw);
      sface(g, alongU, hu1, hv1, a + 0.2, b - 0.2, Z + 3.1, Z + 3.4, mix(c, 0xffffff, 0.5));
    }
    windows(g, hu0, hv0, hu1, hv1, Z + (shop ? fl : 0), Z + h, { fl, cw: 2.4, c: 0x2a3442, fr: trim, tall: 0.5, lit: 0.5 });
    if (!shop) {
      // 玄関と、張り出し窓
      const da = alongU ? a + w * 0.12 : b - w * 0.32;
      sface(g, alongU, hu1, hv1, da, da + w * 0.2, Z, Z + 2.5, door);
      sface(g, alongU, hu1, hv1, da - 0.15, da + w * 0.2 + 0.15, Z + 2.5, Z + 2.8, trim);
      if (o.bay) {
        const ba = alongU ? a + w * 0.45 : a + w * 0.12;
        const bb = ba + w * 0.42;
        if (alongU) {
          box3(g, ba, hv1, bb, hv1 + 0.9, Z, Z + fl * 0.95, mix(c, 0xffffff, 0.08));
          faceV(g, ba + 0.3, bb - 0.3, hv1 + 0.9, Z + 0.9, Z + 2.5, 0x2a3442, 0.85);
          fp(g, [...P(ba - 0.1, hv1 + 1.1, Z + fl * 0.95), ...P(bb + 0.1, hv1 + 1.1, Z + fl * 0.95), ...P(bb, hv1, Z + fl * 0.95 + 0.9), ...P(ba, hv1, Z + fl * 0.95 + 0.9)], rc);
        } else {
          box3(g, hu1, ba, hu1 + 0.9, bb, Z, Z + fl * 0.95, mix(c, 0xffffff, 0.08));
          faceU(g, hu1 + 0.9, ba + 0.3, bb - 0.3, Z + 0.9, Z + 2.5, 0x2a3442, 0.75);
          fp(g, [...P(hu1 + 1.1, bb + 0.1, Z + fl * 0.95), ...P(hu1 + 1.1, ba - 0.1, Z + fl * 0.95), ...P(hu1, ba, Z + fl * 0.95 + 0.9), ...P(hu1, bb, Z + fl * 0.95 + 0.9)], mix(rc, 0x101010, 0.2));
        }
      }
    }
    // 1階と2階のあいだの石の帯
    sface(g, alongU, hu1, hv1, a, b, Z + fl - 0.15, Z + fl + 0.15, trim, 0.8);
    if (roofT === "gable") {
      roof(g, hu0, hv0, hu1, hv1, Z + h, alongU ? 7 : 1, c, rc);
    } else if (roofT === "mansard") {
      box3(g, hu0 - 0.2, hv0 - 0.2, hu1 + 0.2, hv1 + 0.2, Z + h, Z + h + 0.6, mix(c, 0xffffff, 0.35));
      mansard(g, hu0, hv0, hu1, hv1, Z + h + 0.6, 2.8, rc);
    } else if (roofT === "flat") {
      box3(g, hu0 - 0.2, hv0 - 0.2, hu1 + 0.2, hv1 + 0.2, Z + h, Z + h + 0.8, mix(c, 0xffffff, 0.3));
      box3(g, hu0 + 0.6, hv0 + 0.6, hu0 + 1.6, hv0 + 1.6, Z + h + 0.8, Z + h + 2.6, 0x8a5a4a);
    }
  }
  if (roofT === "cont") {
    // 棟が通りに沿って続く屋根と、境の壁ごとの煙突
    const h = hs[0];
    roof(g, u0, v0, u1, v1, Z + h, alongU ? 1 : 7, c0, rc);
    const rh = (alongU ? v1 - v0 : u1 - u0) * 0.5;
    for (let k = 0; k <= n; k++) {
      if ((k === 0 || k === n) && rnd() < 0.5) continue;
      const s = Math.min(s0 + L - 0.6, Math.max(s0 + 0.6, s0 + (L * k) / n));
      const [cu0, cv0] = alongU ? [s - 0.6, (v0 + v1) / 2 - 0.5] : [(u0 + u1) / 2 - 0.5, s - 0.6];
      const [cu1, cv1] = alongU ? [s + 0.6, (v0 + v1) / 2 + 0.5] : [(u0 + u1) / 2 + 0.5, s + 0.6];
      box3(g, cu0, cv0, cu1, cv1, Z + h + rh - 0.6, Z + h + rh + 1.6, mix(c0, 0x201810, 0.15));
      for (const q of [0.25, 0.65]) {
        const pu = alongU ? cu0 + (cu1 - cu0) * q : (cu0 + cu1) / 2;
        const pv = alongU ? (cv0 + cv1) / 2 : cv0 + (cv1 - cv0) * q;
        box3(g, pu - 0.15, pv - 0.15, pu + 0.15, pv + 0.15, Z + h + rh + 1.6, Z + h + rh + 2.1, 0x8a4a32);
      }
    }
  }
}
// 角のパブ（濃い色に塗った1階と金の看板、吊り看板。寄棟）
export function pub(g, u0, v0, u1, v1, Z) {
  const c = pick([0xc8a070, 0xe0d4bc, 0xa8553a]);
  const gc = pick([0x1e4a32, 0x5a1e24, 0x1e2a4a, 0x2a2a2a]);
  const h = 2 * 3.2 + 1;
  shadow(g, u0, v0, u1, v1, Z, h + 4);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  // 1階を塗る
  faceV(g, u0, u1, v1, Z, Z + 3.1, gc);
  faceU(g, u1, v0, v1, Z, Z + 3.1, mix(gc, 0x000000, 0.25));
  faceV(g, u0 + 0.6, u1 - 0.6, v1, Z + 2.4, Z + 2.9, 0xd8b040);
  faceU(g, u1, v0 + 0.6, v1 - 0.6, Z + 2.4, Z + 2.9, 0xb89030);
  for (let k = 0; k < 2; k++) {
    const a = u0 + (u1 - u0) * (0.15 + k * 0.45);
    faceV(g, a, a + (u1 - u0) * 0.28, v1, Z + 0.7, Z + 2.1, NIGHT.on ? 0xffcf70 : 0x8a6a3a, 0.9);
  }
  windows(g, u0, v0, u1, v1, Z + 3.2, Z + h, { fl: 3.2, cw: 2.6, c: 0x2a3442, fr: 0xf0e8d8, tall: 0.5, lit: 0.6 });
  // 吊り看板
  const [sx, sy] = P(u1 - 0.2, v1, Z + 5.2);
  ln(g, 0.4, 0x2a2a2a, 1, sx, sy, sx + 3, sy + 1.5);
  fp(g, [sx + 2, sy + 1.4, sx + 3.6, sy + 2.2, sx + 3.6, sy + 4.4, sx + 2, sy + 3.6], 0x8a2a24);
  roof(g, u0, v0, u1, v1, Z + h, 2, c, pick([0x4a4a52, 0x5a4a44]));
}
// 礼拝堂（切妻を通りに向け、丸いアーチの高い窓と小さな鐘の屋根）
export function chapel(g, u0, v0, u1, v1, Z, alongU = true) {
  const c = pick([0xa8553a, 0xc8a070, 0xb8ae9c, 0x8a5a40]);
  const h = 8.5;
  shadow(g, u0, v0, u1, v1, Z, h + 6);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  const f = alongU ? v1 : u1;
  const s0 = alongU ? u0 : v0;
  const s1 = alongU ? u1 : v1;
  const cf = alongU ? c : mix(c, 0x101820, 0.4);
  // 正面: 大きなアーチ窓2つと扉
  const L = s1 - s0;
  for (const t of [0.22, 0.78]) facePoly(g, alongU, f, archPts(s0 + L * t, L * 0.16, Z + 2.2, 5), 0x2a3442, 0.85);
  facePoly(g, alongU, f, archPts(s0 + L * 0.5, L * 0.2, Z, 3.8), 0x3a2618);
  facePoly(g, alongU, f, archPts(s0 + L * 0.5, L * 0.2 + 0.6, Z, 4.2), mix(cf, 0xffffff, 0.3), 0.5);
  // 丸窓
  const [rx, ry] = alongU ? P(s0 + L / 2, f, Z + h + 2) : P(f, s0 + L / 2, Z + h + 2);
  ell(g, rx, ry, 1.1, 1.1, 0x2a3442, 0.85);
  // 横の面の高い窓
  windows(g, u0, v0, u1, v1, Z + 1.5, Z + h, { fl: 6.5, cw: 3.4, c: 0x2a3442, tall: 0.75, lit: 0.3 });
  roof(g, u0, v0, u1, v1, Z + h, alongU ? 7 : 1, c, pick([0x4a4a52, 0x3e4656]));
  // 鐘の屋根
  const rh = (alongU ? u1 - u0 : v1 - v0) * 0.5;
  const bu = alongU ? (u0 + u1) / 2 : u0 + (u1 - u0) * 0.5;
  const bv = alongU ? v1 - 1.6 : (v0 + v1) / 2;
  const bu2 = alongU ? bu : u1 - 1.6;
  box3(g, bu2 - 0.7, bv - 0.7, bu2 + 0.7, bv + 0.7, Z + h + rh - 1, Z + h + rh + 1.6, mix(c, 0xffffff, 0.1));
  roof(g, bu2 - 0.8, bv - 0.8, bu2 + 0.8, bv + 0.8, Z + h + rh + 1.6, 5, c, 0x3a4048);
}
// 作業場（のこぎり屋根。北側のガラスの明かり取り）
export function workshop(g, u0, v0, u1, v1, Z) {
  const c = pick([0xa8553a, 0x8a5a40, 0xb8754a, 0x9a9488]);
  const h = 5.2;
  shadow(g, u0, v0, u1, v1, Z, h + 3);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  windows(g, u0, v0, u1, v1, Z, Z + h, { fl: 4.6, cw: 2.6, c: 0x3a4a5a, fr: 0xd8d0c0, tall: 0.5, lit: 0.4 });
  faceV(g, u0 + 1, u0 + 4, v1, Z, Z + 3.6, 0x4a3a2a);
  const n = Math.max(2, Math.round((v1 - v0) / 4));
  for (let k = 0; k < n; k++) {
    const a = v0 + ((v1 - v0) * k) / n;
    const b = v0 + ((v1 - v0) * (k + 1)) / n;
    const top = Z + h + 2.4;
    // 斜めの屋根（手前へ下がる）と、奥の立ったガラス
    fp(g, [...P(u0, a, top), ...P(u1, a, top), ...P(u1, a, Z + h), ...P(u0, a, Z + h)], 0x8ab0c8, 0.9);
    fp(g, [...P(u0, a, top), ...P(u1, a, top), ...P(u1, b, Z + h), ...P(u0, b, Z + h)], 0x5a5a60);
    fp(g, [...P(u1, a, top), ...P(u1, b, Z + h), ...P(u1, a, Z + h)], mix(c, 0x101820, 0.4));
  }
  box3(g, u1 - 2, v0 + 0.6, u1 - 1, v0 + 1.6, Z + h, Z + h + 7, 0x8a4a38);
}
// 長屋の裏庭（家ごとの塀と小屋、物干し）
export function yards(g, u0, v0, u1, v1, Z, alongU = true, n = 5) {
  quad(g, u0, v0, u1, v1, Z + 0.02, 0x8a8a70, 0.55);
  const L = alongU ? u1 - u0 : v1 - v0;
  for (let k = 0; k <= n; k++) {
    const s = (alongU ? u0 : v0) + (L * k) / n;
    if (alongU) box3(g, s - 0.15, v0, s + 0.15, v1, Z, Z + 1.3, 0x9a5a42);
    else box3(g, u0, s - 0.15, u1, s + 0.15, Z, Z + 1.3, 0x9a5a42);
  }
  for (let k = 0; k < n; k++) {
    const a = (alongU ? u0 : v0) + (L * (k + 0.2)) / n;
    const b = (alongU ? u0 : v0) + (L * (k + 0.8)) / n;
    if (rnd() < 0.6) {
      // 小屋
      const m = (a + b) / 2;
      if (alongU) {
        box3(g, m - 0.9, v0 + 0.4, m + 0.9, v0 + 2, Z, Z + 1.8, 0x8a6a4a);
        roof(g, m - 0.9, v0 + 0.4, m + 0.9, v0 + 2, Z + 1.8, 3, 0x8a6a4a, 0x4a4a52);
      } else {
        box3(g, u0 + 0.4, m - 0.9, u0 + 2, m + 0.9, Z, Z + 1.8, 0x8a6a4a);
        roof(g, u0 + 0.4, m - 0.9, u0 + 2, m + 0.9, Z + 1.8, 3, 0x8a6a4a, 0x4a4a52);
      }
    }
    if (rnd() < 0.5) {
      // 物干し
      const p0 = alongU ? P(a, (v0 + v1) / 2, Z + 2.2) : P((u0 + u1) / 2, a, Z + 2.2);
      const p1 = alongU ? P(b, (v0 + v1) / 2, Z + 2.2) : P((u0 + u1) / 2, b, Z + 2.2);
      ln(g, 0.25, 0xe8e8e0, 0.8, ...p0, ...p1);
      for (let q = 0.2; q < 0.9; q += 0.22) {
        const x = p0[0] + (p1[0] - p0[0]) * q;
        const y = p0[1] + (p1[1] - p0[1]) * q;
        fp(g, [x - 0.4, y, x + 0.4, y, x + 0.4, y + 1.2, x - 0.4, y + 1.2], pick([0xf4f4f0, 0xc8d8e8, 0xe8c8c0, 0xd8e0c8]), 0.95);
      }
    }
  }
}
// 二軒長屋の家（前庭と生け垣）
export function villaPair(g, u0, v0, u1, v1, Z) {
  const c = pick([...RENDERS, 0xa8553a, 0xc8a070]);
  const rc = pick([0x8a4a32, 0x4a4a52, 0x9a5a3a]);
  const bu0 = u0 + 1;
  const bv0 = v0 + 1;
  const bu1 = u1 - 2.4;
  const bv1 = v1 - 2.6;
  // 生け垣
  box3(g, u0, v1 - 0.8, u1, v1 - 0.1, Z, Z + 1.1, 0x3e6a2e, 0x5a8a3e);
  box3(g, u1 - 0.8, v0, u1 - 0.1, v1 - 0.8, Z, Z + 1.1, 0x3e6a2e, 0x5a8a3e);
  const h = 2 * 3.2 + 0.6;
  shadow(g, bu0, bv0, bu1, bv1, Z, h + 4);
  box3(g, bu0, bv0, bu1, bv1, Z, Z + h, c);
  windows(g, bu0, bv0, bu1, bv1, Z, Z + h, { fl: 3.2, cw: 2.4, c: 0x2a3442, fr: 0xf4f0e8, tall: 0.5, lit: 0.45 });
  // 2つの玄関と、境
  const m = (bu0 + bu1) / 2;
  faceV(g, m - 1.6, m - 0.6, bv1, Z, Z + 2.4, 0x3a2618);
  faceV(g, m + 0.6, m + 1.6, bv1, Z, Z + 2.4, 0x2a4a3a);
  ln(g, 0.3, mix(c, 0x000000, 0.3), 0.6, ...P(m, bv1, Z), ...P(m, bv1, Z + h));
  roof(g, bu0, bv0, bu1, bv1, Z + h, 2, c, rc);
  box3(g, m - 0.5, (bv0 + bv1) / 2 - 0.5, m + 0.5, (bv0 + bv1) / 2 + 0.5, Z + h + 1, Z + h + 3.6, 0x8a5a4a);
}

// ===== 学校（時代ごと） =====
// 楕円の点（運動場のトラック）
function ovalUV(cu, cv, ru, rv, z, n = 36) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832;
    pts.push(...P(cu + Math.cos(a) * ru, cv + Math.sin(a) * rv, z));
  }
  return pts;
}
// 子どもたち（小さな人）
function kids(g, u0, v0, u1, v1, Z, era, n) {
  for (let k = 0; k < n; k++) X.person(g, rr(u0, u1), rr(v0, v1), Z, era, { s: 0.62 });
}
// 学校（産業）: 赤煉瓦の2階の校舎。正面に3つの切妻と縦長の窓、屋根の上の鐘楼と煙突。
// 前は低い塀と鉄柵で囲んだ舗装の校庭（運動場のトラックはまだない）
export function boardSchool(g, u0, v0, u1, v1, Z, season = "summer") {
  const D = v1 - v0;
  const win = season === "winter";
  const brick = pick([0xa4553c, 0x9a4c36, 0xae6044]);
  const stone = 0xe2d6bc;
  const slate = 0x4a515c;
  const bu0 = u0 + 2;
  const bu1 = u1 - 2;
  const bv0 = v0 + 1.5;
  const bv1 = v0 + Math.min(11.5, D * 0.37);
  const h = 9.6;
  const ym = (bv0 + bv1) / 2;
  const rh = (bv1 - bv0) * 0.5;
  // 校庭（舗装）と、白い線の遊び場（石けり・輪）
  quad(g, u0 + 0.8, bv1, u1 - 0.8, v1 - 0.8, Z + 0.03, win ? 0xe8eef2 : 0x8f8a80, 0.95);
  if (!win) {
    const hu = u0 + (u1 - u0) * 0.3;
    const hv = bv1 + (v1 - bv1) * 0.55;
    for (let k = 0; k < 5; k++) {
      const a = hu + k * 1.6;
      lnp(g, [...P(a, hv, Z + 0.05), ...P(a + 1.6, hv, Z + 0.05), ...P(a + 1.6, hv + 1.6, Z + 0.05), ...P(a, hv + 1.6, Z + 0.05), ...P(a, hv, Z + 0.05)], 0.3, 0xf4f0e8, 0.7);
    }
    lnp(g, [...ovalUV(u0 + (u1 - u0) * 0.68, bv1 + (v1 - bv1) * 0.5, 3.2, 3.2, Z + 0.05, 24), ...P(u0 + (u1 - u0) * 0.68 + 3.2, bv1 + (v1 - bv1) * 0.5, Z + 0.05)], 0.3, 0xf4f0e8, 0.7);
  }
  // 奥の左の塀
  wall(g, u0 + 0.6, u0 + 0.6, bv1, v1 - 0.6, Z, Z + 1.1, brick);
  // 校舎（2階。床の高さに石の帯）
  wing(g, bu0, bv0, bu1, bv1, Z, h, brick, null, 1, slate);
  windows(g, bu0, bv0, bu1, bv1, Z, Z + h, { fl: 4.7, cw: 2.6, tall: 0.64, c: 0x2a3442, fr: stone, lit: 0.35 });
  ln(g, 0.5, stone, 0.85, ...P(bu0, bv1 + 0.02, Z + 4.7), ...P(bu1, bv1 + 0.02, Z + 4.7), ...P(bu1, bv0, Z + 4.7));
  ln(g, 0.6, stone, 0.85, ...P(bu0, bv1 + 0.02, Z + 0.7), ...P(bu1, bv1 + 0.02, Z + 0.7), ...P(bu1, bv0, Z + 0.7));
  // 屋根の上の煙突
  for (const t of [0.16, 0.84]) {
    const cu = bu0 + (bu1 - bu0) * t;
    box3(g, cu - 0.7, ym - 0.9, cu + 0.7, ym + 0.9, Z + h + rh * 0.5, Z + h + rh + 2.4, mix(brick, 0x101820, 0.1));
    for (const dv of [-0.45, 0.45]) {
      const [x, y] = P(cu, ym + dv, Z + h + rh + 2.4);
      g.rect(x - 0.28, y - 0.8, 0.56, 0.8).fill(tint(0x8a5040));
    }
  }
  // 鐘楼（白い木の小屋と、青緑の銅の屋根・風見）
  {
    const tu = (bu0 + bu1) / 2 + Math.min(6, (bu1 - bu0) * 0.22);
    const zb = Z + h + rh - 0.6;
    box3(g, tu - 1.2, ym - 1.2, tu + 1.2, ym + 1.2, zb, zb + 3, 0xeae4d6);
    faceV(g, tu - 0.6, tu + 0.6, ym + 1.22, zb + 0.9, zb + 2.5, 0x2a3038);
    faceU(g, tu + 1.22, ym - 0.6, ym + 0.6, zb + 0.9, zb + 2.5, 0x2a3038);
    {
      const [x, y] = P(tu, ym + 1.22, zb + 1.3);
      ell(g, x, y, 0.45, 0.45, 0xc8a040);
    }
    const ap = P(tu, ym, zb + 6.2);
    fp(g, [...P(tu - 1.5, ym + 1.5, zb + 3), ...P(tu + 1.5, ym + 1.5, zb + 3), ...ap], 0x6aa894);
    fp(g, [...P(tu + 1.5, ym + 1.5, zb + 3), ...P(tu + 1.5, ym - 1.5, zb + 3), ...ap], 0x4a7a6c);
    ln(g, 0.35, 0x2a2a2a, 1, ap[0], ap[1], ap[0], ap[1] - 2);
    fp(g, [ap[0], ap[1] - 2, ap[0] + 1.2, ap[1] - 1.7, ap[0], ap[1] - 1.4], 0x2a2a2a);
  }
  // 正面の3つの切妻（まんなかは大きく、両端は男子と女子の入口）
  const gs = [[0.15, 3.1, false], [0.5, 4.2, true], [0.85, 3.1, false]];
  for (const [t, hw, mid] of gs) {
    const gm = bu0 + (bu1 - bu0) * t;
    const a = gm - hw;
    const b = gm + hw;
    const gv0 = bv1 - 3;
    const gv1 = bv1 + 1.4;
    const zh = Z + h + (mid ? 1.2 : 0);
    box3(g, a, gv0, b, gv1, Z, zh, brick);
    const grh = hw;
    // 妻の壁（三角）と石の笠木
    fp(g, [...P(a, gv1, zh), ...P(b, gv1, zh), ...P(gm, gv1, zh + grh)], mix(brick, 0xffffff, 0.05));
    roof(g, a, gv0, b, gv1, zh, 7, brick, slate);
    ln(g, 0.55, stone, 0.9, ...P(a - 0.2, gv1 + 0.02, zh - 0.1), ...P(gm, gv1 + 0.02, zh + grh + 0.2), ...P(b + 0.2, gv1 + 0.02, zh - 0.1));
    // 縦長の窓（各階に3つ並べ、上は丸い窓）
    for (const [z0, z1] of [[Z + 1.4, Z + 4.1], [Z + 5.6, Z + h - 0.6 + (mid ? 1.2 : 0)]]) {
      for (const k of [-1, 0, 1]) {
        if (!mid && z0 < Z + 2 && k === 0) continue;
        const wu = gm + k * hw * 0.48;
        faceV(g, wu - 0.55, wu + 0.55, gv1 + 0.03, z0, z1, stone, 0.9);
        faceV(g, wu - 0.4, wu + 0.4, gv1 + 0.04, z0 + 0.15, z1 - 0.15, NIGHT.on && rnd() < 0.4 ? 0xffd27a : 0x2a3442, 0.9);
      }
    }
    {
      const [x, y] = P(gm, gv1 + 0.04, zh + grh * 0.42);
      ell(g, x, y, 0.75, 0.75, stone);
      ell(g, x, y, 0.55, 0.55, 0x2a3442);
    }
    // 入口（両端の切妻）: 石の枠のある戸
    if (!mid) {
      faceV(g, gm - 1, gm + 1, gv1 + 0.03, Z, Z + 3.3, stone, 0.95);
      faceV(g, gm - 0.7, gm + 0.7, gv1 + 0.04, Z, Z + 2.9, 0x3a2a22, 0.95);
    }
  }
  // 手前の塀と鉄柵（まんなかに門）
  const fz = Z + 1.1;
  const railing = (a0, b0, a1, b1) => {
    const n = Math.max(1, Math.round(Math.hypot(a1 - a0, b1 - b0) / 0.9));
    for (let k = 0; k <= n; k++) {
      const u = a0 + ((a1 - a0) * k) / n;
      const v = b0 + ((b1 - b0) * k) / n;
      ln(g, 0.25, 0x2a2e34, 0.85, ...P(u, v, fz), ...P(u, v, fz + 1.5));
    }
    ln(g, 0.3, 0x2a2e34, 0.9, ...P(a0, b0, fz + 1.4), ...P(a1, b1, fz + 1.4));
  };
  const gmu = (u0 + u1) / 2;
  const fv = v1 - 0.6;
  // 右の塀（U の面）
  wall(g, u1 - 0.6, u1 - 0.6, fv, bv1, Z, fz, mix(brick, 0x101820, 0.35));
  railing(u1 - 0.6, fv, u1 - 0.6, bv1);
  kids(g, u0 + 2, bv1 + 2, u1 - 2, v1 - 2, Z + 0.05, 4, 7);
  for (const [a, b] of [[u0 + 0.6, gmu - 2.2], [gmu + 2.2, u1 - 0.6]]) {
    wall(g, a, b, fv, fv, Z, fz, brick);
    railing(a, fv, b, fv);
  }
  for (const pu of [gmu - 2.2, gmu + 2.2]) {
    box3(g, pu - 0.5, fv - 0.5, pu + 0.5, fv + 0.5, Z, Z + 2.8, stone);
    const [x, y] = P(pu, fv, Z + 2.8);
    ell(g, x, y - 0.3, 0.5, 0.5, stone);
  }
}
// 学校（未来）: 段になったガラスの校舎（段の上は庭、いちばん上は太陽の板）・ガラスのドームの講堂・
// 人工芝の運動場と赤いトラック
export function futureSchool(g, u0, v0, u1, v1, Z, season = "summer") {
  const W = u1 - u0;
  const D = v1 - v0;
  const win = season === "winter";
  const glass = 0x8cc4d8;
  const c = 0xeef2f2;
  const green = win ? 0xe8eef0 : 0x6aa84a;
  // 運動場: 赤いトラックと人工芝
  const fu0 = u0 + W * 0.4;
  const fv0 = v0 + D * 0.42;
  const fu1 = u1 - 0.5;
  const fv1 = v1 - 0.5;
  const cu = (fu0 + fu1) / 2;
  const cv = (fv0 + fv1) / 2;
  const ru = (fu1 - fu0) / 2;
  const rv = (fv1 - fv0) / 2;
  quad(g, fu0, fv0, fu1, fv1, Z + 0.03, win ? 0xeef2f6 : 0x5aa04a, 0.95);
  fp(g, ovalUV(cu, cv, ru - 0.3, rv - 0.3, Z + 0.05), win ? 0xd8e0e6 : 0xc0573e, 0.95);
  fp(g, ovalUV(cu, cv, ru - 3, rv - 3, Z + 0.06), win ? 0xf2f6f8 : 0x4f9a44, 1);
  if (!win) {
    for (let k = 1; k < 4; k++) lnp(g, [...ovalUV(cu, cv, ru - 0.3 - k * 0.68, rv - 0.3 - k * 0.68, Z + 0.07), ...P(cu + ru - 0.3 - k * 0.68, cv, Z + 0.07)], 0.25, 0xffffff, 0.6);
    for (let k = -2; k <= 2; k++) if (k % 2) quad(g, cu + k * (ru - 3) * 0.28 - (ru - 3) * 0.14, cv - rv + 3.6, cu + k * (ru - 3) * 0.28 + (ru - 3) * 0.14, cv + rv - 3.6, Z + 0.07, 0x5aaa4c, 0.6);
    lnp(g, [...ovalUV(cu, cv, 2.2, 2.2, Z + 0.08, 20), ...P(cu + 2.2, cv, Z + 0.08)], 0.3, 0xffffff, 0.75);
    ln(g, 0.3, 0xffffff, 0.75, ...P(cu, cv - rv + 3.4, Z + 0.08), ...P(cu, cv + rv - 3.4, Z + 0.08));
  }
  // 校舎: 奥ほど高い3段。前の面はガラス、段の上は庭
  const ub = u1 - 0.5;
  const tiers = [
    [v0 + D * 0.36, Z, Z + 4.6],
    [v0 + D * 0.25, Z + 4.6, Z + 9.2],
    [v0 + D * 0.14, Z + 9.2, Z + 13.8],
  ];
  shadow(g, u0 + 0.5, v0 + 0.5, ub, tiers[0][0], Z, 14);
  tiers.forEach(([tv, za, zb], k) => {
    const top = k === 2 ? 0xd8dee2 : green;
    box3(g, u0 + 0.5, v0 + 0.5, ub, tv, za, zb, c, top);
    faceV(g, u0 + 0.8, ub - 0.3, tv + 0.02, za + 0.5, zb - 0.6, glass, 0.85);
    faceU(g, ub + 0.02, v0 + 0.8, tv - 0.3, za + 0.5, zb - 0.6, mix(glass, 0x101820, 0.3), 0.85);
    // 縦の枠
    const n = Math.round((ub - u0) / 2.4);
    for (let j = 1; j < n; j++) {
      const u = u0 + 0.8 + ((ub - u0 - 1.1) * j) / n;
      ln(g, 0.25, 0xffffff, 0.6, ...P(u, tv + 0.03, za + 0.5), ...P(u, tv + 0.03, zb - 0.6));
    }
    // 夜は明かり
    if (NIGHT.on) {
      const pts = [...P(u0 + 0.8, tv + 0.03, za + 0.8), ...P(ub - 0.3, tv + 0.03, za + 0.8), ...P(ub - 0.3, tv + 0.03, zb - 0.9), ...P(u0 + 0.8, tv + 0.03, zb - 0.9)];
      fpRaw(g, pts, 0xffe2a0, 0.55);
      LIGHTS.push(pts);
    }
    // 段の上の庭（手すりと木）
    if (k < 2) {
      const nv = tiers[k + 1][0];
      ln(g, 0.35, 0xffffff, 0.7, ...P(u0 + 0.5, tv, zb + 0.9), ...P(ub, tv, zb + 0.9), ...P(ub, nv, zb + 0.9));
      for (let j = 0; j < 4; j++) {
        const u = u0 + 3 + ((ub - u0 - 6) * (j + 0.5)) / 4 + rr(-1, 1);
        const v = (tv + nv) / 2 + rr(-0.6, 0.6);
        const [x, y] = P(u, v, zb);
        ell(g, x + 0.8, y + 0.3, 1.6, 0.7, 0x0b1420, 0.18);
        ln(g, 0.4, 0x6a5040, 1, x, y, x, y - 1.6);
        ell(g, x, y - 2.4, 1.5, 1.3, win ? 0xe4ecf0 : pick([0x4a8a3a, 0x5a9a44, 0x3e7a36]));
      }
    }
  });
  // いちばん上の太陽の板
  {
    const [tv, , zb] = tiers[2];
    for (let r = 0; r < 3; r++) {
      const v = v0 + 1.6 + r * ((tv - v0 - 2.4) / 3);
      const vb = v + (tv - v0 - 2.4) / 3 - 0.6;
      for (let j = 0; j < 4; j++) {
        const a = u0 + 2 + ((ub - u0 - 4) * j) / 4;
        const b = a + (ub - u0 - 4) / 4 - 0.6;
        fp(g, [...P(a, v, zb + 1.1), ...P(b, v, zb + 1.1), ...P(b, vb, zb + 0.3), ...P(a, vb, zb + 0.3)], 0x24406a, 0.95);
        ln(g, 0.25, 0x8ab0d8, 0.6, ...P(a, v, zb + 1.1), ...P(b, v, zb + 1.1));
      }
    }
  }
  // ガラスのドームの講堂（手前の左）と、校舎へつなぐ屋根つきの通路
  const du = u0 + W * 0.2;
  const dv = v1 - D * 0.24;
  const dr = Math.min(6.5, W * 0.16, D * 0.2);
  box3(g, du - 1.2, tiers[0][0], du + 1.2, dv - dr + 0.6, Z, Z + 3.2, 0xe4eaee, 0xcfd8de);
  faceU(g, du + 1.22, tiers[0][0], dv - dr + 0.6, Z + 0.4, Z + 2.8, glass, 0.8);
  cyl(g, du, dv, dr, Z, 2.4, c, null, "dome", 0xa8d8e8);
  {
    const [x, y] = P(du, dv, Z + 2.4);
    const Rr = dr * 1.414;
    for (const ph of [0.4, 0.8, 1.15]) {
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const t = (k / 16) * Math.PI;
        pts.push(x - Math.cos(t) * Rr * Math.cos(ph), y - Rr * Math.sin(ph) + Math.sin(t) * Rr * Math.cos(ph) * 0.18);
      }
      lnp(g, pts, 0.3, 0xffffff, 0.55);
    }
    for (let k = 1; k < 6; k++) {
      const t = (k / 6) * Math.PI;
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const ph = (j / 8) * (Math.PI / 2);
        pts.push(x - Math.cos(t) * Rr * Math.cos(ph), y - Rr * Math.sin(ph) + Math.sin(t) * Rr * Math.cos(ph) * 0.18);
      }
      lnp(g, pts, 0.3, 0xffffff, 0.5);
    }
  }
  kids(g, fu0 + 2, fv0 + 2, fu1 - 2, fv1 - 2, Z + 0.08, 6, 6);
}
