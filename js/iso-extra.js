// アイソメの人・乗り物・神殿・焼けた家などの形（アイソメの見本 samp/mockups-iso の写し。座標と描く道具は iso.js）
// 追加の形: 立体の部品（面の向きで明るさを変える）・人・飛行機・雲・神殿と祭壇・焼け跡・介入の演出
import { P, rr, rnd, pick, mix, cl01, fp, fpRaw, ell, ln, tint, litFace, NIGHT, LIGHTS, circUV, shpoly, tshadow, box3 } from "./iso.js";

// ----- 立体の部品 -----
// 面: { p: [[u,v,z],...], c, flat }。見える面だけを、奥から順に塗る
export function mesh(g, faces, o = {}) {
  const vis = [];
  for (const f of faces) {
    const p = f.p;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    // 外向きにそろえる（部品の中心から外へ）
    if (f.cen) {
      let mu = 0;
      let mv = 0;
      let mz = 0;
      for (const q of p) {
        mu += q[0];
        mv += q[1];
        mz += q[2];
      }
      mu /= p.length;
      mv /= p.length;
      mz /= p.length;
      if (nx * (mu - f.cen[0]) + ny * (mv - f.cen[1]) + nz * (mz - f.cen[2]) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
    }
    if (nx + ny + nz <= 0 && !f.two) continue;
    let d = 0;
    for (const q of p) d += q[0] + q[1] + q[2];
    vis.push({ f, n: [nx, ny, nz], d: d / p.length + (f.bias || 0) });
  }
  vis.sort((a, b) => a.d - b.d);
  for (const { f, n } of vis) {
    const s = [];
    for (const q of f.p) s.push(...P(q[0], q[1], q[2]));
    const c = f.flat ? f.c : litFace(f.c, n[0], n[1], n[2]);
    g.poly(s).fill({ color: f.raw ? c : tint(c), alpha: f.a ?? 1 });
  }
}
// 体の座標（x 前・y 左・z 上）から世界の座標へ
export function frame(U, V, Z, ang, s = 1, pitch = 0, roll = 0) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return (x, y, z) => {
    // ロール（x 軸）→ ピッチ（y 軸）→ 向き（z 軸）
    const y1 = y * cr - z * sr;
    const z1 = y * sr + z * cr;
    const x2 = x * cp - z1 * sp;
    const z2 = x * sp + z1 * cp;
    return [U + (x2 * ca - y1 * sa) * s, V + (x2 * sa + y1 * ca) * s, Z + z2 * s];
  };
}
// 箱（体の座標）
export function boxF(T, x0, x1, y0, y1, z0, z1, c, o = {}) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((q) => T(...q));
  const cen = T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return F.map((f, i) => ({ p: f.map((k) => v[k]), c: o.top && i === 1 ? o.top : c, cen, bias: o.bias }));
}
// 断面をつないだ胴（x の位置ごとに、半径 ry, rz の楕円）
export function loft(T, secs, c, n = 8, o = {}) {
  const rings = secs.map(([x, ry, rz, zc = 0]) => {
    const r = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      r.push(T(x, Math.cos(a) * ry, zc + Math.sin(a) * rz));
    }
    return r;
  });
  const faces = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const xm = (secs[i][0] + secs[i + 1][0]) / 2;
    const cen = T(xm, 0, ((secs[i][3] || 0) + (secs[i + 1][3] || 0)) / 2);
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      const col = o.band && o.band(i, k) ? o.band(i, k) : c;
      faces.push({ p: [rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], c: col, cen, bias: o.bias });
    }
  }
  return faces;
}
// 平たい翼（前の端・後ろの端、厚さ）
export function wingF(T, pts, z, th, c, o = {}) {
  const top = pts.map(([x, y]) => T(x, y, z + th / 2));
  const bot = pts.map(([x, y]) => T(x, y, z - th / 2));
  let mx = 0;
  let my = 0;
  for (const [x, y] of pts) {
    mx += x;
    my += y;
  }
  const cen = T(mx / pts.length, my / pts.length, z);
  const faces = [{ p: top, c, cen, bias: o.bias }, { p: bot.slice().reverse(), c, cen, bias: o.bias }];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    faces.push({ p: [bot[i], bot[j], top[j], top[i]], c: mix(c, 0x101820, 0.1), cen, bias: o.bias });
  }
  return faces;
}
// 地面の上の影（体の座標の点を、高さに合わせて日と反対へずらす）
function groundShadow(g, T, pts, Zg, alpha = 0.18) {
  const uv = [];
  for (const [x, y, z] of pts) {
    const q = T(x, y, z);
    const h = q[2] - Zg;
    uv.push(q[0] + 0.806 * h, q[1] - 0.968 * h);
  }
  const s = [];
  for (let i = 0; i < uv.length; i += 2) s.push(...P(uv[i], uv[i + 1], Zg));
  fp(g, s, 0x07121a, alpha);
}

