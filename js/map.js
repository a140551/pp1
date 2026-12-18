// 地図: 川の形・都市の区画・畑・道の場所を決める（描かずに、場所だけを計算する）。
// 場所は、はじまりの土地の地図の座標 u（左右: 左端 0〜右端 1）・v（上下: 上端 0〜下端 1）で表す。
// はじまりの土地の都市・畑・道は、決まった種の乱数で作るので、開くたびに同じ景色になる。
// 大陸の川・都市・道・畑と、ほかの大陸の都市・道・畑と、大陸のあいだの航路は、
// 世界ごとの地形（planet.js）を見て、seedMap で一度だけ足す（木と山は planet.js）
import { CONFIG } from "./config.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const CONTINENT = WORLD.continent;
const EARTH = WORLD.earth;
// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const FARMING = 1; // 畑
const CITY = 2; // 道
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

function clamp01(t) {
  return Math.min(1, Math.max(0, t));
}

// ----- 川 -----

// 川: はじまりの土地の川（config の river）と、大陸の川（seedMap で足す）。
// source〜mouth は川が流れている上下の範囲（v。源〜海に注ぐ所。はじまりの土地の川は、
// seedMap で決まるまで、どこまでも流れる）、top〜bottom は川幅が細い所から太い所へ変わる範囲
export const RIVERS = [
  {
    ...WORLD.river,
    top: REGION.extent.v[0],
    bottom: REGION.extent.v[1],
    source: -Infinity,
    mouth: Infinity,
  },
];

// 川 river の、上下の位置 v での、川のまんなか（u）と川幅の半分。
// 大きなくねりに小さなくねりを重ね、下流（下）ほど少しずつ太くする。源の近くは細い
export function riverAt(v, river = RIVERS[0]) {
  const { center, swing, waves, phase, wiggle, width } = river;
  const t = clamp01((v - river.top) / (river.bottom - river.top));
  const spring = clamp01((v - river.source) / 0.25);
  return {
    u:
      center +
      swing * Math.sin(waves * v + phase) +
      wiggle[0] * Math.sin(wiggle[1] * v + 1),
    half: (width[0] + (width[1] - width[0]) * t) * (0.35 + 0.65 * spring),
  };
}

// 川 river の岸までの左右の距離（川の中なら 0 より小さい。川が流れていない高さなら Infinity）
export function riverGapOf(river, u, v) {
  if (v < river.source || v > river.mouth) return Infinity;
  const at = riverAt(v, river);
  return Math.abs(u - at.u) - at.half;
}

// いちばん近い川の岸までの左右の距離（川の中なら 0 より小さい）
export function riverGap(u, v) {
  let gap = Infinity;
  for (const river of RIVERS) gap = Math.min(gap, riverGapOf(river, u, v));
  return gap;
}

// 点 [u, v] にいちばん近い川と、その川の上でいちばん近い高さ: { river, v }
// （上下は、見た目に合わせて 1.5 倍に数える）
export function nearestRiver(u, v) {
  let best = null;
  for (const river of RIVERS) {
    const at = Math.min(river.mouth, Math.max(river.source, v));
    const d = Math.hypot(u - riverAt(at, river).u, (v - at) * 1.5);
    if (!best || d < best.d) best = { river, v: at, d };
  }
  return { river: best.river, v: best.v };
}

// ----- 陸 -----

let landAt = null; // 陸の度合い（planet.js の land。seedMap で決まる。決まるまでは、どこも陸）
let iceAt = () => -Infinity; // 氷の深さ（planet.js の ice。0 より大きい所が氷）

// 場所 [u, v] が陸か（margin だけ海岸から離れているか）
export function isLand(u, v, margin = 0) {
  return !landAt || landAt(u, v) > margin;
}

// ----- 都市 -----

// 都市の中心からの距離（広がりの半径を 1 とする）
export function siteDistance(site, u, v) {
  return Math.hypot((u - site.u) / site.rx, (v - site.v) / site.ry);
}

// 点 [u, v] から線分 a–b までの距離（上下は、見た目に合わせて 1.5 倍に数える）
export function segmentDistance([u, v], [au, av], [bu, bv]) {
  const du = bu - au;
  const dv = (bv - av) * 1.5;
  const pu = u - au;
  const pv = (v - av) * 1.5;
  const t = Math.min(1, Math.max(0, (pu * du + pv * dv) / (du * du + dv * dv)));
  return Math.hypot(pu - du * t, pv - dv * t);
}

