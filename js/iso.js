// アイソメの描く道具（アイソメの見本 samp/mockups-iso の core.js を、ゲームの世界の座標に合わせたもの）:
// 投影・乱数・色・ノイズ・影・壁・箱・屋根・円筒。
// 座標: U・V はアイソメの地面の向き（世界の座標 x・y から U = y + x/2、V = y − x/2）、Z は高さ。
// P(U, V, Z) は世界の座標（または、建物ごとの部品の中の座標）[x, y] を返す
export const P = (U, V, Z = 0) => [U - V, (U + V) / 2 - Z];
export const LIGHTS = []; // 夜に描き直す明かり
export const NIGHT = { on: false };

let SD = 20261216;
export function seed(s) {
  SD = s | 0;
}
export const rnd = () => {
  SD = (SD + 0x6d2b79f5) | 0;
  let t = Math.imul(SD ^ (SD >>> 15), SD | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const rr = (a, b) => a + rnd() * (b - a);
export const pick = (a) => a[(rnd() * a.length) | 0];
export const cl01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (v) => {
  const t = cl01(v);
  return t * t * (3 - 2 * t);
};
export const mix = (c1, c2, t) => {
  t = cl01(t);
  return (
    ((((c1 >> 16) & 255) * (1 - t) + ((c2 >> 16) & 255) * t) << 16) |
    ((((c1 >> 8) & 255) * (1 - t) + ((c2 >> 8) & 255) * t) << 8) |
    ((c1 & 255) * (1 - t) + (c2 & 255) * t)
  );
};
export const vh = (a, b) => {
  const i = Math.floor(a);
  const j = Math.floor(b);
  const f = a - i;
  const g = b - j;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  const r = (x, y) => {
    const t = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return t - Math.floor(t);
  };
  return r(i, j) * (1 - u) * (1 - v) + r(i + 1, j) * u * (1 - v) + r(i, j + 1) * (1 - u) * v + r(i + 1, j + 1) * u * v;
};
export const fbm = (a, b, o = 4) => {
  let s = 0;
  let m = 0.5;
  let n = 0;
  for (let k = 0; k < o; k++) {
    s += m * vh(a, b);
    n += m;
    a = a * 2.03 + 17.1;
    b = b * 2.03 + 9.7;
    m *= 0.5;
  }
  return s / n;
};

// ----- 色の変え方（夜など）と、影の行き先 -----
export const TINT = { fn: null };
export const tint = (c) => (TINT.fn ? TINT.fn(c) : c);
// 影を地面に貼る先（地形の側で決める。なければその場で描く）
export const SINK = { shadow: null };

// ----- 描く道具 -----
export const fp = (g, p, c, a = 1) => g.poly(p).fill({ color: tint(c), alpha: a });
export const fpRaw = (g, p, c, a = 1) => g.poly(p).fill({ color: c, alpha: a });
export const ell = (g, x, y, rx, ry, c, a = 1) => g.ellipse(x, y, rx, ry).fill({ color: tint(c), alpha: a });
export const ln = (g, w, c, a, x0, y0, x1, y1) => g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w, color: tint(c), alpha: a, cap: "round" });
export function lnp(g, pts, w, c, a = 1) {
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.stroke({ width: w, color: tint(c), alpha: a, cap: "round", join: "round" });
}
// U, V の円を多角形に
export function circUV(cu, cv, ru, rv = ru, n = 16) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832;
    o.push(cu + Math.cos(a) * ru, cv + Math.sin(a) * rv);
  }
  return o;
}
export const quad = (g, u0, v0, u1, v1, z, c, a = 1) => fp(g, [...P(u0, v0, z), ...P(u1, v0, z), ...P(u1, v1, z), ...P(u0, v1, z)], c, a);
// 縦の面（U-V 平面の線分 a→b を z0〜z1 に立てる）
export const vface = (g, a, b, z0, z1, c, al = 1) => fp(g, [...P(a[0], a[1], z0), ...P(b[0], b[1], z0), ...P(b[0], b[1], z1), ...P(a[0], a[1], z1)], c, al);