// ----- 人（時代ごとの服） -----
const SKIN = [0xf0c8a0, 0xe0b088, 0xc89068, 0xa87050, 0x8a5a3a, 0xf4d4b8];
const HAIR = [0x2a1a10, 0x4a3020, 0x6a4a2a, 0x1a1a1a, 0x8a6a3a, 0xc8a060];
const CLOTHES = {
  0: [[0x8a6a48, 0x6a4a30], [0x9a7a50, 0x7a5a38], [0x7a5a3a, 0x5a4028]],
  1: [[0xe8e0c8, 0xc8b890], [0xd8c098, 0xa88a60], [0xc8a870, 0x8a6a48], [0xb84a3a, 0xe8e0c8]],
  2: [[0x8a3a3a, 0x5a4a3a], [0x3a5a8a, 0x5a4a3a], [0x5a7a3a, 0x4a3a2a], [0x7a5a3a, 0x3a3a3a], [0xb8a888, 0x5a4a3a]],
  3: [[0x8a2a2a, 0x3a3a48], [0x2a4a7a, 0xe8e0d0], [0x4a6a3a, 0x3a3020], [0xd8c8a8, 0x6a3a2a], [0x6a3a6a, 0x2a2a30]],
  4: [[0x2a2a30, 0x3a3a40], [0x4a3a2a, 0x2a2a2a], [0x2a3a5a, 0x2a2a30], [0x6a5a4a, 0x3a3a3a], [0x8a2a2a, 0x2a2a30]],
  5: [[0xd84a3a, 0x2a3a6a], [0x3a8ad8, 0x3a3a48], [0xf0f0f0, 0x2a4a8a], [0xf0c040, 0x3a3a40], [0x2aa870, 0xe8e0d0], [0x1a1a20, 0x1a1a20]],
  6: [[0xf4f6f8, 0xd8dce0], [0xe8ecf0, 0x9aa8b8], [0xd8e4ee, 0xf4f6f8], [0x2a3a4a, 0xe8ecf0]],
};
// 立っている人（足もと U,V,Z）。phase で歩く姿勢
export function person(g, U, V, Z, era = 3, o = {}) {
  const s = o.s ?? 1;
  const [x, y] = P(U, V, Z);
  const k = o.seed ?? rnd();
  const pickK = (arr, m) => arr[Math.floor(((k * 9301 + m * 49297) % 1) * arr.length) % arr.length];
  const [top, bottom] = o.clothes || pickK(CLOTHES[era] || CLOTHES[3], 0.13);
  const skin = pickK(SKIN, 0.37);
  const hair = era === 6 ? pickK([0xe8e0d0, 0x2a2a30, 0x8a6aa8, 0x4a3020], 0.71) : pickK(HAIR, 0.71);
  const dress = o.dress ?? ((era === 3 || era === 1) && k > 0.62);
  const ph = o.phase ?? k * 6.28;
  const step = (o.walk ?? true) ? Math.sin(ph) * 0.45 : 0;
  const H = 3.5 * s;
  // 影
  ell(g, x + 0.8 * s, y + 0.25 * s, 1.1 * s, 0.45 * s, 0x07121a, 0.28);
  const leg = H * 0.42;
  const tw = 0.62 * s;
  // 脚（歩くと前後に開く）
  if (!dress) {
    for (const [sd, st] of [[-1, step], [1, -step]]) {
      const lx = x + sd * 0.28 * s;
      fp(g, [lx - 0.2 * s, y - leg, lx + 0.2 * s, y - leg, lx + 0.2 * s + st * s, y, lx - 0.2 * s + st * s, y], sd < 0 ? mix(bottom, 0xffffff, 0.06) : mix(bottom, 0x000000, 0.18));
      ell(g, lx + st * s, y, 0.26 * s, 0.13 * s, era >= 5 ? 0x2a2a30 : 0x3a2a1a);
    }
  } else {
    // 長い服
    fp(g, [x - tw * 0.8, y - leg - 0.2 * s, x + tw * 0.8, y - leg - 0.2 * s, x + tw * 1.15, y, x - tw * 1.15, y], bottom);
    fp(g, [x, y - leg - 0.2 * s, x + tw * 0.8, y - leg - 0.2 * s, x + tw * 1.15, y, x, y], mix(bottom, 0x000000, 0.18));
  }
  // 胴（左が明るい）
  const t0 = y - leg;
  const t1 = y - H * 0.78;
  fp(g, [x - tw, t1, x + tw, t1, x + tw * 0.88, t0, x - tw * 0.88, t0], top);
  fp(g, [x, t1, x + tw, t1, x + tw * 0.88, t0, x, t0], mix(top, 0x000000, 0.2));
  if (era === 6) fpRaw(g, [x - tw, t1 + 0.35 * s, x + tw, t1 + 0.35 * s, x + tw, t1 + 0.55 * s, x - tw, t1 + 0.55 * s], NIGHT.on ? 0x7ae8ff : 0x4ac8e8, 0.9);
  if (era === 4 && k > 0.5) fp(g, [x - tw * 0.3, t1, x + tw * 0.3, t1, x, t1 + 0.9 * s], 0xe8e0d0);
  // 腕（ふる）
  for (const [sd, sw] of [[-1, -step], [1, step]]) {
    const ax = x + sd * (tw + 0.12 * s);
    ln(g, 0.42 * s, sd < 0 ? top : mix(top, 0x000000, 0.25), 1, ax, t1 + 0.25 * s, ax + sw * 0.7 * s, t0 - 0.1 * s);
    ell(g, ax + sw * 0.7 * s, t0 - 0.05 * s, 0.2 * s, 0.2 * s, skin);
  }
  // 頭と髪
  const hy = t1 - 0.62 * s;
  ell(g, x, hy, 0.55 * s, 0.6 * s, skin);
  ell(g, x + 0.22 * s, hy + 0.05 * s, 0.32 * s, 0.5 * s, mix(skin, 0x000000, 0.12));
  ell(g, x - 0.05 * s, hy - 0.3 * s, 0.56 * s, 0.34 * s, hair);
  // 帽子（時代ごと）
  const hat = o.hat ?? (era === 3 ? k > 0.45 : era === 4 ? k > 0.3 : era === 2 ? k > 0.7 : false);
  if (hat) {
    const hc = era === 4 ? (k > 0.65 ? 0x1a1a1e : 0x4a4038) : era === 3 ? 0x2a2018 : 0x6a5a3a;
    ell(g, x, hy - 0.45 * s, 0.85 * s, 0.26 * s, hc);
    if (era === 4 && k > 0.65) fp(g, [x - 0.42 * s, hy - 0.45 * s, x + 0.42 * s, hy - 0.45 * s, x + 0.42 * s, hy - 1.35 * s, x - 0.42 * s, hy - 1.35 * s], hc);
    else ell(g, x, hy - 0.62 * s, 0.48 * s, 0.32 * s, hc);
  }
  if (era === 1 && k < 0.3) ell(g, x, hy - 0.35 * s, 0.62 * s, 0.25 * s, 0xe8e0c8);
  if (o.carry) ell(g, x + tw + 0.5 * s, t0 - 0.4 * s, 0.5 * s, 0.4 * s, o.carry);
}

