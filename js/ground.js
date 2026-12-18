// アイソメの大地の見た目: 世界を区画に分け、区画ごとに海・波・陸のマス・川・砂浜を PixiJS の図形
// （多角形・線・楕円）で描いて絵（テクスチャ）にし、並べて見せる。高さは relief.js で計算する。
// ・マスは世界の座標を 45° 回した格子（U ＝ y ＋ x/2、V ＝ y − x/2）。高さ z の所は z だけ上に描く
// ・描く順: 海 → 海の波ときらめき → 陸のマスを奥（画面の上）の斜めの列から手前へ。
//   水面より低い所は、マスの三角形を水面の高さで切って水を描く（岸の線が格子の段々にならない）
// ・拡大の具合で細かさの段を選ぶ（段が1つ上がるごとに、マスと区画の大きさを2倍にする）。
//   遠くから見るとき（config の relief.riverLevel から上の段）は、川を帯で上に描く
// ・区画は、見えている所の、画面のまんなかに近いものから、1フレームに少しずつ描く。
//   まだ描いていない所は、粗い段の絵があれば代わりに見せる
// ・季節の段階・大地の見た目が変わったら、見えている区画から少しずつ描き直す（そのあいだは前の絵を見せる）
// ・波の数は、同じ広さに同じ数（拡大しても密にならない）。波の場所は、区画ごとに決まった種の乱数で決める
import { CONFIG } from "./config.js";
import { clamp01, fbm, mouthWeight, smooth } from "./relief.js";
import { P as isoP, SINK, seed as seedIso } from "./iso.js";
import { tree as isoTree } from "./iso-trees.js";
import * as Bld from "./iso-build.js";
import * as Bld2 from "./iso-build2.js";

const RELIEF = CONFIG.world.relief;
const W = CONFIG.world.region.width;
const H = CONFIG.world.region.height;
const SEASONS = ["spring", "summer", "autumn", "winter"]; // 木の形に渡す季節の名前
const SEA = RELIEF.sea;
const URBAN = CONFIG.world.urban;
const TOWN_SCALE = CONFIG.world.town.scale; // 市街地の建物の形を何倍にして建てるか（町と同じ）
const NO_URBAN = { blocksIn: () => [], covered: () => false, block: 1, version: 0 }; // 市街地のないとき
const RIVER = RELIEF.river;

// 2つの色を t（0〜1）で混ぜる
function mix(a, b, t) {
  const k = clamp01(t);
  const r = ((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * k);
  const g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * k);
  const c = (a & 255) + (((b & 255) - (a & 255)) * k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(c);
}

// 種から、決まった順に 0〜1 の数を出す乱数
function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 季節のめぐりの進み具合 p（0 が春の初め）の、大地の色（config の relief.seasons をなめらかにつなぐ）
export function paletteAt(p) {
  const seasons = RELIEF.seasons;
  const x = ((((p - 0.125) % 1) + 1) % 1) * 4;
  const i = Math.floor(x) % 4;
  const t = smooth(x - Math.floor(x));
  const a = seasons[i];
  const b = seasons[(i + 1) % 4];
  const num = (k) => a[k] + (b[k] - a[k]) * t;
  const col = (k) => mix(a[k], b[k], t);
  return {
    g0: col("g0"),
    g1: col("g1"),
    dry: col("dry"),
    meadow: col("meadow"),
    forest: [mix(a.forest[0], b.forest[0], t), mix(a.forest[1], b.forest[1], t)],
    sand: [mix(a.sand[0], b.sand[0], t), mix(a.sand[1], b.sand[1], t)],
    snowline: num("snowline"),
    snow: num("snow"),
  };
}

// 日の向き（長さ 1 にする）
const LIGHT = (() => {
  const [a, b, c] = RELIEF.light;
  const n = Math.hypot(a, b, c);
  return [a / n, b / n, c / n];
})();

// 面の明るさ l（0〜1）で、色を影の色と日の当たる色に寄せる
function shade(color, l) {
  const [dark, lit] = RELIEF.shade;
  return mix(mix(color, dark, 0.58), mix(color, lit, 0.22), l * 1.25);
}

// 多角形 points（点は [x, y, z, rb, re, rw, sd]）を、値 f（点ごと）が 0 より小さい側と大きい側に切り分ける
function split(points, f) {
  const below = [];
  const above = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    const fp = f[i];
    const fq = f[(i + 1) % n];
    (fp < 0 ? below : above).push(p);
    if (fp < 0 !== fq < 0) {
      const t = fp / (fp - fq);
      const m = p.map((value, k) => value + (q[k] - value) * t);
      below.push(m);
      above.push(m);
    }
  }
  return [below, above];
}

// 点 [x, y, z, …] の並びを、画面の位置（世界の座標で、高さの分だけ上）の並びにする。
// height を渡したときは、その高さに置く
function flat(points, height) {
  const out = [];
  for (const p of points) out.push(p[0], p[1] - (height ?? p[2]));
  return out;
}