// 日の向き（U は奥へ右、V は奥へ左。日は左手前の上から）
export const Ld = [-0.5 / 0.9972, 0.6 / 0.9972, 0.62 / 0.9972];
// 面の向き（U, V, Z の法線）で明るさを変える
export function litFace(c, nx, ny, nz = 0) {
  const m = Math.hypot(nx, ny, nz) || 1;
  const l = cl01((nx * Ld[0] + ny * Ld[1] + nz * Ld[2]) / m);
  return mix(mix(c, 0x0b1420, 0.5), mix(c, 0xfff4e0, 0.12), l);
}

export function hull(p) {
  const q = [];
  for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]);
  q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  const up = [];
  for (const x of q) {
    while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], x) <= 0) lo.pop();
    lo.push(x);
  }
  for (let i = q.length - 1; i >= 0; i--) {
    const x = q[i];
    while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], x) <= 0) up.pop();
    up.push(x);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
// 縁のやわらかい投影の影: 足もとの形 p（U,V の並び）を、高さ h の分だけ日と反対へ伸ばす
export function shpoly(g, p, Z, h, k = 1) {
  const L = Math.min(h * 0.9, 80);
  const sx = 0.64 * L;
  const sy = -0.77 * L;
  const q = [];
  for (let i = 0; i < p.length; i += 2) q.push(p[i], p[i + 1], p[i] + sx, p[i + 1] + sy);
  const Hh = hull(q);
  const B = hull(p);
  const cen = (a) => {
    let u = 0;
    let v = 0;
    for (const t of a) {
      u += t[0];
      v += t[1];
    }
    return [u / a.length, v / a.length];
  };
  const [cu, cv] = cen(Hh);
  const [bu, bv] = cen(B);
  const emit = (uv, al) => {
    if (SINK.shadow) SINK.shadow(uv, al);
    else {
      const s = [];
      for (let i = 0; i < uv.length; i += 2) s.push(...P(uv[i], uv[i + 1], Z));
      fp(g, s, 0x07121a, al);
    }
  };
  for (const [sc, al] of [[0.8, 0.13], [0.9, 0.12], [1, 0.12], [1.1, 0.1]]) {
    emit(Hh.flatMap((a) => [cu + (a[0] - cu) * sc, cv + (a[1] - cv) * sc]), al * k);
  }
  emit(B.flatMap((a) => [bu + (a[0] - bu) * 1.18, bv + (a[1] - bv) * 1.18]), 0.27 * k);
}
export const shadow = (g, u0, v0, u1, v1, Z, h, k = 1) => shpoly(g, [u0, v0, u1, v0, u1, v1, u0, v1], Z, h, k);
export function tshadow(g, U, V, Z, h, r, k = 1) {
  const L = h * 0.9;
  const sx = 0.64 * L;
  const sy = -0.77 * L;
  if (SINK.shadow) {
    // 幹の影（細い帯）と、葉の影（ぼかした円）と、根もとの影
    const n = Math.hypot(sx, sy) || 1;
    const px = (-sy / n) * 0.7;
    const py = (sx / n) * 0.7;
    SINK.shadow([U - px, V - py, U + px, V + py, U + sx * 0.8 + px, V + sy * 0.8 + py, U + sx * 0.8 - px, V + sy * 0.8 - py], 0.2 * k);
    for (const [sc, al] of [[0.7, 0.14], [0.9, 0.12], [1.1, 0.09]]) SINK.shadow(circUV(U + sx, V + sy, r * sc, r * sc, 14), al * k);
    SINK.shadow(circUV(U, V, 1.9, 1.9, 10), 0.25 * k);
    return;
  }
  const [x0, y0] = P(U, V, Z);
  const [x1, y1] = P(U + sx, V + sy, Z);
  ln(g, 1.5, 0x07121a, 0.22 * k, x0, y0, x1, y1);
  for (const [sc, al] of [[0.7, 0.14], [0.9, 0.12], [1.1, 0.09]]) ell(g, x1, y1, r * 1.414 * sc, r * 0.707 * sc, 0x07121a, al * k);
  ell(g, x0, y0, 2.6, 1.3, 0x07121a, 0.25 * k);
}