// ----- 飛行機 -----
// 種類: biplane（近代） airliner（現代） heli（現代） flyer（未来の乗り物）
export function aircraft(g, U, V, Z, ang, type, s = 1, o = {}) {
  const T = frame(U, V, Z, ang, s, o.pitch || 0, o.roll || 0);
  const Zg = o.ground ?? 0;
  const F = [];
  if (type === "airliner") {
    const body = 0xf2f4f6;
    const tailC = o.livery ?? 0x2a5aa8;
    // 影
    groundShadow(g, T, [[14, 0, 0], [2, -13, 0], [-3, -13, 0], [-6, 0, 0], [-3, 13, 0], [2, 13, 0]], Zg, 0.12);
    groundShadow(g, T, [[15, -1.2, 0], [15, 1.2, 0], [-14, 1, 0], [-14, -1, 0]], Zg, 0.14);
    // 胴
    F.push(...loft(T, [[16, 0.2, 0.2, 0.2], [15, 1.0, 1.0, 0.1], [13, 1.55, 1.6], [6, 1.7, 1.75], [-8, 1.7, 1.75], [-12, 1.2, 1.3, 0.4], [-15, 0.4, 0.5, 1.0]], body, 10, {
      band: (i, k) => (k === 2 || k === 3 ? (i >= 2 && i <= 3 ? 0xdfe4ea : null) : k >= 6 && k <= 7 ? mix(body, tailC, 0.0) : null),
    }));
    // 主翼（後ろへ流れる）
    F.push(...wingF(T, [[3.5, 1.5], [-3.5, 1.5], [-7.5, 13.5], [-5.5, 13.5]], -0.6, 0.35, 0xdfe4ea));
    F.push(...wingF(T, [[3.5, -1.5], [-5.5, -13.5], [-7.5, -13.5], [-3.5, -1.5]], -0.6, 0.35, 0xdfe4ea));
    // エンジン
    for (const sd of [-1, 1]) {
      const T2 = (x, y, z) => T(x, y + sd * 6, z - 1.4);
      F.push(...loft(T2, [[1.2, 0.75, 0.75], [-2.8, 0.7, 0.7], [-3.6, 0.45, 0.45]], 0xc8ccd2, 8));
    }
    // 尾翼
    F.push(...wingF(T, [[-11, 0.8], [-14.5, 0.8], [-15.5, 5.5], [-14, 5.5]], 0.6, 0.25, 0xdfe4ea));
    F.push(...wingF(T, [[-11, -0.8], [-14, -5.5], [-15.5, -5.5], [-14.5, -0.8]], 0.6, 0.25, 0xdfe4ea));
    const fin = [[-10, 0, 1.4], [-14.8, 0, 1.4], [-16, 0, 6.5], [-14, 0, 6.5]].map((q) => T(...q));
    const finB = [[-10, 0.25, 1.4], [-14.8, 0.25, 1.4], [-16, 0.25, 6.5], [-14, 0.25, 6.5]].map((q) => T(...q));
    F.push({ p: fin, c: tailC, two: true }, { p: finB, c: tailC, two: true });
    mesh(g, F);
    // 窓の列（左右）
    for (const sd of [-1, 1]) {
      const a = P(...T(11, sd * 1.72, 0.5));
      const b = P(...T(-9, sd * 1.72, 0.5));
      ln(g, 0.45 * s, 0x2a3a5a, 0.9, a[0], a[1], b[0], b[1]);
    }
    // 飛行機雲
    if (o.trail) for (const sd of [-1, 1]) {
      const a = T(-3.6, sd * 6, -1.4);
      for (let k = 0; k < 24; k++) {
        const t0 = k * 3;
        const p0 = P(a[0] - Math.cos(ang) * t0 * s, a[1] - Math.sin(ang) * t0 * s, a[2]);
        const p1 = P(a[0] - Math.cos(ang) * (t0 + 3) * s, a[1] - Math.sin(ang) * (t0 + 3) * s, a[2]);
        ln(g, (1 + k * 0.12) * s, 0xffffff, 0.55 * (1 - k / 24), p0[0], p0[1], p1[0], p1[1]);
      }
    }
    if (NIGHT.on) {
      const [rx, ry] = P(...T(-6.5, 13.5, -0.6));
      const [gx, gy] = P(...T(-6.5, -13.5, -0.6));
      g.circle(rx, ry, 0.9).fill({ color: 0xff3030 });
      g.circle(gx, gy, 0.9).fill({ color: 0x30ff60 });
    }
    return;
  }
  if (type === "biplane") {
    const c = o.color ?? 0xc83a2a;
    groundShadow(g, T, [[2, -7, 0], [2, 7, 0], [-1, 7, 0], [-1, -7, 0]], Zg, 0.16);
    F.push(...loft(T, [[4.5, 0.7, 0.8], [3, 1.0, 1.05], [-1, 0.95, 1.0], [-6, 0.35, 0.5, 0.4]], c, 8));
    F.push(...wingF(T, [[2.2, -7.5], [2.2, 7.5], [0, 7.5], [0, -7.5]], -0.6, 0.3, mix(c, 0xe8e0d0, 0.6), { bias: -2 }));
    F.push(...wingF(T, [[2.4, -7.5], [2.4, 7.5], [0.2, 7.5], [0.2, -7.5]], 2.6, 0.3, mix(c, 0xe8e0d0, 0.6), { bias: 2 }));
    F.push(...wingF(T, [[-4.5, -2.8], [-4.5, 2.8], [-6, 2.8], [-6, -2.8]], 0.4, 0.2, mix(c, 0xe8e0d0, 0.6)));
    const fin = [[-4.3, 0, 0.6], [-6.2, 0, 0.6], [-6.4, 0, 2.8], [-5.4, 0, 2.8]].map((q) => T(...q));
    F.push({ p: fin, c, two: true });
    mesh(g, F);
    // 支柱と回るプロペラ
    for (const y of [-5, 5]) {
      const a = P(...T(1.1, y, -0.5));
      const b = P(...T(1.3, y, 2.5));
      ln(g, 0.35 * s, 0x3a2a1a, 1, a[0], a[1], b[0], b[1]);
    }
    const [px, py] = P(...T(4.9, 0, 0));
    ell(g, px, py, 2.6 * s, 2.6 * s, 0xc8c8c8, 0.25);
    ell(g, px, py, 0.4 * s, 0.4 * s, 0x2a2a2a);
    const [cx, cy] = P(...T(0.5, 0, 1.1));
    ell(g, cx, cy, 0.5 * s, 0.4 * s, 0x2a1a10);
    return;
  }
  if (type === "heli") {
    const c = o.color ?? 0x2a4a7a;
    groundShadow(g, T, [[3, -1.2, 0], [3, 1.2, 0], [-7, 0.4, 0], [-7, -0.4, 0]], Zg, 0.18);
    F.push(...loft(T, [[3.2, 0.5, 0.6, 0.6], [2.4, 1.3, 1.4, 0.5], [-0.8, 1.3, 1.4, 0.4], [-2.2, 0.5, 0.7, 0.8], [-7, 0.25, 0.3, 1.2]], c, 10));
    const fin = [[-6.2, 0, 1.2], [-7.4, 0, 1.2], [-7.8, 0, 3.2], [-7, 0, 3.2]].map((q) => T(...q));
    F.push({ p: fin, c, two: true });
    mesh(g, F);
    for (const sd of [-1, 1]) {
      const a = P(...T(2, sd * 1.1, -1.2));
      const b = P(...T(-1.5, sd * 1.1, -1.2));
      ln(g, 0.35 * s, 0x2a2a2a, 1, a[0], a[1], b[0], b[1]);
    }
    const [rx, ry] = P(...T(0.5, 0, 2.2));
    g.ellipse(rx, ry, 8 * s, 4 * s).fill({ color: tint(0x2a2a2a), alpha: 0.18 });
    ln(g, 0.5 * s, 0x2a2a2a, 0.8, rx - 8 * s, ry + 1 * s, rx + 8 * s, ry - 1 * s);
    return;
  }
  if (type === "flyer") {
    // 未来の乗り物: 白い滴形の胴と、光る輪
    groundShadow(g, T, [[3, -1.6, 0], [3, 1.6, 0], [-3, 1.6, 0], [-3, -1.6, 0]], Zg, 0.14);
    F.push(...loft(T, [[3.6, 0.2, 0.2, 0.3], [2.6, 1.1, 0.8, 0.3], [0, 1.6, 1.0, 0.2], [-2.6, 1.2, 0.7, 0.2], [-3.4, 0.4, 0.3, 0.3]], 0xf4f6f8, 12, {
      band: (i, k) => (i === 1 && k >= 2 && k <= 4 ? 0x3a7ab0 : null),
    }));
    mesh(g, F);
    const ring = [];
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ring.push(...P(...T(Math.cos(a) * 2.6, Math.sin(a) * 2.6, -0.8)));
    }
    g.poly(ring).stroke({ width: 0.6 * s, color: NIGHT.on ? 0x7af0ff : 0x5ad8f0, alpha: 0.9 });
    if (NIGHT.on) LIGHTS.push(ring.slice(0, 8));
  }
}

