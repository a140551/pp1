// 地図: 川の形・都市の区画・畑・道・木や大地のまだらの場所を決める（描かずに、場所だけを計算する）。
// u は左右（左端 0〜右端 1）、v は奥行き（地平線 0〜画面の下 1）。
// 場所は決まった種の乱数で作るので、開くたびに同じ景色になる
import { CONFIG } from "./config.js";

const WORLD = CONFIG.world;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // 黄金角（約137.5°）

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

// 点 [u, v] から線分 a–b までの距離（奥行きは、見た目に合わせて 1.5 倍に数える）
function segmentDistance([u, v], [au, av], [bu, bv]) {
  const du = bu - au;
  const dv = (bv - av) * 1.5;
  const pu = u - au;
  const pv = (v - av) * 1.5;
  const t = Math.min(1, Math.max(0, (pu * du + pv * dv) / (du * du + dv * dv)));
  return Math.hypot(pu - du * t, pv - dv * t);
}

// 区画: 都市の中心から外へ、ひまわりの種の並び方で置く（中心に近い順。川の上には置かない）。
// r は中心からの距離（広がりを 1 とする）、seed は区画ごとの乱数（建物の形の違いに使う）
function makeLots(site, random) {
  const lots = [];
  for (let k = 0; lots.length < site.lots && k < site.lots * 3; k++) {
    const r = 0.95 * Math.sqrt((k + 0.5) / site.lots);
    const angle = k * GOLDEN_ANGLE;
    const u = site.u + r * site.rx * Math.cos(angle);
    const v = site.v + r * site.ry * Math.sin(angle);
    if (riverGap(u, v) < 0.015) continue;
    lots.push({ u, v, r, seed: random() });
  }
  return lots;
}

// 焚き火と小屋のころの野営地: まんなかの焚き火を囲んで、小屋を輪に並べる。
// 手前は空けて焚き火が見えるようにし、奥のまんなかから左右へ交互に建てていく
function makeCamp(site, random) {
  const count = WORLD.campHuts;
  const r = WORLD.campRadius;
  const huts = [];
  for (let k = 0; k < count; k++) {
    const angle = Math.PI * (5 / 6 + ((4 / 3) * k) / (count - 1)); // 150°〜390°
    huts.push({
      u: site.u + r * site.rx * Math.cos(angle),
      v: site.v + r * site.ry * Math.sin(angle),
      r,
      seed: random(),
      back: Math.abs(angle - 1.5 * Math.PI), // 奥のまんなか（270°）からのずれ
    });
  }
  huts.sort((a, b) => a.back - b.back);
  return huts.map(({ back, ...hut }) => hut);
}

const random = makeRandom(WORLD.seed);

// 都市: 区画（lots）・野営地（camp）・畑（fields）・門の向き（gates）を持つ
export const SITES = WORLD.sites.map((site) => ({
  ...site,
  lots: makeLots(site, random),
  camp: makeCamp(site, random),
  fields: [],
  gates: [],
}));

// 畑: 川の両岸に、川に沿って並べる（points は角の [u, v]）。
// 都市に重なる所はあけ、いちばん近い都市のものにする。都市ごとに近い順に並べる
function makeFields() {
  const { from, to, length, width, gap, rows, reach } = WORLD.fields;
  const all = [];
  const count = Math.floor((to - from + gap) / (length + gap));
  for (let i = 0; i < count; i++) {
    const v0 = from + i * (length + gap);
    const vs = [v0, v0 + length / 2, v0 + length];
    for (const side of [-1, 1]) {
      for (let row = 0; row < rows; row++) {
        // 川のまんなかから外へ offset だけ離れた所
        const edge = (v, offset) => {
          const river = riverAt(v);
          const inner = river.half + gap + row * (width + gap);
          return [river.u + side * (inner + offset), v];
        };
        const points = [
          ...vs.map((v) => edge(v, 0)),
          ...[...vs].reverse().map((v) => edge(v, width)),
        ];
        const blocked = points.some(
          ([u, v]) =>
            u < 0.01 ||
            u > 0.99 ||
            SITES.some((site) => siteDistance(site, u, v) < 1.25),
        );
        if (blocked) continue;
        const u = points.reduce((sum, p) => sum + p[0], 0) / points.length;
        const v = v0 + length / 2;
        const distances = SITES.map((site) => siteDistance(site, u, v));
        const nearest = Math.min(...distances);
        if (nearest > reach) continue;
        const field = { points, distance: nearest };
        SITES[distances.indexOf(nearest)].fields.push(field);
        all.push(field);
      }
    }
  }
  for (const site of SITES) site.fields.sort((a, b) => a.distance - b.distance);
  return all;
}

const FIELDS = makeFields();

