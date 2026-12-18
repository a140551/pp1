// 市街地（近代から）: はじまりの土地の都市と大陸の都市のまわりの平野に、アイソメの向きにそろえた
// 街区の格子を広げ、街区ごとに建てるもの（郊外の家・団地・ビル・れんがの長屋・工場・公園・畑）を決める。
// 時代が進むほど広がり、未来には平野がすべて市街地になる。描かずに計算だけ
// （ground.js が地面の区画ごとに、通りと建物の形の絵を並べて描く）。
// 街区の座標はアイソメの格子 U ＝ y ＋ x/2、V ＝ y − x/2（x・y は世界の座標）
import { CONFIG } from "./config.js";
import {
  SITES,
  CITIES,
  OVERSEAS,
  ROADS,
  LINKS,
  isLand,
  isOpenLand,
  riverGap,
  segmentDistance,
  siteDistance,
} from "./map.js";
import { inRange } from "./planet.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const URBAN = WORLD.urban;
const W = REGION.width;
const H = REGION.height;
const K = WORLD.town.scale; // 建物の形を何倍にして建てるか（町と同じ）

// 時代（config の eras の順）
const INDUSTRIAL = 4;
const MODERN = 5; // 現代
const FUTURE = 6;

// 0〜1 の決まった数（街区 i・j と番号 k から）
function hash(i, j, k = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// なめらかな起伏（0〜1）
function smoothNoise(x, y, k) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const s = (t) => t * t * (3 - 2 * t);
  const a = hash(i, j, k);
  const b = hash(i + 1, j, k);
  const c = hash(i, j + 1, k);
  const d = hash(i + 1, j + 1, k);
  const ux = s(fx);
  const uy = s(fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// 市街地を作る。terrain は planet.js の地形、heightAt(u, v) は地面の高さ（relief.js）
// 戻り値は { blocksIn(rect, age), covered(x, y, age), setCities(cities, overseas), version,
//   farGrid, farCell(i, j, age), farCorners(i, j) }
// ・blocksIn: 世界の座標の範囲 rect に中心がある街区の並び
//   { i, j, U, V（まんなか）, x, y（まんなかの世界の座標）, z（地面の高さ）, k（都会の度合い 0〜1）,
//     kind（街区の使い方）, lots（建物: { U, V（まんなか）, shape（形の名前）, size（[幅, 奥行き]。
//     形の座標）, variant（形の違いの番号）, h（高さの段） }）, pave（舗装するか）, crop（畑の色の番号） }
// ・covered: 世界の座標 (x, y) が、時代 age の市街地の街区の中か（木を生やさない）
// ・farGrid・farCell・farCorners: 遠くから見るときの粗い升目（earth.js が世界地図に灰色の広がりとして描く）
export function makeUrban(terrain, heightAt) {
  const { elevation, levels } = terrain;
  const B = URBAN.block;
  const origin = SITES[0];
  const ox = origin.u * W;
  const oy = origin.v * H;
  const cu = oy + ox / 2 - B / 2;
  const cv = oy - ox / 2 - B / 2;
  const cache = new Map();
  // 今ある大陸の都市とほかの大陸の都市（setCities で数を決める。はじめは全部）
  let living = [...CITIES, ...OVERSEAS];
  let counts = "";
  let version = 0; // 都市の数が変わるたびに増やす（描いた絵を描き直す目印）

  // 大陸の都市の数 cities と、ほかの大陸の都市の数 overseas（map.js の cityCount・overseasCount）を決める。
  // 変わったら覚えた街区を捨てて、true を返す
  function setCities(cities, overseas) {
    const key = `${cities},${overseas}`;
    if (key === counts) return false;
    counts = key;
    living = [...CITIES.slice(0, cities), ...OVERSEAS.slice(0, overseas)];
    cache.clear();
    version++;
    return true;
  }

  // 街区 (i, j) のまんなかの世界の座標
  const centerOf = (i, j) => {
    const U = cu + (i + 0.5) * B;
    const V = cv + (j + 0.5) * B;
    return { U, V, x: U - V, y: (U + V) / 2 };
  };

  // 点 (u, v)（地図の座標）が、市街地にしてよい平野か
  function plain(u, v) {
    if (!inRange(WORLD.earth.extent, u, v)) return false;
    if (!isLand(u, v, URBAN.shore)) return false;
    if (riverGap(u, v) < URBAN.river) return false;
    if (terrain.ice(u, v) > -1) return false;
    return elevation(u, v) < levels.highland;
  }

  // はじまりの土地の都市ごとの市街地の広さの割合（大きな都市ほど広い。いちばん大きな都市を 1 とする）
  const heaviest = Math.max(...SITES.map((site) => site.weight ?? 1));
  const siteReach = SITES.map((site) => Math.sqrt((site.weight ?? 1) / heaviest));

  // 時代 age の、点 (u, v) の都会の度合い（0 なら市街地でない。1 に近いほど都心）
  function urbanity(u, v, age, i, j) {
    const [rHome, rCity, floor] = URBAN.reach[age - INDUSTRIAL];
    let k = 0;
    SITES.forEach((site, n) => {
      k = Math.max(k, 1 - siteDistance(site, u, v) / (rHome * siteReach[n]));
    });
    for (const site of living) {
      if (Math.abs(site.u - u) > site.rx * rCity || Math.abs(site.v - v) > site.ry * rCity) continue;
      k = Math.max(k, (1 - siteDistance(site, u, v) / rCity) * URBAN.cityShare);
    }
    k = Math.max(k, floor);
    // 縁をなめらかに不規則にする
    k += (smoothNoise(i / 4, j / 4, 3) - 0.5) * URBAN.ragged;
    return k;
  }

  // 都市の町（区画に建てる建物）がある所か
  function inTown(u, v) {
    if (SITES.some((site) => siteDistance(site, u, v) < URBAN.townGap)) return true;
    return living.some((site) => siteDistance(site, u, v) < URBAN.cityGap);
  }

  // 道（都市のあいだの道と、大陸の都市を結ぶ道）が、点 (u, v) から gap より近くを通るか
  function nearRoad(u, v, gap) {
    for (const road of ROADS) if (segmentDistance([u, v], road.a, road.b) < gap) return true;
    for (const link of LINKS) if (segmentDistance([u, v], link.a, link.b) < gap) return true;
    return false;
  }

  // 街区 (i, j) の、時代 age の中身（市街地でなければ null）
  function blockAt(i, j, age) {
    if (age < INDUSTRIAL) return null;
    const key = `${i},${j},${age}`;
    if (cache.has(key)) return cache.get(key);
    const block = makeBlock(i, j, age);
    if (cache.size > URBAN.cache) cache.delete(cache.keys().next().value);
    cache.set(key, block);
    return block;
  }

  function makeBlock(i, j, age) {
    const c = centerOf(i, j);
    const u = c.x / W;
    const v = c.y / H;
    const k = urbanity(u, v, age, i, j);
    if (k <= URBAN.edge) return null;
    // 街区の四隅とまんなかが平野で、坂がゆるいこと
    const half = (B / 2) * 0.9;
    const corners = [
      [c.U - half, c.V - half],
      [c.U + half, c.V - half],
      [c.U + half, c.V + half],
      [c.U - half, c.V + half],
    ].map(([U, V]) => [(U - V) / W, (U + V) / 2 / H]);
    // まんなかと、四隅のうち3つ以上が平野であること（水にかかる建物は、あとで1つずつ除く）
    if (!plain(u, v) || corners.filter(([a, b]) => plain(a, b)).length < 3) return null;
    if (inTown(u, v) || nearRoad(u, v, URBAN.road)) return null;
    const home = inRange(REGION.extent, u, v);
    // 近代のはじまりの土地では、畑と川のそばには建てない（畑は land.js が描く）。
    // 現代からは、市街地にかかる畑を world.js が描かない（市街地が畑に代わる）
    if (home && age < MODERN && !isOpenLand(u, v, URBAN.look)) return null;
    const zs = corners.map(([a, b]) => heightAt(a, b));
    const z = heightAt(u, v);
    if (Math.max(...zs) - Math.min(...zs) > URBAN.slope) return null;
    const block = { i, j, U: c.U, V: c.V, x: c.x, y: c.y, z, k, lots: [], pave: false, crop: -1, kind: "" };
    fill(block, age, (n) => hash(i, j, n + age * 31));
    // 水と道にかかる建物は除く（道が建物の下を通らないように）
    block.lots = block.lots.filter((lot) => {
      const a = (lot.U - lot.V) / W;
      const b = (lot.U + lot.V) / 2 / H;
      return plain(a, b) && !nearRoad(a, b, URBAN.roadLot);
    });
    return block;
  }

  // 街区の中身を決める（建物の座標は街区のまんなかから。形の座標の大きさ）
  function fill(block, age, h) {
    const { k } = block;
    const n0 = age - INDUSTRIAL;
    const farm = URBAN.farm[n0];
    const core = URBAN.core[n0];
    const flats = URBAN.flats[n0];
    const inner = (B / K) / 2 - URBAN.street / K - 0.6; // 街区の中の広さの半分（形の座標）
    const lot = (du, dv, shape, size, variant, hq = 0) =>
      block.lots.push({ U: block.U + du * K, V: block.V + dv * K, shape, size, variant, h: hq });
    const pick = (n, m) => Math.floor(h(n) * m);
    const future = age === FUTURE;
    // 畑の街区（市街地の外れ）
    if (k < farm && age < FUTURE) {
      block.kind = "farm";
      block.crop = pick(1, 5);
      return;
    }
    if (age === INDUSTRIAL) {
      // 近代: れんがの長屋の並び・工場・倉庫
      if (k > URBAN.factory && h(2) < 0.18) {
        block.kind = "factory";
        block.pave = true;
        lot(0, -inner * 0.45, "factory", [inner * 1.7, inner * 0.9], pick(3, 4));
        lot(0, inner * 0.5, "warehouse", [inner * 1.6, inner * 0.7], pick(4, 4));
        return;
      }
      block.kind = "rows";
      const rows = k > 0.45 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        const dv = -inner + ((r + 0.5) * 2 * inner) / rows;
        if (k < 0.45 && h(10 + r) < 0.35) continue;
        lot(0, dv, "rows", [inner * 1.85, Math.min(9, (2 * inner) / rows - 1.2)], pick(5 + r, 6));
      }
      return;
    }
    // 現代・未来
    if (h(2) < URBAN.parks) {
      block.kind = "park";
      lot(0, 0, "park", [inner * 2, inner * 2], pick(3, 4));
      return;
    }
    if (future && k < farm && h(4) < 0.5) {
      block.kind = "solar";
      lot(0, 0, "solar", [inner * 2, inner * 2], pick(3, 3));
      return;
    }
    if (k > core) {
      // 都心: 2 × 2 のビル（都心ほど高い）
      block.kind = "core";
      block.pave = true;
      const q = inner / 2;
      if (future && h(6) < 0.12) {
        lot(0, 0, "twist", [inner * 2, inner * 2], pick(7, 4), Math.min(3, Math.floor(k * 4)));
        return;
      }
      if (future && h(6) < 0.2) {
        lot(0, 0, "dome", [inner * 2, inner * 2], pick(7, 3));
        return;
      }
      for (let a = 0; a < 2; a++) {
        for (let b = 0; b < 2; b++) {
          const n = 20 + a * 2 + b;
          const shape = future && h(n) < 0.12 ? "farmTower" : h(n) < 0.3 ? "glass" : "office";
          lot((a - 0.5) * inner, (b - 0.5) * inner, shape, [q * 2 - 1.6, q * 2 - 1.6], pick(n + 5, 5), Math.min(3, Math.floor(((k - core) / (1 - core)) * 4)));
        }
      }
      return;
    }
    if (!future && k > flats && h(3) < 0.35) {
      // 団地
      block.kind = "flats";
      for (let b = 0; b < 2; b++) {
        lot(0, (b - 0.5) * inner, "flats", [inner * 1.75, inner * 0.55], pick(8 + b, 4));
      }
      return;
    }
    // 郊外: 3 × 3 の家（まんなかは空けて、外れほど間引く）
    block.kind = "suburb";
    const s = (2 * inner) / 3;
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        if (a === 1 && b === 1) continue;
        const n = 40 + a * 3 + b;
        if (h(n) < (flats - k) * 1.6) continue;
        lot((a - 1) * s, (b - 1) * s, "house", [s - 0.8, s - 0.8], pick(n + 9, 8));
      }
    }
  }

  // 範囲 rect（世界の座標）に中心がある街区
  function blocksIn(rect, age) {
    if (age < INDUSTRIAL) return [];
    const out = [];
    // rect の四隅を U・V に直して、格子の範囲を求める
    const pts = [
      [rect.x, rect.y],
      [rect.x + rect.width, rect.y],
      [rect.x, rect.y + rect.height],
      [rect.x + rect.width, rect.y + rect.height],
    ].map(([x, y]) => [y + x / 2, y - x / 2]);
    const us = pts.map((p) => p[0]);
    const vs = pts.map((p) => p[1]);
    const i0 = Math.floor((Math.min(...us) - cu) / B);
    const i1 = Math.floor((Math.max(...us) - cu) / B);
    const j0 = Math.floor((Math.min(...vs) - cv) / B);
    const j1 = Math.floor((Math.max(...vs) - cv) / B);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const c = centerOf(i, j);
        if (c.x < rect.x || c.x >= rect.x + rect.width || c.y < rect.y || c.y >= rect.y + rect.height) continue;
        const block = blockAt(i, j, age);
        if (block) out.push(block);
      }
    }
    return out;
  }

  // 世界の座標 (x, y) が、時代 age の市街地の街区の中か
  function covered(x, y, age) {
    if (age < INDUSTRIAL) return false;
    const U = y + x / 2;
    const V = y - x / 2;
    const i = Math.floor((U - cu) / B);
    const j = Math.floor((V - cv) / B);
    return blockAt(i, j, age) !== null;
  }

  // 遠くから見るときの市街地: 街区 2 × 2 ずつの粗い升目。地球全体の升目の範囲は farGrid、
  // 升目 (i, j) の都会の度合いは farCell（市街地でなければ 0）。升目の四隅の世界の座標は farCorners
  const S = B * URBAN.farCells;
  const earth = WORLD.earth.extent;
  const farGrid = (() => {
    const xs = earth.u.map((u) => u * W);
    const ys = earth.v.map((v) => v * H);
    const Us = [ys[0] + xs[0] / 2, ys[1] + xs[1] / 2];
    const Vs = [ys[0] - xs[1] / 2, ys[1] - xs[0] / 2];
    return {
      i0: Math.floor((Us[0] - cu) / S),
      i1: Math.ceil((Us[1] - cu) / S),
      j0: Math.floor((Vs[0] - cv) / S),
      j1: Math.ceil((Vs[1] - cv) / S),
    };
  })();

  function farCorners(i, j) {
    const U0 = cu + i * S;
    const V0 = cv + j * S;
    return [
      [U0, V0],
      [U0 + S, V0],
      [U0 + S, V0 + S],
      [U0, V0 + S],
    ].map(([U, V]) => [U - V, (U + V) / 2]);
  }

  function farCell(i, j, age) {
    if (age < INDUSTRIAL) return 0;
    const U = cu + (i + 0.5) * S;
    const V = cv + (j + 0.5) * S;
    const u = (U - V) / W;
    const v = (U + V) / 2 / H;
    const k = urbanity(u, v, age, i * URBAN.farCells, j * URBAN.farCells);
    if (k <= URBAN.farm[age - INDUSTRIAL] || !plain(u, v)) return 0;
    return k;
  }

  return {
    blocksIn,
    covered,
    setCities,
    get version() {
      return version;
    },
    block: B,
    farGrid,
    farCell,
    farCorners,
  };
}
