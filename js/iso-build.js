// アイソメの建物の形 1（アイソメの見本 samp/mockups-iso の写し。座標と描く道具は iso.js）
// 建物の形（時代ごと）。どれも区画 (u0,v0)-(u1,v1) の内側に建て、地面の高さ Z に立てる
import { P, rr, rnd, pick, mix, fp, fpRaw, ell, ln, lnp, quad, vface, box3, obox, roof, wing, cyl, wall, shadow, shpoly, tshadow, litFace, NIGHT, LIGHTS, circUV, gear, tint } from "./iso.js";
import { blob, tree } from "./iso-trees.js";
import * as X from "./iso-extra.js";
export const ERA = { v: 3 };

// ----- 小さな部品 -----
// 前の左の面（V = v1）に貼る四角（窓・戸）
export function faceV(g, u0, u1, v, z0, z1, c, a = 1) {
  fp(g, [...P(u0, v, z0), ...P(u1, v, z0), ...P(u1, v, z1), ...P(u0, v, z1)], c, a);
}
// 前の右の面（U = u1）に貼る四角
export function faceU(g, u, v0, v1, z0, z1, c, a = 1) {
  fp(g, [...P(u, v1, z0), ...P(u, v0, z0), ...P(u, v0, z1), ...P(u, v1, z1)], c, a);
}
function litWin(g, pts) {
  if (NIGHT.on) {
    fpRaw(g, pts, 0xffcf70, 0.95);
    LIGHTS.push(pts);
    return true;
  }
  return false;
}
// 小さな窓を並べる（両方の見える面）
export function windows(g, u0, v0, u1, v1, z0, z1, o = {}) {
  const fl = o.fl ?? 3.2;
  const cw = o.cw ?? 3;
  const wc = o.c ?? 0x2a3442;
  const fr = o.fr ?? null;
  const lit = o.lit ?? 0.25;
  for (let z = z0 + fl * 0.4; z < z1 - fl * 0.45; z += fl) {
    const hh = fl * (o.tall ?? 0.45);
    for (const side of [0, 1]) {
      const L = side ? v1 - v0 : u1 - u0;
      const m = Math.max(1, Math.round(L / cw));
      for (let k = 0; k < m; k++) {
        const t0 = (k + 0.3) / m;
        const t1 = (k + 0.7) / m;
        const pts = side
          ? [...P(u1, v1 - L * t0, z), ...P(u1, v1 - L * t1, z), ...P(u1, v1 - L * t1, z + hh), ...P(u1, v1 - L * t0, z + hh)]
          : [...P(u0 + L * t0, v1, z), ...P(u0 + L * t1, v1, z), ...P(u0 + L * t1, v1, z + hh), ...P(u0 + L * t0, v1, z + hh)];
        if (fr) fp(g, pts.map((p, i) => p + (i % 2 ? 0.3 : 0)), fr, 0.8);
        if (rnd() < (NIGHT.on ? lit * 1.6 : 0) && litWin(g, pts)) continue;
        fp(g, pts, wc, side ? 0.75 : 0.85);
      }
    }
  }
}
// 傾いた土地では、低い側を土台で埋める
export function zRange(T, u0, v0, u1, v1) {
  const zs = [T.surf(u0, v0), T.surf(u1, v0), T.surf(u1, v1), T.surf(u0, v1), T.surf((u0 + u1) / 2, (v0 + v1) / 2)];
  return [Math.min(...zs), Math.max(...zs)];
}
export function plinth(g, u0, v0, u1, v1, zlo, zhi, c = 0x9a8f7e) {
  if (zhi - zlo < 0.25) return zhi;
  box3(g, u0 - 0.3, v0 - 0.3, u1 + 0.3, v1 + 0.3, zlo - 0.6, zhi, c, mix(c, 0xffffff, 0.2));
  return zhi;
}
// 人（時代ごとの服。くわしい形は extra.js）
export function person(g, U, V, Z, c, skin, era) {
  X.person(g, U, V, Z, era ?? ERA.v, { s: 0.9 });
}
export function smoke(g, U, V, Z, n = 6, c = 0xd8d8d8, s = 1) {
  const [x, y] = P(U, V, Z);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const r = (1.2 + t * 4.5) * s;
    ell(g, x + t * 14 * s + rr(-1, 1), y - t * 26 * s - 2, r * 1.2, r, mix(c, 0xffffff, t * 0.4), 0.42 * (1 - t * 0.7));
  }
}
// 縦の面に描く円（時計など）: V = v の面、まんなか (cu, cz)
function clockV(g, cu, v, cz, r, t = 0.3) {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.2832;
    pts.push(...P(cu + Math.cos(a) * r, v, cz + Math.sin(a) * r));
  }
  fp(g, pts, 0xf4ecd8);
  if (t === null) return; // 針はゲームの側で、世界の暦の時刻から毎フレーム描く
  const [x, y] = P(cu, v, cz);
  const h1 = P(cu + Math.cos(t) * r * 0.55, v, cz + Math.sin(t) * r * 0.55);
  const h2 = P(cu + Math.cos(t * 12 + 1.2) * r * 0.85, v, cz + Math.sin(t * 12 + 1.2) * r * 0.85);
  ln(g, 0.7, 0x202020, 1, x, y, h1[0], h1[1]);
  ln(g, 0.5, 0x202020, 1, x, y, h2[0], h2[1]);
}
// 低い塀・柵（U の向き / V の向き の線分）
export function fence(g, a, b, z, h, c, posts = 3) {
  const [x0, y0] = P(a[0], a[1], z + h);
  const [x1, y1] = P(b[0], b[1], z + h);
  ln(g, 0.6, c, 0.9, x0, y0, x1, y1);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(L / posts));
  for (let i = 0; i <= n; i++) {
    const u = a[0] + ((b[0] - a[0]) * i) / n;
    const v = a[1] + ((b[1] - a[1]) * i) / n;
    const p0 = P(u, v, z);
    ln(g, 0.6, c, 0.9, p0[0], p0[1], p0[0], p0[1] - h);
  }
}

// ===== 先史 =====
export function tent(g, U, V, Z, r = 3.2, c = 0xb09060) {
  shpoly(g, circUV(U, V, r, r, 10), Z, 7);
  const [x, y] = P(U, V, Z);
  const ap = [x + 0.3, y - r * 2.4];
  fp(g, [x - r * 1.414, y, x, y + r * 0.707, ...ap], mix(c, 0xfff0d0, 0.15));
  fp(g, [x, y + r * 0.707, x + r * 1.414, y, ...ap], mix(c, 0x201008, 0.4));
  // 入口と、はみ出した柱
  fp(g, [x - r * 0.55, y + r * 0.42, x - r * 0.05, y + r * 0.66, x - r * 0.25, y - r * 0.6], 0x2a1a10, 0.9);
  ln(g, 0.6, 0x5a3a20, 1, ap[0], ap[1], ap[0] - 1.6, ap[1] - 2);
  ln(g, 0.6, 0x5a3a20, 1, ap[0], ap[1], ap[0] + 1.4, ap[1] - 2.2);
  // 縫い目
  ln(g, 0.4, mix(c, 0x201008, 0.5), 0.6, x - r * 0.7, y + r * 0.35, ...ap);
}
export function campfire(g, U, V, Z) {
  const [x, y] = P(U, V, Z);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.28;
    ell(g, x + Math.cos(a) * 2.4, y + Math.sin(a) * 1.2, 0.8, 0.5, 0x7a7068);
  }
  ell(g, x, y, 4, 2, 0xffa040, 0.25);
  fp(g, [x - 1.6, y, x, y - 5, x + 1.6, y], 0xff8a20);
  fp(g, [x - 0.8, y, x + 0.2, y - 3.2, x + 0.9, y], 0xffe070);
  smoke(g, U, V, Z + 5, 7, 0xb8b8b8, 0.9);
}
export function dryingRack(g, U, V, Z) {
  const a = P(U - 3, V, Z);
  const b = P(U + 3, V, Z);
  ln(g, 0.7, 0x5a3a20, 1, a[0], a[1], a[0], a[1] - 5);
  ln(g, 0.7, 0x5a3a20, 1, b[0], b[1], b[0], b[1] - 5);
  ln(g, 0.6, 0x5a3a20, 1, a[0], a[1] - 5, b[0], b[1] - 5);
  for (let i = 0; i < 4; i++) {
    const x = a[0] + ((b[0] - a[0]) * (i + 0.5)) / 4;
    const y = a[1] + ((b[1] - a[1]) * (i + 0.5)) / 4 - 5;
    fp(g, [x - 0.7, y, x + 0.7, y, x + 0.5, y + 2.6, x - 0.5, y + 2.6], 0xa05a3a);
  }
}

// ===== 古代 =====
export function roundHut(g, U, V, Z, r = 3.6, wc = 0xb89a70, rc = 0xc8a85a) {
  cyl(g, U, V, r, Z, r * 0.9, wc, null, "cone", rc);
  // 戸口
  faceV(g, U - r * 0.25, U + r * 0.25, V + r * 0.98, Z, Z + 2.2, 0x2a1c12);
}
export function mudHouse(g, u0, v0, u1, v1, Z, c = 0xc8a070) {
  const h = rr(4, 5.5);
  shadow(g, u0, v0, u1, v1, Z, h);
  box3(g, u0, v0, u1, v1, Z, Z + h, c, mix(c, 0xffffff, 0.25));
  // 屋上のふち（へり）と、屋上の物
  const t = 0.5;
  box3(g, u0, v1 - t, u1, v1, Z + h, Z + h + 0.8, c);
  box3(g, u1 - t, v0, u1, v1, Z + h, Z + h + 0.8, mix(c, 0x101820, 0.1));
  faceV(g, u0 + (u1 - u0) * 0.4, u0 + (u1 - u0) * 0.58, v1, Z, Z + 2.6, 0x3a2416);
  faceU(g, u1, v0 + (v1 - v0) * 0.3, v0 + (v1 - v0) * 0.45, Z + 2.2, Z + 3.2, 0x2a1c12, 0.8);
  if (rnd() < 0.5) {
    const [x, y] = P(u0 + 1.6, v0 + 1.6, Z + h);
    ell(g, x, y, 1.1, 0.6, 0x9a5a30);
  }
}
export function granary(g, U, V, Z) {
  // 高床の倉
  for (const [a, b] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) {
    const p = P(U + a, V + b, Z);
    ln(g, 0.8, 0x5a3a20, 1, p[0], p[1], p[0], p[1] - 2.5);
  }
  cyl(g, U, V, 3, Z + 2.5, 4, 0xc0a070, null, "cone", 0xd0b060);
}
export function ziggurat(g, U, V, Z, s = 1) {
  const c = 0xc8a46a;
  let r = 15 * s;
  let z = Z;
  shadow(g, U - r, V - r, U + r, V + r, Z, 22 * s);
  for (let k = 0; k < 4; k++) {
    const h = 4.2 * s;
    box3(g, U - r, V - r, U + r, V + r, z, z + h, mix(c, 0xffffff, k * 0.04), mix(c, 0xfff0d0, 0.3));
    // 段のふちの影の線
    ln(g, 0.6, 0x5a4020, 0.5, ...P(U - r, V + r, z + h), ...P(U + r, V + r, z + h));
    z += h;
    r -= 3.3 * s;
  }
  // 頂上の祠
  box3(g, U - r * 0.8, V - r * 0.8, U + r * 0.8, V + r * 0.8, z, z + 4 * s, 0xe8d8b0);
  roof(g, U - r * 0.8, V - r * 0.8, U + r * 0.8, V + r * 0.8, z + 4 * s, 2, 0xe8d8b0, 0x2a6aa0);
  // 正面の階段（V = 大の面に、下から頂上へ）
  const w = 2.2 * s;
  const R0 = 15 * s;
  fp(g, [...P(U - w, V + R0 + 5 * s, Z), ...P(U + w, V + R0 + 5 * s, Z), ...P(U + w, V + r, z), ...P(U - w, V + r, z)], 0xe0c890);
  for (let k = 0; k < 14; k++) {
    const t = k / 14;
    const vv = V + R0 + 5 * s + (V + r - (V + R0 + 5 * s)) * t;
    const zz = Z + (z - Z) * t;
    ln(g, 0.4, 0x8a6a3a, 0.7, ...P(U - w, vv, zz), ...P(U + w, vv, zz));
  }
  fp(g, [...P(U + w, V + R0 + 5 * s, Z), ...P(U + w + 0.8, V + R0 + 5 * s, Z), ...P(U + w + 0.8, V + r, z), ...P(U + w, V + r, z)], 0x8a6a3a);
  // 両わきの火
  for (const a of [-1, 1]) {
    const [x, y] = P(U + a * (r + 1), V + r + 1, z);
    ell(g, x, y - 1.5, 0.9, 1.6, 0xffb040);
  }
}
export function palisade(g, pts, Z, c = 0x7a5a38) {
  for (let i = 0; i < pts.length - 2; i += 2) {
    const a = [pts[i], pts[i + 1]];
    const b = [pts[i + 2], pts[i + 3]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / 1.1));
    for (let k = 0; k < n; k++) {
      const u = a[0] + ((b[0] - a[0]) * k) / n;
      const v = a[1] + ((b[1] - a[1]) * k) / n;
      const p0 = P(u, v, Z(u, v));
      ln(g, 1, k % 2 ? c : mix(c, 0x000000, 0.2), 1, p0[0], p0[1], p0[0], p0[1] - 4.2);
    }
  }
}

