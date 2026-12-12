// 惑星の地形: 乱数の種から、陸と海・高さ（山）・湿り気（森）を計算し、木・山・大地のまだらの場所を
// 決める（描かずに、場所だけを計算する）。場所は地図の座標 u・v（はじまりの土地の左上 0・右下 1）。
// 地形は種から毎回計算する（保存しない）ので、同じ世界なら開くたびに同じ地形になる。
// はじまりの土地の描く範囲（config の region.extent）の木と山は、一度にすべて求める（natureOf）。
// 大陸は、遠くから見るときの山と森と大地のまだら（overviewOf）と、近づいたときに区画ごとに求める
// 木（chunkTrees）に分ける
import { CONFIG } from "./config.js";
import {
  CITIES,
  SITES,
  isOpenLand,
  nearLink,
  nearestSite,
  riverGap,
} from "./map.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const TERRAIN = WORLD.terrain;
const CONTINENT = WORLD.continent;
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

// 場所 [u, v] が、範囲 area（{ u: [左, 右], v: [上, 下] }）の内側 margin より中にあるか
export function inRange(area, u, v, margin = 0) {
  return (
    u >= area.u[0] + margin &&
    u <= area.u[1] - margin &&
    v >= area.v[0] + margin &&
    v <= area.v[1] - margin
  );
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

// 乱数の種 seed の惑星の地形: { seed, land(u, v), elevation(u, v), moisture(u, v), levels }。
// land は陸の度合い（0 より大きい所が陸）。はじまりの土地のまわりは必ず陸で、大陸のまわりは海。
// 高さは、はじまりの土地のまんなか・川の谷・都市のまわりを低くして、人が住める平らな土地にする。
// はじまりの土地から離れた所には山脈を足し、海岸の近くは低くする。
// levels は境目の高さと湿り気 { mountain（これより高い所は山）, highland（針葉樹の森）,
// snowline（一年中雪が残る山）, forest（湿り気がこれより多い所は広葉樹の森） }。
// 境目は、はじまりの土地の描く範囲の中の割合で決める
export function makeTerrain(seed) {
  const high = seed >>> 0;
  const wet = (seed ^ 0x5bd1e995) >>> 0;
  const coastSeed = (seed ^ 0x27d4eb2f) >>> 0;
  const rangeSeed = (seed ^ 0x165667b1) >>> 0;
  const f = TERRAIN.scale;
  let shift = 0; // 大陸の山の割合をそろえるために、はじまりの土地から離れた所の高さに足す量

  // はじまりの土地のまんなかからの離れ具合（config の continent.home の広がりを 1 とする）
  function fromHome(u, v) {
    const [hu, hv] = CONTINENT.home;
    return Math.hypot((u - 0.5) / hu, (v - 0.5) / hv);
  }

  function land(u, v) {
    const [cu, cv] = CONTINENT.center;
    const [ru, rv] = CONTINENT.radius;
    const s = CONTINENT.coastScale;
    const d = Math.hypot((u - cu) / ru, (v - cv) / rv);
    const bumps = layered(coastSeed, u * ASPECT * s, v * s, 4) - 0.5;
    let k = 1 - d + CONTINENT.coast * bumps;
    // 大陸から離れた海は、深くする
    k -= 0.5 * smooth((d - 0.95) / 0.4);
    // はじまりの土地のまわりは、必ず陸にする
    const keep = 0.4 * smooth((1 - fromHome(u, v)) / 0.4);
    if (keep > 0) k = Math.max(k, keep);
    // 大陸を描く範囲の端は、必ず海にする
    const { extent } = CONTINENT;
    const edge = Math.min(
      u - extent.u[0],
      extent.u[1] - u,
      (v - extent.v[0]) * ASPECT,
      (extent.v[1] - v) * ASPECT,
    );
    return k - 0.8 * smooth(1 - edge / 0.7);
  }

  function elevation(u, v) {
    let e = layered(high, u * ASPECT * f, v * f, 5);
    const center = Math.hypot((u - 0.5) * ASPECT, v - 0.5);
    e -= TERRAIN.basin * smooth(1 - center / TERRAIN.basinRadius);
    const bank = Math.max(0, riverGap(u, v)) * ASPECT;
    e -= TERRAIN.valley * smooth(1 - bank / TERRAIN.valleyWidth);
    const town = nearestSite(SITES, u, v).distance;
    e -= TERRAIN.town * smooth(1 - town / 3);
    // はじまりの土地から離れた所: 山脈を足し、海岸の近くを低くする
    const away = smooth((fromHome(u, v) - 0.65) / 0.45);
    if (away > 0) {
      const s = CONTINENT.rangeScale;
      const n = layered(rangeSeed, u * ASPECT * s, v * s, 3);
      const ridge = smooth(1 - Math.abs(n - 0.5) * 7); // 山脈の尾根の近さ（0〜1）
      e += away * (CONTINENT.ranges * (ridge - 0.35) + shift);
      e -= away * CONTINENT.coastLow * smooth(1 - land(u, v) / 0.3);
    }
    // 大陸の都市のまわりも低くする
    const city = nearestSite(CITIES, u, v);
    if (city) e -= TERRAIN.town * smooth(1 - city.distance / 3);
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
  // はじまりの土地から離れた陸の、高いほうから config の continent.mountains の割合が山になるよう、
  // 高さをずらす（世界ごとの起伏のぶれをならす）
  const far = [];
  const { extent } = CONTINENT;
  for (let j = 0; j <= 40; j++) {
    for (let i = 0; i <= 50; i++) {
      const u = extent.u[0] + ((extent.u[1] - extent.u[0]) * i) / 50;
      const v = extent.v[0] + ((extent.v[1] - extent.v[0]) * j) / 40;
      if (fromHome(u, v) > 1.1 && land(u, v) > 0.05) far.push(elevation(u, v));
    }
  }
  far.sort((a, b) => a - b);
  if (far.length > 0) {
    shift = levels.mountain - topShare(far, CONTINENT.mountains);
    // ずらしたあとの高さで、大陸の山に一年中雪が残る境目を決める
    const top = topShare(far, CONTINENT.snow);
    levels.farSnow = top + shift;
  } else {
    levels.farSnow = levels.snowline;
  }
  return { seed: high, land, elevation, moisture, levels };
}

// 範囲 area（u・v）を、世界の座標で step ごとの格子に分け、それぞれの升の中で少しずらした点を
// visit({ i, j, x, y, u, v, h }) に渡す（h(k) は升ごとに決まる 0〜1 の数）
function eachCell(seed, step, visit, area = REGION.extent) {
  const { width, height } = REGION;
  const x0 = area.u[0] * width;
  const y0 = area.v[0] * height;
  const columns = Math.ceil(((area.u[1] - area.u[0]) * width) / step);
  const rows = Math.ceil(((area.v[1] - area.v[0]) * height) / step);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const h = (k) => lattice(seed, i, j, k);
      const x = x0 + (i + 0.1 + 0.8 * h(1)) * step;
      const y = y0 + (j + 0.1 + 0.8 * h(2)) * step;
      visit({ i, j, x, y, u: x / width, v: y / height, h });
    }
  }
}