// 区画の乱数の種（区画ごとの seed）を、前の並べ方と同じ数だけ乱数から取る
// （乱数を使う回数を変えると、あとで作る都市や畑の場所まで変わってしまうため）
function lotSeeds(site, random) {
  const seeds = [];
  for (let k = 0; seeds.length < site.lots && k < site.lots * 3; k++) {
    const r = 0.95 * Math.sqrt((k + 0.5) / site.lots);
    const angle = k * GOLDEN_ANGLE;
    const u = site.u + r * site.rx * Math.cos(angle);
    const v = site.v + r * site.ry * Math.sin(angle);
    if (riverGap(u, v) < 0.015 || !isLand(u, v, 0.02)) continue;
    seeds.push(random());
  }
  return seeds;
}

// 世界の座標 x・y と、アイソメの地面の向き U・V（U = y + x/2、V = y − x/2）の行き来
function isoOf(u, v) {
  const x = u * REGION.width;
  const y = v * REGION.height;
  return [y + x / 2, y - x / 2];
}
function mapOfIso(U, V) {
  return [(U - V) / REGION.width, (U + V) / 2 / REGION.height];
}

// 区画: 都市のまんなかを中心に、アイソメの向き（U・V）にそろえた街区を格子に並べ、
// 街区の縁に、通りに面した区画を並べる（アイソメの見本の町の作り方）。まんなかの街区は
// 1つの大きな区画（広場の大きな建物）にする。中心に近い順に、site.lots 個まで。
// 川と海にかかる区画は使わない。
// 区画は { u, v（まんなか）, r（中心からの距離。広がりを 1 とする）, seed, rect（まんなかから見た
// 区画の四角 [U0, V0, U1, V1]。世界の座標の大きさ）, block（街区の番号 [i, j]）, main（まんなかの街区か） }
function makeLots(site, random) {
  const seeds = lotSeeds(site, random);
  const T = WORLD.town;
  const B = T.block;
  const sw = T.street / 2;
  const [cu, cv] = isoOf(site.u, site.v);
  const pick = makeRandom(Math.floor((site.u * 7919 + site.v * 104729) * 1e4));
  const reach = Math.ceil((site.rx * REGION.width) / B) + 1;
  const wet = (U, V, margin) => {
    const [u, v] = mapOfIso(U, V);
    return riverGap(u, v) < margin || !isLand(u, v, 0.012);
  };
  const lots = [];
  const add = (U0, V0, U1, V1, block, main = false) => {
    const Um = (U0 + U1) / 2;
    const Vm = (V0 + V1) / 2;
    const corners = [
      [U0, V0],
      [U1, V0],
      [U1, V1],
      [U0, V1],
    ];
    if (wet(Um, Vm, 0.015) || corners.some(([a, b]) => wet(a, b, 0.006))) {
      return;
    }
    const [u, v] = mapOfIso(Um, Vm);
    const r = main ? 0 : siteDistance(site, u, v);
    if (r > T.reach) return;
    const rect = [U0 - Um, V0 - Vm, U1 - Um, V1 - Vm];
    lots.push({ u, v, r, rect, block, main });
  };
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const u0 = cu - B / 2 + i * B + sw;
      const v0 = cv - B / 2 + j * B + sw;
      const u1 = u0 + B - sw * 2;
      const v1 = v0 + B - sw * 2;
      if (i === 0 && j === 0) {
        add(u0 + 1, v0 + 1, u1 - 1, v1 - 1, [0, 0], true);
        continue;
      }
      // 街区の縁: 手前と奥の辺は U の向きに、左右の辺は V の向きに並べる
      const depth = T.depth;
      const [wmin, wmax] = T.width;
      const width = () => wmin + (wmax - wmin) * pick();
      for (const side of [0, 1]) {
        for (let u = u0; u < u1 - wmin; ) {
          const w = Math.min(width(), u1 - u);
          if (side === 0) add(u, v1 - depth, u + w, v1, [i, j]);
          else add(u, v0, u + w, v0 + depth, [i, j]);
          u += w;
        }
        for (let v = v0 + depth; v < v1 - depth - wmin * 0.6; ) {
          const w = Math.min(width(), v1 - depth - v);
          if (side === 0) add(u1 - depth, v, u1, v + w, [i, j]);
          else add(u0, v, u0 + depth, v + w, [i, j]);
          v += w;
        }
      }
    }
  }
  // 街区を1つずつ埋めていく: まんなかに近い街区から順に、街区の中ではまんなかに近い区画から
  const near = ({ block: [i, j] }) => Math.round(Math.hypot(i, j) * 4) * 10 + Math.atan2(j, i) + Math.PI;
  lots.sort((a, b) => near(a) - near(b) || a.r - b.r);
  return lots.slice(0, site.lots).map((lot, k) => ({
    ...lot,
    seed: seeds[k] ?? pick(),
  }));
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