// ===== 中世・近世の家 =====
// style: "timber"（木組み）| "stone" | "plaster" | "brick"
export function townHouse(g, u0, v0, u1, v1, Z, style = "timber", floors = 2) {
  const fl = 3.4;
  const h = floors * fl + rr(-0.3, 0.4);
  const along = u1 - u0 >= v1 - v0;
  const wallC = {
    timber: pick([0xeadcc0, 0xe4d2b0, 0xf0e6d0]),
    stone: pick([0xb8ae9c, 0xa89e8a, 0xc4baa4]),
    plaster: pick([0xf0e4c8, 0xe8d0a8, 0xf4ead8, 0xe0c8b0, 0xd8b8a0]),
    brick: pick([0xa8553a, 0x9a4a32, 0xb4664a]),
  }[style];
  const rc = style === "stone" ? pick([0x5a6068, 0x6a5a50, 0x4a5560]) : style === "brick" ? pick([0x5a4a48, 0x4a5058]) : pick([0xa0452a, 0xb4553a, 0x8a3a24, 0x9a5a3a, 0x7a4a3a]);
  shadow(g, u0, v0, u1, v1, Z, h + 4);
  box3(g, u0, v0, u1, v1, Z, Z + h, wallC);
  if (style === "timber") {
    // 木組みの柱と梁
    const bc = 0x4a3020;
    for (let k = 0; k <= 3; k++) {
      const u = u0 + ((u1 - u0) * k) / 3;
      ln(g, 0.6, bc, 0.9, ...P(u, v1, Z), ...P(u, v1, Z + h));
      const v = v1 - ((v1 - v0) * k) / 3;
      ln(g, 0.6, bc, 0.8, ...P(u1, v, Z), ...P(u1, v, Z + h));
    }
    ln(g, 0.6, bc, 0.9, ...P(u0, v1, Z + fl), ...P(u1, v1, Z + fl));
    ln(g, 0.6, bc, 0.8, ...P(u1, v1, Z + fl), ...P(u1, v0, Z + fl));
    ln(g, 0.5, bc, 0.7, ...P(u0, v1, Z), ...P(u0 + (u1 - u0) / 3, v1, Z + fl));
  }
  windows(g, u0, v0, u1, v1, Z, Z + h, { fl, cw: 2.8, c: 0x2a3442, fr: style === "brick" ? 0xe8dcc8 : null, lit: 0.45 });
  faceV(g, u0 + (u1 - u0) * 0.42, u0 + (u1 - u0) * 0.6, v1, Z, Z + 2.5, 0x3a2618);
  roof(g, u0, v0, u1, v1, Z + h, along ? 1 : 7, wallC, rc);
  if (rnd() < 0.45) {
    // 煙突
    const cu = along ? u0 + (u1 - u0) * 0.25 : (u0 + u1) / 2 - 0.5;
    const cv = along ? (v0 + v1) / 2 - 0.5 : v0 + (v1 - v0) * 0.25;
    const top = Z + h + (along ? (v1 - v0) : (u1 - u0)) * 0.5;
    box3(g, cu - 0.6, cv - 0.6, cu + 0.6, cv + 0.6, Z + h, top + 1, 0x8a6a5a);
  }
}
export function church(g, u0, v0, u1, v1, Z, c = 0xd8cfbe, big = false) {
  // 身廊（U の向きに長い）と、手前の端の塔
  const nh = big ? 13 : 9;
  const tw = (v1 - v0) * 0.62;
  const tu0 = u1 - tw;
  shadow(g, u0, v0, u1, v1, Z, nh + 22);
  // 後ろの丸い張り出し（身廊より奥なので先に描く）
  cyl(g, u0 + 0.6, (v0 + v1) / 2, (v1 - v0) * 0.36, Z, nh * 0.72, c, null, "cone", 0x4a5262);
  box3(g, u0, v0, tu0, v1, Z, Z + nh, c);
  // 控え壁
  for (let u = u0 + 3; u < tu0 - 1; u += 4.2) box3(g, u - 0.5, v1, u + 0.5, v1 + 0.9, Z, Z + nh * 0.75, mix(c, 0x101820, 0.06));
  windows(g, u0, v0, tu0, v1, Z + 1, Z + nh, { fl: nh * 0.7, cw: 4, c: 0x34405a, tall: 0.75, lit: 0.5 });
  roof(g, u0, v0, tu0, v1, Z + nh, 1, c, 0x4a5262);
  const mv = (v0 + v1) / 2;
  const th = nh + (big ? 16 : 10);
  box3(g, tu0, mv - tw / 2, u1, mv + tw / 2, Z, Z + th, mix(c, 0xffffff, 0.05));
  faceV(g, tu0 + tw * 0.3, u1 - tw * 0.3, mv + tw / 2, Z, Z + 4, 0x3a2a1c);
  faceV(g, tu0 + tw * 0.35, u1 - tw * 0.35, mv + tw / 2, Z + th - 5, Z + th - 2, 0x2a3040);
  faceU(g, u1, mv - tw * 0.15, mv + tw * 0.15, Z + th - 5, Z + th - 2, 0x2a3040);
  if (big) clockV(g, tu0 + tw / 2, mv + tw / 2 + 0.05, Z + th - 7.5, 1.6, 0.8);
  roof(g, tu0, mv - tw / 2, u1, mv + tw / 2, Z + th, 5, c, 0x3a4a5a);
  // 十字
  const [x, y] = P(tu0 + tw / 2, mv, Z + th + 20);
  ln(g, 0.5, 0xe8d8a0, 1, x, y + 3, x, y - 3);
  ln(g, 0.5, 0xe8d8a0, 1, x - 1.2, y - 1.5, x + 1.2, y - 1.5);
}
function crenels(g, a, b, z, c, step = 1.6) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.floor(L / step));
  for (let k = 0; k < n; k += 2) {
    const t0 = k / n;
    const t1 = (k + 1) / n;
    const u0 = a[0] + (b[0] - a[0]) * t0;
    const v0 = a[1] + (b[1] - a[1]) * t0;
    const u1 = a[0] + (b[0] - a[0]) * t1;
    const v1 = a[1] + (b[1] - a[1]) * t1;
    box3(g, Math.min(u0, u1) - 0.4, Math.min(v0, v1) - 0.4, Math.max(u0, u1) + 0.4, Math.max(v0, v1) + 0.4, z, z + 1.2, c);
  }
}
// 城壁の一辺（a → b、U か V に沿う）
export function wallSeg(g, a, b, Z, h = 7, c = 0xb0a690, t = 1.6) {
  const u0 = Math.min(a[0], b[0]) - (a[0] === b[0] ? t / 2 : 0);
  const u1 = Math.max(a[0], b[0]) + (a[0] === b[0] ? t / 2 : 0);
  const v0 = Math.min(a[1], b[1]) - (a[1] === b[1] ? t / 2 : 0);
  const v1 = Math.max(a[1], b[1]) + (a[1] === b[1] ? t / 2 : 0);
  shadow(g, u0, v0, u1, v1, Z, h);
  box3(g, u0, v0, u1, v1, Z - 1, Z + h, c, mix(c, 0xffffff, 0.2));
  // 石積みの横線
  for (let z = Z + 1.5; z < Z + h; z += 1.6) ln(g, 0.35, 0x5a5040, 0.35, ...P(u0, v1, z), ...P(u1, v1, z));
  crenels(g, a[0] === b[0] ? [u1 - 0.4, v0] : [u0, v1 - 0.4], a[0] === b[0] ? [u1 - 0.4, v1] : [u1, v1 - 0.4], Z + h, c);
}
// 門の上の通路（道の上に渡した石の箱。下は通れる）
export function gateArch(g, a, b, Z, h = 9, c = 0xb0a690, t = 2.4) {
  const alongU = a[1] === b[1];
  const u0 = Math.min(a[0], b[0]) - (alongU ? 0 : t / 2);
  const u1 = Math.max(a[0], b[0]) + (alongU ? 0 : t / 2);
  const v0 = Math.min(a[1], b[1]) - (alongU ? t / 2 : 0);
  const v1 = Math.max(a[1], b[1]) + (alongU ? t / 2 : 0);
  const zb = Z + h * 0.58;
  // 門の奥の暗がり（通路の天井の影）
  if (alongU) fp(g, [...P(u0, v1, zb), ...P(u1, v1, zb), ...P(u1, v0, zb), ...P(u0, v0, zb)], 0x2a2418, 0.5);
  box3(g, u0, v0, u1, v1, zb, Z + h, c, mix(c, 0xffffff, 0.2));
  for (let z = zb + 1.2; z < Z + h; z += 1.6) ln(g, 0.35, 0x5a5040, 0.35, ...P(u0, v1, z), ...P(u1, v1, z));
  crenels(g, alongU ? [u0, v1 - 0.4] : [u1 - 0.4, v0], alongU ? [u1, v1 - 0.4] : [u1 - 0.4, v1], Z + h, c);
}
export function tower(g, U, V, Z, r = 3.2, h = 12, c = 0xb8ae98, top = "cone", rc = 0x4a5a6a) {
  cyl(g, U, V, r, Z - 1, h + 1, c, null, top, rc);
  faceV(g, U - 0.4, U + 0.4, V + r, Z + h * 0.6, Z + h * 0.6 + 1.6, 0x202020);
}
export function castle(g, U, V, Z, s = 1) {
  const R = 18 * s;
  const c = 0xbab09a;
  // 奥の2辺 → 天守 → 手前の2辺の順に描く
  wallSeg(g, [U - R, V - R], [U + R, V - R], Z, 8 * s, c);
  wallSeg(g, [U - R, V - R], [U - R, V + R], Z, 8 * s, c);
  tower(g, U - R, V - R, Z, 3.6 * s, 13 * s, c, "battle");
  const k = 8 * s;
  shadow(g, U - k, V - k, U + k, V + k, Z, 26 * s);
  box3(g, U - k, V - k, U + k, V + k, Z, Z + 20 * s, mix(c, 0xffffff, 0.06));
  windows(g, U - k, V - k, U + k, V + k, Z + 4, Z + 20 * s, { fl: 5, cw: 4, c: 0x202428, tall: 0.5, lit: 0.4 });
  crenels(g, [U - k, V + k - 0.4], [U + k, V + k - 0.4], Z + 20 * s, c);
  crenels(g, [U + k - 0.4, V - k], [U + k - 0.4, V + k], Z + 20 * s, c);
  tower(g, U + k - 2, V - k + 2, Z + 20 * s, 2.2 * s, 6 * s, c, "cone", 0x3a4a6a);
  // 旗
  const [fx, fy] = P(U + k - 2, V - k + 2, Z + 20 * s + 6 * s + 7 * s);
  ln(g, 0.5, 0x303030, 1, fx, fy, fx, fy + 6);
  fp(g, [fx, fy, fx + 5, fy + 1.4, fx, fy + 2.8], 0xc03030);
  tower(g, U + R, V - R, Z, 3.6 * s, 13 * s, c, "battle");
  tower(g, U - R, V + R, Z, 3.6 * s, 13 * s, c, "battle");
  wallSeg(g, [U + R, V - R], [U + R, V + R], Z, 8 * s, c);
  wallSeg(g, [U - R, V + R], [U + R, V + R], Z, 8 * s, c);
  // 門
  faceV(g, U - 2.4, U + 2.4, V + R + 0.85, Z, Z + 5, 0x2a2018);
  tower(g, U + R, V + R, Z, 3.6 * s, 13 * s, c, "battle");
}
export function windmill(g, U, V, Z, ang = 0.6) {
  cyl(g, U, V, 2.6, Z, 9, 0xe8e0d0, null, "cone", 0x6a4a3a);
  const [x, y] = P(U + 2.2, V + 2.2, Z + 9.5);
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * Math.PI) / 2;
    const ex = x + Math.cos(a) * 11;
    const ey = y + Math.sin(a) * 9;
    const nx = -Math.sin(a) * 1.8;
    const ny = Math.cos(a) * 1.5;
    ln(g, 0.7, 0x4a3020, 1, x, y, ex, ey);
    fp(g, [x + (ex - x) * 0.2, y + (ey - y) * 0.2, ex, ey, ex + nx, ey + ny, x + (ex - x) * 0.2 + nx, y + (ey - y) * 0.2 + ny], 0xf4eee0, 0.9);
  }
  ell(g, x, y, 1, 0.8, 0x3a2a1a);
}
export function stall(g, u0, v0, Z, c = pick([0xc0392b, 0x2a7a4a, 0xe0a030, 0x2a5aa0])) {
  const u1 = u0 + 4;
  const v1 = v0 + 3;
  for (const [a, b] of [[u0, v1], [u1, v1], [u1, v0]]) {
    const p = P(a, b, Z);
    ln(g, 0.5, 0x5a4030, 1, p[0], p[1], p[0], p[1] - 3.2);
  }
  box3(g, u0 + 0.4, v0 + 0.4, u1 - 0.4, v1 - 0.4, Z, Z + 1.2, 0x9a7a50);
  fp(g, [...P(u0, v0, Z + 4), ...P(u1, v0, Z + 4), ...P(u1, v1, Z + 3.2), ...P(u0, v1, Z + 3.2)], c);
  for (let k = 0; k < 4; k += 2) fp(g, [...P(u0 + k, v0, Z + 4), ...P(u0 + k + 1, v0, Z + 4), ...P(u0 + k + 1, v1, Z + 3.2), ...P(u0 + k, v1, Z + 3.2)], 0xf4eee0, 0.9);
}
export function townHall(g, u0, v0, u1, v1, Z, t = 0.8) {
  const c = 0xe8dcc0;
  const h = 11;
  shadow(g, u0, v0, u1, v1, Z, h + 20);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  // 1階のアーチ（暗い四角）と、上の窓
  const n = 5;
  for (let k = 0; k < n; k++) {
    const a = u0 + ((u1 - u0) * (k + 0.2)) / n;
    const b = u0 + ((u1 - u0) * (k + 0.8)) / n;
    faceV(g, a, b, v1, Z, Z + 3.4, 0x4a3a2a);
  }
  windows(g, u0, v0, u1, v1, Z + 4, Z + h, { fl: 3.6, cw: 3.2, c: 0x2a3446, tall: 0.6, lit: 0.6 });
  roof(g, u0, v0, u1, v1, Z + h, 2, c, 0x4a6a7a);
  // 時計塔
  const mu = (u0 + u1) / 2;
  const tv = v1 - 3;
  const w = 3;
  box3(g, mu - w, tv - w, mu + w, tv + w, Z + h, Z + h + 14, mix(c, 0xffffff, 0.08));
  clockV(g, mu, tv + w + 0.05, Z + h + 10, 2, t);
  fp(g, [...P(mu - w - 0.6, tv + w + 0.6, Z + h + 14), ...P(mu + w + 0.6, tv + w + 0.6, Z + h + 14), ...P(mu, tv, Z + h + 22)], 0x4a7a6a);
  fp(g, [...P(mu + w + 0.6, tv + w + 0.6, Z + h + 14), ...P(mu + w + 0.6, tv - w - 0.6, Z + h + 14), ...P(mu, tv, Z + h + 22)], 0x2a5048);
}