// アイソメの大地を作る。relief は relief.js の makeRelief、seed は世界の乱数の種。
// 戻り値は { view（世界に置く入れ物）, update({ rect, scale, extent, progress, rate, look }) }
export function createGround(app, relief, seed, treeSource = () => [], urban = NO_URBAN) {
  const view = new PIXI.Container();
  // 木（区画ごとの絵。地面と畑と道の上、建物の下に置く）。影は、となりの区画の木に重ならないよう、
  // すべての木の下の層にまとめる。木は奥の区画から手前へ
  const trees = new PIXI.Container();
  const shadeLayer = new PIXI.Container();
  const crownLayer = new PIXI.Container();
  crownLayer.sortableChildren = true;
  trees.addChild(shadeLayer, crownLayer);
  const under = new PIXI.Container(); // まだ描いていない所の代わりに見せる、粗い段の絵
  const main = new PIXI.Container();
  under.sortableChildren = true;
  main.sortableChildren = true;
  view.addChild(under, main);
  const [ox, oy] = relief.offset;
  const noise = (a, b, octaves) => fbm(a + ox, b + oy, octaves);
  const tiles = new Map(); // "段,i,j" → 区画
  let frame = 0;
  // 木を除く円 { x, y, r }（世界の座標。城のまわりなど）と、その目印（変わったら木を描き直す）
  let clearings = [];
  let clearKey = "";

  // 木を除く円の並び list を決める（world.js が町を建て直したとき）
  function setClearings(list) {
    const key = list.map((c) => `${c.x.toFixed(0)},${c.y.toFixed(0)},${c.r.toFixed(0)}`).join(" ");
    if (key === clearKey) return;
    clearKey = key;
    clearings = list;
  }

  // ----- 区画の地形（網目の点の値。季節では変わらないので、描き直すときも使う） -----

  function makeGeo(level, i, j) {
    const c = RELIEF.cell * 2 ** level;
    const T = RELIEF.tile * 2 ** level;
    const x0 = i * T;
    const y0 = j * T;
    // 区画のマス（まんなかが区画の中にあるもの）と、まわり1つ分。s ＝ X＋Y、d ＝ X−Y
    const sMin = Math.ceil((2 * y0) / c - 1) - 2;
    const sMax = Math.floor((2 * (y0 + T)) / c - 1) + 2;
    const dMin = Math.ceil(x0 / c) - 1;
    const dMax = Math.floor((x0 + T) / c) + 1;
    const X0 = Math.floor((sMin + dMin) / 2) - 2;
    const X1 = Math.ceil((sMax + dMax) / 2) + 3;
    const Y0 = Math.floor((sMin - dMax) / 2) - 2;
    const Y1 = Math.ceil((sMax - dMin) / 2) + 3;
    const nx = X1 - X0 + 1;
    const ny = Y1 - Y0 + 1;
    const size = nx * ny;
    const arr = () => new Float32Array(size);
    const geo = {
      level,
      c,
      T,
      x0,
      y0,
      sMin,
      sMax,
      dMin,
      dMax,
      X0,
      Y0,
      nx,
      ny,
      K: arr().fill(NaN),
      done: new Uint8Array(size),
      Z: arr(),
      M: arr(),
      SD: arr(),
      RE: arr(),
      RB: arr(),
      RW: arr(),
      E: arr(),
      F: arr(),
      D: arr(),
      I: arr(),
      coverLook: new Int16Array(size).fill(-1),
      polar: relief.ice(x0 + T / 2, y0 + T / 2) > -12,
    };
    return geo;
  }

  const index = (geo, X, Y) => {
    const a = Math.min(geo.nx - 1, Math.max(0, X - geo.X0));
    const b = Math.min(geo.ny - 1, Math.max(0, Y - geo.Y0));
    return a * geo.ny + b;
  };

  function landAt(geo, X, Y) {
    const k = index(geo, X, Y);
    if (Number.isNaN(geo.K[k])) {
      const XX = geo.X0 + Math.floor(k / geo.ny);
      const YY = geo.Y0 + (k % geo.ny);
      geo.K[k] = relief.land((XX - YY) * geo.c, ((XX + YY) * geo.c) / 2);
    }
    return geo.K[k];
  }

  // 網目の点 (X, Y) の値を求めておき、番号を返す
  function point(geo, X, Y) {
    const k = index(geo, X, Y);
    if (geo.done[k]) return k;
    const { c } = geo;
    const x = (X - Y) * c;
    const y = ((X + Y) * c) / 2;
    const kU = (landAt(geo, X + 1, Y) - landAt(geo, X - 1, Y)) / (2 * c);
    const kV = (landAt(geo, X, Y + 1) - landAt(geo, X, Y - 1)) / (2 * c);
    const sd = relief.coastFrom(landAt(geo, X, Y), (kU - kV) / 2, kU + kV);
    const p = relief.vertex(x, y, c, sd);
    geo.Z[k] = p.z;
    geo.M[k] = p.m;
    geo.SD[k] = sd;
    geo.RE[k] = p.re;
    geo.RB[k] = p.rb;
    geo.RW[k] = p.rw;
    geo.E[k] = p.e;
    geo.I[k] = geo.polar ? relief.ice(x, y) : -99;
    geo.done[k] = 1;
    return k;
  }

  function coverAt(geo, k, look) {
    if (geo.coverLook[k] !== look) {
      const X = geo.X0 + Math.floor(k / geo.ny);
      const Y = geo.Y0 + (k % geo.ny);
      const c = relief.cover((X - Y) * geo.c, ((X + Y) * geo.c) / 2, geo.E[k], look);
      geo.F[k] = c.forest;
      geo.D[k] = c.dry;
      geo.coverLook[k] = look;
    }
  }

  // 区画の中の世界の座標 (x, y) の値（まわりの4つの点をなめらかにつなぐ）
  function sampleGeo(geo, x, y) {
    const U = (y + x / 2) / geo.c;
    const V = (y - x / 2) / geo.c;
    const X = Math.floor(U);
    const Y = Math.floor(V);
    const f = U - X;
    const g = V - Y;
    const a = point(geo, X, Y);
    const b = point(geo, X + 1, Y);
    const cc = point(geo, X + 1, Y + 1);
    const d = point(geo, X, Y + 1);
    const at = (A) =>
      A[a] * (1 - f) * (1 - g) + A[b] * f * (1 - g) + A[cc] * f * g + A[d] * (1 - f) * g;
    return { z: at(geo.Z), sd: at(geo.SD), re: at(geo.RE), rw: at(geo.RW) };
  }

  // ----- 色 -----

  // 海の色: 岸からの距離 sd と陸の度合い k（沖の深さ）で決め、まだらと、岸の白い泡をのせる。
  // scale は段の大きさ（遠くから見るときは、泡の幅とまだらを広げる）
  function seaColor(P, sd, k, U, V, scale) {
    const deep = mix(SEA.deep[0], SEA.deep[1], smooth((-k - 0.15) / 0.5));
    const t = clamp01(-sd / SEA.shelf);
    let col =
      t < 0.18
        ? mix(SEA.shore[0], SEA.shore[1], t / 0.18)
        : mix(SEA.shore[1], deep, ((t - 0.18) / 0.82) ** 0.7);
    col = mix(col, SEA.dark, noise((U * 0.04) / scale, (V * 0.04) / scale, 2) * 0.22);
    const foam = 6 * scale;
    if (sd > -foam) col = mix(col, 0xffffff, ((sd + foam) / foam) * 0.55);
    return mix(col, SEA.winter, 0.25 * P.snow);
  }

  // 河口では、岸の泡を出さないよう海岸からの距離を沖へずらす
  function mouthSd(re, rw, sd) {
    const k = mouthWeight(re, rw, sd);
    return sd + (Math.min(sd, -9) - sd) * Math.min(1, k * 1.4);
  }

  // 河口の海の色（川から流れ出た水の濁りを、まだらに混ぜる）
  function mouthSea(P, sd, re, rw, k, U, V, scale) {
    let col = seaColor(P, mouthSd(re, rw, sd), k, U, V, scale);
    const w = mouthWeight(re, rw, sd);
    if (w > 0.02) {
      const n = noise(U * 0.05 + 7, V * 0.05 - 3, 3);
      col = mix(col, SEA.mouth, clamp01(w * (0.25 + 0.5 * n)) * 0.3);
    }
    return col;
  }

  // 陸の色（見本の地面の色の決め方）。l は面の明るさ、nz は面の上向きの度合い
  function landColor(P, s) {
    const { U, V, h, m, sd, re, l, nz, forest, dry, ice, scale } = s;
    const n = noise(U * 0.05, V * 0.05, 3);
    let c = mix(P.g0, P.g1, n * 0.8 + 0.1);
    c = mix(c, P.dry, dry * 0.6);
    const sand = 6 * scale;
    if (sd < sand) c = mix(mix(P.sand[0], P.sand[1], n), c, (sd - sand / 3) / ((sand * 2) / 3));
    if (forest > 0.2) c = mix(c, mix(P.forest[0], P.forest[1], n), (forest - 0.2) * 2.2 * 0.85);
    // 川岸: 川沿いの濃い緑と、湿った土
    if (re < 16) c = mix(c, mix(P.g0, RELIEF.riverbank, 0.35), (1 - re / 16) * 0.4);
    if (re < 3.5) c = mix(c, mix(RELIEF.bank, 0xc8ccd0, P.snow), (1 - re / 3.5) * 0.75);
    // 山: 高い所の草地・岩・雪
    const rock = clamp01((m - 8) / 22) * clamp01(0.2 + (1 - nz) * 2.6);
    if (m > 6) c = mix(c, P.meadow, ((m - 6) / 40) * 0.35);
    if (rock > 0) {
      const band = 0.05 * Math.sin(h * 0.9 + noise(U * 0.03, V * 0.03, 2) * 6);
      c = mix(c, mix(RELIEF.rock[0], RELIEF.rock[1], 0.15 + 0.95 * l + band), rock);
    }
    const over = h - P.snowline;
    const snow = clamp01(over / 24) * clamp01((nz - 0.24 + clamp01(over / 300)) / 0.2);
    if (snow > 0) c = mix(c, mix(0xaab8cc, 0xffffff, l * 1.1), snow);
    if (P.snow > 0 && sd > 3) {
      const cover = clamp01((nz - 0.55) / 0.25) * (1 - rock * 0.6);
      c = mix(c, mix(0xb4c2d4, 0xffffff, l * 1.1), cover * 0.92 * P.snow);
    }
    if (ice > 0) c = mix(c, mix(0xc4d2e2, RELIEF.ice, l), clamp01(ice / 2));
    return shade(c, l);
  }

  // 三角形（点は [x, y, z, …]）の明るさ { l, nz }。face は網目の点の傾きから求めた面の向き
  // （隣の面となめらかにつなぐため、三角形の向きと半分ずつ混ぜる）
  function lightOf(a, b, c, face) {
    const ua = [a[1] + a[0] / 2, a[1] - a[0] / 2, Math.max(0, a[2])];
    const ub = [b[1] + b[0] / 2, b[1] - b[0] / 2, Math.max(0, b[2])];
    const uc = [c[1] + c[0] / 2, c[1] - c[0] / 2, Math.max(0, c[2])];
    const p = [ub[0] - ua[0], ub[1] - ua[1], ub[2] - ua[2]];
    const q = [uc[0] - ua[0], uc[1] - ua[1], uc[2] - ua[2]];
    let nx = p[1] * q[2] - p[2] * q[1];
    let ny = p[2] * q[0] - p[0] * q[2];
    let nz = p[0] * q[1] - p[1] * q[0];
    const m = Math.hypot(nx, ny, nz) || 1;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const ax = (nx / m) * 0.5 + face[0] * 0.5;
    const ay = (ny / m) * 0.5 + face[1] * 0.5;
    const az = (nz / m) * 0.5 + face[2] * 0.5;
    const an = Math.hypot(ax, ay, az) || 1;
    const l = Math.max(0, (ax * LIGHT[0] + ay * LIGHT[1] + az * LIGHT[2]) / an);
    return { l, nz: az / an };
  }

  // ----- 区画を描く -----

  // 区画 tile を、色 P と大地の見た目 look で描き、絵（Sprite）にする
  function paintTile(tile, P, look, age, season) {
    // 遠くから見る段（建物を描かない段）では、市街地の地面に街の色をまぜる
    const farCity = tile.level > RELIEF.treeLevel && age >= 4;
    if (!tile.geo) tile.geo = makeGeo(tile.level, tile.i, tile.j);
    const geo = tile.geo;
    const { c, T, x0, y0, level } = geo;
    const scale = 2 ** level;
    const random = makeRandom((seed ^ Math.imul(level + 1, 0x9e3779b1) ^ Math.imul(tile.i, 374761393) ^ Math.imul(tile.j, 668265263)) >>> 0);
    const rr = (a, b) => a + random() * (b - a);
    const sea = new PIXI.Graphics();
    const glint = new PIXI.Graphics();
    glint.blendMode = "add";
    const ground = new PIXI.Graphics();
    const rows = new Map(); // 斜めの列 s → その列のあとに描くもの（河口の波）
    const perRow = (s, fn) => {
      if (!rows.has(s)) rows.set(s, []);
      rows.get(s).push(fn);
    };
    const riverCut = level < RELIEF.riverLevel; // マスで川を切るか（近くから見るとき）
    const wave = (g, x, y, L, width, alpha) =>
      g.moveTo(x - L, y)
        .quadraticCurveTo(x, y - L * 0.22, x + L, y)
        .stroke({ width, color: SEA.foam, alpha });

    // マス (X, Y) の4つの角の番号
    const corners = (X, Y) => [
      point(geo, X, Y),
      point(geo, X + 1, Y),
      point(geo, X + 1, Y + 1),
      point(geo, X, Y + 1),
    ];
    const eachCell = (visit) => {
      for (let s = geo.sMin; s <= geo.sMax; s++) {
        for (let d = geo.dMin; d <= geo.dMax; d++) {
          if ((((s - d) % 2) + 2) % 2 !== 0) continue;
          visit((s + d) / 2, (s - d) / 2, s);
        }
        const fns = rows.get(s);
        if (fns) for (const fn of fns) fn(ground);
      }
    };

    // 1. 海（平らな面）: 角が1つでも水面の近くにあるマスの下に、海の色を敷く
    for (let s = geo.sMin; s <= geo.sMax; s++) {
      for (let d = geo.dMin; d <= geo.dMax; d++) {
        if ((((s - d) % 2) + 2) % 2 !== 0) continue;
        const X = (s + d) / 2;
        const Y = (s - d) / 2;
        const [a, b, cc, dd] = corners(X, Y);
        const low = Math.min(geo.Z[a], geo.Z[b], geo.Z[cc], geo.Z[dd]);
        if (low > 0.15) continue;
        const U = (X + 0.5) * c;
        const V = (Y + 0.5) * c;
        const avg = (A) => (A[a] + A[b] + A[cc] + A[dd]) / 4;
        const k = landAt(geo, X, Y);
        let col = mouthSea(P, avg(geo.SD), avg(geo.RE), avg(geo.RW), k, U, V, scale);
        const ice = avg(geo.I);
        if (ice > 0) col = mix(col, RELIEF.ice, clamp01(ice / 2) * 0.9);
        const e = c * 0.04;
        const pts = [
          [U - e, V - e],
          [U + c + e, V - e],
          [U + c + e, V + c + e],
          [U - e, V + c + e],
        ].flatMap(([u, v]) => [u - v, (u + v) / 2]);
        sea.poly(pts).fill(col);
      }
    }

    // 2. 海の波（短い白い弧）ときらめき。河口のまわりは、陸のマスと同じ順で描く
    const mouths = relief.mouths;
    const mouthNear = (x, y) => {
      let near = 0;
      let gm = 1;
      for (const mo of mouths) {
        const w = Math.max(15, mo.w);
        const dist = Math.hypot(x - mo.x, y - mo.y);
        near = Math.max(near, 1 - smooth((dist - 4.7 * w) / (2 * w)));
        gm = Math.min(gm, smooth((dist - mo.w * 0.3) / (2.7 * w)));
      }
      return { near, gm };
    };
    const area = T * T;
    const hasSea = (() => {
      for (let k = 0; k < 9; k++) {
        const p = sampleGeo(geo, x0 + ((k % 3) + 0.5) * (T / 3), y0 + (Math.floor(k / 3) + 0.5) * (T / 3));
        if (p.z <= 0.1) return true;
      }
      return false;
    })();
    const wetAt = (x, y) => {
      const p = sampleGeo(geo, x, y);
      const lv = p.sd < 10 && p.re < 25 ? 0.1 + 0.9 * mouthWeight(p.re, p.rw, p.sd) * clamp01((10 - p.sd) / 10) : 0.1;
      return p.z < lv - 0.05;
    };
    const tries = Math.round((SEA.waves / 4 ** level) * area * (hasSea ? 1 : 0.15));
    for (let n = 0, count = 0; n < tries; n++) {
      const x = x0 + random() * T;
      const y = y0 + random() * T;
      const p = sampleGeo(geo, x, y);
      const open = p.sd <= -8 * scale && p.z <= 0.1;
      const m = mouths.length ? mouthNear(x, y) : { near: 0, gm: 1 };
      const mk = m.near > 0 ? m.near * mouthWeight(p.re, p.rw, p.sd) : 0;
      const nearMouth = mk > 0.01;
      if (!open && !(nearMouth && wetAt(x, y))) continue;
      let keep = 0.5 + 0.5 * m.gm;
      let up = 1;
      if (!open) {
        up = clamp01((24 - p.sd) / 30) ** 1.6;
        const sdv = mouthSd(p.re, p.rw, p.sd);
        keep *= Math.min(1, mk * 1.6) * up * (1 - clamp01((sdv + 7) / 5));
      }
      if (keep < 1 && random() > keep) continue;
      const L = rr(3, 8) * scale * (p.sd > -30 * scale ? 1.2 : 1) * (0.55 + 0.45 * up);
      if (!open && !(wetAt(x - L, y) && wetAt(x + L, y) && wetAt(x, y - L * 0.25))) continue;
      count++;
      const alpha = (p.sd > -30 * scale ? rr(0.35, 0.7) : rr(0.15, 0.45)) * (0.65 + 0.35 * m.gm) * (0.45 + 0.55 * up) * (1 - 0.6 * P.snow);
      const width = rr(0.6, 1.1) * scale;
      const s = Math.round((2 * y) / c - 1);
      if (nearMouth) perRow(s + 1, (g) => wave(g, x, y, L, width, alpha));
      else wave(sea, x, y, L, width, alpha);
      if (count % 5 === 0) {
        const ex = x + rr(-4, 4) * scale;
        const ey = y + rr(-2, 2) * scale;
        const rx = rr(1.2, 2.6) * scale;
        const ry = rr(0.4, 0.8) * scale;
        const ea = rr(0.25, 0.6) * (1 - P.snow * 0.7);
        if (!nearMouth) glint.ellipse(ex, ey, rx, ry).fill({ color: SEA.glint, alpha: ea });
      }
    }
    // 岸に寄せる白い線
    if (hasSea) {
      const lines = Math.round((SEA.lines / 4 ** level) * area * 0.06);
      for (let n = 0; n < lines; n++) {
        const x = x0 + random() * T;
        const y = y0 + random() * T;
        const p = sampleGeo(geo, x, y);
        if (p.sd < -14 * scale || p.sd > -3 * scale || p.z > 0.1) continue;
        if (random() < mouthWeight(p.re, p.rw, p.sd) * 0.5) continue;
        const { gm } = mouthNear(x, y);
        if (gm < 1 && random() > 0.4 + 0.6 * gm) continue;
        const L = rr(4, 9) * scale;
        sea.moveTo(x - L, y)
          .quadraticCurveTo(x, y - 1.2 * scale, x + L, y)
          .stroke({ width: 0.9 * scale, color: 0xffffff, alpha: rr(0.3, 0.65) * (0.6 + 0.4 * gm) });
      }
    }

    // 3. 陸のマス（奥の斜めの列から手前へ）
    const bands = RIVER.bands.map(([f, color], i) => [f, mix(color, RIVER.winter[i], P.snow)]);
    const vtx = (k, X, Y) => [
      (X - Y) * c,
      ((X + Y) * c) / 2,
      geo.Z[k],
      geo.RB[k],
      geo.RE[k],
      geo.RW[k],
      geo.SD[k],
    ];
    eachCell((X, Y, s) => {
      const ks = corners(X, Y);
      const [a, b, cc, dd] = ks;
      const zs = ks.map((k) => geo.Z[k]);
      const tops = zs.map((z) => Math.max(0, z)); // 面の向きは水面より上の高さで決める
      const inRiver = riverCut && ks.some((k) => geo.RE[k] < 0);
      if (Math.max(...zs) <= 0.05 && !inRiver) return;
      for (const k of ks) coverAt(geo, k, look);
      // 面の向き（4つの角の高さの傾き）
      const gu = (tops[1] - tops[0] + tops[2] - tops[3]) / (2 * c);
      const gv = (tops[3] - tops[0] + tops[2] - tops[1]) / (2 * c);
      const gn = Math.hypot(gu, gv, 1);
      const face = [-gu / gn, -gv / gn, 1 / gn];
      const avg = (A) => (A[a] + A[b] + A[cc] + A[dd]) / 4;
      const cell = {
        m: avg(geo.M),
        forest: avg(geo.F),
        dry: avg(geo.D),
        ice: avg(geo.I),
        k: landAt(geo, X, Y),
      };
      const A = vtx(a, X, Y);
      const B = vtx(b, X + 1, Y);
      const C = vtx(cc, X + 1, Y + 1);
      const D = vtx(dd, X, Y + 1);
      triangle([A, B, D], face, cell);
      triangle([B, C, D], face, cell);
    });

    // 三角形 tri を描く: 川の中（川岸からの距離が負）は川の水面に水を、海の高さより低い所は海を、
    // 残りは陸の色で描く
    function triangle(tri, face, cell) {
      const { l, nz } = lightOf(tri[0], tri[1], tri[2], face);
      let dry = [tri];
      let wet = [];
      if (riverCut && tri.some((p) => p[4] < 0)) {
        const [w, d] = split(tri, tri.map((p) => p[4]));
        wet = w.length >= 3 ? [w] : [];
        dry = d.length >= 3 ? [d] : [];
      }
      for (const poly of dry) landPart(poly, l, nz, cell);
      for (const poly of wet) riverPart(poly, cell);
    }

    // 陸の部分（海の高さより低い所は、水面で切って海を描く）
    function landPart(poly, l, nz, cell) {
      const level = (p) =>
        p[6] < 10 && p[4] < 25
          ? 0.1 + 0.9 * mouthWeight(p[4], p[5], p[6]) * clamp01((10 - p[6]) / 10)
          : 0.1;
      const f = poly.map((p) => p[2] - level(p));
      const [under, over] = split(poly, f);
      const mid = (pts) => {
        const n = pts.length;
        const sum = pts.reduce((acc, p) => acc.map((v, i) => v + p[i]), [0, 0, 0, 0, 0, 0, 0]);
        return sum.map((v) => v / n);
      };
      if (under.length >= 3) {
        const m = mid(under);
        const U = m[1] + m[0] / 2;
        const V = m[1] - m[0] / 2;
        let col = mouthSea(P, m[6], m[4], m[5], cell.k, U, V, scale);
        if (cell.ice > 0) col = mix(col, RELIEF.ice, clamp01(cell.ice / 2) * 0.9);
        ground.poly(flat(under, 0)).fill(col);
      }
      if (over.length >= 3) {
        const m = mid(over);
        const color = landColor(P, {
          U: m[1] + m[0] / 2,
          V: m[1] - m[0] / 2,
          h: m[2],
          m: cell.m,
          sd: m[6],
          re: riverCut || m[4] > 0 ? m[4] : Math.max(m[4], 4),
          l,
          nz,
          forest: cell.forest,
          dry: cell.dry,
          ice: cell.ice,
          scale,
        });
        const city = farCity && urban.covered(m[0], m[1], age);
        ground.poly(flat(over)).fill(city ? mix(color, URBAN.farColor[age - 4], URBAN.farMix) : color);
      }
    }

    // 川の水（水面の高さに、岸の浅い所から深い所へ色を重ねる。河口では海の色へなじませる）
    function riverPart(poly, cell) {
      const sd = poly.reduce((sum, p) => sum + p[6], 0) / poly.length;
      const top = poly.map((p) => [p[0], p[1], Math.max(p[3], 0) + 0.02, p[3], p[4], p[5], p[6]]);
      const fade = clamp01((sd + 1.5) / 22);
      if (fade < 1) {
        const m = top[0];
        const U = m[1] + m[0] / 2;
        const V = m[1] - m[0] / 2;
        ground.poly(flat(top)).fill(mouthSea(P, sd, m[4], m[5], cell.k, U, V, scale));
      }
      if (fade <= 0) return;
      let part = top;
      for (const [f, color] of bands) {
        if (f < 1) {
          const [inner] = split(part, part.map((p) => p[4] + (1 - f) * p[5]));
          part = inner;
        }
        if (part.length < 3) break;
        ground
          .poly(flat(part))
          .fill({ color: mix(RIVER.fade, color, Math.sqrt(fade)), alpha: fade ** 0.8 * (f < 0.4 ? 0.85 : 1) });
      }
    }

    // 4. 遠くから見るとき: 川を帯で上に描く
    if (!riverCut) {
      for (const r of relief.rivers) {
        const top = (y0 - T * 0.1 - r.top * CONFIG.world.region.height) / RELIEF.riverStep;
        const bottom = (y0 + T * 1.1 - r.top * CONFIG.world.region.height) / RELIEF.riverStep;
        const from = Math.max(0, Math.floor(top));
        const to = Math.min(r.n - 1, Math.ceil(bottom));
        if (to <= from) continue;
        const near = [...r.cx.slice(from, to + 1)].some((x) => x > x0 - T * 0.2 && x < x0 + T * 1.2);
        if (!near) continue;
        const stride = Math.max(1, Math.round(c / 2 / RELIEF.riverStep));
        for (const [f, color] of [bands[0], bands[2]]) {
          const left = [];
          const right = [];
          for (let i = from; i <= to; i += stride) {
            if (r.coast[i] < 0) break;
            const y = (r.top + i * r.step) * CONFIG.world.region.height;
            const half = Math.max(r.half[i] * f, scale * 0.8);
            const z = r.level[i];
            left.push(r.cx[i] - half, y - z);
            right.unshift(r.cx[i] + half, y - z);
          }
          if (left.length >= 4) ground.poly([...left, ...right]).fill(color);
        }
      }
    }

    // 市街地の通りと街区の地面（建物を描く段だけ）。区画の縁にかかる隣の街区も描き、区画の枠で切る
    const streets = new PIXI.Graphics();
    if (level <= RELIEF.treeLevel && age >= 4) {
      const B = urban.block;
      const near = { x: x0 - B, y: y0 - B, width: T + 2 * B, height: T + 2 * B };
      const hAt = (x, y) => relief.heightAt(x / W, y / H);
      for (const block of urban.blocksIn(near, age)) paintBlockGround(streets, block, age, season, hAt);
    }

    // 絵にする（区画のまわりの1マス分まで）
    const holder = new PIXI.Container();
    holder.addChild(sea, glint, ground, streets);
    const bounds = holder.getLocalBounds();
    const left = Math.max(bounds.x, x0 - c * 2);
    const right = Math.min(bounds.x + bounds.width, x0 + T + c * 2);
    const top = Math.max(bounds.y, y0 - RELIEF.peak - 80);
    const bottom = Math.min(bounds.y + bounds.height, y0 + T + c * 2);
    if (right <= left || bottom <= top) {
      holder.destroy({ children: true });
      return null;
    }
    const frameRect = new PIXI.Rectangle(left, top, right - left, bottom - top);
    const texture = app.renderer.generateTexture({
      target: holder,
      frame: frameRect,
      resolution: tile.resolution,
      antialias: true,
    });
    holder.destroy({ children: true });
    const sprite = new PIXI.Sprite(texture);
    sprite.position.set(left, top);
    sprite.width = frameRect.width;
    sprite.height = frameRect.height;
    return sprite;
  }

  // ----- 区画を並べる -----

  function dropTile(key, tile) {
    if (tile.sprite) {
      tile.sprite.destroy({ texture: true, textureSource: true });
    }
    dropTrees(tile);
    tiles.delete(key);
  }

  // 区画 tile の木と影の絵を捨てる
  function dropTrees(tile) {
    for (const part of [tile.trees?.shade, tile.trees?.crown]) {
      part?.destroy({ texture: true, textureSource: true });
    }
    tile.trees = null;
  }

  // 区画 tile の木と影を、見せるなら層に入れ、見せないなら外す
  function showTrees(tile, shown) {
    const { shade, crown } = tile.trees ?? {};
    for (const [part, layer] of [[shade, shadeLayer], [crown, crownLayer]]) {
      if (!part) continue;
      if (shown) {
        if (part.parent !== layer) layer.addChild(part);
        part.zIndex = tile.j * RELIEF.tile * 2 ** tile.level;
      } else if (part.parent) {
        part.parent.removeChild(part);
      }
    }
  }

  // 木の形の見本（スタンプ）: 種類・季節・形の違い（variant）ごとに、見本の木（大きさ 1）を
  // 影と木に分けて小さな絵にしておく。{ crown, shade }（どちらも根もとを原点とする Sprite の作り方）
  const stamps = new Map();
  function stampOf(type, season, variant) {
    return stampFor(`${type} ${season} ${variant}`, variant * 7919 + type.length * 104729 + 17, (g) =>
      isoTree(g, 0, 0, 0, type, season, 1),
    );
  }

  // 形の見本（スタンプ）を、名前 key で覚えておく。draw(g) は原点を足もとにして形を描く
  // （影は地面に落とす分として別の絵にする）。seed は形の乱数の種
  function stampFor(key, seed, draw) {
    let stamp = stamps.get(key);
    if (stamp) return stamp;
    const shade = new PIXI.Graphics();
    const crown = new PIXI.Graphics();
    SINK.shadow = (uv, alpha) => {
      const pts = [];
      for (let k = 0; k < uv.length; k += 2) pts.push(...isoP(uv[k], uv[k + 1], 0));
      shade.poly(pts).fill({ color: 0x07121a, alpha });
    };
    seedIso(seed);
    draw(crown);
    SINK.shadow = null;
    const bake = (target) => {
      const bounds = target.getLocalBounds();
      if (bounds.width <= 0 || bounds.height <= 0) {
        target.destroy();
        return null;
      }
      const texture = app.renderer.generateTexture({
        target,
        frame: new PIXI.Rectangle(bounds.x, bounds.y, bounds.width, bounds.height),
        resolution: RELIEF.stampResolution,
        antialias: true,
      });
      target.destroy();
      return { texture, x: bounds.x, y: bounds.y };
    };
    stamp = { crown: bake(crown), shade: bake(shade) };
    stamps.set(key, stamp);
    return stamp;
  }

  // スタンプ part を、根もと (x, y)・大きさ s で置く Sprite
  function stampSprite(part, x, y, s) {
    const sprite = new PIXI.Sprite(part.texture);
    sprite.position.set(x + part.x * s, y + part.y * s);
    sprite.scale.set(s);
    return sprite;
  }

  // 区画 tile の木を、アイソメの見本の木の形（スタンプ）で絵にする（近くから見る段だけ）。
  // 根もとが区画の中にある木を、奥から手前へ並べ、影は先にまとめて地面に落とす。
  // season は季節の名前、look は大地の見た目（切り開かれた所の木は描かない）
  function paintTrees(tile, season, look, age) {
    if (tile.level > RELIEF.treeLevel) return null;
    const T = RELIEF.tile * 2 ** tile.level;
    const x0 = tile.i * T;
    const y0 = tile.j * T;
    const rect = { x: x0, y: y0, width: T, height: T };
    // 粗い段では、木の間隔を広げて大きく描く（区画ごとの木の数をそろえる）
    const stride = 2 ** Math.max(0, tile.level - 1);
    // 市街地の街区の中と、木を除く円（城のまわり）には木を生やさない
    const list = treeSource(rect, look, stride).filter(
      (t) => !urban.covered(t.x, t.y, age) && !clearings.some((c) => (t.x - c.x) ** 2 + (t.y - c.y) ** 2 < c.r * c.r),
    );
    const blocks = urban.blocksIn(rect, age);
    if (list.length === 0 && blocks.length === 0) return null;
    const shades = new PIXI.Container();
    const crowns = new PIXI.Container();
    const grow = RELIEF.treeScale * stride ** RELIEF.treeGrow;
    const hAt = (x, y) => relief.heightAt(x / W, y / H);
    // 市街地: 建物の形（木と一緒に奥から手前へ並べる。通りと街区の地面は paintTile が地面に描く）
    const things = [...list];
    if (blocks.length > 0) {
      for (const block of blocks) {
        for (const lot of block.lots) {
          const x = lot.U - lot.V;
          things.push({ x, y: (lot.U + lot.V) / 2, lot, z: block.z });
        }
      }
    }
    const sorted = things.sort((a, b) => a.y - b.y);
    for (const t of sorted) {
      if (t.lot) {
        const stamp = buildingStamp(t.lot, age, season);
        const y = t.y - t.z;
        if (stamp.shade) shades.addChild(stampSprite(stamp.shade, t.x, y, TOWN_SCALE));
        if (stamp.crown) crowns.addChild(stampSprite(stamp.crown, t.x, y, TOWN_SCALE));
        continue;
      }
      const z = hAt(t.x, t.y);
      // 急な斜面には生やさない（見本と同じ）
      const gx = (hAt(t.x + 3, t.y) - hAt(t.x - 3, t.y)) / 6;
      const gy = (hAt(t.x, t.y + 3) - hAt(t.x, t.y - 3)) / 6;
      if (Math.hypot(gx, gy) > RELIEF.treeSlope) continue;
      // 手前の地面（山など）に根もとが隠れる木は描かない（木の層は地面の上にあるため）
      if (hiddenRoot(hAt, t.x, t.y, z)) continue;
      const type = t.kind ?? (t.conifer ? "conifer" : "broad");
      const variant = Math.floor(t.tone * RELIEF.stampVariants);
      const stamp = stampOf(type, season, variant);
      const s = grow * t.size;
      const y = t.y - z;
      if (stamp.shade) shades.addChild(stampSprite(stamp.shade, t.x, y, s));
      if (stamp.crown) crowns.addChild(stampSprite(stamp.crown, t.x, y, s));
    }
    const margin = RELIEF.treeMargin * stride;
    const area = { x0, y0, T, margin, resolution: tile.resolution };
    return { shade: bakeLayer(shades, area), crown: bakeLayer(crowns, area) };
  }

  // 市街地の街区 block の地面: まわりの通り（近代の畑の街区は細い農道）と、都心と工場の舗装・畑の街区の畑
  function paintBlockGround(g, block, age, season, hAt) {
    const half = urban.block / 2;
    const lane = block.kind === "farm" && age === 4;
    const sw = (lane ? URBAN.lane : URBAN.street) / 2;
    const at = (U, V) => {
      const x = U - V;
      const y = (U + V) / 2;
      return [x, y - hAt(x, y)];
    };
    const quad = (u0, v0, u1, v1, color, alpha = 1) => {
      g.poly([...at(u0, v0), ...at(u1, v0), ...at(u1, v1), ...at(u0, v1)]).fill({ color, alpha });
    };
    const { U, V } = block;
    const street = lane ? URBAN.laneColor : URBAN.streetColor[age - 4];
    const snow = season === "winter";
    if (block.pave) {
      quad(U - half, V - half, U + half, V + half, URBAN.paveColor[age - 4], snow ? 0.6 : 1);
    } else if (block.crop >= 0) {
      const crops = CONFIG.world.seasonColors.crops[SEASONS.indexOf(season)];
      const n = 4;
      const inner = half - sw - 2;
      for (let k = 0; k < n; k++) {
        const a = V - inner + (k * 2 * inner) / n;
        quad(U - inner, a + 0.6, U + inner, a + (2 * inner) / n - 0.6, crops[(block.crop + k * 2) % crops.length]);
      }
    }
    // 通り（4つの辺。となりの街区と重なる所は、同じ色で重ねる）
    const c = snow ? mix(street, 0xe8edf2, 0.5) : street;
    quad(U - half - sw, V - half - sw, U + half + sw, V - half + sw, c);
    quad(U - half - sw, V + half - sw, U + half + sw, V + half + sw, c);
    quad(U - half - sw, V - half - sw, U - half + sw, V + half + sw, c);
    quad(U + half - sw, V - half - sw, U + half + sw, V + half + sw, c);
  }

  // 市街地の建物 lot の形の見本（スタンプ）
  function buildingStamp(lot, age, season) {
    const fut = age === 6;
    const [w, d] = lot.size;
    const u0 = -w / 2;
    const v0 = -d / 2;
    const u1 = w / 2;
    const v1 = -v0;
    const sz = `${w.toFixed(1)}x${d.toFixed(1)}`;
    const key = `${lot.shape} ${lot.variant} ${lot.h} ${sz} ${fut ? "f" : "m"} ${season}`;
    const seed = lot.variant * 92821 + lot.h * 7919 + lot.shape.length * 131 + (fut ? 5 : 0);
    return stampFor(key, seed, (g) => {
      switch (lot.shape) {
        case "house":
          (lot.variant % 2 ? Bld.suburbHouse2 : Bld.suburbHouse)(g, u0, v0, u1, v1, 0, season);
          break;
        case "flats":
          Bld.apartmentSlab(g, u0, v0, u1, v1, 0);
          break;
        case "office":
          Bld.modernBld(g, u0, v0, u1, v1, 0, 0.2 + 0.22 * lot.h, fut);
          break;
        case "glass":
          Bld2.glassOffice(g, u0, v0, u1, v1, 0, (14 + 16 * lot.h) * (fut ? 1.3 : 1));
          break;
        case "farmTower":
          Bld.verticalFarm(g, u0 + 1, v0 + 1, u1 - 1, v1 - 1, 0);
          break;
        case "twist":
          Bld.twistTower(g, 0, 0, 0, w * 0.26, 80 + 20 * lot.h);
          break;
        case "dome":
          Bld.dome(g, 0, 0, 0, w * 0.46);
          break;
        case "park":
          Bld.park(g, u0, v0, u1, v1, 0, season);
          break;
        case "solar":
          Bld.solarField(g, u0, v0, u1, v1, 0);
          break;
        case "factory":
          Bld.factory(g, u0, v0, u1, v1, 0);
          Bld.chimney(g, u1 - 3, v0 + 3, 0, 22, true);
          break;
        case "warehouse":
          Bld.warehouse(g, u0, v0, u1, v1, 0);
          break;
        default:
          Bld.rowHouses(g, u0, v0, u1, v1, 0, Math.max(2, Math.round(w / 8)));
      }
    });
  }

  // 根もと (x, y)（高さ z）が、手前の地面に隠れて見えないか。手前へ少しずつ進みながら、
  // そこの地面が画面で根もとより上に見えるかを調べる
  function hiddenRoot(hAt, x, y, z) {
    const step = RELIEF.cell * 1.5;
    for (let d = step; d < RELIEF.peak - z + step; d += step) {
      if (hAt(x, y + d) - d > z + 1.5) return true;
    }
    return false;
  }

  // 木か影を並べた入れ物 holder を、区画 area の絵にする（なければ null）
  function bakeLayer(holder, { x0, y0, T, margin, resolution }) {
    if (holder.children.length === 0) {
      holder.destroy();
      return null;
    }
    const bounds = holder.getLocalBounds();
    const left = Math.max(bounds.x, x0 - margin);
    const right = Math.min(bounds.x + bounds.width, x0 + T + margin);
    const top = Math.max(bounds.y, y0 - RELIEF.peak - URBAN.tall - margin);
    const bottom = Math.min(bounds.y + bounds.height, y0 + T + margin);
    if (right <= left || bottom <= top) {
      holder.destroy({ children: true });
      return null;
    }
    const frameRect = new PIXI.Rectangle(left, top, right - left, bottom - top);
    const texture = app.renderer.generateTexture({
      target: holder,
      frame: frameRect,
      resolution,
      // 木と建物の層は、絵（スタンプ）を並べただけなので、図形のふちをなめらかにする手間（重い）はいらない
      antialias: false,
    });
    holder.destroy({ children: true });
    const sprite = new PIXI.Sprite(texture);
    sprite.position.set(left, top);
    sprite.width = frameRect.width;
    sprite.height = frameRect.height;
    return sprite;
  }

  // 毎フレーム: 画面に見えている範囲 rect（世界の座標）・カメラの倍率 scale・見せてよい範囲 extent に
  // 合わせて区画を選び、まだ描いていないもの・古いものを、時間の目安の分だけ描く。
  // progress は季節のめぐりの進み具合（0〜1）、rate は今の倍率、look は大地の見た目
  function update({ rect, scale, extent, progress, rate, look, age = 0 }) {
    frame++;
    // 季節の段階（段階が速く進みすぎるときは、段階を減らす）
    const yearMs = (365 * 86400000) / Math.max(1, rate);
    const steps = Math.max(4, Math.min(RELIEF.seasonSteps, Math.floor(yearMs / RELIEF.seasonMinMs)));
    const step = Math.min(steps - 1, Math.floor(progress * steps));
    const version = `${steps} ${step} ${look} ${age} ${urban.version}`;
    const P = paletteAt((step + 0.5) / steps);
    const season = SEASONS[Math.min(3, Math.floor(((step + 0.5) / steps) * 4))];
    // 細かさの段と、絵の細かさ
    const need = RELIEF.cellPx / (RELIEF.cell * scale);
    const level = Math.max(0, Math.min(RELIEF.levels - 1, Math.ceil(Math.log2(Math.max(1, need)))));
    const resolution = Math.min(RELIEF.maxResolution, 2 ** Math.ceil(Math.log2(Math.max(1e-3, scale))));
    const T = RELIEF.tile * 2 ** level;
    // 見えている区画（高い所は上に描くので、下へ広げる）
    const reach = RELIEF.peak + 60;
    const x0 = Math.max(rect.x, extent.x - T);
    const x1 = Math.min(rect.x + rect.width, extent.x + extent.width + T);
    const y0 = Math.max(rect.y, extent.y - T);
    const y1 = Math.min(rect.y + rect.height + reach, extent.y + extent.height + T);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const wanted = new Set();
    const jobs = [];
    const fallback = new Set();
    for (let j = Math.floor(y0 / T); j * T < y1; j++) {
      for (let i = Math.floor(x0 / T); i * T < x1; i++) {
        const key = `${level},${i},${j}`;
        wanted.add(key);
        let tile = tiles.get(key);
        if (!tile || tile.resolution !== resolution) {
          if (tile) dropTile(key, tile);
          tile = { key, level, i, j, resolution, version: null, sprite: null, geo: null, used: frame };
          tiles.set(key, tile);
        }
        tile.used = frame;
        const d = Math.hypot((i + 0.5) * T - cx, (j + 0.5) * T - cy);
        if (tile.version !== version) jobs.push({ tile, d: d + (tile.sprite ? 1e9 : 0) });
        if (!tile.sprite) {
          // 粗い段の絵を代わりに見せる（なければ、2段上の絵を先に描く）
          let found = false;
          for (let up = level + 1; up < RELIEF.levels && !found; up++) {
            const f = 2 ** (up - level);
            const k = `${up},${Math.floor(i / f)},${Math.floor(j / f)}`;
            const t = tiles.get(k);
            if (t?.sprite) {
              fallback.add(k);
              t.used = frame;
              found = true;
              // 代わりに見せる区画が古い季節のままなら、描いていない区画のあとに描き直す
              if (t.version !== version) jobs.push({ tile: t, d: d + 5e8 });
            }
          }
          if (!found && level + 2 < RELIEF.levels) {
            const up = level + 2;
            const k = `${up},${Math.floor(i / 4)},${Math.floor(j / 4)}`;
            let t = tiles.get(k);
            if (!t) {
              t = { key: k, level: up, i: Math.floor(i / 4), j: Math.floor(j / 4), resolution: resolution / 4, version: null, sprite: null, geo: null, used: frame };
              tiles.set(k, t);
            }
            t.used = frame;
            fallback.add(k);
            if (!t.sprite) jobs.push({ tile: t, d: -1e9 + d });
          }
        }
      }
    }
    // 描く（画面のまんなかに近いものから。何も見せていないときは、多めに描く）
    jobs.sort((a, b) => a.d - b.d);
    const shownAny = [...wanted].some((k) => tiles.get(k)?.sprite) || [...fallback].some((k) => tiles.get(k)?.sprite);
    const budget = shownAny ? RELIEF.budgetMs : 250;
    // 絵を作る重さ（GPU の分）は時間に表れないので、1フレームに描く区画の数にも上限を置く
    const most = shownAny ? RELIEF.tilesPerFrame : Infinity;
    const start = performance.now();
    const done = new Set();
    for (const job of jobs) {
      if (done.has(job.tile.key)) continue;
      if (done.size > 0 && performance.now() - start > budget) break;
      if (done.size >= most) break;
      done.add(job.tile.key);
      const tile = job.tile;
      const sprite = paintTile(tile, P, look, age, season);
      if (tile.sprite) tile.sprite.destroy({ texture: true, textureSource: true });
      tile.sprite = sprite ?? new PIXI.Sprite(PIXI.Texture.EMPTY);
      // 木は、季節（4つ）か大地の見た目か市街地（時代と都市の数）が変わったときだけ描き直す
      const treeKey = `${season} ${look} ${age} ${urban.version} ${clearKey}`;
      if (tile.treeKey !== treeKey) {
        dropTrees(tile);
        tile.trees = paintTrees(tile, season, look, age);
        tile.treeKey = treeKey;
      }
      tile.version = version;
    }
    // 見せるものを入れ物に入れる（奥の区画から手前へ）
    for (const [key, tile] of tiles) {
      if (!tile.sprite) continue;
      const shownMain = wanted.has(key);
      const shownUnder = !shownMain && fallback.has(key);
      const parent = shownMain ? main : shownUnder ? under : null;
      if (parent) {
        if (tile.sprite.parent !== parent) parent.addChild(tile.sprite);
        tile.sprite.zIndex = tile.j;
        tile.sprite.visible = true;
        // 木は、その段の区画として見せるときだけ（代わりに見せる粗い区画の木は重ねない）
        showTrees(tile, shownMain);
      } else if (tile.sprite.parent) {
        tile.sprite.parent.removeChild(tile.sprite);
        showTrees(tile, false);
        tile.geo = null; // 見えなくなった区画の地形は捨てる（描き直すときに計算し直す）
      }
    }
    // 多くなったら、長く見ていない区画から消す
    if (tiles.size > RELIEF.keep) {
      const old = [...tiles.entries()]
        .filter(([key]) => !wanted.has(key) && !fallback.has(key))
        .sort((a, b) => a[1].used - b[1].used);
      for (const [key, tile] of old.slice(0, tiles.size - RELIEF.keep)) dropTile(key, tile);
    }
  }

  return { view, trees, update, setClearings };
}