// はじまりの土地の都市: 区画（lots）・野営地（camp）・畑（fields）・門の向き（gates）を持つ
export const SITES = WORLD.sites.map((site) => ({
  ...site,
  lots: makeLots(site, random),
  camp: makeCamp(site, random),
  fields: [],
  gates: [],
}));

// 大陸の都市（seedMap で足す。はじまりの土地に近い順）: SITES と同じ形に、番号 index を持つ
export const CITIES = [];

// ほかの大陸の都市（seedMap で足す。生まれる順）: CITIES と同じ形に、大陸の番号 continent を持つ
export const OVERSEAS = [];

// はじまりの土地の都市と、大陸の都市と、ほかの大陸の都市のすべて
export function allSites() {
  return [...SITES, ...CITIES, ...OVERSEAS];
}

// 大陸の都市とほかの大陸の都市のうち、点 [u, v] にいちばん近いもの（nearestSite と同じ形。
// まだなければ null）
export function nearestCity(u, v) {
  let nearest = null;
  for (const list of [CITIES, OVERSEAS]) {
    for (const site of list) {
      const distance = siteDistance(site, u, v);
      if (!nearest || distance < nearest.distance) nearest = { site, distance };
    }
  }
  return nearest;
}

// ----- 畑 -----

// 畑の囲み（左右と上下の端。まわりの少しのすき間も含める）を付ける
function addBox(field) {
  const margin = 0.012;
  const us = field.points.map((p) => p[0]);
  const vs = field.points.map((p) => p[1]);
  field.box = {
    u0: Math.min(...us) - margin,
    u1: Math.max(...us) + margin,
    v0: Math.min(...vs) - margin,
    v1: Math.max(...vs) + margin,
  };
  return field;
}

// はじまりの土地の畑: 川の両岸に、川に沿って並べる（points は角の [u, v]）。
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
        const field = addBox({ points, distance: nearest });
        SITES[distances.indexOf(nearest)].fields.push(field);
        all.push(field);
      }
    }
  }
  for (const site of SITES) site.fields.sort((a, b) => a.distance - b.distance);
  return all;
}

makeFields();

// 大陸の都市の畑: 都市のまわりに輪に並べる（手前のまんなかから左右へ交互に）。
// 角は [内側の左, 内側のまんなか, 内側の右, 外側の右, 外側のまんなか, 外側の左] の順
// （はじまりの土地の畑と同じく、内側から外側へうねを引く）。川・海・ほかの都市の上には置かない
function makeCityFields(city) {
  const count = WORLD.cities.fields;
  const [inner, outer] = [1.35, 1.95]; // 都市の中心からの距離（広がりを 1 とする）
  const half = (Math.PI / count) * 0.8;
  const fields = [];
  for (let k = 0; k < count; k++) {
    const side = k % 2 === 0 ? 1 : -1;
    const angle =
      Math.PI / 2 + side * Math.ceil(k / 2) * ((2 * Math.PI) / count);
    const at = (r, a) => [
      city.u + r * city.rx * Math.cos(a),
      city.v + r * city.ry * Math.sin(a),
    ];
    const points = [
      at(inner, angle - half),
      at(inner, angle),
      at(inner, angle + half),
      at(outer, angle + half),
      at(outer, angle),
      at(outer, angle - half),
    ];
    const blocked = points.some(
      ([u, v]) =>
        riverGap(u, v) < 0.01 ||
        !isLand(u, v, 0.03) ||
        allSites().some(
          (site) => site !== city && siteDistance(site, u, v) < 1.3,
        ),
    );
    if (!blocked) fields.push(addBox({ points, distance: k }));
  }
  return fields;
}

// ----- 道 -----

// 道の上の位置 t（0〜1）の点 [u, v]
export function roadPoint(road, t) {
  const [[au, av], [bu, bv]] = [road.a, road.b];
  return [au + (bu - au) * t, av + (bv - av) * t];
}

// 道が川を渡る所（橋）: 道の上の位置 { from, to } の並び（始まりに近い順）
function findBridges(road) {
  const bridges = [];
  const steps = 200;
  for (const river of RIVERS) {
    const side = (t) => {
      const [u, v] = roadPoint(road, t);
      if (v < river.source || v > river.mouth) return 0;
      return Math.sign(u - riverAt(v, river).u);
    };
    const onBank = (t) => riverGapOf(river, ...roadPoint(road, t)) >= 0.006;
    for (let i = 0; i < steps; i++) {
      const [s0, s1] = [side(i / steps), side((i + 1) / steps)];
      if (s0 === 0 || s1 === 0 || s0 === s1) continue;
      let from = i / steps;
      let to = (i + 1) / steps;
      while (from > 0 && !onBank(from)) from -= 0.002;
      while (to < 1 && !onBank(to)) to += 0.002;
      bridges.push({ from, to });
    }
  }
  return bridges.sort((a, b) => a.from - b.from);
}