// ===== 近代 =====
export function factory(g, u0, v0, u1, v1, Z, c = 0xa8553a) {
  const h = 6.5;
  shadow(g, u0, v0, u1, v1, Z, h + 3);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  windows(g, u0, v0, u1, v1, Z, Z + h, { fl: 3.2, cw: 2.6, c: 0x3a4652, tall: 0.6, lit: 0.5 });
  // のこぎり屋根（U の向きに並べる）
  const n = Math.max(2, Math.round((u1 - u0) / 5));
  for (let k = 0; k < n; k++) {
    const a = u0 + ((u1 - u0) * k) / n;
    const b = u0 + ((u1 - u0) * (k + 1)) / n;
    fp(g, [...P(a, v1, Z + h), ...P(b, v1, Z + h), ...P(b, v1, Z + h + 3.4)], mix(c, 0xffffff, 0.05));
    fp(g, [...P(a, v0, Z + h), ...P(a, v1, Z + h), ...P(b, v1, Z + h + 3.4), ...P(b, v0, Z + h + 3.4)], 0x5a5a60);
    fp(g, [...P(b, v0, Z + h + 3.4), ...P(b, v1, Z + h + 3.4), ...P(b, v1, Z + h), ...P(b, v0, Z + h)], 0x8aa0b4, 0.9);
  }
}
export function chimney(g, U, V, Z, h = 22, smokeOn = true) {
  cyl(g, U, V, 1.5, Z, h, 0x9a4a32, null, "flat");
  for (let z = Z + 3; z < Z + h; z += 4) ln(g, 0.4, 0x3a2018, 0.5, ...P(U - 1.1, V + 1.1, z), ...P(U + 1.1, V + 1.1, z));
  if (smokeOn) smoke(g, U, V, Z + h + 1, 9, 0x9a9a9a, 1.3);
}
// ガスホルダー（産業）: 煉瓦の水槽の上で、2段の鐘（ふた）がガスの量に合わせて上下する。
// まわりを鋳鉄の柱（格子の2本組み）と、3段の格子の梁が囲む。鐘の頂は浅い丸屋根で、放射状の骨と手すりがある
export function gasholder(g, U, V, Z) {
  const R = 9.3; // 柱の輪
  const H = 20.5; // 柱の高さ
  const r2 = 8.5; // 下の鐘
  const r1 = 7.8; // 上の鐘
  const z0 = Z + 1.5; // 水槽の縁
  const zm = Z + 7.4; // 下の鐘の上の端
  const zt = Z + 12.8; // 上の鐘の上の端
  const N = 12;
  const iron = 0x2f3a40;
  const ironL = 0x6b7a82;
  const bell = 0x55705f;
  const front = (a) => Math.cos(a) + Math.sin(a);
  // 輪の線（half: 1 手前の半分、-1 奥の半分、0 ぜんぶ）
  const ring = (r, z, w, c, a, half) => {
    const pts = [];
    const a0 = half === -1 ? 2.356 : -0.785;
    const span = half ? 3.1416 : 6.2832;
    for (let i = 0; i <= 28; i++) {
      const t = a0 + (i / 28) * span;
      pts.push(...P(U + Math.cos(t) * r, V + Math.sin(t) * r, z));
    }
    lnp(g, pts, w, c, a);
  };
  // 円筒の手前の面（継ぎ目の帯つき）
  const drum = (r, za, zb, c, seam) => {
    const M = 28;
    for (let i = 0; i < M; i++) {
      const a0 = (i / M) * 6.2832;
      const a1 = ((i + 1) / M) * 6.2832;
      const am = (a0 + a1) / 2;
      if (front(am) <= -0.05) continue;
      const col = mix(mix(c, 0x0b1420, 0.5), mix(c, 0xffffff, 0.14), 0.5 + 0.5 * Math.cos(am - 2.27));
      fp(g, [...P(U + Math.cos(a0) * r, V + Math.sin(a0) * r, za), ...P(U + Math.cos(a1) * r, V + Math.sin(a1) * r, za), ...P(U + Math.cos(a1) * r, V + Math.sin(a1) * r, zb), ...P(U + Math.cos(a0) * r, V + Math.sin(a0) * r, zb)], col);
    }
    if (seam) for (let z = za + seam; z < zb - 0.4; z += seam) ring(r, z, 0.3, mix(c, 0x0b1420, 0.45), 0.5, 1);
    ring(r, zb, 0.5, mix(c, 0xffffff, 0.35), 0.8, 1);
  };
  const col = (i) => {
    const a = (i / N) * 6.2832 + 0.26;
    return [a, U + Math.cos(a) * R, V + Math.sin(a) * R];
  };
  const column = (i) => {
    const [a, u, v] = col(i);
    const tu = -Math.sin(a) * 0.45;
    const tv = Math.cos(a) * 0.45;
    box3(g, u - 0.8, v - 0.8, u + 0.8, v + 0.8, Z, z0 + 0.5, 0x9a8c78);
    ln(g, 0.7, iron, 1, ...P(u - tu, v - tv, z0), ...P(u - tu, v - tv, Z + H));
    ln(g, 0.7, iron, 1, ...P(u + tu, v + tv, z0), ...P(u + tu, v + tv, Z + H));
    const zz = [];
    for (let z = z0, k = 0; z <= Z + H; z += 1.3, k++) zz.push(...P(u + (k % 2 ? tu : -tu), v + (k % 2 ? tv : -tv), z));
    lnp(g, zz, 0.3, ironL, 0.85);
    const [x, y] = P(u, v, Z + H);
    g.rect(x - 0.8, y - 1, 1.6, 1).fill(tint(iron));
    ell(g, x, y - 1, 0.8, 0.4, ironL);
  };
  const tiers = [Z + H * 0.42, Z + H * 0.72, Z + H - 0.2];
  const girder = (i, z) => {
    const [, ua, va] = col(i);
    const [, ub, vb] = col(i + 1);
    ln(g, 0.6, iron, 1, ...P(ua, va, z), ...P(ub, vb, z));
    ln(g, 0.45, iron, 0.95, ...P(ua, va, z - 1.1), ...P(ub, vb, z - 1.1));
    const pts = [];
    for (let k = 0; k <= 6; k++) pts.push(...P(ua + ((ub - ua) * k) / 6, va + ((vb - va) * k) / 6, k % 2 ? z - 1.1 : z));
    lnp(g, pts, 0.3, ironL, 0.8);
  };
  const isFront = (i) => front(col(i)[0]) > 0;
  const gFront = (i) => front(((i + 0.5) / N) * 6.2832 + 0.26) > 0;
  shadow(g, U - R, V - R, U + R, V + R, Z, H * 0.75);
  // 水槽の煉瓦の縁と、中の水
  drum(R + 0.9, Z, z0, 0x8e5a44, 0);
  {
    const [x, y] = P(U, V, z0);
    ell(g, x, y, (R + 0.9) * 1.414, (R + 0.9) * 0.707, 0xa87058);
    ell(g, x, y, (R + 0.3) * 1.414, (R + 0.3) * 0.707, 0x2a3a40);
  }
  // 奥の柱と梁
  for (let i = 0; i < N; i++) if (!isFront(i)) column(i);
  for (let i = 0; i < N; i++) if (!gFront(i)) for (const z of tiers) girder(i, z);
  // 下の鐘と、その上の縁（上の鐘を受ける樋）
  drum(r2, z0, zm, mix(bell, 0x101820, 0.08), 1.5);
  {
    const [x, y] = P(U, V, zm);
    ell(g, x, y, r2 * 1.414, r2 * 0.707, mix(bell, 0xffffff, 0.12));
    ell(g, x, y, r1 * 1.414, r1 * 0.707, mix(bell, 0x101820, 0.35));
  }
  // 上の鐘
  drum(r1, zm, zt, bell, 1.4);
  // 頂: 浅い丸屋根（日の当たる左を明るく、右の半分を少し暗く）と放射状の骨
  const lev = [[1, 0], [0.8, 0.5], [0.58, 0.95], [0.34, 1.25], [0.12, 1.42]];
  for (const [k, dz] of lev) {
    const [x, y] = P(U, V, zt + dz);
    ell(g, x, y, r1 * k * 1.414, r1 * k * 0.707, mix(bell, 0xffffff, 0.16 + 0.2 * dz));
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = -Math.PI / 2 + (i / 12) * Math.PI;
      pts.push(x + Math.cos(t) * r1 * k * 1.414, y + Math.sin(t) * r1 * k * 0.707);
    }
    fp(g, pts, 0x0b1420, 0.08);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.2832;
    const pts = [];
    for (const [k, dz] of lev) pts.push(...P(U + Math.cos(a) * r1 * k, V + Math.sin(a) * r1 * k, zt + dz));
    lnp(g, pts, 0.3, mix(bell, 0x0b1420, 0.5), 0.45);
  }
  {
    const [x, y] = P(U, V, zt + 1.45);
    g.rect(x - 0.5, y - 1.2, 1, 1.2).fill(tint(0x3a4a44));
    ell(g, x, y - 1.2, 0.6, 0.3, 0x5a6a64);
  }
  // 頂のまわりの手すり
  ring(r1 - 0.25, zt + 0.9, 0.3, 0xe4e8e6, 0.55, 0);
  // 鐘を柱に沿わせる腕
  for (let i = 0; i < N; i++) {
    const [a, u, v] = col(i);
    ln(g, 0.45, iron, 0.9, ...P(U + Math.cos(a) * r1, V + Math.sin(a) * r1, zt), ...P(u, v, zt + 0.4));
  }
  // 手前の柱と梁
  for (let i = 0; i < N; i++) if (gFront(i)) for (const z of tiers) girder(i, z);
  for (let i = 0; i < N; i++) if (isFront(i)) column(i);
}
export function warehouse(g, u0, v0, u1, v1, Z, c = 0x9a6a4a) {
  const h = 7;
  shadow(g, u0, v0, u1, v1, Z, h + 3);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  const n = Math.max(1, Math.round((u1 - u0) / 6));
  for (let k = 0; k < n; k++) faceV(g, u0 + ((u1 - u0) * (k + 0.25)) / n, u0 + ((u1 - u0) * (k + 0.75)) / n, v1, Z, Z + 4.5, 0x3a3028);
  roof(g, u0, v0, u1, v1, Z + h, 1, c, 0x5a5a5e);
}
export function rowHouses(g, u0, v0, u1, v1, Z, n = 4) {
  // 長屋（U の向きに並ぶ。1軒ずつ屋根の色と高さを少し変える）
  const c0 = pick([0xa8553a, 0x9a4a32, 0xb8754a, 0xc8a080]);
  for (let k = 0; k < n; k++) {
    const a = u0 + ((u1 - u0) * k) / n;
    const b = u0 + ((u1 - u0) * (k + 1)) / n;
    const h = 7 + (k % 2) * 0.6;
    shadow(g, a, v0, b, v1, Z, h + 3);
    box3(g, a, v0, b, v1, Z, Z + h, mix(c0, 0xffffff, (k % 2) * 0.06));
    windows(g, a, v0, b, v1, Z, Z + h, { fl: 3.3, cw: 2.4, c: 0x2a3442, fr: 0xe8dcc8, lit: 0.5 });
    roof(g, a, v0, b, v1, Z + h, 7, c0, 0x4a4a52);
    box3(g, b - 1.1, v0 + 1, b - 0.1, v0 + 2, Z + h, Z + h + 4.5, 0x8a5a4a);
  }
}
export function station(g, u0, v0, u1, v1, Z) {
  const c = 0xc8a888;
  shadow(g, u0, v0, u1, v1, Z, 9);
  box3(g, u0, v0, u1, v1, Z, Z + 7, c);
  windows(g, u0, v0, u1, v1, Z, Z + 7, { fl: 3.4, cw: 3, c: 0x2a3446, tall: 0.65, lit: 0.6 });
  roof(g, u0, v0, u1, v1, Z + 7, 2, c, 0x4a5a6a);
  const mu = (u0 + u1) / 2;
  clockV(g, mu, v1 + 0.05, Z + 5, 1.2, 1.1);
}

