// 地図: 川の形・都市の場所・木や大地のまだらの場所を決める（描かずに、場所だけを計算する）。
// u は左右（左端 0〜右端 1）、v は奥行き（地平線 0〜画面の下 1）。
// 場所は決まった種の乱数で作るので、開くたびに同じ景色になる
import { CONFIG } from "./config.js";

const WORLD = CONFIG.world;

// 種から、決まった順に 0〜1 の数を出す乱数（mulberry32 という作り方）
function makeRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 奥行き v での、川のまんなか（u）と川幅の半分
export function riverAt(v) {
  const { center, swing, waves, phase, width } = WORLD.river;
  const amp = swing[0] + (swing[1] - swing[0]) * v;
  return {
    u: center + amp * Math.sin(waves * v + phase),
    half: width[0] + (width[1] - width[0]) * Math.pow(v, 1.3),
  };
}

// 川岸までの左右の距離（川の中なら 0 より小さい）
export function riverGap(u, v) {
  const river = riverAt(v);
  return Math.abs(u - river.u) - river.half;
}

// 都市の中心からの距離（広がりの半径を 1 とする）
function siteDistance(site, u, v) {
  return Math.hypot((u - site.u) / site.rx, (v - site.v) / site.ry);
}

export const SITES = WORLD.sites.map((site) => ({ ...site }));

// 木の場所: 川と都市を避けて散らす。奥から順に並べる（手前の木をあとから描くため）
function makeTrees(random) {
  const trees = [];
  for (let tries = 0; tries < WORLD.trees * 50; tries++) {
    if (trees.length >= WORLD.trees) break;
    const u = random();
    const v = 0.02 + random() * 0.9;
    const blocked =
      riverGap(u, v) < 0.02 ||
      SITES.some((site) => siteDistance(site, u, v) < 1.5) ||
      trees.some((tree) => Math.hypot(tree.u - u, (tree.v - v) * 1.5) < 0.03);
    if (blocked) continue;
    trees.push({
      u,
      v,
      size: 0.8 + random() * 0.45,
      evergreen: random() < 0.3,
    });
  }
  return trees.sort((a, b) => a.v - b.v);
}

// 大地のまだら（少し明るい所と暗い所）。size は横の半径（u）、tone は +1 明るい・−1 暗い
function makePatches(random) {
  const patches = [];
  for (let i = 0; i < WORLD.patches; i++) {
    patches.push({
      u: random(),
      v: 0.04 + random() * 0.96,
      size: 0.03 + random() * 0.06,
      tone: random() < 0.5 ? -1 : 1,
    });
  }
  return patches.sort((a, b) => a.v - b.v);
}

const random = makeRandom(WORLD.seed);
export const TREES = makeTrees(random);
export const PATCHES = makePatches(random);