// 門: 都市 site のまんなかから、点 q へ出ていく道の向き（城壁の輪の上の角度）
function addGate(site, q) {
  site.gates.push(
    Math.atan2((q[1] - site.v) / site.ry, (q[0] - site.u) / site.rx),
  );
}

// はじまりの土地の道（都市の見た目から）
export const ROADS = WORLD.roads.map(([a, b]) => {
  const road = { a, b };
  road.bridges = findBridges(road);
  return road;
});

for (const road of ROADS) {
  for (const [p, q] of [
    [road.a, road.b],
    [road.b, road.a],
  ]) {
    const site = SITES.find((s) => siteDistance(s, p[0], p[1]) < 0.05);
    if (site) addGate(site, q);
  }
}

// 大陸の道と、ほかの大陸の道（seedMap で足す）: { a, b, bridges, site（この道ができる都市） }
export const LINKS = [];

// 航路（seedMap で足す）: はじまりの大陸から、ほかの大陸の最初の都市 city への、海の上の道
// { points（[u, v] の並び）, city, length（世界の座標での長さ） }
export const ROUTES = [];

// 点 [u, v] が、大陸の道の上か（木を生やさない）
export function nearLink(u, v) {
  return LINKS.some((link) => segmentDistance([u, v], link.a, link.b) < 0.03);
}

// ----- 大陸（seedMap） -----

// 地形 terrain（planet.js の makeTerrain）を見て、大陸の川・都市・道・畑を一度だけ足す。
// はじまりの土地の川は、源と、海に注ぐ所を決める
export function seedMap(terrain) {
  if (landAt) return;
  landAt = terrain.land;
  iceAt = terrain.ice;
  const random = makeRandom(terrain.seed ^ 0x9e3779b9);
  seedRivers(terrain, random);
  seedCities(terrain, random);
  seedOverseas(terrain, random);
  seedLinks(CITIES);
  seedLinks(OVERSEAS);
  for (const city of [...CITIES, ...OVERSEAS]) {
    city.fields = makeCityFields(city);
  }
  seedRoutes();
}

// 川 river を高さ from から下流へたどり、海に出る高さ（描く範囲の下の端まで）
function mouthOf(river, from) {
  const bottom = CONTINENT.extent.v[1];
  let v = from;
  while (v < bottom && landAt(riverAt(v, river).u, v) > 0) v += 0.02;
  return v + 0.01;
}

// 川: はじまりの土地の川は、上の海岸から少し内陸を源にし、下の海に注ぐ。
// ほかの川は、はじまりの土地の左右の範囲（config の riverZones）に交互に置き、
// 上の海岸から内陸へ入った所を源にして、下の海に注ぐ（短すぎる川は流さない）
function seedRivers(terrain, random) {
  const { extent, riverZones } = CONTINENT;
  const home = RIVERS[0];
  let up = REGION.extent.v[0];
  while (up > extent.v[0] && landAt(riverAt(up, home).u, up) > 0.15) up -= 0.02;
  home.source = Math.min(REGION.extent.v[0] - 0.3, up + 0.5);
  home.mouth = mouthOf(home, REGION.extent.v[1]);
  for (let tries = 0; tries < 80; tries++) {
    if (RIVERS.length > CONTINENT.rivers) break;
    const zone = riverZones[RIVERS.length % riverZones.length];
    const center = zone[0] + (zone[1] - zone[0]) * random();
    if (RIVERS.some((r) => Math.abs(r.center - center) < 1.2)) continue;
    const river = {
      center,
      swing: 0.1 + 0.08 * random(),
      waves: 2.6 + 1.6 * random(),
      phase: 2 * Math.PI * random(),
      wiggle: [0.012 + 0.008 * random(), 9 + 6 * random()],
      width: [0.008, 0.026 + 0.01 * random()],
      top: 0,
      bottom: 1,
      source: -Infinity,
      mouth: Infinity,
    };
    let v = extent.v[0];
    while (v < extent.v[1] && landAt(riverAt(v, river).u, v) < 0.2) v += 0.02;
    const source = v + 0.2 + 0.6 * random();
    const mouth = mouthOf(river, source);
    if (mouth - source < 1.5) continue;
    Object.assign(river, { source, mouth, top: source, bottom: mouth });
    RIVERS.push(river);
  }
}