// ----- 雲（積雲: 丸いかたまりを重ね、上は白く下は青みのある灰色） -----
export function cloud(g, U, V, Z, size, o = {}) {
  const puffs = [];
  const n = Math.round(10 + size * 1.6);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.pow(rnd(), 0.7) * size;
    const pu = U + Math.cos(a) * r * 1.2;
    const pv = V + Math.sin(a) * r * 0.8;
    const rad = size * rr(0.35, 0.6) * (1 - r / (size * 1.6));
    const pz = Z + rad * rr(0.3, 0.9) + (1 - r / size) * size * 0.4;
    puffs.push([pu, pv, pz, rad]);
  }
  // 雲の影（地面）
  if (o.shadow) for (const [pu, pv, pz, rad] of puffs) o.shadow(circUV(pu + 0.806 * (pz - (o.ground ?? 0)), pv - 0.968 * (pz - (o.ground ?? 0)), rad * 1.1, rad * 1.1, 12), 0.05);
  puffs.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const dark = o.dark ?? 0;
  const base = mix(0xb8c4d4, 0x4a5464, dark);
  const top = mix(0xffffff, 0x8a929c, dark * 0.8);
  for (const [pu, pv, pz, rad] of puffs) {
    const [x, y] = P(pu, pv, pz);
    const h = cl01((pz - Z) / (size * 0.9));
    const r = rad * 1.18;
    g.circle(x, y, r * 1.08).fill({ color: tint(mix(base, top, h * 0.6)), alpha: 0.35 * (o.alpha ?? 1) });
    g.circle(x, y, r).fill({ color: tint(mix(base, top, 0.35 + h * 0.4)), alpha: 0.9 * (o.alpha ?? 1) });
    // 日の当たる左上
    g.circle(x - r * 0.22, y - r * 0.25, r * 0.72).fill({ color: tint(mix(base, top, 0.75 + h * 0.25)), alpha: 0.9 * (o.alpha ?? 1) });
    g.circle(x - r * 0.38, y - r * 0.42, r * 0.38).fill({ color: tint(top), alpha: 0.7 * (o.alpha ?? 1) });
  }
}