// 高さ e の所の山（間隔 step の格子の、位置 x・y の升。h は升ごとの 0〜1 の数）。
// snowline より高い山には、一年中雪が残る
function makePeak(e, levels, step, x, y, h, snowline = levels.snowline) {
  const t = Math.min(1, (e - levels.mountain) / 0.15); // 山の高さの度合い
  const w = step * (0.55 + 0.35 * t + 0.25 * h(3));
  return {
    x,
    y,
    w,
    h: w * (0.9 + 0.9 * t + 0.3 * h(4)),
    snow: e > snowline,
    lean: (h(5) - 0.5) * 0.5,
  };
}

// 高さ e・湿り気 m の所の、木の多さ（0〜1）。山の上には生えず、針葉樹の森は高さで、
// 広葉樹の森は湿り気で決まる
function treeDensity(e, m, levels) {
  if (e > levels.mountain - 0.015) return 0;
  if (e > levels.highland) return 0.85;
  return smooth((m - levels.forest) / 0.07) * 0.95;
}

// 大陸の都市のまわり（畑も入る）か、大陸の道の上か（木を生やさない）
function clearedForCity(u, v) {
  const city = nearestSite(CITIES, u, v);
  if (city && city.distance < WORLD.cities.clearing) return true;
  return nearLink(u, v);
}

// 地形 terrain の、はじまりの土地の描く範囲の自然: { peaks（山）, trees（木）, patches（大地のまだら） }。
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

  eachCell(seed + 1, TERRAIN.peakStep, ({ x, y, u, v, h }) => {
    const e = elevation(u, v);
    if (e >= levels.mountain) {
      peaks.push(makePeak(e, levels, TERRAIN.peakStep, x, y, h));
    }
  });

  eachCell(seed + 2, TERRAIN.treeStep, ({ x, y, u, v, h }) => {
    const e = elevation(u, v);
    if (e > levels.mountain - 0.015 || riverGap(u, v) < 0.02) return;
    if (h(3) > treeDensity(e, moisture(u, v), levels)) return;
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
      conifer: e > levels.highland,
      tone: h(5),
      cleared,
    });
  });

  const patches = patchesOf(terrain, seed + 3, TERRAIN.groundStep);
  peaks.sort((a, b) => a.y - b.y);
  trees.sort((a, b) => a.y - b.y);
  return { peaks, trees, patches };
}

// 大地のまだら（natureOf の patches と同じ形）を、間隔 step の格子で範囲 area に置く。
// skip(u, v) が true の所には置かない
function patchesOf(terrain, seed, step, area, skip = () => false) {
  const { elevation, moisture, levels } = terrain;
  const patches = [];
  // 岩肌は、針葉樹の森の高さのまんなかから山のすそまで、だんだん濃くする
  const foot = (levels.highland + levels.mountain) / 2;
  eachCell(
    seed,
    step,
    ({ x, y, u, v, h }) => {
      if (skip(u, v)) return;
      const e = elevation(u, v);
      const m = moisture(u, v);
      patches.push({
        x,
        y,
        r: step * (0.7 + 0.5 * h(3)),
        tone: Math.max(-1, Math.min(1, (levels.forest - m) * 5 + h(4) - 0.5)),
        dry: smooth((levels.forest - m) / 0.12 - 0.2) * (0.5 + 0.5 * h(5)),
        rock: smooth((e - foot) / (levels.mountain - foot)),
      });
    },
    area,
  );
  return patches;
}

