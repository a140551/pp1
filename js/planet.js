// 惑星の地形: 乱数の種から、高さ（山）と湿り気（森）を計算し、木・山・大地のまだらの場所を決める
// （描かずに、場所だけを計算する）。場所は地図の座標 u・v（はじまりの土地の左上 0・右下 1）。
// 地形は種から毎回計算する（保存しない）ので、同じ世界なら開くたびに同じ地形になる
import { CONFIG } from "./config.js";
import { SITES, isOpenLand, nearestSite, riverGap } from "./map.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const TERRAIN = WORLD.terrain;
const ASPECT = REGION.width / REGION.height; // 左右の 1 が、上下の何倍の長さか
const LAST_LOOK = Math.max(...CONFIG.eras.map((era) => era.look)); // いちばん進んだ大地の見た目

// 種 seed と格子の点 (i, j) と番号 k から決まる 0〜1 の数
function lattice(seed, i, j, k = 0) {
  let h = (seed ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263)) >>> 0;
  h = Math.imul(h ^ Math.imul(k + 1, 2246822519), 2654435761);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 0〜1 をなめらかにつなぐ（端で傾きが 0 になる）。範囲の外は 0 か 1
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// なめらかな起伏（0〜1）: 格子の点に乱数を置き、そのあいだをなめらかにつなぐ
function valueNoise(seed, x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = smooth(x - i);
  const fy = smooth(y - j);
  const a = lattice(seed, i, j);
  const b = lattice(seed, i + 1, j);
  const c = lattice(seed, i, j + 1);
  const d = lattice(seed, i + 1, j + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// 大きな起伏に、細かい起伏を少しずつ重ねる（octaves は重ねる数。0〜1）
function layered(seed, x, y, octaves) {
  let sum = 0;
  let total = 0;
  let amp = 1;
  let freq = 1;
  for (let k = 0; k < octaves; k++) {
    sum += amp * valueNoise(seed + k * 1013, x * freq, y * freq);
    total += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / total;
}

// 描く範囲に格子の点を並べて f(u, v) を調べ、小さい順に並べたもの（境目を割合で決めるのに使う）
function sampled(f) {
  const { extent } = REGION;
  const values = [];
  for (let j = 0; j <= 40; j++) {
    for (let i = 0; i <= 40; i++) {
      const u = extent.u[0] + ((extent.u[1] - extent.u[0]) * i) / 40;
      const v = extent.v[0] + ((extent.v[1] - extent.v[0]) * j) / 40;
      values.push(f(u, v));
    }
  }
  return values.sort((a, b) => a - b);
}

// 小さい順に並べた values のうち、大きいほうから share の割合の所の値
function topShare(values, share) {
  const k = Math.floor((values.length - 1) * (1 - share));
  return values[Math.min(values.length - 1, Math.max(0, k))];
}

// 乱数の種 seed の惑星の地形: { seed, elevation(u, v), moisture(u, v), levels }。
// 高さは、はじまりの土地のまんなか・川の谷・都市のまわりを低くして、人が住める平らな土地にする。
// levels は境目の高さと湿り気 { mountain（これより高い所は山）, highland（針葉樹の森）,
// snowline（一年中雪が残る山）, forest（湿り気がこれより多い所は広葉樹の森） }
export function makeTerrain(seed) {
  const high = seed >>> 0;
  const wet = (seed ^ 0x5bd1e995) >>> 0;
  const f = TERRAIN.scale;

  function elevation(u, v) {
    let e = layered(high, u * ASPECT * f, v * f, 5);
    const center = Math.hypot((u - 0.5) * ASPECT, v - 0.5);
    e -= TERRAIN.basin * smooth(1 - center / TERRAIN.basinRadius);
    const bank = Math.max(0, riverGap(u, v)) * ASPECT;
    e -= TERRAIN.valley * smooth(1 - bank / TERRAIN.valleyWidth);
    const town = nearestSite(SITES, u, v).distance;
    e -= TERRAIN.town * smooth(1 - town / 3);
    return e;
  }

  function moisture(u, v) {
    return layered(wet, u * ASPECT * f * 1.4, v * f * 1.4, 4);
  }

  const heights = sampled(elevation);
  const levels = {
    mountain: topShare(heights, TERRAIN.mountains),
    highland: topShare(heights, TERRAIN.mountains + TERRAIN.highland),
    snowline: topShare(heights, TERRAIN.snow),
    forest: topShare(sampled(moisture), TERRAIN.forest),
  };
  return { seed: high, elevation, moisture, levels };
}

// 描く範囲を、世界の座標で step ごとの格子に分け、それぞれの升の中で少しずらした点を
// visit({ i, j, x, y, u, v, h }) に渡す（h(k) は升ごとに決まる 0〜1 の数）
function eachCell(seed, step, visit) {
  const { width, height, extent } = REGION;
  const x0 = extent.u[0] * width;
  const y0 = extent.v[0] * height;
  const columns = Math.ceil(((extent.u[1] - extent.u[0]) * width) / step);
  const rows = Math.ceil(((extent.v[1] - extent.v[0]) * height) / step);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const h = (k) => lattice(seed, i, j, k);
      const x = x0 + (i + 0.1 + 0.8 * h(1)) * step;
      const y = y0 + (j + 0.1 + 0.8 * h(2)) * step;
      visit({ i, j, x, y, u: x / width, v: y / height, h });
    }
  }
}

// 地形 terrain の、描く範囲の自然: { peaks（山）, trees（木）, patches（大地のまだら） }。
// 山と木は上（奥）から順に並べる（手前のものをあとから描くため）。x・y は世界の座標
// ・山 { x, y, w（すその幅の半分）, h（高さ）, snow（一年中雪が残るか）, lean（頂の左右のずれ） }
// ・木 { x, y, size（木の大きさの基準に掛ける数）, conifer（針葉樹か）, tone（明るさ 0〜1）,
//        cleared（人が住む所が広がって切り開かれる大地の見た目。切り開かれなければ Infinity） }
// ・まだら { x, y, r, tone（−1 暗い〜+1 明るい）, dry（乾いた草の濃さ 0〜1）,
//           rock（山のふもとの岩肌の濃さ 0〜1） }
export function natureOf(terrain) {
  const { seed, elevation, moisture, levels } = terrain;
  const peaks = [];
  const trees = [];
  const patches = [];

  eachCell(seed + 1, TERRAIN.peakStep, ({ x, y, u, v, h }) => {
    const e = elevation(u, v);
    if (e < levels.mountain) return;
    const t = Math.min(1, (e - levels.mountain) / 0.15); // 山の高さの度合い
    const w = TERRAIN.peakStep * (0.55 + 0.35 * t + 0.25 * h(3));
    peaks.push({
      x,
      y,
      w,
      h: w * (0.9 + 0.9 * t + 0.3 * h(4)),
      snow: e > levels.snowline,
      lean: (h(5) - 0.5) * 0.5,
    });
  });

  eachCell(seed + 2, TERRAIN.treeStep, ({ x, y, u, v, h }) => {
    const e = elevation(u, v);
    if (e > levels.mountain - 0.015 || riverGap(u, v) < 0.02) return;
    const conifer = e > levels.highland;
    const thick = conifer
      ? 0.85
      : smooth((moisture(u, v) - levels.forest) / 0.07) * 0.95;
    if (h(3) > thick) return;
    // 人が住む所が広がって切り開かれる、大地の見た目（切り開かれなければ Infinity）
    let cleared = Infinity;
    for (let look = 0; look <= LAST_LOOK; look++) {
      if (!isOpenLand(u, v, look)) {
        cleared = look;
        break;
      }
    }
    trees.push({
      x,
      y,
      size: 0.8 + 0.45 * h(4),
      conifer,
      tone: h(5),
      cleared,
    });
  });

  // 岩肌は、針葉樹の森の高さのまんなかから山のすそまで、だんだん濃くする
  const foot = (levels.highland + levels.mountain) / 2;
  eachCell(seed + 3, TERRAIN.groundStep, ({ x, y, u, v, h }) => {
    const e = elevation(u, v);
    const m = moisture(u, v);
    patches.push({
      x,
      y,
      r: TERRAIN.groundStep * (0.7 + 0.5 * h(3)),
      tone: Math.max(-1, Math.min(1, (levels.forest - m) * 5 + h(4) - 0.5)),
      dry: smooth((levels.forest - m) / 0.12 - 0.2) * (0.5 + 0.5 * h(5)),
      rock: smooth((e - foot) / (levels.mountain - foot)),
    });
  });

  peaks.sort((a, b) => a.y - b.y);
  trees.sort((a, b) => a.y - b.y);
  return { peaks, trees, patches };
}