// ===== 現代（参考の作り方） =====
const WL = [0xd9d2c4, 0xc9b9a0, 0xe8e4da, 0x9b8a7a, 0xa9503a, 0xb86a4a, 0x8d97a3, 0xc7ccd1, 0x5f6b78, 0xd8c7a5];
const GL = [0x6f9bc4, 0x86b4d8, 0x4f8aa0, 0x3d6d8a, 0x5a7f9a, 0x7aa8a0, 0x3a4a5e, 0x9fb7c9];
const HW = [0xf2ede0, 0xe8d9b8, 0xd9b88a, 0xc77d5a, 0xb9c4cf, 0x9fb59a, 0xe3c9c0, 0xcfc7b8];
const HR = [0xb8553a, 0xa0522d, 0x6b7078, 0x4a5560, 0x7a4a2e, 0x8a9a6a, 0x3f5f7a];
const DG = [0x16263a, 0x1f3a4a, 0x2a2a35, 0x23364a, 0x1a3a3a];
const mkO = () => ({ st: pick([1, 1, 2, 3, 3, 4]), fl: rr(2.8, 4.4), cw: rr(2.4, 4.4), lit: rr(0.12, 0.45), gc: pick(DG) });
export function modernBld(g, u0, v0, u1, v1, Z, core, fut = false) {
  const w = u1 - u0;
  const d = v1 - v0;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const o = mkO();
  if (fut) Object.assign(o, { lit: NIGHT.on ? o.lit : 0.02, gc: pick([0x2a5a7a, 0x34688a, 0x285070]) });
  const k = rnd();
  const sc = 0.45 + 0.55 * Math.min(1, core * 3);
  const Hh = (rr(10, 24) + core * rr(40, 110)) * sc * (fut ? 1.25 : 1);
  const gl = fut ? pick([0x8fd0e8, 0x9ad8d0, 0x7ab8e0, 0xa8e0f0, 0xc8e8f0]) : pick(GL);
  const wc = fut ? pick([0xf0f4f6, 0xe4ecef, 0xdde8e4]) : pick(WL);
  const rc = pick(HR);
  if (core > 0.5 && k < 0.5) {
    let a = u0;
    let b = v0;
    let cc = u1;
    let e = v1;
    let z = Z;
    const nt = 2 + ((rnd() * 3) | 0);
    for (let t = 0; t < nt; t++) {
      const th = (Hh * rr(0.25, 0.45)) / (t ? 1.25 : 0.7);
      wing(g, a, b, cc, e, z, th, gl, fut ? { ...o, st: 3 } : o, t === nt - 1 ? (fut ? pick([6, 5, 0]) : pick([0, 4, 5, 6, 3])) : 0, rc);
      z += th;
      a += rr(0, w * 0.16);
      b += rr(0, d * 0.16);
      cc -= rr(0, w * 0.16);
      e -= rr(0, d * 0.16);
    }
    return z;
  }
  if (core > 0.25 && k < 0.72) {
    const ph = rr(4, 8);
    const i = rr(1.2, 2.6);
    wing(g, u0, v0, u1, v1, Z, ph, wc, { ...o, st: 1, sh: true }, 0, rc);
    wing(g, u0 + i, v0 + i, u1 - i - rr(0, 1.5), v1 - i - rr(0, 1.5), Z + ph, Hh * rr(0.7, 1.2), gl, { ...o, st: fut ? 3 : pick([2, 3, 4]) }, fut ? 6 : pick([0, 5, 3]), rc);
    return Z + ph + Hh;
  }
  if (core > 0.15 && k < 0.84) {
    const h = Hh * rr(0.5, 1);
    cyl(g, mu, mv, Math.min(w, d) * 0.46, Z, h, gl, fut ? { ...o, st: 3, fl: 3 } : o, "flat", 0x9ad0e0);
    return Z + h;
  }
  const vm = v0 + d * rr(0.4, 0.6);
  const um = u0 + w * rr(0.4, 0.6);
  const h1 = rr(8, 22) * (1 + core) * sc;
  const h2 = rr(8, 22) * (1 + core) * sc;
  wing(g, u0, v0, u1, vm, Z, h1, wc, { ...o, sh: rnd() < 0.4 }, pick([0, 0, 3, 1]), rc);
  wing(g, u0, vm, um, v1, Z, h2, pick(WL), mkO(), pick([0, 1, 2, 3]), pick(HR));
  if (rnd() < 0.6) wing(g, um, vm, u1, v1, Z, rr(6, 16) * sc, pick(WL), { ...mkO(), sh: true }, pick([0, 3]), pick(HR));
  return Z + Math.max(h1, h2);
}
export function suburbHouse(g, u0, v0, u1, v1, Z, season = "summer") {
  const o = mkO();
  const c = pick(HW);
  const rc = pick(HR);
  const h = rr(4.5, 7.5);
  const a = rr(0.7, 1.8);
  const A = [u0 + a, v0 + a, u1 - a - rr(0, 2.2), v1 - a - rr(0, 2.2)];
  const rt = pick([1, 1, 7, 2, 3]);
  quad(g, u0, v0, u1, v1, Z + 0.02, season === "winter" ? 0xeef2f6 : mix(0x5a9a38, 0x9cc247, rnd()), 0.85);
  quad(g, A[2] - 1, A[3], A[2] + 1.5, v1, Z + 0.05, 0x9a9a9a, 0.8);
  if (rnd() < 0.15 && season !== "winter") quad(g, u0 + 0.6, v0 + 0.6, u0 + 3.4, v0 + 3, Z + 0.1, 0x4fc3d9, 0.9);
  g.moveTo(...P(u0, v1, Z + 1)).lineTo(...P(u1, v1, Z + 1)).lineTo(...P(u1, v0, Z + 1)).stroke({ width: 0.5, color: tint(0xf2efe6), alpha: 0.8 });
  wing(g, A[0], A[1], A[2], A[3], Z, h, c, { ...o, st: 1 }, rt, rc);
  if (rnd() < 0.5) tree(g, u0 + 1.5, v1 - 1.5, Z, "small", season, 0.8);
}
export function park(g, u0, v0, u1, v1, Z, season = "summer") {
  quad(g, u0, v0, u1, v1, Z + 0.03, season === "winter" ? 0xeef2f6 : 0x6fae45, 0.95);
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  quad(g, mu - 0.6, v0, mu + 0.6, v1, Z + 0.1, 0xd9d2b8, 0.9);
  quad(g, u0, mv - 0.6, u1, mv + 0.6, Z + 0.1, 0xd9d2b8, 0.9);
  const [x, y] = P(mu, mv, Z);
  ell(g, x, y, 3.2, 1.6, season === "winter" ? 0xc8dcea : 0x4fc3d9);
  ell(g, x, y - 0.8, 1.2, 0.6, 0xffffff, 0.8);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.8;
    tree(g, mu + Math.cos(a) * 4, mv + Math.sin(a) * 4, Z, "small", season, 0.9);
  }
}
export function car(g, U, V, Z, alongU, col = pick([0xc0392b, 0x2a5aa0, 0xe8e8e8, 0x222a30, 0xe0b030, 0x3c8a4a, 0x9aa0a8])) {
  const a = alongU ? 1.8 : 0.8;
  const b = alongU ? 0.8 : 1.8;
  box3(g, U - a, V - b, U + a, V + b, Z, Z + 1.2, col);
  box3(g, U - a * 0.55, V - b * 0.55, U + a * 0.55, V + b * 0.55, Z + 1.2, Z + 2, 0x2a3340);
  if (NIGHT.on) {
    const [x, y] = P(alongU ? U + a : U, alongU ? V : V + b, Z + 0.7);
    fpRaw(g, [x - 0.6, y - 0.3, x + 0.6, y - 0.3, x + 0.6, y + 0.3, x - 0.6, y + 0.3], 0xfff0c0, 1);
    LIGHTS.push([x - 3, y - 1, x + 3, y - 1, x + 3, y + 1, x - 3, y + 1]);
  }
}
export function streetLamp(g, U, V, Z) {
  const [x, y] = P(U, V, Z);
  ln(g, 0.5, 0x3a4048, 1, x, y, x, y - 7);
  if (NIGHT.on) {
    ell(g, x, y - 7, 0.9, 0.6, 0xfff2c0);
    LIGHTS.push([x - 5, y - 4, x + 5, y - 4, x + 5, y + 1, x - 5, y + 1]);
  }
}
export function crane(g, U, V, Z, ang = 0) {
  // 港のコンテナクレーン（脚と腕）
  const c = 0xd04a2a;
  for (const [a, b] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) {
    const p = P(U + a, V + b, Z);
    ln(g, 1, c, 1, p[0], p[1], p[0], p[1] - 22);
  }
  box3(g, U - 3.5, V - 3.5, U + 3.5, V + 3.5, Z + 20, Z + 23, c);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const a = P(U - ca * 10, V - sa * 10, Z + 24);
  const b = P(U + ca * 26, V + sa * 26, Z + 24);
  ln(g, 1.6, c, 1, a[0], a[1], b[0], b[1]);
  const t = P(U, V, Z + 31);
  ln(g, 0.5, 0x404040, 1, t[0], t[1], b[0], b[1]);
  ln(g, 0.5, 0x404040, 1, t[0], t[1], a[0], a[1]);
  ln(g, 0.8, c, 1, t[0], t[1], ...P(U, V, Z + 23));
  box3(g, U - 1.5, V - 1.5, U + 1.5, V + 1.5, Z + 23, Z + 25.5, 0xe8e8e8);
}
export function containers(g, u0, v0, u1, v1, Z, rows = 3) {
  const cols = [0xc0392b, 0x2a5aa0, 0x3c8a4a, 0xe0a030, 0x8a8a8a, 0xd06a2a, 0x2a7a8a];
  const L = 6;
  const Wd = 2.4;
  for (let v = v0; v + Wd <= v1; v += Wd + 0.4)
    for (let u = u0; u + L <= u1; u += L + 0.4) {
      const n = 1 + ((rnd() * rows) | 0);
      for (let k = 0; k < n; k++) {
        const c = pick(cols);
        box3(g, u, v, u + L, v + Wd, Z + k * 2.4, Z + (k + 1) * 2.4, c);
        ln(g, 0.3, 0x000000, 0.3, ...P(u + L * 0.5, v + Wd, Z + k * 2.4), ...P(u + L * 0.5, v + Wd, Z + (k + 1) * 2.4));
      }
    }
}
export function stadium(g, U, V, Z, a = 26, b = 20) {
  const N = 64;
  const ring = (f) => {
    const o = [];
    for (let i = 0; i < N; i++) {
      const t = (i / N) * 6.2832;
      o.push(U + Math.cos(t) * a * f, V + Math.sin(t) * b * f);
    }
    return o;
  };
  const O = ring(1);
  shpoly(g, O, Z, 12);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const t = ((i + 0.5) / N) * 6.2832;
    const nx = Math.cos(t) / a;
    const ny = Math.sin(t) / b;
    if (nx + ny < 0) continue;
    const u0 = O[2 * i];
    const v0 = O[2 * i + 1];
    const u1 = O[2 * j];
    const v1 = O[2 * j + 1];
    const col = litFace(0xdfe5e8, nx, ny, 0);
    fp(g, [...P(u0, v0, Z), ...P(u1, v1, Z), ...P(u1, v1, Z + 10), ...P(u0, v0, Z + 10)], col);
    if (i % 2 === 0) fp(g, [...P(u0, v0, Z + 4), ...P(u1, v1, Z + 4), ...P(u1, v1, Z + 7.5), ...P(u0, v0, Z + 7.5)], 0x34506a, 0.8);
  }
  const top = [];
  for (let i = 0; i < N; i++) top.push(...P(O[2 * i], O[2 * i + 1], Z + 10));
  fp(g, top, 0xe8edf0);
  const IN = ring(0.72);
  const inner = [];
  for (let i = 0; i < N; i++) inner.push(...P(IN[2 * i], IN[2 * i + 1], Z + 10));
  fp(g, inner, 0x8a3a3a);
  const F = ring(0.55);
  const fld = [];
  for (let i = 0; i < N; i++) fld.push(...P(F[2 * i], F[2 * i + 1], Z + 9.5));
  fp(g, fld, 0x4d9a3c);
  for (let k = 0; k < 160; k++) {
    const t = rr(0, 6.2832);
    const f = rr(0.58, 0.95);
    const [x, y] = P(U + Math.cos(t) * a * f, V + Math.sin(t) * b * f, Z + 10.2);
    ell(g, x, y, 0.5, 0.4, pick([0xe8c9a0, 0xd04040, 0x3050c0, 0xf0f0f0]), 0.8);
  }
}