// 遠くから見るときの、大陸の自然: { peaks, homePeaks, forests, patches }。x・y は世界の座標
// ・peaks・homePeaks: 山（natureOf の山と同じ形）。homePeaks は、はじまりの土地の描く範囲の中の
//   もので、近づくと natureOf の山に代わる
// ・forests: 森の升 { x, y, conifer（針葉樹の森か）, crowns }。crowns は升の中の木の葉の丸
//   { x, y, r, tone（明るさ 0〜1） }（木が多いほど多い）。都市のまわりにはない
// ・patches: 大地のまだら（natureOf と同じ形）。はじまりの土地の描く範囲の奥は natureOf にまかせる
export function overviewOf(terrain) {
  const { seed, land, elevation, moisture, levels } = terrain;
  const area = CONTINENT.extent;
  const peaks = [];
  const homePeaks = [];
  const forests = [];

  eachCell(
    seed + 11,
    CONTINENT.peakStep,
    ({ x, y, u, v, h }) => {
      if (land(u, v) < 0.06) return;
      const e = elevation(u, v);
      if (e < levels.mountain) return;
      if (inRange(REGION.extent, u, v)) {
        homePeaks.push(makePeak(e, levels, CONTINENT.peakStep, x, y, h));
      } else {
        const step = CONTINENT.peakStep;
        peaks.push(makePeak(e, levels, step, x, y, h, levels.farSnow));
      }
    },
    area,
  );

  const step = CONTINENT.forestStep;
  eachCell(
    seed + 12,
    step,
    ({ x, y, u, v, h }) => {
      if (land(u, v) < CONTINENT.shore) return;
      const e = elevation(u, v);
      const thick = treeDensity(e, moisture(u, v), levels);
      if (thick < 0.05 || riverGap(u, v) < 0.02) return;
      const home = nearestSite(SITES, u, v);
      if (home.distance < 1.6 || clearedForCity(u, v)) return;
      const crowns = [];
      const count = Math.round(9 * thick);
      for (let k = 0; k < count; k++) {
        const a = 2 * Math.PI * h(10 + k);
        const r = step * 0.55 * Math.sqrt(h(30 + k));
        crowns.push({
          x: x + r * Math.cos(a),
          y: y + r * Math.sin(a) * 0.8,
          r: step * (0.17 + 0.08 * h(50 + k)),
          tone: h(70 + k),
        });
      }
      forests.push({ x, y, conifer: e > levels.highland, crowns });
    },
    area,
  );

  const patches = patchesOf(
    terrain,
    seed + 13,
    CONTINENT.groundStep,
    area,
    (u, v) => inRange(REGION.extent, u, v, 0.12) || land(u, v) < -0.1,
  );
  peaks.sort((a, b) => a.y - b.y);
  homePeaks.sort((a, b) => a.y - b.y);
  return { peaks, homePeaks, forests, patches };
}

// 区画 (ci, cj)（u が ci〜ci+1、v が cj〜cj+1 の、はじまりの土地と同じ広さ）の木
// （natureOf の木と同じ形。上から順）。はじまりの土地の描く範囲の中は natureOf にまかせ、
// 海・川・山・大陸の都市のまわり・大陸の道の上には生やさない。
// 格子は大陸全体で続けて数えるので、区画の境目でも木の間隔は変わらない
export function chunkTrees(terrain, ci, cj) {
  const { seed, land, elevation, moisture, levels } = terrain;
  const step = TERRAIN.treeStep;
  const { width, height } = REGION;
  const [x0, x1] = [ci * width, (ci + 1) * width];
  const [y0, y1] = [cj * height, (cj + 1) * height];
  const trees = [];
  for (let j = Math.ceil(y0 / step); j * step < y1; j++) {
    for (let i = Math.ceil(x0 / step); i * step < x1; i++) {
      const h = (k) => lattice(seed + 2, i, j, k);
      const x = (i + 0.1 + 0.8 * h(1)) * step;
      const y = (j + 0.1 + 0.8 * h(2)) * step;
      const u = x / width;
      const v = y / height;
      if (inRange(REGION.extent, u, v)) continue;
      if (!inRange(CONTINENT.extent, u, v)) continue;
      if (land(u, v) < CONTINENT.shore) continue;
      const e = elevation(u, v);
      if (h(3) > treeDensity(e, moisture(u, v), levels)) continue;
      if (riverGap(u, v) < 0.02 || clearedForCity(u, v)) continue;
      trees.push({
        x,
        y,
        size: 0.8 + 0.45 * h(4),
        conifer: e > levels.highland,
        tone: h(5),
        cleared: Infinity,
      });
    }
  }
  return trees.sort((a, b) => a.y - b.y);
}