// はじまりの土地のまんなかから陸づたいに行ける所（地図を 0.1 ごとの升に分けて調べる）。
// 戻り値は、点 [u, v] が行ける所かを答える関数
function mainland() {
  const step = 0.1;
  const { extent } = CONTINENT;
  const cols = Math.ceil((extent.u[1] - extent.u[0]) / step);
  const rows = Math.ceil((extent.v[1] - extent.v[0]) / step);
  const cell = (u, v) => [
    Math.floor((u - extent.u[0]) / step),
    Math.floor((v - extent.v[0]) / step),
  ];
  const seen = new Uint8Array(cols * rows);
  const [si, sj] = cell(0.5, 0.5);
  const stack = [[si, sj]];
  seen[sj * cols + si] = 1;
  while (stack.length > 0) {
    const [i, j] = stack.pop();
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const [ni, nj] = [i + di, j + dj];
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      if (seen[nj * cols + ni]) continue;
      const u = extent.u[0] + (ni + 0.5) * step;
      const v = extent.v[0] + (nj + 0.5) * step;
      if (landAt(u, v) <= 0) continue;
      seen[nj * cols + ni] = 1;
      stack.push([ni, nj]);
    }
  }
  return (u, v) => {
    const [i, j] = cell(u, v);
    return i >= 0 && j >= 0 && i < cols && j < rows && seen[j * cols + i] === 1;
  };
}

// 大陸の都市: 最初の3つは、はじまりの土地から出ていく道の先に置く。
// ほかは、はじまりの土地から陸づたいに行ける、海から離れた低い所（川の近くを好む）に、
// ほかの都市から間をあけて置き、はじまりの土地に近い順に並べる
// 都市を1つ作って、並び list の最後に足す（大きさと建物の割合は乱数で決める）
function addCity(list, u, v, random, extra = {}) {
  const C = WORLD.cities;
  const rx = C.size[0] + (C.size[1] - C.size[0]) * random();
  const city = {
    u,
    v,
    rx,
    ry: rx * 0.88,
    lots: C.lots,
    weight: C.weight[0] + (C.weight[1] - C.weight[0]) * random(),
    camp: [],
    fields: [],
    gates: [],
    index: list.length,
    ...extra,
  };
  city.lots = makeLots(city, random);
  list.push(city);
  return city;
}