// ===== 未来 =====
export function dome(g, U, V, Z, r = 14, c = 0xbfe6f4) {
  shpoly(g, circUV(U, V, r, r, 20), Z, r * 0.9);
  const [x, y] = P(U, V, Z);
  ell(g, x, y, r * 1.414, r * 0.707, 0xd8e4e8);
  // 半球: 横に切った輪を重ねる（下ほど暗く、左上が明るい）
  for (let k = 0; k < 10; k++) {
    const t = k / 10;
    const zz = Math.sin((t * Math.PI) / 2) * r;
    const rr2 = Math.cos((t * Math.PI) / 2) * r;
    const [cx2, cy2] = P(U, V, Z + zz);
    ell(g, cx2, cy2 - rr2 * 0.1, rr2 * 1.414, rr2 * 0.85, mix(mix(c, 0x2a5a7a, 0.35), c, t), 0.55 + t * 0.3);
  }
  const [hx, hy] = P(U - r * 0.3, V + r * 0.1, Z + r * 0.75);
  ell(g, hx, hy, r * 0.45, r * 0.22, 0xffffff, 0.45);
  // 骨組みの線
  for (let i = 0; i < 6; i++) {
    const a = -0.4 + i * 0.55;
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = (k / 8) * (Math.PI / 2);
      pts.push(...P(U + Math.cos(a) * Math.cos(t) * r, V + Math.sin(a) * Math.cos(t) * r, Z + Math.sin(t) * r));
    }
    lnp(g, pts, 0.4, 0xffffff, 0.4);
  }
  if (NIGHT.on) LIGHTS.push([x - r, y - r * 0.4, x + r, y - r * 0.4, x + r, y + r * 0.2, x - r, y + r * 0.2]);
}
export function solarField(g, u0, v0, u1, v1, Z) {
  for (let v = v0; v + 3 <= v1; v += 4.2)
    for (let u = u0; u + 7 <= u1; u += 7.6) {
      fp(g, [...P(u, v, Z + 1.6), ...P(u + 7, v, Z + 1.6), ...P(u + 7, v + 3, Z + 0.4), ...P(u, v + 3, Z + 0.4)], 0x23406a);
      ln(g, 0.3, 0x8ab0d8, 0.6, ...P(u, v + 1.5, Z + 1), ...P(u + 7, v + 1.5, Z + 1));
      ln(g, 0.4, 0xc8d8e8, 0.7, ...P(u, v, Z + 1.6), ...P(u + 7, v, Z + 1.6));
    }
}
export function rocketPad(g, U, V, Z, lift = 0) {
  // 発射台（丸い台・塔）とロケット
  const pad = circUV(U, V, 12, 12, 24);
  const ring = [];
  for (let i = 0; i < 24; i++) ring.push(...P(pad[2 * i], pad[2 * i + 1], Z + 0.4));
  fp(g, ring, 0xb8bcc0);
  const ring2 = [];
  for (let i = 0; i < 24; i++) ring2.push(...P(U + (pad[2 * i] - U) * 0.55, V + (pad[2 * i + 1] - V) * 0.55, Z + 0.5));
  fp(g, ring2, 0x6a6e72);
  // 塔
  const tu = U - 6;
  const tv = V - 6;
  for (const [a, b] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) {
    const p = P(tu + a, tv + b, Z);
    ln(g, 0.7, 0xc04a2a, 1, p[0], p[1], p[0], p[1] - 44);
  }
  for (let z = Z + 3; z < Z + 44; z += 3.5) ln(g, 0.4, 0xc04a2a, 0.8, ...P(tu - 1.2, tv + 1.2, z), ...P(tu + 1.2, tv + 1.2, z + 3.5));
  // ロケット
  const zr = Z + 1 + lift;
  cyl(g, U, V, 2.2, zr, 34, 0xf4f4f4, null, "cone", 0xf4f4f4);
  for (const z of [zr + 8, zr + 24]) ln(g, 1.2, 0x2a2a2a, 0.9, ...P(U - 1.6, V + 1.6, z), ...P(U + 1.6, V + 1.6, z));
  for (const [a, b] of [[-3, 0], [0, 3], [3, 0]]) fp(g, [...P(U + a * 0.6, V + b * 0.6, zr), ...P(U + a * 1.2, V + b * 1.2, zr - 1), ...P(U + a * 0.6, V + b * 0.6, zr + 6)], 0x3a3a40);
  if (lift > 0) {
    const [x, y] = P(U, V, zr);
    fp(g, [x - 2.5, y, x + 2.5, y, x, y + 16], 0xffd070, 0.95);
    fp(g, [x - 1.2, y, x + 1.2, y, x, y + 9], 0xffffff, 0.95);
    for (let i = 0; i < 9; i++) ell(g, x + rr(-14, 14), y + rr(8, 22), rr(4, 9), rr(2, 5), 0xe8e8e8, 0.55);
  }
}
// 未来のまんなかの塔: 段になったガラスの塔・空中の庭の輪・細い尖塔
export function megaTower(g, U, V, Z, r = 12) {
  let z = Z;
  let k = r;
  shadow(g, U - r, V - r, U + r, V + r, Z, 120);
  for (let t = 0; t < 5; t++) {
    const h = [26, 24, 22, 20, 16][t];
    wing(g, U - k, V - k, U + k, V + k, z, h, mix(0x8fd0e8, 0x4a90c0, t * 0.12), { st: 3, fl: 3.2, cw: 3, lit: 0.3, gc: 0x1f3a4a }, 0, 0x5a6370);
    z += h;
    // 空中の庭
    quad(g, U - k - 1.5, V - k - 1.5, U + k + 1.5, V + k + 1.5, z, 0xe8eef0);
    quad(g, U - k - 0.8, V - k - 0.8, U + k + 0.8, V + k + 0.8, z + 0.1, 0x5a9a48);
    for (let i = 0; i < 4; i++) blob(g, U + rr(-k, k), V + k - rr(0, 2), z + 1.4, rr(1.2, 2), 0x4a8a3a);
    k *= 0.78;
  }
  const [x, y] = P(U, V, z);
  ln(g, 1.4, 0xe8eef2, 1, x, y, x, y - 40);
  ell(g, x, y - 40, 1.6, 1.6, 0x9adcf0);
}
export function flyer(g, U, V, Z, h, c = 0xf0f4f8) {
  shpoly(g, circUV(U, V, 1.8, 1.2, 8), Z, 1);
  const [x, y] = P(U, V, Z + h);
  ell(g, x, y, 2.6, 1.1, c);
  ell(g, x - 0.6, y - 0.6, 1.2, 0.5, 0x4a9ad0);
  if (NIGHT.on) LIGHTS.push([x - 3, y - 1, x + 3, y - 1, x + 3, y + 1, x - 3, y + 1]);
}
export function greenRoof(g, u0, v0, u1, v1, z) {
  quad(g, u0 + 0.6, v0 + 0.6, u1 - 0.6, v1 - 0.6, z + 0.05, 0x5a9a48);
  for (let i = 0; i < 3; i++) blob(g, rr(u0 + 1.5, u1 - 1.5), rr(v0 + 1.5, v1 - 1.5), z + 1.2, rr(1.2, 2), 0x4a8a3a);
}
export { gear };