// ----- 神殿と祭壇 -----
// 状態 st: "good"（善い神: 光る） "plain" "fear"（恐れ: 荒れた神殿）
function glowRing(g, U, V, Z, r, a = 1) {
  for (let k = 0; k < 6; k++) {
    const rr2 = r * (1 + k * 0.25);
    g.ellipse(...P(U, V, Z), rr2 * 1.414, rr2 * 0.707).fill({ color: 0xffd27a, alpha: 0.05 * a });
  }
}
function door(g, a, b, z0, z1, c) {
  fp(g, [...P(a[0], a[1], z0), ...P(b[0], b[1], z0), ...P(b[0], b[1], z1), ...P(a[0], a[1], z1)], c);
}
export function shrine(g, U, V, Z, st = "plain") {
  const c = st === "fear" ? 0x5a4a3a : 0x8a5a38;
  if (st === "good") glowRing(g, U, V, Z, 6);
  shpoly(g, [U - 3, V - 3, U + 3, V - 3, U + 3, V + 3, U - 3, V + 3], Z, 7);
  // 石の台
  box3(g, U - 3.2, V - 3.2, U + 3.2, V + 3.2, Z, Z + 0.9, 0x9a9080, 0xb8ae9c);
  // 小さな社
  box3(g, U - 2, V - 1.8, U + 2, V + 1.8, Z + 0.9, Z + 4, c, mix(c, 0xffffff, 0.2));
  // 屋根（切妻）
  const z = Z + 4;
  const rc = st === "fear" ? 0x3a3430 : 0x4a3a30;
  fp(g, [...P(U - 2.6, V + 2.4, z), ...P(U + 2.6, V + 2.4, z), ...P(U + 2.6, V, z + 2.2), ...P(U - 2.6, V, z + 2.2)], rc);
  fp(g, [...P(U + 2.6, V - 2.4, z), ...P(U + 2.6, V + 2.4, z), ...P(U + 2.6, V, z + 2.2)], mix(rc, 0x000000, 0.3));
  door(g, [U - 0.8, V + 1.8], [U + 0.8, V + 1.8], Z + 0.9, Z + 3, st === "good" ? 0xffe0a0 : st === "fear" ? 0x3a2a1a : 0x2a1a10);
  if (st === "fear") {
    // 板でふさぐ
    ln(g, 0.4, 0x7a6a50, 1, ...P(U - 1, V + 1.85, Z + 1.2), ...P(U + 1, V + 1.85, Z + 2.8));
    ln(g, 0.4, 0x7a6a50, 1, ...P(U - 1, V + 1.85, Z + 2.8), ...P(U + 1, V + 1.85, Z + 1.2));
  }
  if (st === "good") {
    const [x, y] = P(U, V + 1.8, Z + 2);
    g.circle(x, y, 3).fill({ color: 0xffd27a, alpha: 0.25 });
    LIGHTS.push([x - 2, y - 2, x + 2, y - 2, x + 2, y + 2, x - 2, y + 2]);
  }
}
export function stoneTemple(g, U, V, Z, st = "plain") {
  const c = st === "fear" ? 0x8a8478 : 0xe0d8c4;
  const u0 = U - 9;
  const u1 = U + 9;
  const v0 = V - 6;
  const v1 = V + 6;
  if (st === "good") glowRing(g, U, V, Z, 14);
  shpoly(g, [u0, v0, u1, v0, u1, v1, u0, v1], Z, 12);
  // 3 段の基壇
  for (let k = 0; k < 3; k++) box3(g, u0 - 3 + k, v0 - 3 + k, u1 + 3 - k, v1 + 3 - k, Z + k * 0.7, Z + (k + 1) * 0.7, mix(c, 0x6a6050, 0.15), mix(c, 0xffffff, 0.1));
  const zb = Z + 2.1;
  // 奥の壁（神室）
  box3(g, u0 + 2, v0 + 2, u1 - 2, v1 - 2, zb, zb + 7, mix(c, 0x6a6050, 0.08));
  // 柱（奥 → 手前）
  const cols = [];
  for (let i = 0; i <= 6; i++) for (const v of [v0, v1]) cols.push([u0 + (i * (u1 - u0)) / 6, v]);
  for (let j = 1; j < 4; j++) for (const u of [u0, u1]) cols.push([u, v0 + (j * (v1 - v0)) / 4]);
  cols.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  for (const [cu, cv] of cols) {
    const broken = st === "fear" && ((cu * 7 + cv * 3) | 0) % 5 === 0;
    const h = broken ? 3.5 : 7;
    box3(g, cu - 0.55, cv - 0.55, cu + 0.55, cv + 0.55, zb, zb + h, c, mix(c, 0xffffff, 0.15));
    ln(g, 0.2, 0x000000, 0.18, ...P(cu, cv + 0.56, zb + 0.4), ...P(cu, cv + 0.56, zb + h - 0.3));
  }
  // 屋根（梁と三角の破風）
  const zt = zb + 7;
  box3(g, u0 - 0.8, v0 - 0.8, u1 + 0.8, v1 + 0.8, zt, zt + 1.1, c, mix(c, 0xffffff, 0.15));
  const rc = st === "fear" ? 0x6a5a4a : 0xc8a888;
  if (st === "fear") {
    // 屋根が一部崩れている
    fp(g, [...P(u0 - 0.8, v1 + 0.8, zt + 1.1), ...P(U + 2, v1 + 0.8, zt + 1.1), ...P(U, V, zt + 4.5), ...P(u0 - 0.8, V, zt + 4.5)], rc);
    fp(g, [...P(u0 - 0.8, v1 + 0.8, zt + 1.1), ...P(u0 - 0.8, V, zt + 4.5), ...P(u0 - 0.8, v0 - 0.8, zt + 1.1)], mix(c, 0x000000, 0.1));
    // ひび
    ln(g, 0.3, 0x2a2420, 0.8, ...P(u0 + 4, v1 - 2, zb + 6), ...P(u0 + 5, v1 - 2, zb + 3));
  } else {
    fp(g, [...P(u0 - 0.8, v1 + 0.8, zt + 1.1), ...P(u1 + 0.8, v1 + 0.8, zt + 1.1), ...P(u1 + 0.8, V, zt + 4.5), ...P(u0 - 0.8, V, zt + 4.5)], rc);
    fp(g, [...P(u1 + 0.8, v0 - 0.8, zt + 1.1), ...P(u1 + 0.8, v1 + 0.8, zt + 1.1), ...P(u1 + 0.8, V, zt + 4.5)], mix(c, 0x000000, 0.08));
  }
  // 入口の光
  if (st === "good") {
    const [x, y] = P(u1 - 2, V, zb + 3);
    g.ellipse(x, y, 5, 7).fill({ color: 0xffe0a0, alpha: 0.3 });
    door(g, [u1 - 2, V - 1.5], [u1 - 2, V + 1.5], zb, zb + 5, 0xffe8b0);
  }
}
export function cathedral(g, U, V, Z, st = "plain") {
  const c = st === "fear" ? 0x7a746a : 0xd8d0bc;
  const u0 = U - 16;
  const u1 = U + 12;
  const v0 = V - 6;
  const v1 = V + 6;
  if (st === "good") glowRing(g, U, V, Z, 20);
  shpoly(g, [u0, v0, u1, v0, u1, v1, u0, v1], Z, 40);
  // 後陣（奥）
  box3(g, u0 - 4, V - 4, u0, V + 4, Z, Z + 13, mix(c, 0x6a6050, 0.06));
  // 身廊と側廊
  box3(g, u0, v0 - 3, u1 - 8, v0, Z, Z + 9, mix(c, 0x6a6050, 0.08));
  box3(g, u0, v0, u1 - 8, v1, Z, Z + 17, c);
  box3(g, u0, v1, u1 - 8, v1 + 3, Z, Z + 9, mix(c, 0x6a6050, 0.05));
  // 控え壁（飛び梁）
  for (let u = u0 + 2.5; u < u1 - 9; u += 4) {
    box3(g, u - 0.5, v1 + 3, u + 0.5, v1 + 4.2, Z, Z + 11, mix(c, 0x000000, 0.05));
    ln(g, 0.6, mix(c, 0x000000, 0.15), 1, ...P(u, v1 + 3.6, Z + 11), ...P(u, v1, Z + 15.5));
  }
  // とがった窓（手前の面）
  for (let u = u0 + 2.5; u < u1 - 9; u += 4) {
    const win = st === "good" ? 0xffd890 : st === "fear" ? 0x2a2620 : 0x3a4a7a;
    fp(g, [...P(u - 0.9, v1 + 3, Z + 3), ...P(u + 0.9, v1 + 3, Z + 3), ...P(u + 0.9, v1 + 3, Z + 6.5), ...P(u, v1 + 3, Z + 7.6), ...P(u - 0.9, v1 + 3, Z + 6.5)], win);
    fp(g, [...P(u + 1.4, v1, Z + 10), ...P(u + 2.6, v1, Z + 10), ...P(u + 2.6, v1, Z + 14), ...P(u + 2, v1, Z + 15), ...P(u + 1.4, v1, Z + 14)], win);
  }
  // 屋根
  const rc = st === "fear" ? 0x3a3a3a : 0x4a5a6a;
  const z = Z + 17;
  fp(g, [...P(u0, v1, z), ...P(u1 - 8, v1, z), ...P(u1 - 8, V, z + 6), ...P(u0, V, z + 6)], rc);
  // 正面の2つの塔と、ばら窓
  for (const tv of [v0 - 1, v1 + 1]) {
    box3(g, u1 - 8, tv - 3, u1, tv + 3, Z, Z + 30, mix(c, 0xffffff, 0.04));
    const zt = Z + 30;
    fp(g, [...P(u1 - 8, tv + 3, zt), ...P(u1, tv + 3, zt), ...P(u1 - 4, tv, zt + 12)], mix(rc, 0xffffff, 0.08));
    fp(g, [...P(u1, tv - 3, zt), ...P(u1, tv + 3, zt), ...P(u1 - 4, tv, zt + 12)], mix(rc, 0x000000, 0.2));
    for (let zz = Z + 8; zz < Z + 28; zz += 6) fp(g, [...P(u1, tv - 0.8, zz), ...P(u1, tv + 0.8, zz), ...P(u1, tv + 0.8, zz + 3.5), ...P(u1, tv - 0.8, zz + 3.5)], st === "good" ? 0xffd890 : 0x2a3040);
  }
  const [rx, ry] = P(u1, V, Z + 18);
  g.ellipse(rx, ry, 2.2, 3.2).fill({ color: tint(st === "good" ? 0xffd890 : st === "fear" ? 0x2a2620 : 0x6a4a8a) });
  g.ellipse(rx, ry, 2.2, 3.2).stroke({ width: 0.4, color: tint(0x5a5040) });
  // 正面の扉
  door(g, [u1, V - 2], [u1, V + 2], Z, Z + 6, st === "good" ? 0xffe8b0 : st === "fear" ? 0x4a3a2a : 0x3a2a1a);
  if (st === "fear") {
    for (const zz of [Z + 1.5, Z + 3.5]) ln(g, 0.6, 0x7a6a50, 1, ...P(u1 + 0.05, V - 2.2, zz), ...P(u1 + 0.05, V + 2.2, zz + 0.8));
    ln(g, 0.35, 0x2a2420, 0.9, ...P(u1 - 3, v1 + 3, Z + 12), ...P(u1 - 6, v1 + 3, Z + 6));
    ln(g, 0.35, 0x2a2420, 0.9, ...P(u1 - 6, v1 + 3, Z + 6), ...P(u1 - 5, v1 + 3, Z + 2));
  }
  if (st === "good") {
    const [x, y] = P(u1, V, Z + 3);
    g.ellipse(x, y, 6, 8).fill({ color: 0xffe0a0, alpha: 0.28 });
  }
}
// 恐れの祭壇: 黒い立石の輪と石の台、その上の赤い炎
export function fearAltar(g, U, V, Z) {
  shpoly(g, circUV(U, V, 6, 6, 12), Z, 4);
  ell(g, ...P(U, V, Z), 9, 4.5, 0x2a1a14, 0.35);
  const stones = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3;
    stones.push([U + Math.cos(a) * 5.5, V + Math.sin(a) * 5.5, 3 + (k % 3)]);
  }
  stones.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  const drawStone = ([su, sv, h]) => box3(g, su - 0.6, sv - 0.6, su + 0.6, sv + 0.6, Z, Z + h + 1.5, 0x1e1a1c, 0x3a3436);
  for (const s of stones) if (s[0] + s[1] < U + V) drawStone(s);
  box3(g, U - 2, V - 1.4, U + 2, V + 1.4, Z, Z + 1.6, 0x4a4440, 0x6a6460);
  // 炎
  const [x, y] = P(U, V, Z + 1.6);
  g.ellipse(x, y - 3, 6, 6).fill({ color: 0xff3a1a, alpha: 0.12 });
  fpRaw(g, [x - 1.4, y, x - 0.6, y - 3, x, y - 5.5, x + 0.7, y - 3, x + 1.4, y], 0xc8201a, 1);
  fpRaw(g, [x - 0.8, y, x - 0.2, y - 2.4, x + 0.2, y - 4, x + 0.6, y - 2, x + 0.8, y], 0xff6a2a, 1);
  fpRaw(g, [x - 0.3, y, x, y - 1.8, x + 0.3, y], 0xffd080, 1);
  LIGHTS.push([x - 2, y - 4, x + 2, y - 4, x + 2, y, x - 2, y]);
  for (const s of stones) if (s[0] + s[1] >= U + V) drawStone(s);
}

