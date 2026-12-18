// アイソメの地形（描かずに、高さと水面だけを計算する）: 地形（planet.js）と川（map.js）から、
// 世界の座標 x・y の所の、地面の高さ・山の高さ・海岸からの距離・川岸からの距離・川の水面の高さを求める。
// アイソメの見本と同じ作り方で、海岸から離れるほど少し高くなる地面・ゆるい起伏・丘・
// 峰と尾根と谷のある山・川の谷をのせる（陸と海・高さ・湿り気・川の道すじは planet.js と map.js のまま）。
// アイソメのマスは、世界の座標を 45° 回した格子（U ＝ y ＋ x/2、V ＝ y − x/2）。高さ z の所は、
// 画面では z だけ上に描く（世界の座標の y から z を引く）。
// 木・建物・人を置く高さ（heightAt）は、格子で調べておき、あいだをなめらかにつなぐ。
// 画面の点から地面の場所を求める（groundAt）ときは、高さを考えて、手前から奥へたどる。
// 細かな起伏は、世界の乱数の種と場所だけで決まる（見る場所や順番で変わらない）
import { CONFIG } from "./config.js";
import {
  LINKS,
  RIVERS,
  ROADS,
  allSites,
  isOpenLand,
  nearLink,
  nearestCity,
  riverAt,
  riverGap,
} from "./map.js";
import { inRange } from "./planet.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const CONTINENT = WORLD.continent;
const RELIEF = WORLD.relief;
const W = REGION.width;
const H = REGION.height;

export function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
export function smooth(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

// 格子の点 (i, j) に決まる 0〜1 の数
function hash(i, j) {
  const t = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return t - Math.floor(t);
}

// なめらかな起伏（0〜1）
export function valueNoise(a, b) {
  const i = Math.floor(a);
  const j = Math.floor(b);
  const f = a - i;
  const g = b - j;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  return (
    hash(i, j) * (1 - u) * (1 - v) +
    hash(i + 1, j) * u * (1 - v) +
    hash(i, j + 1) * (1 - u) * v +
    hash(i + 1, j + 1) * u * v
  );
}

// 大きな起伏に細かい起伏を octaves 回重ねる（0〜1）
export function fbm(a, b, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let k = 0; k < octaves; k++) {
    sum += amp * valueNoise(a, b);
    total += amp;
    a = a * 2.03 + 17.1;
    b = b * 2.03 + 9.7;
    amp *= 0.5;
  }
  return sum / total;
}

// ----- 投影 -----

// 世界の座標 x・y の、アイソメのマスの座標 { U, V }
export function isoOf(x, y) {
  return { U: y + x / 2, V: y - x / 2 };
}

// 河口らしさ（川のまんなかで 1、岸の外と沖で 0 へなめらかに）。
// re は川岸からの距離（川の中は負）、rw は川幅の半分、sd は海岸からの距離（海は負）
export function mouthWeight(re, rw, sd) {
  const w = Math.max(2, rw);
  const across = 1 - smooth((re + w) / (w * 2.4));
  const out = 1 - smooth(-sd / (46 * Math.max(1, w / 15)));
  return across * out;
}

// ----- 地形 -----