// ===== 近代からの建物（種類を増やす） =====
// マンサード屋根（ゆるい斜面の上に平らな屋根）と屋根窓
export function mansard(g, u0, v0, u1, v1, z, rh, c, dorm = true) {
  const i = Math.min(1.8, (u1 - u0) * 0.2, (v1 - v0) * 0.2);
  const A = [u0, v0, u1, v1];
  const B = [u0 + i, v0 + i, u1 - i, v1 - i];
  // 前の左（V = v1）と前の右（U = u1）の斜面
  fp(g, [...P(A[0], A[3], z), ...P(A[2], A[3], z), ...P(B[2], B[3], z + rh), ...P(B[0], B[3], z + rh)], litFace(c, 0, 1, 0.9));
  fp(g, [...P(A[2], A[3], z), ...P(A[2], A[1], z), ...P(B[2], B[1], z + rh), ...P(B[2], B[3], z + rh)], litFace(c, 1, 0, 0.9));
  fp(g, [...P(B[0], B[1], z + rh), ...P(B[2], B[1], z + rh), ...P(B[2], B[3], z + rh), ...P(B[0], B[3], z + rh)], mix(c, 0xffffff, 0.2));
  if (!dorm) return;
  const n = Math.max(1, Math.round((u1 - u0) / 4));
  for (let k = 0; k < n; k++) {
    const um = u0 + ((u1 - u0) * (k + 0.5)) / n;
    const vv = v1 - i * 0.5;
    box3(g, um - 0.7, vv - 0.6, um + 0.7, vv + 0.3, z + rh * 0.25, z + rh * 0.8, 0xe8e0d0);
    faceV(g, um - 0.4, um + 0.4, vv + 0.31, z + rh * 0.32, z + rh * 0.68, NIGHT.on && rnd() < 0.4 ? 0xffd27a : 0x2a3442);
  }
}
// 銀行・役所（石づくり、列柱と三角の破風、まんなかに小さなドーム）
export function bank(g, u0, v0, u1, v1, Z) {
  const c = 0xdcd2bc;
  const h = 10;
  shadow(g, u0, v0, u1, v1, Z, h + 5);
  box3(g, u0, v0, u1, v1, Z, Z + 1.3, 0xb8ae98);
  box3(g, u0 + 1.2, v0 + 1.2, u1 - 1.2, v1 - 1.2, Z + 1.3, Z + h, c);
  windows(g, u0 + 1.2, v0 + 1.2, u1 - 1.2, v1 - 1.2, Z + 1.3, Z + h - 1.4, { fl: 3.6, cw: 3, c: 0x34404c, tall: 0.62, lit: 0.3 });
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  cyl(g, mu, mv, Math.min(u1 - u0, v1 - v0) * 0.2, Z + h, 2, c, null, "dome", 0x5f9484);
  // 正面（V = v1）の列柱・梁・破風
  const n = Math.max(4, Math.round((u1 - u0) / 2.6));
  for (let k = 0; k < n; k++) {
    const uu = u0 + 1.8 + ((u1 - u0 - 3.6) * k) / (n - 1);
    cyl(g, uu, v1 - 0.4, 0.42, Z + 1.3, h - 2.7, 0xf2ecdc, null, "flat");
  }
  box3(g, u0 + 0.8, v1 - 1.4, u1 - 0.8, v1 + 0.2, Z + h - 1.4, Z + h, 0xeae2ce);
  fp(g, [...P(u0 + 0.8, v1 + 0.2, Z + h), ...P(u1 - 0.8, v1 + 0.2, Z + h), ...P(mu, v1 + 0.2, Z + h + 3)], 0xf0e8d4);
  ln(g, 0.5, 0xb8ae98, 0.8, ...P(u0 + 0.8, v1 + 0.2, Z + h), ...P(mu, v1 + 0.2, Z + h + 3));
  ln(g, 0.5, 0xb8ae98, 0.8, ...P(mu, v1 + 0.2, Z + h + 3), ...P(u1 - 0.8, v1 + 0.2, Z + h));
}
// 集合住宅（4〜5階、1階は店、軒の帯、マンサード屋根）
export function mansionBlock(g, u0, v0, u1, v1, Z, c = pick([0xb8755a, 0xc8a07a, 0xa86048, 0xd8c8a8, 0xc0b8a8])) {
  const h = rr(12, 15.5);
  shadow(g, u0, v0, u1, v1, Z, h + 4);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  wall(g, u0, u1, v1, v1, Z, Z + 4.4, mix(c, 0xffffff, 0.1), { st: 1, fl: 6, cw: 3.4, lit: 0.5, gc: 0x2a3440, sh: true });
  windows(g, u0, v0, u1, v1, Z + 4.6, Z + h, { fl: 3.1, cw: 2.4, c: 0x2a3442, fr: 0xf2eadc, tall: 0.58, lit: 0.4 });
  // 階の帯
  for (let z = Z + 4.5; z < Z + h; z += 3.1) ln(g, 0.35, mix(c, 0xffffff, 0.4), 0.7, ...P(u0, v1, z), ...P(u1, v1, z), ...P(u1, v0, z));
  box3(g, u0 - 0.3, v0 - 0.3, u1 + 0.3, v1 + 0.3, Z + h, Z + h + 0.7, mix(c, 0xffffff, 0.35));
  mansard(g, u0, v0, u1, v1, Z + h + 0.7, 3.4, 0x4a5262);
  box3(g, u1 - 2.2, v0 + 1, u1 - 1.2, v0 + 2, Z + h + 3, Z + h + 5.2, 0x8a5a4a);
}
// 市場の建物（れんがの両端と、ガラスと鉄の丸い屋根）
export function marketHall(g, u0, v0, u1, v1, Z) {
  const c = 0xa8553a;
  const h = 6;
  shadow(g, u0, v0, u1, v1, Z, h + 6);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  windows(g, u0, v0, u1, v1, Z, Z + h, { fl: 6, cw: 3.2, c: 0x3a4652, tall: 0.7, lit: 0.6 });
  const mv = (v0 + v1) / 2;
  const r = (v1 - v0) / 2;
  const N = 14;
  // 屋根（奥から手前へ）
  for (let k = 0; k < N; k++) {
    const a0 = Math.PI - (k / N) * Math.PI;
    const a1 = Math.PI - ((k + 1) / N) * Math.PI;
    const p0 = [mv + Math.cos(a0) * r, Z + h + Math.sin(a0) * r * 0.85];
    const p1 = [mv + Math.cos(a1) * r, Z + h + Math.sin(a1) * r * 0.85];
    const am = (a0 + a1) / 2;
    fp(g, [...P(u0, p0[0], p0[1]), ...P(u1, p0[0], p0[1]), ...P(u1, p1[0], p1[1]), ...P(u0, p1[0], p1[1])], litFace(0x9ab8c8, 0, Math.cos(am), Math.sin(am)), 0.95);
  }
  // 鉄の骨
  for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / Math.max(2, Math.round((u1 - u0) / 3))) {
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI;
      pts.push(...P(u, mv + Math.cos(a) * r, Z + h + Math.sin(a) * r * 0.85));
    }
    lnp(g, pts, 0.4, 0x3a3f48, 0.85);
  }
  // 手前の妻（U = u1）: 半円の壁と扇の窓
  const fan = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI;
    fan.push(...P(u1, mv + Math.cos(a) * r, Z + h + Math.sin(a) * r * 0.85));
  }
  fp(g, fan, mix(c, 0x101820, 0.3));
  const fan2 = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI;
    fan2.push(...P(u1 + 0.05, mv + Math.cos(a) * r * 0.65, Z + h + Math.sin(a) * r * 0.55));
  }
  fp(g, fan2, NIGHT.on ? 0xffd27a : 0x8aa8bc, 0.9);
}
// 給水塔（鉄の脚と丸い水槽）
export function waterTower(g, U, V, Z) {
  const r = 3.2;
  shadow(g, U - r, V - r, U + r, V + r, Z, 22);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ln(g, 0.7, 0x4a4f58, 1, ...P(U + a * 2.4, V + b * 2.4, Z), ...P(U + a * 1.6, V + b * 1.6, Z + 14));
  }
  for (const z of [Z + 5, Z + 10]) lnp(g, [...P(U - 2.1, V - 2.1, z), ...P(U + 2.1, V - 2.1, z), ...P(U + 2.1, V + 2.1, z), ...P(U - 2.1, V + 2.1, z), ...P(U - 2.1, V - 2.1, z)], 0.4, 0x4a4f58, 0.9);
  cyl(g, U, V, r, Z + 14, 5, 0x7a8a96, null, "cone", 0x5a6470);
}
// 楕円の点（運動場のトラック）
function ovalPts(cu, cv, ru, rv, z, n = 36) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832;
    pts.push(...P(cu + Math.cos(a) * ru, cv + Math.sin(a) * rv, z));
  }
  return pts;
}
// かまぼこ屋根の建物（棟は V の向き。体育館・倉庫）
export function barrelHall(g, u0, v0, u1, v1, Z, h, c, rc, o = {}) {
  const rise = (u1 - u0) * (o.rise ?? 0.26);
  shadow(g, u0, v0, u1, v1, Z, h + rise);
  box3(g, u0, v0, u1, v1, Z, Z + h, c, rc);
  // 高い所の帯の窓（両方の見える面）
  const gl = o.glass ?? 0x3a5468;
  const nv = Math.max(2, Math.round((v1 - v0) / 3.2));
  for (let k = 0; k < nv; k++) {
    const a = v0 + ((v1 - v0) * (k + 0.18)) / nv;
    const b = v0 + ((v1 - v0) * (k + 0.82)) / nv;
    faceU(g, u1 + 0.02, a, b, Z + h - 3.4, Z + h - 1, gl, 0.75);
  }
  faceV(g, u0 + 1, u1 - 1, v1 + 0.02, Z + 0.8, Z + 3.2, mix(c, 0x101820, 0.3), 0.6);
  const M = 12;
  const prof = (k) => {
    const t = k / M;
    return [u0 + (u1 - u0) * t, Z + h + Math.sin(t * Math.PI) * rise];
  };
  for (let k = 0; k < M; k++) {
    const [ua, za] = prof(k);
    const [ub, zb] = prof(k + 1);
    const s = (zb - za) / (ub - ua);
    fp(g, [...P(ua, v0 - 0.4, za), ...P(ub, v0 - 0.4, zb), ...P(ub, v1 + 0.4, zb), ...P(ua, v1 + 0.4, za)], mix(rc, s > 0 ? 0xffffff : 0x101820, Math.min(0.4, Math.abs(s) * 0.45)));
  }
  // 屋根の継ぎ目
  for (let j = 1; j < 6; j++) {
    const v = v0 - 0.4 + ((v1 - v0 + 0.8) * j) / 6;
    const pts = [];
    for (let k = 0; k <= M; k++) {
      const [u, z] = prof(k);
      pts.push(...P(u, v, z + 0.02));
    }
    lnp(g, pts, 0.3, mix(rc, 0x101820, 0.4), 0.45);
  }
  // 手前の妻（弧の形の壁）と、大きな窓
  const gp = [...P(u0, v1, Z + h)];
  for (let k = 0; k <= M; k++) {
    const [u, z] = prof(k);
    gp.push(...P(u, v1, z));
  }
  gp.push(...P(u1, v1, Z + h));
  fp(g, gp, mix(c, 0xffffff, 0.12));
  const gm = (u0 + u1) / 2;
  const gw = (u1 - u0) * 0.22;
  fp(g, [...P(gm - gw, v1 + 0.02, Z + h - 0.6), ...P(gm + gw, v1 + 0.02, Z + h - 0.6), ...P(gm + gw * 0.7, v1 + 0.02, Z + h + rise * 0.7), ...P(gm - gw * 0.7, v1 + 0.02, Z + h + rise * 0.7)], gl, 0.8);
  lnp(g, gp.slice(2, gp.length - 2), 0.5, mix(rc, 0xffffff, 0.3), 0.8);
}
// 学校（現代）: 4階の校舎（帯の窓と、時計のある階段室）・かまぼこ屋根の体育館・プール・土の運動場
export function school(g, u0, v0, u1, v1, Z, season = "summer") {
  const W = u1 - u0;
  const D = v1 - v0;
  const win = season === "winter";
  const c = pick([0xeeeae0, 0xe4e0d6, 0xf2efe8]);
  const ga = u0 + 1;
  const gb = u0 + Math.min(12, W * 0.34);
  const mb = v0 + Math.min(10, D * 0.3);
  // 運動場（土）とトラックの白い線・サッカーのゴール
  const fu0 = gb + 1.6;
  const fv0 = mb + 2.2;
  const fu1 = u1 - 0.5;
  const fv1 = v1 - 0.5;
  quad(g, fu0, fv0, fu1, fv1, Z + 0.03, win ? 0xeef2f6 : 0xcaa97c, 0.95);
  const cu = (fu0 + fu1) / 2;
  const cv = (fv0 + fv1) / 2;
  const ru = (fu1 - fu0) / 2 - 1.6;
  const rv = (fv1 - fv0) / 2 - 1.6;
  for (const k of [1, 0.86]) lnp(g, [...ovalPts(cu, cv, ru * k, rv * k, Z + 0.06), ...P(cu + ru * k, cv, Z + 0.06)], 0.45, 0xffffff, 0.75);
  ln(g, 0.4, 0xffffff, 0.7, ...P(cu + ru * 0.86, cv, Z + 0.06), ...P(cu + ru, cv, Z + 0.06));
  for (const s of [-1, 1]) {
    const gu = cu + s * ru * 0.7;
    box3(g, gu - 0.15, cv - 2, gu + 0.15, cv - 1.85, Z, Z + 2.2, 0xffffff);
    box3(g, gu - 0.15, cv + 1.85, gu + 0.15, cv + 2, Z, Z + 2.2, 0xffffff);
    ln(g, 0.4, 0xffffff, 0.95, ...P(gu, cv - 2, Z + 2.2), ...P(gu, cv + 2, Z + 2.2));
  }
  // プール（青い水とコースの線・まわりのフェンス）
  const pv0 = v1 - Math.min(12, D * 0.32);
  const pv1 = v1 - 0.8;
  quad(g, ga, pv0, gb, pv1, Z + 0.05, 0xd4d8d6);
  quad(g, ga + 1, pv0 + 1.2, gb - 1, pv1 - 1, Z + 0.07, win ? 0x8aa2b0 : 0x3aa4d0);
  if (!win)
    for (let k = 1; k < 5; k++) {
      const u = ga + 1 + ((gb - ga - 2) * k) / 5;
      ln(g, 0.3, 0xffffff, 0.7, ...P(u, pv0 + 1.4, Z + 0.08), ...P(u, pv1 - 1.2, Z + 0.08));
    }
  // 校舎
  wing(g, u0 + 0.5, v0 + 0.5, u1 - 0.5, mb, Z, 14.6, c, { st: 2, fl: 3.6, lit: 0.4, gc: 0x3a5468 }, 0, 0x5a6470);
  // 階段室と時計
  const su = u0 + W * 0.6;
  box3(g, su - 2.2, mb - 4, su + 2.2, mb + 0.8, Z, Z + 17.4, mix(c, 0xffffff, 0.25));
  faceV(g, su - 0.6, su + 0.6, mb + 0.82, Z + 0.4, Z + 13, 0x3a5468, 0.75);
  {
    const [x, y] = P(su, mb + 0.85, Z + 15.4);
    ell(g, x, y, 1.5, 1.5, 0xffffff);
    ell(g, x, y, 1.5, 1.5, 0x2a3442, 0.15);
    ell(g, x, y, 1.25, 1.25, 0xffffff);
    ln(g, 0.35, 0x222222, 1, x, y, x, y - 1);
    ln(g, 0.35, 0x222222, 1, x, y, x + 0.7, y + 0.2);
  }
  // 玄関のひさし
  const eu = u0 + W * 0.3;
  box3(g, eu - 3, mb, eu + 3, mb + 2.6, Z + 3.4, Z + 3.9, 0xd8dcdc);
  // 体育館
  barrelHall(g, ga, mb + 2.2, gb, pv0 - 1.6, Z, 7.6, mix(c, 0x8a96a0, 0.25), pick([0x6a8aa0, 0x5f8a6a, 0x8a6a5a]));
  // プールのフェンス（手前の2辺）
  for (const [a, b] of [[[ga, pv1], [gb, pv1]], [[gb, pv1], [gb, pv0]]]) {
    ln(g, 0.3, 0x9aa4ac, 0.8, ...P(a[0], a[1], Z + 1.6), ...P(b[0], b[1], Z + 1.6));
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.6);
    for (let k = 0; k <= n; k++) {
      const u = a[0] + ((b[0] - a[0]) * k) / n;
      const v = a[1] + ((b[1] - a[1]) * k) / n;
      ln(g, 0.25, 0x9aa4ac, 0.7, ...P(u, v, Z), ...P(u, v, Z + 1.6));
    }
  }
}
// ===== 現代 =====
// 団地（長い箱、ベランダの帯、屋上の水槽）
export function apartmentSlab(g, u0, v0, u1, v1, Z) {
  const c = pick([0xf0ece2, 0xe4e0d4, 0xe8dcc8, 0xd8dde2]);
  const fl = 2.9;
  const nf = 5 + ((rnd() * 5) | 0);
  const h = nf * fl + 0.6;
  shadow(g, u0, v0, u1, v1, Z, h + 3);
  box3(g, u0, v0, u1, v1, Z, Z + h, c);
  // 前の左（V = v1）の面: 窓とベランダの手すり
  const m = Math.max(2, Math.round((u1 - u0) / 3));
  for (let f = 0; f < nf; f++) {
    const z = Z + 0.6 + f * fl;
    for (let k = 0; k < m; k++) {
      const a = u0 + ((u1 - u0) * (k + 0.12)) / m;
      const b = u0 + ((u1 - u0) * (k + 0.88)) / m;
      const lit = NIGHT.on && rnd() < 0.45;
      faceV(g, a, b, v1 + 0.02, z + 0.4, z + fl * 0.8, lit ? 0xffd27a : 0x46586a, lit ? 0.95 : 0.8);
      if (lit) LIGHTS.push([...P(a, v1, z + 0.4), ...P(b, v1, z + 0.4), ...P(b, v1, z + fl * 0.8), ...P(a, v1, z + fl * 0.8)]);
    }
    // ベランダ（少し出した帯）
    fp(g, [...P(u0, v1, z), ...P(u1, v1, z), ...P(u1, v1 + 0.9, z), ...P(u0, v1 + 0.9, z)], mix(c, 0xffffff, 0.4));
    fp(g, [...P(u0, v1 + 0.9, z), ...P(u1, v1 + 0.9, z), ...P(u1, v1 + 0.9, z + 1.1), ...P(u0, v1 + 0.9, z + 1.1)], mix(c, 0x101820, 0.12), 0.9);
  }
  windows(g, u1 - 0.01, v0, u1, v1, Z + 0.6, Z + h, { fl, cw: 2.6, c: 0x46586a, lit: 0.3 });
  box3(g, u0 + 1, v0 + 1, u0 + 3, v0 + 2.6, Z + h, Z + h + 2.2, 0x9aa4ac);
  box3(g, u1 - 4, (v0 + v1) / 2 - 1, u1 - 1.5, (v0 + v1) / 2 + 1, Z + h, Z + h + 1.6, 0xb8c0c8);
}
// 病院（白い建物、屋上のヘリポートと赤十字）
export function hospital(g, u0, v0, u1, v1, Z) {
  const c = 0xf2f4f6;
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  wing(g, u0 + 0.5, v0 + 0.5, u1 - 0.5, vm + 1, Z, 9, 0xe4e8ec, { st: 1, fl: 3.4, cw: 2.6, lit: 0.5, gc: 0x3a5a7a }, 3, 0x8a94a0);
  wing(g, u0 + 3, vm - 3, um + 3, v1 - 0.5, Z, 24, c, { st: 2, fl: 3.2, cw: 3, lit: 0.6, gc: 0x4a7a9a }, 0, 0x8a94a0);
  const z = Z + 24;
  const [x, y] = P(um, (vm + v1) / 2 - 1.5, z);
  ell(g, x, y, 4.2, 2.1, 0x5a6470);
  ell(g, x, y, 3.4, 1.7, 0x6a7480);
  fp(g, [...P(um - 0.4, (vm + v1) / 2 - 3.2, z + 0.05), ...P(um + 0.4, (vm + v1) / 2 - 3.2, z + 0.05), ...P(um + 0.4, (vm + v1) / 2 + 0.2, z + 0.05), ...P(um - 0.4, (vm + v1) / 2 + 0.2, z + 0.05)], 0xffffff);
  // 正面の赤十字
  const cx = (u0 + 3 + um + 3) / 2;
  faceV(g, cx - 0.4, cx + 0.4, v1 - 0.45, z - 5, z - 1.5, 0xd8302a);
  faceV(g, cx - 1.6, cx + 1.6, v1 - 0.45, z - 3.6, z - 2.9, 0xd8302a);
  // 救急車
  car(g, u0 + 3, v1 - 1.4, Z, true, 0xffffff);
}
// ショッピングモール（大きな低い箱と、車の並んだ駐車場）
export function mall(g, u0, v0, u1, v1, Z) {
  const vm = v0 + (v1 - v0) * 0.55;
  quad(g, u0 + 0.3, vm, u1 - 0.3, v1 - 0.3, Z + 0.03, 0x6a6e74, 1);
  for (let u = u0 + 2; u < u1 - 1; u += 2.4) {
    ln(g, 0.25, 0xffffff, 0.7, ...P(u, vm + 0.6, Z + 0.06), ...P(u, vm + 4.2, Z + 0.06));
    ln(g, 0.25, 0xffffff, 0.7, ...P(u, v1 - 4.6, Z + 0.06), ...P(u, v1 - 1, Z + 0.06));
    if (rnd() < 0.7) car(g, u + 1.2, vm + 2.4, Z, false);
    if (rnd() < 0.6) car(g, u + 1.2, v1 - 2.8, Z, false);
  }
  const c = pick([0xe8e4dc, 0xd8d4cc]);
  wing(g, u0 + 0.5, v0 + 0.5, u1 - 0.5, vm - 0.5, Z, 7.5, c, { st: 1, fl: 7.5, cw: 6, lit: 0.3, gc: 0x3a4a5a, sh: true }, 3, 0x7a848e);
  // 入り口のガラスと看板
  const um = (u0 + u1) / 2;
  faceV(g, um - 3, um + 3, vm - 0.45, Z, Z + 6.2, 0x8ab8d0, 0.9);
  faceV(g, um - 4, um + 4, vm - 0.42, Z + 6.4, Z + 8.6, pick([0xd8302a, 0x2a7ac0, 0xe0a020]));
}
// ガソリンスタンド（屋根と給油機と店）
export function gasStation(g, u0, v0, u1, v1, Z) {
  quad(g, u0, v0, u1, v1, Z + 0.03, 0x8a8e94, 1);
  box3(g, u0 + 1, v0 + 1, u0 + 6, v0 + 5, Z, Z + 3.6, 0xf0f0f0);
  faceV(g, u0 + 1.6, u0 + 5.4, v0 + 5.02, Z + 0.4, Z + 2.8, 0x6a9ac0, 0.9);
  const cu = (u0 + u1) / 2 + 2;
  const cv = (v0 + v1) / 2 + 1;
  for (const [a, b] of [[-2.5, -1.2], [2.5, -1.2], [-2.5, 1.2], [2.5, 1.2]]) box3(g, cu + a - 0.25, cv + b - 0.25, cu + a + 0.25, cv + b + 0.25, Z, Z + 4.6, 0xd8dce0);
  for (const a of [-1.2, 1.2]) box3(g, cu + a - 0.4, cv - 0.3, cu + a + 0.4, cv + 0.3, Z, Z + 1.4, 0xc8302a);
  box3(g, cu - 3.8, cv - 2.6, cu + 3.8, cv + 2.6, Z + 4.6, Z + 5.4, 0xf4f4f4, 0xe8eaec);
  fp(g, [...P(cu - 3.8, cv + 2.6, Z + 4.6), ...P(cu + 3.8, cv + 2.6, Z + 4.6), ...P(cu + 3.8, cv + 2.6, Z + 5.4), ...P(cu - 3.8, cv + 2.6, Z + 5.4)], 0xd8302a);
  // 背の高い看板
  ln(g, 0.4, 0x8a8e94, 1, ...P(u1 - 1.5, v1 - 1.5, Z), ...P(u1 - 1.5, v1 - 1.5, Z + 9));
  box3(g, u1 - 2.6, v1 - 1.7, u1 - 0.4, v1 - 1.3, Z + 7.4, Z + 10, 0xd8302a);
}
// 立体駐車場（すき間のある階と、斜めの通路）
export function parkingGarage(g, u0, v0, u1, v1, Z) {
  const nf = 4;
  const fl = 2.8;
  shadow(g, u0, v0, u1, v1, Z, nf * fl + 3);
  for (let f = 0; f <= nf; f++) {
    const z = Z + f * fl;
    box3(g, u0, v0, u1, v1, z, z + 0.8, 0xb8bcc0, 0x9a9ea4);
    if (f < nf) {
      for (let k = 0; k <= 4; k++) {
        const u = u0 + ((u1 - u0) * k) / 4;
        box3(g, u - 0.3, v1 - 0.6, u + 0.3, v1, z + 0.8, z + fl, 0xa8acb0);
      }
      for (let k = 0; k < 5; k++) if (rnd() < 0.6) car(g, u0 + 2 + rnd() * (u1 - u0 - 4), v1 - 1.6, z + 0.8, true);
    }
  }
}
// 家の形をいろいろに（平屋根の箱の家・車庫のある家・2階のベランダの家）
export function suburbHouse2(g, u0, v0, u1, v1, Z, season = "summer") {
  const k = rnd();
  quad(g, u0, v0, u1, v1, Z + 0.02, season === "winter" ? 0xeef2f6 : mix(0x5a9a38, 0x9cc247, rnd()), 0.85);
  const c = pick(HW);
  const a = 0.9;
  if (k < 0.34) {
    // 箱を2つずらした平屋根の家（大きな窓）
    const um = (u0 + u1) / 2;
    wing(g, u0 + a, v0 + a, um + 1, v1 - a - 1.2, Z, 6.2, pick([0xf4f4f2, 0xe8e6e0, 0x3a3e44]), { st: 3, fl: 6, cw: 3, lit: 0.4, gc: 0x3a5a7a }, 3, 0x7a8088);
    wing(g, um - 0.5, v0 + a + 1, u1 - a, v1 - a, Z, 3.4, c, { st: 3, fl: 3.4, cw: 3, lit: 0.4, gc: 0x3a5a7a }, 0, 0x7a8088);
  } else if (k < 0.67) {
    // 車庫のある家
    const um = u0 + (u1 - u0) * 0.62;
    wing(g, u0 + a, v0 + a, um, v1 - a, Z, 6.8, c, { st: 1, fl: 3.2, cw: 2.6, lit: 0.4, gc: 0x2a3a4a }, pick([1, 7, 2]), pick(HR));
    wing(g, um, v0 + a + 1.5, u1 - a, v1 - a, Z, 3.2, mix(c, 0xffffff, 0.1), null, 1, pick(HR));
    faceV(g, um + 0.5, u1 - a - 0.5, v1 - a + 0.02, Z, Z + 2.4, 0xd8d8d8);
    quad(g, um + 0.4, v1 - a, u1 - a - 0.4, v1, Z + 0.05, 0x9a9a9a, 0.9);
    if (rnd() < 0.6) car(g, (um + u1) / 2, v1 - 0.2, Z, true);
  } else {
    // 2階建て、前にベランダ
    wing(g, u0 + a, v0 + a, u1 - a, v1 - a - 1.2, Z, 7.4, c, { st: 1, fl: 3.5, cw: 2.4, lit: 0.4, gc: 0x2a3a4a }, pick([2, 1, 7]), pick(HR));
    fp(g, [...P(u0 + a + 0.6, v1 - a - 1.2, Z + 3.6), ...P(u1 - a - 0.6, v1 - a - 1.2, Z + 3.6), ...P(u1 - a - 0.6, v1 - a, Z + 3.6), ...P(u0 + a + 0.6, v1 - a, Z + 3.6)], 0xd8d0c0);
    fp(g, [...P(u0 + a + 0.6, v1 - a, Z + 3.6), ...P(u1 - a - 0.6, v1 - a, Z + 3.6), ...P(u1 - a - 0.6, v1 - a, Z + 4.6), ...P(u0 + a + 0.6, v1 - a, Z + 4.6)], 0xf0ece4, 0.85);
  }
  if (rnd() < 0.5) tree(g, u0 + 1.4, v1 - 1.4, Z, "small", season, 0.8);
}
// ===== 未来 =====
// ねじれた塔（階ごとに少しずつ回す）
export function twistTower(g, U, V, Z, r = 8, h = 120) {
  shadow(g, U - r, V - r, U + r, V + r, Z, h);
  const n = Math.round(h / 3.2);
  const c = pick([0x8fd0e8, 0x9ad8d0, 0xa8e0f0]);
  for (let k = 0; k < n; k++) {
    const z = Z + k * 3.2;
    const ang = (k / n) * 1.6;
    const s = 1 - 0.25 * Math.sin((k / n) * Math.PI) - 0.25 * (k / n);
    obox(g, U, V, ang, r * 1.6 * s, r * 1.6 * s, z, z + 2.9, c, mix(c, 0xffffff, 0.5));
    if (NIGHT.on && rnd() < 0.5) {
      const [x, y] = P(U, V + r * s * 0.8, z + 1.5);
      ell(g, x, y, r * 0.5, 0.6, 0xffd27a, 0.7);
    }
  }
  const [x, y] = P(U, V, Z + h);
  ln(g, 0.6, 0xe8f4ff, 1, x, y, x, y - 14);
  g.circle(x, y - 14, 0.9).fill({ color: 0xff5040 });
}
// 段々の緑の建物（アーコロジー）
export function arcology(g, u0, v0, u1, v1, Z) {
  const n = 6;
  let a = u0;
  let b = v0;
  let c = u1;
  let d = v1;
  let z = Z;
  shadow(g, u0, v0, u1, v1, Z, 40);
  for (let k = 0; k < n; k++) {
    const h = 6;
    wing(g, a, b, c, d, z, h, k % 2 ? 0xe8f0ec : 0xdde8e4, { st: 3, fl: 3, cw: 3, lit: 0.3, gc: 0x3a6a7a }, 0, 0x7a8a88);
    z += h;
    const i = Math.min(c - a, d - b) * 0.09;
    a += i;
    b += i;
    c -= i;
    d -= i;
    // 段の上の庭
    greenRoof(g, a - i * 0.9, b - i * 0.9, c + i * 0.9, d + i * 0.9, z);
  }
}
// 球の建物（細い柱の上の大きな球）
export function sphereTower(g, U, V, Z, r = 9, h = 40) {
  shadow(g, U - r, V - r, U + r, V + r, Z, h + r);
  cyl(g, U, V, r * 0.22, Z, h, 0xd8e0e4, null, "flat");
  const [x, y] = P(U, V, Z + h + r * 0.85);
  const R = r * 1.2;
  for (let k = 10; k >= 0; k--) {
    const t = k / 10;
    const ox = -R * 0.35 * (1 - t);
    const oy = -R * 0.35 * (1 - t);
    g.circle(x + ox * 0.6, y + oy * 0.6, R * (0.35 + 0.65 * t)).fill({ color: tint(mix(0x3a6a8a, 0xdaf2ff, 1 - t)) });
  }
  // 帯の窓
  for (let k = -2; k <= 2; k++) {
    const yy = y + k * R * 0.28;
    const ww = Math.sqrt(Math.max(0, 1 - (k * 0.28) ** 2)) * R;
    g.moveTo(x - ww, yy).quadraticCurveTo(x, yy + R * 0.18, x + ww, yy).stroke({ width: 0.5, color: tint(NIGHT.on ? 0xffd27a : 0x2a4a6a), alpha: 0.7 });
  }
}
// 空中の渡り廊下（2つの塔の間）
export function skyBridge(g, a, b, z, w = 2.4) {
  const du = b[0] - a[0];
  const dv = b[1] - a[1];
  const L = Math.hypot(du, dv);
  const ang = Math.atan2(dv, du);
  obox(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ang, L, w, z, z + 3, 0xbfe6f4, 0xe8f4fa);
}
// 垂直農場（ガラスの塔の中に緑の階）
export function verticalFarm(g, u0, v0, u1, v1, Z) {
  const nf = 12;
  const fl = 3.4;
  shadow(g, u0, v0, u1, v1, Z, nf * fl);
  for (let f = 0; f < nf; f++) {
    const z = Z + f * fl;
    box3(g, u0, v0, u1, v1, z, z + fl, 0xa8d8e8, mix(0x6aa848, 0xffffff, 0.2));
    faceV(g, u0 + 0.3, u1 - 0.3, v1 + 0.01, z + 0.3, z + 1.6, NIGHT.on ? 0xe070ff : 0x5aa040, 0.85);
    faceU(g, u1 + 0.01, v0 + 0.3, v1 - 0.3, z + 0.3, z + 1.6, NIGHT.on ? 0xe070ff : 0x4a9030, 0.85);
  }
  greenRoof(g, u0 + 0.5, v0 + 0.5, u1 - 0.5, v1 - 0.5, Z + nf * fl);
}
// 2本の塔と、その間の空中の渡り廊下
export function twinTowers(g, u0, v0, u1, v1, Z) {
  const w = (u1 - u0) * 0.36;
  const d = (v1 - v0) * 0.5;
  const mv = (v0 + v1) / 2;
  const h1 = rr(80, 110);
  const h2 = h1 * rr(0.85, 0.98);
  const c = pick([0x8fd0e8, 0x9ad8d0, 0x7ab8e0]);
  const o = { st: 3, fl: 3.2, cw: 3, lit: NIGHT.on ? 0.4 : 0.02, gc: 0x2a5a7a };
  wing(g, u0 + 0.5, mv - d / 2, u0 + 0.5 + w, mv + d / 2, Z, h1, c, o, 6, 0x9aa4ac);
  for (const zb of [h2 * 0.45, h2 * 0.75]) skyBridge(g, [u0 + 0.5 + w, mv], [u1 - 0.5 - w, mv], Z + zb, 3);
  wing(g, u1 - 0.5 - w, mv - d / 2, u1 - 0.5, mv + d / 2, Z, h2, c, o, 5, 0x9aa4ac);
}