function seedCities({ elevation, levels }, random) {
  const C = WORLD.cities;
  const reachable = mainland();
  const add = (u, v) => addCity(CITIES, u, v, random);
  // はじまりの土地から出ていく道（外の端が、どの都市からも離れている道）の先
  for (const road of ROADS) {
    const [a, b] = [road.a, road.b];
    if (SITES.some((site) => siteDistance(site, b[0], b[1]) < 1.5)) continue;
    const du = b[0] - a[0];
    const dv = b[1] - a[1];
    const length = Math.hypot(du, dv);
    const u = b[0] + (du / length) * C.reach;
    const v = b[1] + (dv / length) * C.reach;
    if (!isLand(u, v, 0.05)) continue;
    add(u, v).road = road;
  }
  // ほかの都市の候補（少しずらした格子の点）
  const { extent } = CONTINENT;
  const home = REGION.extent;
  const candidates = [];
  const step = 0.5;
  for (let v = extent.v[0] + 0.3; v < extent.v[1] - 0.3; v += step) {
    for (let u = extent.u[0] + 0.3; u < extent.u[1] - 0.3; u += step) {
      const cu = u + (random() - 0.5) * step * 0.8;
      const cv = v + (random() - 0.5) * step * 0.8;
      const nearHome =
        cu > home.u[0] - 0.35 &&
        cu < home.u[1] + 0.35 &&
        cv > home.v[0] - 0.35 &&
        cv < home.v[1] + 0.35;
      if (nearHome || !isLand(cu, cv, 0.15) || !reachable(cu, cv)) continue;
      const e = elevation(cu, cv);
      const gap = riverGap(cu, cv);
      if (e > levels.highland - 0.02 || gap < 0.12) continue;
      const score = -e + (gap < 0.5 ? 0.06 : 0) + 0.04 * random();
      candidates.push({ u: cu, v: cv, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const c of candidates) {
    if (CITIES.length + chosen.length >= C.count) break;
    const crowded = [...SITES, ...CITIES, ...chosen].some(
      (s) => Math.hypot(c.u - s.u, c.v - s.v) < C.spacing,
    );
    if (!crowded) chosen.push(c);
  }
  const fromHome = (c) => Math.hypot(c.u - 0.5, c.v - 0.5);
  chosen.sort((a, b) => fromHome(a) - fromHome(b));
  for (const c of chosen) add(c.u, c.v);
}

// ほかの大陸の都市: 大陸ごとに、海と氷から離れた低い所に、ほかの都市から間をあけて置く
// （大陸ごとに、はじまりの土地に近い順）。はじまりの大陸に近い大陸から順に、どの大陸にも
// まず1つずつ生まれるように、1つ目・2つ目…の順に並べる
function seedOverseas({ elevation, levels, ice, continents }, random) {
  const C = WORLD.cities;
  const { perContinent } = C.overseas;
  const fromHome = (c) => Math.hypot(c.u - 0.5, c.v - 0.5);
  const order = continents
    .map((c, i) => ({ c, i }))
    .sort((a, b) => fromHome(a.c) - fromHome(b.c));
  const lists = order.map(({ c, i }) => {
    const candidates = [];
    const step = 0.5;
    for (let v = c.box.v[0] + 0.3; v < c.box.v[1] - 0.3; v += step) {
      for (let u = c.box.u[0] + 0.3; u < c.box.u[1] - 0.3; u += step) {
        const cu = u + (random() - 0.5) * step * 0.8;
        const cv = v + (random() - 0.5) * step * 0.8;
        if (!isLand(cu, cv, 0.15) || ice(cu, cv) > -4) continue;
        const e = elevation(cu, cv);
        if (e > levels.highland - 0.02) continue;
        candidates.push({ u: cu, v: cv, score: -e + 0.04 * random() });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const p of candidates) {
      if (chosen.length >= perContinent) break;
      const crowded = chosen.some(
        (q) => Math.hypot(p.u - q.u, p.v - q.v) < C.spacing,
      );
      if (!crowded) chosen.push(p);
    }
    chosen.sort((a, b) => fromHome(a) - fromHome(b));
    return chosen.map((p) => ({ ...p, continent: i }));
  });
  for (let k = 0; k < perContinent; k++) {
    for (const list of lists) {
      const p = list[k];
      if (p) addCity(OVERSEAS, p.u, p.v, random, { continent: p.continent });
    }
  }
}

// 線分 a–b が、ずっと陸の上か
function overLand(a, b) {
  for (let k = 0; k <= 24; k++) {
    const t = k / 24;
    if (!isLand(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.01)) {
      return false;
    }
  }
  return true;
}

// 都市の並び list（大陸の都市か、ほかの大陸の都市）の道: 道の先の都市は、はじまりの土地の
// 道の外の端から。ほかの都市は、先に生まれた都市のうち、陸の上を通って行けるいちばん近い都市から
function seedLinks(list) {
  for (const city of list) {
    const b = [city.u, city.v];
    let a = city.road?.b ?? null;
    let parent = null;
    if (!a) {
      const earlier = list
        .slice(0, city.index)
        .filter((other) => overLand([other.u, other.v], b))
        .sort(
          (p, q) =>
            Math.hypot(p.u - city.u, p.v - city.v) -
            Math.hypot(q.u - city.u, q.v - city.v),
        );
      parent = earlier[0] ?? null;
      if (parent) a = [parent.u, parent.v];
    }
    if (!a) continue;
    const link = { a, b, site: city };
    link.bridges = findBridges(link);
    LINKS.push(link);
    addGate(city, a);
    if (parent) addGate(parent, b);
  }
}

// ----- 航路 -----

// 船が通れる海か（陸から離れていて、氷の上ではない）
function navigable(u, v, sea = EARTH.routes.sea) {
  return landAt(u, v) < sea && iceAt(u, v) < -1;
}

// 2点のあいだを、まっすぐ船で行けるか
function seaLine([au, av], [bu, bv]) {
  const n = Math.ceil(Math.hypot(bu - au, bv - av) / 0.05);
  for (let k = 0; k <= n; k++) {
    const t = k / Math.max(1, n);
    if (!navigable(au + (bu - au) * t, av + (bv - av) * t, 0)) return false;
  }
  return true;
}

// 都市 a から都市 b への、海の上の道（[u, v] の並び。見つからなければ null）。
// 地球を config の routes.grid ごとの升に分け、それぞれの都市にいちばん近い海の升のあいだを、
// 海の升だけを通ってたどり（幅優先の探索）、まっすぐ行ける所はまっすぐにして、角を削る
function seaPath(a, b) {
  const step = EARTH.routes.grid;
  const { extent } = EARTH;
  const cols = Math.round((extent.u[1] - extent.u[0]) / step);
  const rows = Math.round((extent.v[1] - extent.v[0]) / step);
  const centerOf = (id) => [
    extent.u[0] + ((id % cols) + 0.5) * step,
    extent.v[0] + (Math.floor(id / cols) + 0.5) * step,
  ];
  const open = (i, j) =>
    i >= 0 &&
    j >= 0 &&
    i < cols &&
    j < rows &&
    navigable(...centerOf(j * cols + i));
  // 都市のいちばん近くの海の升
  const nearestSea = (site) => {
    const ci = Math.floor((site.u - extent.u[0]) / step);
    const cj = Math.floor((site.v - extent.v[0]) / step);
    for (let r = 0; r < 25; r++) {
      let best = null;
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          if (!open(i, j)) continue;
          const [u, v] = centerOf(j * cols + i);
          const d = Math.hypot(u - site.u, v - site.v);
          if (!best || d < best.d) best = { id: j * cols + i, d };
        }
      }
      if (best) return best.id;
    }
    return null;
  };
  const start = nearestSea(a);
  const goal = nearestSea(b);
  if (start === null || goal === null) return null;
  const from = new Int32Array(cols * rows).fill(-1);
  from[start] = start;
  const queue = [start];
  for (let q = 0; q < queue.length && from[goal] < 0; q++) {
    const id = queue[q];
    const i = id % cols;
    const j = Math.floor(id / cols);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const [ni, nj] = [i + di, j + dj];
        const next = nj * cols + ni;
        if ((di || dj) && open(ni, nj) && from[next] < 0) {
          from[next] = id;
          queue.push(next);
        }
      }
    }
  }
  if (from[goal] < 0) return null;
  const cells = [];
  for (let id = goal; id !== start; id = from[id]) cells.push(centerOf(id));
  cells.push(centerOf(start));
  cells.reverse();
  // まっすぐ行ける所は、まっすぐにする
  const straight = [cells[0]];
  let k = 0;
  while (k < cells.length - 1) {
    let far = k + 1;
    for (let m = cells.length - 1; m > k + 1; m--) {
      if (seaLine(cells[k], cells[m])) {
        far = m;
        break;
      }
    }
    straight.push(cells[far]);
    k = far;
  }
  // 角を2回削る（チャイキンの方法）
  let points = straight;
  for (let pass = 0; pass < 2; pass++) {
    const next = [points[0]];
    for (let m = 0; m < points.length - 1; m++) {
      const [p, q] = [points[m], points[m + 1]];
      next.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      next.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    next.push(points[points.length - 1]);
    points = next;
  }
  return points;
}

// 航路: ほかの大陸ごとに、その大陸の最初の都市と、はじまりの大陸のいちばん近い都市を結ぶ
// （はじまりの大陸の都市は、はじまりの土地の都市と、中世までに生まれる大陸の都市から選ぶ）
function seedRoutes() {
  const ports = [...SITES, ...CITIES.slice(0, WORLD.cities.most[2])];
  const firsts = OVERSEAS.filter(
    (city) =>
      !OVERSEAS.some(
        (o) => o.continent === city.continent && o.index < city.index,
      ),
  );
  for (const city of firsts) {
    const port = ports
      .map((p) => ({ p, d: Math.hypot(p.u - city.u, p.v - city.v) }))
      .sort((x, y) => x.d - y.d)[0].p;
    const points = seaPath(port, city);
    if (!points) continue;
    let length = 0;
    for (let m = 1; m < points.length; m++) {
      const du = (points[m][0] - points[m - 1][0]) * REGION.width;
      const dv = (points[m][1] - points[m - 1][1]) * REGION.height;
      length += Math.hypot(du, dv);
    }
    ROUTES.push({ points, city, length });
  }
}

// 航路 route の上の位置 t（0〜1。長さの割合）の点 [u, v] と、進む向き（ラジアン。世界の座標で）
export function routePoint(route, t) {
  const { points } = route;
  let left = Math.min(1, Math.max(0, t)) * route.length;
  for (let m = 1; m < points.length; m++) {
    const du = (points[m][0] - points[m - 1][0]) * REGION.width;
    const dv = (points[m][1] - points[m - 1][1]) * REGION.height;
    const d = Math.hypot(du, dv);
    if (left <= d || m === points.length - 1) {
      const k = d > 0 ? Math.min(1, left / d) : 0;
      return {
        u: points[m - 1][0] + (points[m][0] - points[m - 1][0]) * k,
        v: points[m - 1][1] + (points[m][1] - points[m - 1][1]) * k,
        angle: Math.atan2(dv, du),
      };
    }
    left -= d;
  }
  const [u, v] = points[points.length - 1];
  return { u, v, angle: 0 };
}

// ----- 町 -----

// 畑 field の上か（まわりの少しのすき間も含める）
export function onField(field, u, v) {
  const { u0, u1, v0, v1 } = field.box;
  return u > u0 && u < u1 && v > v0 && v < v1;
}

// 大地の見た目 look のとき、はじまりの土地で木が生えている所か: 川から離れていて、人が住む都市・
// その畑（村から）・道（都市から）から離れている所。人が住む所が広がると、そこの森は切り開かれる。
// shift（地図の座標）は、都市から離れているかを調べる場所のずらし方（切り開かれた所を外へ不規則に広げ、
// 縁を丸くそろえない）
export function isOpenLand(u, v, look, shift = [0, 0]) {
  if (riverGap(u, v) < 0.02) return false;
  const sites = sitesInLook(look);
  const shifted = shift[0] !== 0 || shift[1] !== 0;
  const near = (site) =>
    siteDistance(site, u, v) < 1.5 ||
    (shifted && siteDistance(site, u + shift[0], v + shift[1]) < 1.85);
  if (sites.some(near)) return false;
  const farms = look >= FARMING ? sites.flatMap((site) => site.fields) : [];
  if (farms.some((field) => onField(field, u, v))) return false;
  if (look < CITY) return true;
  return !ROADS.some((road) => segmentDistance([u, v], road.a, road.b) < 0.025);
}

// 大地の見た目 look で建物のある、はじまりの土地の都市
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

// 大地の見た目 look・建物の数 total のときの、はじまりの土地の町: 都市ごとの
// { site, places（建物を建てる区画。中心に近い順）, extra, fields（使う畑） }。
// extra は区画からあふれた建物の割合（現代の見た目では、その分ビルを高くする）
export function townAt(look, total) {
  const sites = sitesInLook(look);
  const counts = shareAmong(sites, total);
  return sites.map((site, i) =>
    partOf(site, look === 0 ? site.camp : site.lots, counts[i], look),
  );
}

// 都市 site の町（townAt の1つ分）。all は建物を建てる区画、count は建物の数
function partOf(site, all, count, look) {
  const fields = Math.ceil(count / WORLD.fields.perBuildings);
  return {
    site,
    places: all.slice(0, count),
    extra: Math.max(0, count - all.length) / Math.max(1, all.length),
    fields: look >= FARMING ? site.fields.slice(0, fields) : [],
  };
}

// 文明 civ（civ.js の civilizationAt）のときの、大陸の都市の数。
// 人口が増えると、はじまりの土地に近い順に生まれる（時代ごとの上限まで）
export function cityCount(civ) {
  const { base, perLog, most } = WORLD.cities;
  const cap = most[Math.min(civ.current.era, most.length - 1)];
  const n = Math.floor(perLog * Math.log(Math.max(1, civ.population / base)));
  return Math.max(0, Math.min(CITIES.length, cap, n));
}

// 文明 civ のときの、ほかの大陸の都市の数（近代から。人口が増えると、生まれる順に増える）
export function overseasCount(civ) {
  const { base, perLog, most } = WORLD.cities.overseas;
  const cap = most[Math.min(civ.current.era, most.length - 1)];
  const n = Math.floor(perLog * Math.log(Math.max(1, civ.population / base)));
  return Math.max(0, Math.min(OVERSEAS.length, cap, n));
}

// 文明 civ のときに人が住んでいる、大陸の都市とほかの大陸の都市
function citiesAt(civ) {
  return [
    ...CITIES.slice(0, cityCount(civ)),
    ...OVERSEAS.slice(0, overseasCount(civ)),
  ];
}

// 文明 civ のときの町: はじまりの土地の町（townAt）に、大陸の都市とほかの大陸の都市の町を
// 続けたもの。それらの建物の数は、はじまりの土地の建物の数に、都市ごとの割合を掛けて決める
export function townsAt(civ) {
  const home = townAt(civ.look, civ.buildings);
  const cities = citiesAt(civ).map((city) => {
    const count = Math.max(2, Math.round(civ.buildings * city.weight));
    return partOf(city, city.lots, count, civ.look);
  });
  return [...home, ...cities];
}

// 文明 civ のときの道（都市の見た目から）: はじまりの土地の道と、人が住む都市への道
export function roadsAt(civ) {
  if (civ.look < CITY) return [];
  const living = new Set(citiesAt(civ));
  return [...ROADS, ...LINKS.filter((link) => living.has(link.site))];
}

// 文明 civ のときの航路（行き先の都市に人が住んでいるもの）
export function routesAt(civ) {
  const count = overseasCount(civ);
  return ROUTES.filter((route) => route.city.index < count);
}