// ----- 焼け跡と壊れた家 -----
export function burntHouse(g, u0, v0, u1, v1, Z, burning = 0) {
  const c = 0x3a3430;
  shpoly(g, [u0, v0, u1, v0, u1, v1, u0, v1], Z, 5, 0.6);
  // 崩れた壁（高さがふぞろい）
  const h = (k) => 2 + ((k * 7919) % 5) * 0.8;
  box3(g, u0, v0, u0 + 0.7, v1, Z, Z + h(1), c, 0x2a2420);
  box3(g, u0, v0, u1, v0 + 0.7, Z, Z + h(2), c, 0x2a2420);
  // 床のがれきと、こげた梁
  fp(g, [...P(u0 + 0.7, v0 + 0.7, Z + 0.3), ...P(u1, v0 + 0.7, Z + 0.3), ...P(u1, v1, Z + 0.3), ...P(u0 + 0.7, v1, Z + 0.3)], 0x2a2420);
  for (let k = 0; k < 4; k++) {
    const a = P(u0 + rr(0.5, (u1 - u0) * 0.6), v0 + rr(0.5, v1 - v0), Z + 0.4);
    const b = P(u0 + rr((u1 - u0) * 0.4, u1 - u0), v0 + rr(0.5, v1 - v0), Z + rr(0.4, 2.5));
    ln(g, 0.6, 0x1a1410, 1, a[0], a[1], b[0], b[1]);
  }
  box3(g, u1 - 0.7, v0, u1, v1, Z, Z + h(3) * 0.6, c, 0x2a2420);
  box3(g, u0, v1 - 0.7, u1, v1, Z, Z + h(4) * 0.5, c, 0x2a2420);
  if (burning) flames(g, (u0 + u1) / 2, (v0 + v1) / 2, Z + 1, burning);
  else smokeCol(g, (u0 + u1) / 2, (v0 + v1) / 2, Z + 2, 6, 0x5a5654, 0.35);
}
export function flames(g, U, V, Z, k = 1) {
  const [x, y] = P(U, V, Z);
  g.ellipse(x, y - 4 * k, 10 * k, 8 * k).fill({ color: 0xff6a1a, alpha: 0.15 });
  for (let i = 0; i < 6; i++) {
    const ox = rr(-2.4, 2.4) * k;
    const hh = rr(4, 8) * k;
    const w = rr(0.9, 1.6) * k;
    fpRaw(g, [x + ox - w, y, x + ox - w * 0.4, y - hh * 0.6, x + ox + rr(-0.6, 0.6), y - hh, x + ox + w * 0.5, y - hh * 0.55, x + ox + w, y], 0xe8401a, 0.95);
    fpRaw(g, [x + ox - w * 0.6, y, x + ox - w * 0.2, y - hh * 0.45, x + ox, y - hh * 0.7, x + ox + w * 0.3, y - hh * 0.4, x + ox + w * 0.6, y], 0xff9a2a, 0.95);
    fpRaw(g, [x + ox - w * 0.25, y, x + ox, y - hh * 0.3, x + ox + w * 0.25, y], 0xffe8a0, 1);
  }
  for (let i = 0; i < 10; i++) g.circle(x + rr(-5, 5) * k, y - rr(5, 16) * k, rr(0.2, 0.45)).fill({ color: 0xffb040, alpha: 0.9 });
  LIGHTS.push([x - 6 * k, y - 8 * k, x + 6 * k, y - 8 * k, x + 6 * k, y, x - 6 * k, y]);
  smokeCol(g, U, V, Z + 8 * k, 10, 0x3a3634, 0.55);
}
export function smokeCol(g, U, V, Z, n, c, a) {
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const [x, y] = P(U + t * 10, V - t * 6, Z + t * 30);
    const r = 2 + t * 7;
    g.circle(x + rr(-1, 1), y, r).fill({ color: tint(mix(c, 0x8a8684, t * 0.6)), alpha: a * (1 - t * 0.8) });
  }
}
export function floodedHouse(g, u0, v0, u1, v1, Z, water) {
  // 水につかって崩れた家（壁の一部と屋根の残り、まわりにがれき）
  const c = 0x9a8a70;
  box3(g, u0, v0, u1, v0 + 0.6, Z, Z + 4, c, 0x8a7a60);
  box3(g, u0, v0, u0 + 0.6, v1, Z, Z + 3, c, 0x8a7a60);
  fp(g, [...P(u0, v0, Z + 4), ...P(u1, v0 + 1, Z + 2.4), ...P(u1 - 1, v1, Z + 1), ...P(u0 + 1, v1 - 1, Z + 2.6)], 0x7a4a3a);
  for (let k = 0; k < 6; k++) {
    const a = P(u0 + rr(-3, u1 - u0 + 3), v0 + rr(-3, v1 - v0 + 3), water + 0.1);
    ln(g, 0.6, 0x6a5040, 0.9, a[0], a[1], a[0] + rr(-2, 2), a[1] + rr(-1, 1));
  }
}