// 乱数の種の地形 terrain（planet.js の makeTerrain。川と都市は map.js の seedMap で足しておく）から、
// アイソメの地形を作る。戻り値は {
//   land(x, y)（陸の度合い）, coastFrom(k, kx, ky)（陸の度合いとその傾きから海岸までの距離）,
//   coastDistance(x, y), base(x, y, sd, cell)（川を削る前の地面 { h, m, e }）,
//   river(x, y)（いちばん近い川 { re, rb, rw, t }）, carve(h, r)（川の谷を削った高さ）,
//   vertex(x, y, cell, sd)（点の地形 { z, m, sd, re, rb, rw, e }）,
//   cover(x, y, e, look)（森と乾いた草 { forest, dry }）, ice(x, y)（氷の深さ）,
//   mouths（河口 [{ x, y, w }]）, rivers（川の水面と幅の表）, offset（模様をずらす量）,
//   heightAt(u, v)（木・建物・人を置く高さ）, groundAt(px, py)（持ち上げた位置から地面の場所） }
export function makeRelief(terrain) {
  const { levels, elevation, moisture } = terrain;
  const seed = terrain.seed >>> 0;
  // 世界ごとに模様をずらす量
  const ox = (seed % 9973) * 0.731 + 11.3;
  const oy = ((seed >>> 7) % 9967) * 0.593 + 5.9;
  const noise = (a, b, octaves) => fbm(a + ox, b + oy, octaves);

  // 描く範囲の高さのまんなか（ここから上を丘にする）
  const samples = [];
  const { extent } = REGION;
  for (let j = 0; j <= 30; j++) {
    for (let i = 0; i <= 30; i++) {
      const u = extent.u[0] + ((extent.u[1] - extent.u[0]) * i) / 30;
      const v = extent.v[0] + ((extent.v[1] - extent.v[0]) * j) / 30;
      samples.push(elevation(u, v));
    }
  }
  samples.sort((a, b) => a - b);
  const middle = samples[Math.floor(samples.length / 2)];

  const land = (x, y) => terrain.land(x / W, y / H);

  // 陸の度合い k と、その傾き（世界の座標 1 あたり）kx・ky から、海岸までの距離（陸は正、海は負）
  function coastFrom(k, kx, ky) {
    const g = Math.hypot(kx, ky);
    if (g < 1e-7) return k > 0 ? 3000 : -3000;
    return Math.max(-3000, Math.min(3000, k / g));
  }

  function coastDistance(x, y) {
    const s = RELIEF.coastStep;
    const kx = (land(x + s, y) - land(x - s, y)) / (2 * s);
    const ky = (land(x, y + s) - land(x, y - s)) / (2 * s);
    return coastFrom(land(x, y), kx, ky);
  }

  // 一年中雪が残る高さ: はじまりの土地のまわりと、離れた大陸の山で、境目をなめらかに変える
  function snowLevel(u, v) {
    const away = smooth((Math.hypot(u - 0.5, v - 0.5) - 1.2) / 0.8);
    return levels.snowline + (levels.farSnow - levels.snowline) * away;
  }

  // 川を削る前の地面: { h（高さ）, m（山の高さ）, e（高さ。planet.js） }。
  // sd は海岸からの距離、cell はマスの大きさ（マスより細かい起伏は省く）
  function rawBase(x, y, sd, cell = RELIEF.cell) {
    const U = y + x / 2;
    const V = y - x / 2;
    const u = x / W;
    const v = y / H;
    const e = elevation(u, v);
    if (sd < 0) return { h: Math.max(sd * 0.1, -9), m: 0, e };
    let h =
      RELIEF.coastRise * (1 - Math.exp(-sd / RELIEF.coastScale)) +
      (noise(U * 0.02, V * 0.02, 3) - 0.5) *
        RELIEF.bumps *
        Math.min(1, sd / 30);
    // 丘
    const hill = (e - middle) / (levels.mountain - middle);
    if (hill > 0) {
      h +=
        RELIEF.hills *
        smooth(hill) *
        (0.55 + 0.9 * noise(U * 0.014 + 2, V * 0.014, 2));
    }
    // 山: 高さ（planet.js）で山の広がり env を決め、尾根の起伏で峰・尾根・谷を作る
    const snow = snowLevel(u, v);
    const t = (e - levels.highland) / (snow - levels.highland);
    const env = t > 0 ? Math.min(RELIEF.peak, RELIEF.mountain * t ** 1.3) : 0;
    let m = 0;
    if (env > 0.3) {
      let sum = 0;
      let weight = 1;
      let f = 0.011;
      let amp = 0.5;
      let total = 0;
      for (let o = 0; o < 5; o++) {
        if (f * cell > 0.6) break; // マスより細かい起伏は省く
        let r = 1 - Math.abs(2 * valueNoise(U * f + o * 7.1 + ox, V * f + o * 3.3 + oy) - 1);
        r *= r;
        sum += r * amp * weight;
        total += amp;
        weight = clamp01(r * 1.7);
        f *= 2.07;
        amp *= 0.5;
      }
      const ridge = total > 0 ? sum / total : 0.5;
      const k = clamp01(env / 140);
      m = env * (0.22 + 0.95 * ridge * (0.55 + 0.45 * k)) + env * 0.18 * smooth(k);
      const g2 = 1 - Math.abs(2 * noise(U * 0.034 + 13, V * 0.034 + 2, 3) - 1);
      m += env * 0.22 * (g2 * g2 - 0.45) * smooth(k * 3);
      if (cell < 9) m += (noise(U * 0.09, V * 0.09, 3) - 0.5) * Math.min(18, env * 0.2);
      m += env * 0.08 * (noise(U * 0.03, V * 0.03, 2) - 0.5);
    }
    // 海岸の近くでは山を低くし、高い山ほど広い幅で海へ下ろす（海から切り立った壁にしない）
    m = Math.max(0, m);
    m *= smooth(sd / Math.max(14, m * 0.8));
    return { h: h + m, m, e };
  }

  // ----- 町の地面: 都市のまわりを平らにならす（建物が斜面や山の上に立たないように） -----
  // 高さは都市のまんなかの、山を除いた地面の高さ。まわりへなめらかになじませる
  const [flatIn, flatFade] = WORLD.town.flat;
  const pads = allSites().map((site) => {
    const x = site.u * W;
    const y = site.v * H;
    const rx = site.rx * W;
    const ry = site.ry * H;
    const reach = flatIn + flatFade;
    return {
      x,
      y,
      rx,
      ry,
      box: [x - rx * reach, y - ry * reach, x + rx * reach, y + ry * reach],
      level: null,
    };
  });
  function levelOf(pad) {
    if (pad.level === null) {
      const sd = coastDistance(pad.x, pad.y);
      const b = rawBase(pad.x, pad.y, sd);
      pad.level = Math.max(0, b.h - b.m);
    }
    return pad.level;
  }

  // ----- 峠: 都市のあいだの道の下では山を低くする（道が山の頂を越えないように） -----
  const [passIn, passFade, passDepth] = RELIEF.pass;
  const passes = [...ROADS, ...LINKS].map(({ a, b }) => {
    const ax = a[0] * W;
    const ay = a[1] * H;
    const bx = b[0] * W;
    const by = b[1] * H;
    const r = passIn + passFade;
    return {
      ax,
      ay,
      bx,
      by,
      box: [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r],
    };
  });
  function passWeight(x, y) {
    let w = 0;
    for (const p of passes) {
      const [x0, y0, x1, y1] = p.box;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const dx = p.bx - p.ax;
      const dy = p.by - p.ay;
      const t = clamp01(((x - p.ax) * dx + (y - p.ay) * dy) / (dx * dx + dy * dy || 1));
      const d = Math.hypot(x - p.ax - dx * t, y - p.ay - dy * t);
      w = Math.max(w, 1 - smooth((d - passIn) / passFade));
    }
    return w;
  }

  function base(x, y, sd, cell = RELIEF.cell) {
    const b = rawBase(x, y, sd, cell);
    if (sd < 0) return b;
    if (b.m > 0) {
      const cut = b.m * passDepth * passWeight(x, y);
      b.h -= cut;
      b.m -= cut;
    }
    for (const pad of pads) {
      const [x0, y0, x1, y1] = pad.box;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const d = Math.hypot((x - pad.x) / pad.rx, (y - pad.y) / pad.ry);
      // 海岸のすぐそばは、もとの高さのまま海へ下ろす
      const w = (1 - smooth((d - flatIn) / flatFade)) * smooth(sd / 24);
      if (w <= 0) continue;
      b.h += (levelOf(pad) - b.h) * w;
      b.m *= 1 - w;
    }
    return b;
  }

  // ----- 川: 水面の高さと幅の表（川ごとに、上から下へ riverStep ごと） -----
  const mouths = [];
  const rivers = [];
  for (const river of RIVERS) {
    const top = Math.max(river.source, CONTINENT.extent.v[0]);
    const bottom = Math.min(river.mouth, CONTINENT.extent.v[1]);
    if (!(bottom > top)) continue;
    const step = RELIEF.riverStep / H;
    const n = Math.max(2, Math.ceil((bottom - top) / step) + 1);
    const cx = new Float32Array(n);
    const half = new Float32Array(n);
    const level = new Float32Array(n);
    const coast = new Float32Array(n);
    let lowest = Infinity;
    let mouth = null;
    let wasLand = false;
    for (let i = 0; i < n; i++) {
      const v = Math.min(bottom, top + i * step);
      const at = riverAt(v, river);
      const x = at.u * W;
      const y = v * H;
      const sd = coastDistance(x, y);
      const t = i / (n - 1);
      lowest = Math.min(lowest, base(x, y, sd).h);
      const [d0, d1] = RELIEF.riverDrop;
      cx[i] = x;
      coast[i] = sd;
      // 河口: 海に近づくほど水面を海の高さへ下げ、川幅を少し広げる
      level[i] = Math.max(0, lowest - (d0 + d1 * t)) * smooth(sd / 70);
      half[i] = at.half * W * (1 + RELIEF.mouthFlare * (1 - smooth(sd / 40)));
      if (sd <= 0 && wasLand && !mouth) mouth = { x, y, w: half[i] };
      wasLand = sd > 0;
    }
    if (mouth) mouths.push(mouth);
    rivers.push({ top, step, n, cx, half, level, coast });
  }

  // いちばん近い川: { re（川岸からの距離。川の中は負）, rb（水面の高さ）, rw（川幅の半分）,
  // t（源 0〜海に注ぐ所 1） }。川の端は丸くする
  function river(x, y) {
    let best = { re: 1e6, rb: 0, rw: 0, t: 0 }; // 川から遠い所は大きな値（無限大にすると、あいだの値が求められない）
    const v = y / H;
    for (const r of rivers) {
      const fi = (v - r.top) / r.step;
      if (fi < -60 || fi > r.n + 59) continue;
      const fc = Math.max(0, Math.min(r.n - 1, fi));
      const i = Math.min(r.n - 2, Math.floor(fc));
      const f = fc - i;
      const cx = r.cx[i] + (r.cx[i + 1] - r.cx[i]) * f;
      const half = r.half[i] + (r.half[i + 1] - r.half[i]) * f;
      if (Math.abs(x - cx) - half > 600) continue;
      const a = Math.max(0, i - 1);
      const b = Math.min(r.n - 1, i + 2);
      const slope = (r.cx[b] - r.cx[a]) / ((b - a) * RELIEF.riverStep);
      const across = Math.abs(x - cx) / Math.sqrt(1 + slope * slope);
      const along = Math.abs(fi - fc) * RELIEF.riverStep; // 川の端から先
      const re = Math.hypot(across, along) - half;
      if (re < best.re) {
        best = {
          re,
          rb: r.level[i] + (r.level[i + 1] - r.level[i]) * f,
          rw: half,
          t: fc / (r.n - 1),
        };
      }
    }
    return best;
  }

  // 川の谷を削った高さ（h は削る前の高さ、r は river の戻り値）
  function carve(h, r) {
    const { re, rb, rw } = r;
    if (re > 150 + rw * 3) return h;
    if (re < 0) {
      const depth = smooth((-re - 1.2) / Math.max(6, rw * 0.4));
      return Math.min(h, rb - 0.15 - RELIEF.riverBed * depth);
    }
    const rise = Math.max(0, h - rb);
    const width = (7 + 0.5 * rise + (rise < 10 ? 10 : 0)) * Math.max(1, rw / 12);
    const k = smooth(re / width);
    return Math.min(h, rb + 0.35 + (h - rb - 0.35) * k);
  }

  // 点の地形: { z（地面の高さ）, m（山の高さ）, sd（海岸からの距離）, re・rb・rw（川）, e（planet.js の高さ） }
  function vertex(x, y, cell = RELIEF.cell, sd = coastDistance(x, y)) {
    const b = base(x, y, sd, cell);
    const r = river(x, y);
    return { z: carve(b.h, r), m: b.m, sd, re: r.re, rb: r.rb, rw: r.rw, e: b.e };
  }

  // 森（0〜1。木が生える所）と乾いた草（0〜1）。e は高さ（planet.js）、look は大地の見た目
  // （はじまりの土地の、人が住む所が広がって切り開かれた所には、森を描かない）
  function cover(x, y, e, look) {
    const u = x / W;
    const v = y / H;
    const wet = moisture(u, v);
    let forest = 0;
    if (e > levels.mountain - 0.015) forest = 0;
    else if (e > levels.highland) forest = 0.85;
    else forest = smooth((wet - levels.forest) / 0.07) * 0.95;
    if (forest > 0) {
      if (inRange(REGION.extent, u, v)) {
        if (!isOpenLand(u, v, look)) forest = 0;
      } else if (riverGap(u, v) < 0.02 || nearLink(u, v)) {
        forest = 0;
      } else {
        const city = nearestCity(u, v);
        if (city && city.distance < WORLD.cities.clearing) forest = 0;
      }
    }
    const dry = smooth((levels.forest - wet) / 0.12 - 0.2);
    return { forest, dry };
  }

  const ice = (x, y) => terrain.ice(x / W, y / H);

  // ----- 木・建物・人を置く高さ（見えている面: 川と海では水面） -----
  const STEP = RELIEF.cache;
  const SIDE = 16; // 1つの格子の升の数
  const chunks = new Map();

  function surfaceAt(x, y) {
    const p = vertex(x, y, STEP);
    if (p.re < 0.4) return Math.max(p.z, p.rb + 0.02);
    return Math.max(p.z, 0);
  }

  function chunkOf(ci, cj) {
    const key = ci * 100003 + cj;
    let values = chunks.get(key);
    if (values) return values;
    if (chunks.size > 6000) chunks.clear();
    values = new Float32Array((SIDE + 1) * (SIDE + 1));
    const x0 = ci * SIDE * STEP;
    const y0 = cj * SIDE * STEP;
    for (let j = 0; j <= SIDE; j++) {
      for (let i = 0; i <= SIDE; i++) {
        values[j * (SIDE + 1) + i] = surfaceAt(x0 + i * STEP, y0 + j * STEP);
      }
    }
    chunks.set(key, values);
    return values;
  }

  // 世界の座標 x・y の、見えている面の高さ
  function heightXY(x, y) {
    const gx = x / STEP;
    const gy = y / STEP;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const ci = Math.floor(i / SIDE);
    const cj = Math.floor(j / SIDE);
    const values = chunkOf(ci, cj);
    const li = i - ci * SIDE;
    const lj = j - cj * SIDE;
    const f = gx - i;
    const g = gy - j;
    const at = (a, b) => values[b * (SIDE + 1) + a];
    return (
      at(li, lj) * (1 - f) * (1 - g) +
      at(li + 1, lj) * f * (1 - g) +
      at(li, lj + 1) * (1 - f) * g +
      at(li + 1, lj + 1) * f * g
    );
  }

  // 地図の座標 u・v の、見えている面の高さ（木・建物・人を置く高さ）
  function heightAt(u, v) {
    return heightXY(u * W, v * H);
  }

  // 持ち上げたあとの世界の座標 (px, py)（画面の点を世界の座標に直したもの）に見えている地面の場所
  // { x, y }。手前（y の大きいほう）から奥へたどり、はじめて地面に当たった所を返す
  const TALLEST = RELIEF.peak + RELIEF.hills + RELIEF.coastRise + 30;
  function groundAt(px, py) {
    const gap = (y) => y - heightXY(px, y) - py;
    let front = py + TALLEST;
    for (let y = front - 4; y >= py - 12; y -= 4) {
      if (gap(y) <= 0) {
        let a = y;
        let b = front;
        for (let k = 0; k < 10; k++) {
          const mid = (a + b) / 2;
          if (gap(mid) <= 0) a = mid;
          else b = mid;
        }
        return { x: px, y: (a + b) / 2 };
      }
      front = y;
    }
    return { x: px, y: py };
  }

  return {
    land,
    coastFrom,
    coastDistance,
    base,
    river,
    carve,
    vertex,
    cover,
    ice,
    mouths,
    rivers,
    offset: [ox, oy],
    heightAt,
    groundAt,
  };
}