// ----- 壁と箱（窓のつけ方 o: st 1=窓 2=帯の窓 3=ガラス 4=縦長、fl=階の高さ、cw=窓の幅、lit=明かり、gc=窓の色、sh=店） -----
export function wall(g, a0, a1, b0, b1, z0, z1, c, o) {
  for (let s = 0; s < 3; s++) {
    const q0 = z0 + ((z1 - z0) * s) / 3;
    const q1 = z0 + ((z1 - z0) * (s + 1)) / 3;
    fp(g, [...P(a0, b0, q0), ...P(a1, b1, q0), ...P(a1, b1, q1), ...P(a0, b0, q1)], mix(mix(c, 0x0b1420, 0.3 * (1 - s / 2)), 0xffffff, (0.08 * s) / 2));
  }
  if (!o) return;
  const len = Math.hypot(a1 - a0, b1 - b0);
  const m = Math.max(1, Math.round(len / o.cw));
  const A = (t) => a0 + (a1 - a0) * t;
  const B = (t) => b0 + (b1 - b0) * t;
  const q = (t0, t1, z, hh, col, al, light) => {
    const pts = [...P(A(t0), B(t0), z), ...P(A(t1), B(t1), z), ...P(A(t1), B(t1), z + hh), ...P(A(t0), B(t0), z + hh)];
    if (light && NIGHT.on) {
      fpRaw(g, pts, 0xffd27a, 0.95);
      LIGHTS.push(pts);
    } else fp(g, pts, col, al);
  };
  const litP = NIGHT.on ? Math.min(0.6, o.lit * 1.35) : o.lit;
  for (let z = z0 + (o.sh ? 4.5 : o.fl * 0.45); z < z1 - o.fl * 0.5; z += o.fl) {
    if (o.st === 2) {
      q(0.04, 0.96, z, o.fl * 0.55, o.gc, 0.7);
      for (let k = 0; k < 3; k++) if (rnd() < litP) {
        const t = rr(0.04, 0.8);
        q(t, t + 0.14, z, o.fl * 0.55, 0xffe6a0, 0.75, true);
      }
    } else {
      const f = o.st === 3 ? 0.92 : o.st === 4 ? 0.4 : 0.58;
      const hh = o.fl * (o.st === 3 ? 0.88 : o.st === 4 ? 0.95 : 0.5);
      for (let u = 0; u < m; u++) {
        const lit = rnd() < litP;
        q((u + (1 - f) / 2) / m, (u + 1 - (1 - f) / 2) / m, z, hh, lit ? 0xffe6a0 : o.gc, lit ? 0.8 : 0.55, lit);
      }
    }
  }
  if (o.sh) {
    q(0.05, 0.95, z0 + 0.4, 3.6, 0x2a3340, 0.55);
    for (let u = 0; u < m; u++) if (rnd() < 0.5) q((u + 0.2) / m, (u + 0.8) / m, z0 + 0.4, 3.2, 0xffd890, 0.7, true);
    const rt = a0 === a1;
    const aw = pick([0xc0392b, 0x2c7a4b, 0x2a5aa0, 0xe0a030]);
    fp(g, [...P(A(0), B(0), z0 + 4.6), ...P(A(1), B(1), z0 + 4.6), ...P(A(1) + (rt ? 1.6 : 0), B(1) + (rt ? 0 : 1.6), z0 + 3.2), ...P(A(0) + (rt ? 1.6 : 0), B(0) + (rt ? 0 : 1.6), z0 + 3.2)], aw, 0.95);
  }
  if (o.st === 3) fp(g, [...P(A(0), B(0), z1), ...P(A(0.45), B(0.45), z1), ...P(A(0.15), B(0.15), z0), ...P(A(0), B(0), z0)], 0xffffff, 0.1);
}
export function box3(g, U0, V0, U1, V1, Z0, Z1, c, top) {
  wall(g, U0, U1, V1, V1, Z0, Z1, c, false);
  wall(g, U1, U1, V1, V0, Z0, Z1, mix(c, 0x101820, 0.4), false);
  fp(g, [...P(U0, V0, Z1), ...P(U1, V0, Z1), ...P(U1, V1, Z1), ...P(U0, V1, Z1)], top ?? mix(c, 0xffffff, 0.45));
}
// 向きのある箱（まんなか cu, cv、向き ang、長さ L、幅 Wd）: 見える面だけを、日の向きで塗る
export function obox(g, cu, cv, ang, L, Wd, z0, z1, c, top) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const pt = (a, b) => [cu + ca * a - sa * b, cv + sa * a + ca * b];
  const C = [pt(-L / 2, -Wd / 2), pt(L / 2, -Wd / 2), pt(L / 2, Wd / 2), pt(-L / 2, Wd / 2)];
  for (let i = 0; i < 4; i++) {
    const a = C[i];
    const b = C[(i + 1) % 4];
    const nx = b[1] - a[1];
    const ny = -(b[0] - a[0]);
    if (nx + ny <= 0) continue; // 奥を向いた面
    vface(g, a, b, z0, z1, litFace(c, nx, ny, 0));
  }
  fp(g, C.flatMap((p) => P(p[0], p[1], z1)), top ?? mix(c, 0xffffff, 0.4));
  return C;
}
export function roof(g, u0, v0, u1, v1, z, t, c, rc) {
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  if (t === 1) {
    // 切妻（棟は U の向き）
    const rh = (v1 - v0) * 0.5;
    fp(g, [...P(u1, v1, z), ...P(u1, v0, z), ...P(u1, mv, z + rh)], mix(c, 0x101820, 0.35));
    fp(g, [...P(u0 - 0.6, v1 + 1.2, z), ...P(u1 + 1.2, v1 + 1.2, z), ...P(u1 + 1.2, mv, z + rh), ...P(u0 - 0.6, mv, z + rh)], mix(rc, 0xffffff, 0.2));
    for (let k = 1; k < 4; k++) {
      const vv = v1 + 1.2 - ((v1 + 1.2 - mv) * k) / 4;
      const zz = z + (rh * k) / 4;
      ln(g, 0.5, mix(rc, 0x101010, 0.35), 0.5, ...P(u0 - 0.6, vv, zz), ...P(u1 + 1.2, vv, zz));
    }
    ln(g, 0.8, mix(rc, 0xffffff, 0.45), 0.8, ...P(u0 - 0.6, mv, z + rh), ...P(u1 + 1.2, mv, z + rh));
    return;
  }
  if (t === 7) {
    // 切妻（棟は V の向き）
    const rh = (u1 - u0) * 0.5;
    fp(g, [...P(u0, v1, z), ...P(u1, v1, z), ...P(mu, v1, z + rh)], mix(c, 0xffffff, 0.05));
    fp(g, [...P(u1 + 1.2, v1 + 1.2, z), ...P(u1 + 1.2, v0 - 0.6, z), ...P(mu, v0 - 0.6, z + rh), ...P(mu, v1 + 1.2, z + rh)], mix(rc, 0x101010, 0.28));
    ln(g, 0.8, mix(rc, 0xffffff, 0.3), 0.8, ...P(mu, v0 - 0.6, z + rh), ...P(mu, v1 + 1.2, z + rh));
    return;
  }
  if (t === 2) {
    // 寄棟
    const ap = P(mu, mv, z + (v1 - v0) * 0.6);
    fp(g, [...P(u0 - 1, v1 + 1, z), ...P(u1 + 1, v1 + 1, z), ...ap], mix(rc, 0xffffff, 0.2));
    fp(g, [...P(u1 + 1, v1 + 1, z), ...P(u1 + 1, v0 - 1, z), ...ap], mix(rc, 0x101010, 0.3));
    return;
  }
  if (t === 3) {
    // 片流れ
    const hh = rr(2, 5);
    fp(g, [...P(u1, v1, z), ...P(u1, v0, z), ...P(u1, v0, z + hh)], mix(c, 0x101820, 0.35));
    fp(g, [...P(u0, v0, z + hh), ...P(u1, v0, z + hh), ...P(u1, v1, z), ...P(u0, v1, z)], mix(rc, 0xffffff, 0.25));
    return;
  }
  if (t === 4) {
    // 段々
    let a = u0;
    let b = v0;
    let cc = u1;
    let d = v1;
    let zt = z;
    for (let k = 0; k < 3; k++) {
      const th = rr(3, 6);
      box3(g, a, b, cc, d, zt, zt + th, mix(c, 0xffffff, 0.1 * k));
      zt += th;
      const ia = (cc - a) * 0.18;
      const ib = (d - b) * 0.18;
      a += ia;
      cc -= ia;
      b += ib;
      d -= ib;
    }
    return;
  }
  if (t === 5) {
    // 尖塔
    quad(g, u0, v0, u1, v1, z, mix(c, 0xffffff, 0.45));
    const ap = P(mu, mv, z + rr(14, 26));
    fp(g, [...P(u0 + 1, v1 - 1, z), ...P(u1 - 1, v1 - 1, z), ...ap], mix(c, 0xffffff, 0.3));
    fp(g, [...P(u1 - 1, v1 - 1, z), ...P(u1 - 1, v0 + 1, z), ...ap], mix(c, 0x101820, 0.3));
    return;
  }
  if (t === 6) {
    const [x, y] = P(mu, mv, z);
    const R = (u1 - u0) * 0.7;
    ell(g, x, y, R, R / 2, mix(c, 0xffffff, 0.4));
    ell(g, x, y - 2, R * 0.8, R * 0.4, 0xb9cde0);
    return;
  }
  // 平ら（屋上の設備）
  quad(g, u0, v0, u1, v1, z, mix(c, 0xffffff, 0.45));
  ln(g, 0.8, 0xffffff, 0.45, ...P(u0, v1, z), ...P(u1, v1, z));
  ln(g, 0.8, 0xffffff, 0.3, ...P(u1, v1, z), ...P(u1, v0, z));
  if (rnd() < 0.18) quad(g, u0 + 1, v0 + 1, u1 - 1, v1 - 1, z + 0.05, 0x5a9a38, 0.8);
  gear(g, u0, v0, u1, v1, z);
}
export function gear(g, u0, v0, u1, v1, z) {
  const n = rr(1, 5) | 0;
  for (let i = 0; i < n; i++) {
    const u = rr(u0 + 1.5, u1 - 1.5);
    const v = rr(v0 + 1.5, v1 - 1.5);
    const k = rnd();
    if (k < 0.35) box3(g, u - 1, v - 1, u + 1, v + 1, z, z + rr(1, 2), 0xaab2ba);
    else if (k < 0.55) {
      const [x, y] = P(u, v, z);
      ell(g, x, y, 1.8, 0.9, 0x7a6a58);
      g.rect(x - 1.8, y - 3.5, 3.6, 3.5).fill(0x8d7b66);
      ell(g, x, y - 3.5, 1.8, 0.9, 0xa8957e);
    } else if (k < 0.7) fp(g, [...P(u - 1.6, v - 1, z + 1.4), ...P(u + 1.6, v - 1, z + 1.4), ...P(u + 1.6, v + 1, z + 0.4), ...P(u - 1.6, v + 1, z + 0.4)], 0x2a4a7a);
    else if (k < 0.85) box3(g, u - 1.3, v - 1.3, u + 1.3, v + 1.3, z, z + 3, 0xcfc7b8);
    else ln(g, 0.7, 0xdde4ea, 0.9, ...P(u, v, z), ...P(u, v, z + rr(5, 9)));
  }
}
export function wing(g, u0, v0, u1, v1, Z, h, c, o, rt, rc) {
  shadow(g, u0, v0, u1, v1, Z, h);
  wall(g, u0, u1, v1, v1, Z, Z + h, mix(c, 0xffffff, 0.1), o);
  wall(g, u1, u1, v1, v0, Z, Z + h, mix(c, 0x101820, 0.58), o);
  ln(g, 0.7, 0xffffff, 0.3, ...P(u1, v1, Z), ...P(u1, v1, Z + h));
  roof(g, u0, v0, u1, v1, Z + h, rt, c, rc);
}
// 円筒（窓 o を付けられる）。top = "flat" | "cone" | "dome" | "battle" | null
export function cyl(g, cu, cv, r, Z, h, c, o, top = "flat", rc = 0x5a6370) {
  shadow(g, cu - r, cv - r, cu + r, cv + r, Z, h);
  const N = 20;
  const X = (a) => cu + Math.cos(a) * r;
  const Y = (a) => cv + Math.sin(a) * r;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * 6.2832;
    const a1 = ((i + 1) / N) * 6.2832;
    const am = (a0 + a1) / 2;
    if (Math.cos(am) + Math.sin(am) <= -0.05) continue;
    fp(g, [...P(X(a0), Y(a0), Z), ...P(X(a1), Y(a1), Z), ...P(X(a1), Y(a1), Z + h), ...P(X(a0), Y(a0), Z + h)], mix(mix(c, 0x0b1420, 0.5), mix(c, 0xffffff, 0.12), 0.5 + 0.5 * Math.cos(am - 2.27)));
    if (o) {
      for (let z = Z + o.fl * 0.45; z < Z + h - o.fl * 0.5; z += o.fl) {
        const lit = rnd() < (NIGHT.on ? o.lit * 1.35 : o.lit);
        const b0 = a0 + (a1 - a0) * 0.18;
        const b1 = a1 - (a1 - a0) * 0.18;
        const pts = [...P(X(b0), Y(b0), z), ...P(X(b1), Y(b1), z), ...P(X(b1), Y(b1), z + o.fl * 0.5), ...P(X(b0), Y(b0), z + o.fl * 0.5)];
        if (lit && NIGHT.on) {
          fpRaw(g, pts, 0xffd27a, 0.95);
          LIGHTS.push(pts);
        } else fp(g, pts, lit ? 0xffe6a0 : o.gc, lit ? 0.8 : 0.55);
      }
    }
  }
  const [x, y] = P(cu, cv, Z + h);
  if (top === "cone") {
    const ap = [x, y - r * 2.2];
    fp(g, [x - r * 1.5, y, x, y + r * 0.74, ...ap], mix(rc, 0xffffff, 0.15));
    fp(g, [x, y + r * 0.74, x + r * 1.5, y, ...ap], mix(rc, 0x101820, 0.35));
    ln(g, 0.6, mix(rc, 0xffffff, 0.4), 0.7, x - r * 1.5, y, ...ap);
    return;
  }
  if (top === "dome") {
    ell(g, x, y, r * 1.414, r * 0.707, mix(c, 0xffffff, 0.3));
    g.moveTo(x - r * 1.414, y).arc(x, y, r * 1.414, Math.PI, 0).fill({ color: mix(rc, 0xffffff, 0.1) });
    g.moveTo(x, y).arc(x, y, r * 1.414, -Math.PI / 2, 0).fill({ color: mix(rc, 0x101820, 0.3), alpha: 0.6 });
    return;
  }
  ell(g, x, y, r * 1.414, r * 0.707, mix(c, 0xffffff, 0.45));
  ell(g, x, y, r * 1.0, r * 0.5, mix(c, 0xffffff, 0.25));
  if (top === "battle") {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.2832;
      if (i % 2) continue;
      const u = cu + Math.cos(a) * r * 0.9;
      const v = cv + Math.sin(a) * r * 0.9;
      box3(g, u - 0.8, v - 0.8, u + 0.8, v + 0.8, Z + h, Z + h + 1.8, c);
    }
  }
}