// ----- 雨（暗い雲と雨の筋） -----
export function rainArea(g, U, V, Zg, R, o = {}) {
  for (let i = 0; i < (o.n ?? 900); i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * R;
    const u = U + Math.cos(a) * r;
    const v = V + Math.sin(a) * r;
    const z = Zg + rr(0, (o.top ?? Zg + 70) - Zg);
    const [x, y] = P(u, v, z);
    ln(g, 0.45, 0xc8dcf0, rr(0.25, 0.55), x, y, x - 1.2, y + 7);
  }
  // 地面のしぶき
  for (let i = 0; i < 160; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * R;
    const [x, y] = P(U + Math.cos(a) * r, V + Math.sin(a) * r, Zg + 0.2);
    g.ellipse(x, y, 0.9, 0.35).stroke({ width: 0.3, color: 0xdceaf8, alpha: 0.6 });
  }
}
// ひらめき: 空から差す金色の光の柱と、きらめき
export function inspiration(g, U, V, Z) {
  const [x, y] = P(U, V, Z);
  for (let k = 0; k < 8; k++) {
    const w = 6 + k * 5;
    g.poly([x - w * 0.4, y - 420, x + w * 0.4, y - 420, x + w, y, x - w, y]).fill({ color: 0xffe6a0, alpha: 0.05 });
  }
  for (let k = 0; k < 5; k++) g.ellipse(x, y, 10 + k * 9, 5 + k * 4.5).stroke({ width: 1.2, color: 0xffe08a, alpha: 0.5 - k * 0.08 });
  for (let i = 0; i < 70; i++) {
    const sx = x + rr(-30, 30);
    const sy = y - rr(0, 200);
    const r = rr(0.5, 1.6);
    g.poly([sx, sy - r * 3, sx + r * 0.6, sy, sx, sy + r * 3, sx - r * 0.6, sy]).fill({ color: 0xfff4c8, alpha: rr(0.5, 1) });
    g.poly([sx - r * 3, sy, sx, sy + r * 0.6, sx + r * 3, sy, sx, sy - r * 0.6]).fill({ color: 0xfff4c8, alpha: rr(0.5, 1) });
  }
}
export { CLOTHES };

// ----- やわらかい雲の絵（1 画素ずつ。透ける縁と、日の当たる側の明るさ） -----
