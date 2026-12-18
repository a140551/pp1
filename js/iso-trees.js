// アイソメの木（アイソメの見本 samp/mockups-iso の写し。座標と描く道具は iso.js）
// 木: 広葉樹・針葉樹・白樺・低木・葉のない木。季節で色を変える
import { P, rr, rnd, pick, mix, ell, fp, ln, tshadow, tint } from "./iso.js";

const BROAD = {
  summer: [0x3f8f2c, 0x5aa03a, 0x2f7a30, 0x6aae3c, 0x4a9a45, 0x3d8a5a, 0x5c9030],
  spring: [0x6cbc48, 0x84c850, 0x5aae40, 0xf2b8c8, 0xf6d6e0, 0x78c050],
  autumn: [0xd0802a, 0xe0a030, 0xc0502a, 0xb8a030, 0x9a6a28, 0xd86a2a, 0x7a8a30],
  winter: [0x8a7a6a],
};
const CONI = {
  summer: [0x1f5a34, 0x2a6a3a, 0x24603a],
  spring: [0x2a6c3c, 0x347a42],
  autumn: [0x2a5a34, 0x335f36],
  winter: [0x2a4a3a, 0x30503e],
};

// 葉のかたまり（左上が明るく、右下が暗い）
export function blob(g, u, v, z, r, c) {
  const [x, y] = P(u, v, z);
  ell(g, x + 1, y + 1.6, r * 1.15, r * 0.8, mix(c, 0x07210a, 0.6), 0.9);
  ell(g, x, y, r * 1.1, r * 0.85, mix(c, 0x0b2a10, 0.3));
  ell(g, x - r * 0.2, y - r * 0.25, r * 0.82, r * 0.62, c);
  ell(g, x - r * 0.42, y - r * 0.45, r * 0.42, r * 0.28, mix(c, 0xf0ffb0, 0.4), 0.85);
}

function broadleaf(g, U, V, Z, s, season, sm) {
  const th = rr(7, 13) * s;
  const cu = U + rr(-1.2, 1.2);
  const cv = V + rr(-1.2, 1.2);
  tshadow(g, U, V, Z, th + 5 * s, 6 * s);
  const [bx, by] = P(U, V, Z);
  const top = P(cu, cv, Z + th * 0.75);
  ln(g, rr(1.4, 2.2) * s, 0x5a3f2a, 1, bx, by, top[0], top[1]);
  if (season === "winter") {
    // 葉のない枝
    for (let i = 0; i < 7; i++) {
      const a = rr(0, 6.28);
      const L = rr(3, 6) * s;
      const z = Z + th * rr(0.45, 0.85);
      const p0 = P(cu, cv, z);
      const p1 = P(cu + Math.cos(a) * L, cv + Math.sin(a) * L, z + rr(2, 5) * s);
      ln(g, 0.7 * s, 0x5a4a3e, 0.9, p0[0], p0[1], p1[0], p1[1]);
      ln(g, 0.6 * s, 0xf4f8fc, 0.7, p1[0] - 0.6, p1[1] - 0.3, p1[0] + 0.6, p1[1] - 0.3);
    }
    return;
  }
  const n = sm ? 3 : rr(5, 9) | 0;
  const q = sm ? 0.55 : 1;
  const bs = [];
  for (let i = 0; i < n; i++) bs.push([cu + rr(-4.5, 4.5) * q * s, cv + rr(-4.5, 4.5) * q * s, Z + th + rr(-2, 4) * q * s]);
  bs.sort((a, b) => a[0] + a[1] + a[2] * 0.2 - b[0] - b[1] - b[2] * 0.2);
  const base = pick(BROAD[season] || BROAD.summer);
  for (const b of bs) blob(g, b[0], b[1], b[2], rr(3.4, 6) * q * s, mix(base, 0xffffff, rr(0, 0.1)));
}