// 道の上の位置 t（0〜1）の点 [u, v]
export function roadPoint(road, t) {
  const [[au, av], [bu, bv]] = [road.a, road.b];
  return [au + (bu - au) * t, av + (bv - av) * t];
}

// 道が川を渡る所（橋）: 道の上の位置 { from, to }。渡らなければ null
function findBridge(road) {
  const side = (t) => {
    const [u, v] = roadPoint(road, t);
    return Math.sign(u - riverAt(v).u);
  };
  const onBank = (t) => riverGap(...roadPoint(road, t)) >= 0.006;
  const steps = 200;
  for (let i = 0; i < steps; i++) {
    if (side(i / steps) === side((i + 1) / steps)) continue;
    let from = i / steps;
    let to = (i + 1) / steps;
    while (from > 0 && !onBank(from)) from -= 0.002;
    while (to < 1 && !onBank(to)) to += 0.002;
    return { from, to };
  }
  return null;
}

export const ROADS = WORLD.roads.map(([a, b]) => {
  const road = { a, b };
  road.bridge = findBridge(road);
  return road;
});

// 門: 都市のまんなかから出ていく道の向き（城壁の輪の上の角度）
for (const road of ROADS) {
  for (const [p, q] of [
    [road.a, road.b],
    [road.b, road.a],
  ]) {
    const site = SITES.find((s) => siteDistance(s, p[0], p[1]) < 0.05);
    if (!site) continue;
    site.gates.push(
      Math.atan2((q[1] - p[1]) / site.ry, (q[0] - p[0]) / site.rx),
    );
  }
}

// 畑の上か（まわりの少しのすき間も含める）
function onField(u, v) {
  const margin = 0.012;
  return FIELDS.some(({ points }) => {
    const us = points.map((p) => p[0]);
    const vs = points.map((p) => p[1]);
    return (
      u > Math.min(...us) - margin &&
      u < Math.max(...us) + margin &&
      v > Math.min(...vs) - margin &&
      v < Math.max(...vs) + margin
    );
  });
}

// 木の場所: 川・都市・畑・道を避けて散らす。奥から順に並べる（手前の木をあとから描くため）
function makeTrees() {
  const trees = [];
  for (let tries = 0; tries < WORLD.trees * 50; tries++) {
    if (trees.length >= WORLD.trees) break;
    const u = random();
    const v = 0.02 + random() * 0.9;
    const blocked =
      riverGap(u, v) < 0.02 ||
      SITES.some((site) => siteDistance(site, u, v) < 1.5) ||
      onField(u, v) ||
      ROADS.some((road) => segmentDistance([u, v], road.a, road.b) < 0.025) ||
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
function makePatches() {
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

export const TREES = makeTrees();
export const PATCHES = makePatches();

// 大地の見た目 look で建物のある都市
// （焚き火と小屋のころは1つ目だけ、村のころは2つ目まで、都市からは全部）
export function sitesInLook(look) {
  return SITES.slice(0, Math.min(SITES.length, look + 1));
}

// 都市 sites のうち、点 [u, v] にいちばん近いものと、その中心からの距離（広がりを 1 とする）:
// { site, distance }。sites が空なら null
export function nearestSite(sites, u, v) {
  let nearest = null;
  for (const site of sites) {
    const distance = siteDistance(site, u, v);
    if (!nearest || distance < nearest.distance) nearest = { site, distance };
  }
  return nearest;
}

// 数 total を、都市の割合 weight に合わせて分ける。1つずつ、割合に比べていちばん
// 足りない都市に足していくので、数が1つ増えても、ほかの都市の分は変わらない
export function shareAmong(sites, total) {
  const counts = sites.map(() => 0);
  for (let n = 0; n < total; n++) {
    let best = 0;
    sites.forEach((site, i) => {
      const need = site.weight / (counts[i] + 1);
      if (need > sites[best].weight / (counts[best] + 1)) best = i;
    });
    counts[best]++;
  }
  return counts;
}

// 大地の見た目 look・建物の数 total のときの町: 都市ごとの
// { site, places（建物を建てる区画。中心に近い順）, extra, fields（使う畑） }。
// extra は区画からあふれた建物の割合（現代の見た目では、その分ビルを高くする）
export function townAt(look, total) {
  const sites = sitesInLook(look);
  const counts = shareAmong(sites, total);
  return sites.map((site, i) => {
    const all = look === 0 ? site.camp : site.lots;
    const count = counts[i];
    const fields = Math.ceil(count / WORLD.fields.perBuildings);
    return {
      site,
      places: all.slice(0, count),
      extra: Math.max(0, count - all.length) / all.length,
      fields: look >= 1 ? site.fields.slice(0, fields) : [],
    };
  });
}