function conifer(g, U, V, Z, s, season) {
  const h = rr(13, 22) * s;
  const r0 = rr(3.6, 5) * s;
  tshadow(g, U, V, Z, h, r0 * 0.9);
  const [bx, by] = P(U, V, Z);
  ln(g, 1.4 * s, 0x4a3020, 1, bx, by, bx, by - h * 0.25);
  const c = pick(CONI[season] || CONI.summer);
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const z0 = Z + h * (0.12 + k * 0.19);
    const z1 = z0 + h * (0.42 - k * 0.04);
    const r = r0 * (1 - k * 0.2);
    const [x, y] = P(U, V, z0);
    const ap = P(U, V, Math.min(Z + h, z1));
    const rx = r * 1.414;
    const ry = r * 0.707;
    // 下の縁のぎざぎざ
    const L = [x - rx, y];
    const R = [x + rx, y];
    const F = [x, y + ry];
    fp(g, [ap[0], ap[1], ...L, x - rx * 0.5, y + ry * 0.75, ...F], mix(c, 0x9ad070, 0.22));
    fp(g, [ap[0], ap[1], ...F, x + rx * 0.5, y + ry * 0.75, ...R], mix(c, 0x061a0e, 0.42));
    ln(g, 0.5, mix(c, 0xc8f0a0, 0.35), 0.5, ap[0], ap[1], x - rx * 0.6, y + ry * 0.2);
    if (season === "winter") {
      fp(g, [ap[0], ap[1], x - rx * 0.6, y - (ap[1] - y) * -0.05 - 1.2, x, y - 0.6], 0xf4f8fc, 0.95);
      fp(g, [ap[0], ap[1], x, y - 0.6, x + rx * 0.45, y - 1.2], 0xc8d4e4, 0.9);
    }
  }
}

function birch(g, U, V, Z, s, season) {
  const th = rr(9, 14) * s;
  tshadow(g, U, V, Z, th + 4, 4 * s);
  const [bx, by] = P(U, V, Z);
  ln(g, 1.4 * s, 0xe8e4dc, 1, bx, by, bx + rr(-1, 1), by - th);
  for (let k = 1; k < 5; k++) ln(g, 1.2 * s, 0x3a3430, 0.8, bx - 0.5, by - th * k * 0.2, bx + 0.4, by - th * k * 0.2);
  if (season === "winter") return;
  const c = season === "autumn" ? pick([0xe8c030, 0xf0d040, 0xd8a028]) : season === "spring" ? 0x9cd860 : pick([0x7cba4a, 0x8cc456]);
  for (let i = 0; i < 4; i++) blob(g, U + rr(-2, 2) * s, V + rr(-2, 2) * s, Z + th * rr(0.65, 1), rr(2.4, 3.6) * s, c);
}

function bush(g, U, V, Z, s, season) {
  tshadow(g, U, V, Z, 3, 3.5 * s);
  if (season === "winter") {
    const [x, y] = P(U, V, Z + 1.5);
    ell(g, x, y, 3.5 * s, 2 * s, 0xeef2f6);
    ell(g, x + 1, y + 0.6, 3 * s, 1.5 * s, 0xc8d2de, 0.7);
    return;
  }
  const c = pick(BROAD[season] || BROAD.summer);
  for (let i = 0; i < 3; i++) blob(g, U + rr(-2.5, 2.5) * s, V + rr(-2.5, 2.5) * s, Z + 1.8 * s, rr(2.2, 3.4) * s, mix(c, 0x2a5a20, 0.25));
}

// type: "broad" | "small" | "conifer" | "birch" | "bush" | "auto"（高さと湿り気で選ぶ）
export function tree(g, U, V, Z, type = "broad", season = "summer", s = 1) {
  if (type === "conifer") return conifer(g, U, V, Z, s, season);
  if (type === "birch") return birch(g, U, V, Z, s, season);
  if (type === "bush") return bush(g, U, V, Z, s, season);
  return broadleaf(g, U, V, Z, s, season, type === "small");
}
