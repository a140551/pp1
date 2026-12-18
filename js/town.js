// アイソメの町: 都市の区画（map.js の makeLots）に、時代ごとの建物（iso-build.js などの形）を
// 1つずつ建て、街区のあいだの通りと広場を地面に描く。
// 建物は区画ごとの部品（Graphics）に、区画のまんなかを原点とする座標で描き、config の town.scale 倍にして
// 区画の場所（地面の高さの分だけ持ち上げた所）に置く。形の乱数は区画の seed から決めるので、
// 開くたびに同じ形になる
import { CONFIG } from "./config.js";
import { P, seed as seedIso, rnd, rr, pick, circUV, fp } from "./iso.js";
import { tree as isoTree } from "./iso-trees.js";
import * as B from "./iso-build.js";
import * as B2 from "./iso-build2.js";
import * as X from "./iso-extra.js";
import { riverGap, isLand, onField, siteDistance } from "./map.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const TOWN = WORLD.town;
const K = TOWN.scale;

// 大地の見た目の番号（config の eras[].look）と、時代の番号（config の eras の順）
const HUNTING = 0;
const FARMING = 1;
const CITY = 2;
const INDUSTRY = 3;
const ANCIENT = 1;
const MEDIEVAL = 2;
const FUTURE = 6;

// 時代（age）ごとの通りの色（アイソメの見本と同じ）
const STREET = [0xb8a47a, 0xb8a47a, 0xb8a47a, 0xa89a80, 0x8a8478, 0x55585e, 0xc8ccd0];
const PLAZA = [0xc8b88a, 0xc8b88a, 0xc8bca4, 0xc8bca4, 0xb8b0a0, 0xa8a8a8, 0xdde2e6];

// 区画 place の建物の部品を置く場所と、部品の中の座標から世界の座標への直し方
function frameOf(view, place) {
  const { x, y } = view.toWorld(place.u, place.v);
  return {
    x,
    y,
    at: (U, V, Z) => {
      const [px, py] = P(U, V, Z);
      return { x: x + px * K, y: y + py * K };
    },
  };
}

// 区画の四角（部品の中の座標）。野営地の小屋など、四角を持たない区画は小さな四角にする
function rectOf(place, size = 8) {
  if (!place.rect) return [-size / 2, -size / 2, size / 2, size / 2];
  return place.rect.map((t) => t / K);
}

// 区画の手前の角の高さ（重ねる順。手前ほど大きく、あとに描かれる）
export function lotDepth(view, place) {
  const { y } = view.toWorld(place.u, place.v);
  const [, , u1, v1] = rectOf(place);
  return y + ((u1 + v1) / 2) * K;
}

// 区画を少し内側に縮める（となりの建物とのすき間）
function inset([u0, v0, u1, v1], d) {
  return [u0 + d, v0 + d, u1 - d, v1 - d];
}

// 村の家: 区画の中に、小さな家を少しずらして建てる（格子にそろって見えないように）
function villageHouse(g, rect, season) {
  const [u0, v0, u1, v1] = rect;
  const mu = (u0 + u1) / 2 + (rnd() - 0.5) * 2;
  const mv = (v0 + v1) / 2 + (rnd() - 0.5) * 2;
  const k = rnd();
  if (k < 0.45) B.roundHut(g, mu, mv, 0, 2.8 + rnd() * 0.8);
  else if (k < 0.75) B2.longhouse(g, mu - 4.5, mv - 2.4, mu + 4.5, mv + 2.4, 0);
  else if (k < 0.88) B.granary(g, mu, mv, 0);
  else B.mudHouse(g, mu - 3.5, mv - 3, mu + 3.5, mv + 3, 0, 0xc8a070);
  if (season !== "winter" && rnd() < 0.3) {
    // 家のわきの小さな菜園
    const ring = circUV(mu + 5, mv + 3, 2.4, 2, 10);
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(...P(ring[i], ring[i + 1], 0.02));
    fp(g, pts, 0x6a8a3a, 0.6);
  }
}

// 古代: まんなかは段のある神殿、ほかは日干しれんがの家・中庭のある家・丸い小屋と、ときどき窯と井戸
function ancientLot(g, place, rect, index) {
  const [u0, v0, u1, v1] = rect;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  if (place.main) {
    B.ziggurat(g, mu, mv, 0, Math.min(u1 - u0, v1 - v0) / 34);
    return;
  }
  const wc = pick([0xc8a070, 0xd0aa78, 0xb89464, 0xd8b888]);
  const k = rnd();
  if (index % 11 === 5) B2.kiln(g, mu, mv, 0);
  else if (index % 13 === 7) B2.well(g, mu, mv, 0);
  else if (k < 0.25) B.roundHut(g, mu, mv, 0, 3.2 + rnd() * 0.6);
  else if (k < 0.5) B2.courtyardHouse(g, u0, v0, u1, v1, 0, wc);
  else B.mudHouse(g, u0 + 0.6, v0 + 0.6, u1 - 0.6, v1 - 0.6, 0, wc);
}

// 中世・近世: 通りに面した家（中世は木組みと石、近世はしっくい・れんが）と、宿屋・鍛冶屋・
// ギルドホール・段のある破風の家。まんなかは、中世は尖塔のある教会、近世は時計塔のある市庁舎
function townLot(g, place, rect, b, out) {
  const { age, clock, index } = b;
  const [u0, v0, u1, v1] = rect;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const medieval = age === MEDIEVAL;
  if (place.main) {
    if (medieval) {
      // 尖塔のある教会（奥の半分。手前は広場）
      B.church(g, u0 + 3, v0 + 6, u1 - 2, v1 - 10, 0, 0xd8cfbe, true);
      return;
    }
    // 市庁舎（手前の半分）と、奥の市場の屋台
    const hall = [u0 + 2, v0 + (v1 - v0) * 0.35, u1 - 2, v1 - 2];
    for (let k = 0; k < 4; k++) {
      const u = u0 + 3 + (k % 2) * ((u1 - u0) / 2);
      const v = v0 + 3 + Math.floor(k / 2) * 5;
      B.stall(g, u, v, 0);
    }
    B.townHall(g, ...hall, 0, clock ? null : 0.8);
    if (clock) {
      // 時計の文字盤（iso-build.js の townHall と同じ所）
      const cu = (hall[0] + hall[2]) / 2;
      const tv = hall[3] - 3 + 3 + 0.05;
      out.clock = { ...b.frame.at(cu, tv, 11 + 10), r: 2 * K * 0.95 };
    }
    return;
  }
  const L = inset(rect, 0.4);
  const k = rnd();
  if (index % 17 === 3) return B2.inn(g, ...L, 0);
  if (index % 19 === 9) return B2.smithy(g, ...L, 0);
  if (index % 23 === 11 && u1 - u0 > 8) return B2.guildHall(g, ...L, 0);
  if (!medieval && index % 29 === 13) return B2.domeChurch(g, ...L, 0);
  if (k > (medieval ? 0.88 : 0.72)) return B2.stepGableHouse(g, ...L, 0);
  const style = medieval
    ? pick(["timber", "timber", "stone"])
    : pick(["plaster", "plaster", "brick", "timber"]);
  const floors = medieval ? (rnd() < 0.7 ? 2 : 1) : rnd() < 0.5 ? 3 : 2;
  B.townHouse(g, ...L, 0, style, floors);
}

// 近代: れんがの長屋・テラスハウス・工場（煙突の煙）・倉庫・パブ・礼拝堂・作業場と、
// まんなかの市場の建物
function industryLot(g, place, rect, b, out) {
  const { index } = b;
  const [u0, v0, u1, v1] = rect;
  const L = inset(rect, 0.3);
  if (place.main) {
    B.marketHall(g, u0 + 1, v0 + 1, u1 - 1, v1 - 1, 0);
    return;
  }
  if (index % 4 === 2) {
    B.factory(g, ...L, 0);
    const cu = L[0] + 1.6;
    const cv = L[1] + 1.6;
    B.chimney(g, cu, cv, 0, 22, false);
    out.smoke = b.frame.at(cu, cv, 23);
    return;
  }
  if (index % 13 === 5) return B2.pub(g, ...L, 0);
  if (index % 17 === 8) return B2.chapel(g, ...L, 0, u1 - u0 >= v1 - v0);
  if (index % 11 === 7) return B2.workshop(g, ...L, 0);
  if (index % 19 === 10) return B.warehouse(g, ...L, 0);
  if (index % 23 === 1) return B.bank(g, ...L, 0);
  if (rnd() < 0.5) return B.rowHouses(g, ...L, 0, Math.max(2, Math.round((u1 - u0) / 4)));
  B2.terrace(g, ...L, 0);
}

// 現代・未来: まんなかほど高いビル（区画からあふれた分 extra だけ、さらに高く）と、ホテル・
// 団地・病院・店。未来はガラスの塔・ねじれた塔・球のある塔・垂直農場・ドーム
function modernLot(g, place, rect, b, out) {
  const { age, index, extra, season } = b;
  const [u0, v0, u1, v1] = rect;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const L = inset(rect, 0.5);
  const future = age >= FUTURE;
  const core = Math.max(0, 1 - place.r) * (1 + extra);
  let top = null;
  if (place.main) {
    if (future) {
      B.arcology(g, u0 + 1, v0 + 1, u1 - 1, v1 - 1, 0);
    } else {
      B2.setbackTower(g, u0 + 4, v0 + 4, u1 - 4, v1 - 4, 0, 90 + 40 * extra);
      top = 90 + 40 * extra;
    }
  } else if (future && index % 9 === 4) {
    B.twistTower(g, mu, mv, 0, Math.min(u1 - u0, v1 - v0) * 0.4, 60 + 80 * core);
    top = 60 + 80 * core;
  } else if (future && index % 11 === 6) {
    B.sphereTower(g, mu, mv, 0, Math.min(u1 - u0, v1 - v0) * 0.42, 30 + 40 * core);
  } else if (future && index % 13 === 8) {
    B.verticalFarm(g, ...L, 0);
  } else if (future && place.r > 0.62 && index % 4 === 3) {
    B.dome(g, mu, mv, 0, Math.min(u1 - u0, v1 - v0) * 0.48);
  } else if (!future && index % 13 === 5) {
    B2.hotel(g, ...L, 0);
  } else if (!future && index % 17 === 9) {
    B.apartmentSlab(g, ...L, 0);
  } else if (!future && place.r > 0.6 && index % 7 === 3) {
    B2.conbini(g, ...L, 0);
  } else if (!future && place.r > 0.7 && index % 5 === 1) {
    B.suburbHouse(g, ...L, 0, season);
  } else {
    top = B.modernBld(g, ...L, 0, core, future);
  }
  if (top !== null && top > 40) out.beacon = b.frame.at(mu, mv, top + 1);
}

// 区画 place に建物を1つ描く。b は { era（大地の見た目）, age, clock, index, extra, season, view }。
// 戻り値は動くものの位置（世界の座標）: { smoke }（煙突）・{ beacon }（赤い灯）・{ clock }（時計の文字盤）
export function drawLot(g, place, b) {
  const frame = frameOf(b.view, place);
  g.position.set(frame.x, frame.y);
  g.scale.set(K);
  seedIso(Math.floor(place.seed * 2147483647) + b.age * 7919);
  const rect = rectOf(place);
  const out = {};
  const ctx = { ...b, frame };
  const { era, age, season } = b;
  if (era === HUNTING) {
    B.tent(g, 0, 0, 0, 2.8 + place.seed * 0.8, [0xb09060, 0xa88a5a, 0xc0a070][Math.floor(place.seed * 3)]);
  } else if (era === FARMING) {
    villageHouse(g, rect, season);
  } else if (era === CITY && age <= ANCIENT) {
    ancientLot(g, place, rect, b.index);
  } else if (era === CITY) {
    townLot(g, place, rect, ctx, out);
  } else if (era === INDUSTRY) {
    industryLot(g, place, rect, ctx, out);
  } else {
    modernLot(g, place, rect, ctx, out);
  }
  return out;
}

// 焼けたり壊れたりして、まだ建て直されていない区画: 焦げた跡か、水につかった跡
export function drawLotRuin(g, place, { view, cause }) {
  const frame = frameOf(view, place);
  g.position.set(frame.x, frame.y);
  g.scale.set(K);
  seedIso(Math.floor(place.seed * 2147483647) + 31);
  const L = inset(rectOf(place, 7), 0.6);
  if (cause === "flood") X.floodedHouse(g, ...L, 0, 1.2);
  else X.burntHouse(g, ...L, 0, 0);
}

// 地図の点か（川と海の上ではないか）
function dry(U, V) {
  const x = U - V;
  const y = (U + V) / 2;
  const u = x / REGION.width;
  const v = y / REGION.height;
  return riverGap(u, v) > 0.004 && isLand(u, v, 0.006);
}

// 都市 site の通りと広場を、地面の上に描く（places は建物のある区画）。
// 中世からは、建物のある街区のまわりに通りを引き、まんなかの街区を石畳の広場にする。
// 古代は、まんなかの広場だけ。通りの高さは、地面の高さ（view.toWorld）に合わせる
export function drawStreets(g, site, places, { era, age, view }) {
  if (era < CITY || places.length === 0) return;
  const Bk = TOWN.block;
  const half = TOWN.street / 2;
  const x = site.u * REGION.width;
  const y = site.v * REGION.height;
  const cu = y + x / 2;
  const cv = y - x / 2;
  // アイソメの点 (U, V) を、地面の高さを入れた世界の座標に
  const at = (U, V) => {
    const p = view.toWorld((U - V) / REGION.width, (U + V) / 2 / REGION.height);
    return [p.x, p.y];
  };
  const poly = (pts, color, alpha = 1) => {
    g.poly(pts.flatMap(([U, V]) => at(U, V))).fill({ color, alpha });
  };
  const plaza = PLAZA[Math.min(age, PLAZA.length - 1)];
  if (age <= ANCIENT) {
    const pts = circUV(cu, cv, 30, 27, 28);
    const ring = [];
    for (let i = 0; i < pts.length; i += 2) ring.push([pts[i], pts[i + 1]]);
    poly(ring, plaza, 0.8);
    return;
  }
  const color = STREET[Math.min(age, STREET.length - 1)];
  const blocks = new Map();
  for (const place of places) {
    if (place.block) blocks.set(place.block.join(","), place.block);
  }
  // 通りは、街区の4つの辺に沿った帯。川と海にかかる辺は描かない
  const seen = new Set();
  const edge = (a, b) => {
    const key = [a, b].map((p) => p.map((t) => Math.round(t)).join(":")).sort().join("|");
    if (seen.has(key)) return;
    seen.add(key);
    const steps = 4;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (!dry(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return;
    }
    const alongU = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const du = alongU ? 0 : half;
    const dv = alongU ? half : 0;
    poly(
      [
        [a[0] - du - (alongU ? half : 0), a[1] - dv - (alongU ? 0 : half)],
        [b[0] - du + (alongU ? half : 0), b[1] - dv + (alongU ? 0 : half)],
        [b[0] + du + (alongU ? half : 0), b[1] + dv + (alongU ? 0 : half)],
        [a[0] + du - (alongU ? half : 0), a[1] + dv - (alongU ? 0 : half)],
      ],
      color,
      0.95,
    );
  };
  for (const [i, j] of blocks.values()) {
    const u0 = cu - Bk / 2 + i * Bk;
    const v0 = cv - Bk / 2 + j * Bk;
    const u1 = u0 + Bk;
    const v1 = v0 + Bk;
    edge([u0, v0], [u1, v0]);
    edge([u0, v1], [u1, v1]);
    edge([u0, v0], [u0, v1]);
    edge([u1, v0], [u1, v1]);
  }
  // まんなかの広場（石畳の目地）
  if (blocks.has("0,0")) {
    const p0 = cu - Bk / 2 + half;
    const q0 = cv - Bk / 2 + half;
    const p1 = p0 + Bk - half * 2;
    const q1 = q0 + Bk - half * 2;
    poly([[p0, q0], [p1, q0], [p1, q1], [p0, q1]], plaza, 1);
    for (let k = 1; k < 6; k++) {
      const v = q0 + ((q1 - q0) * k) / 6;
      const [ax, ay] = at(p0, v);
      const [bx, by] = at(p1, v);
      g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 0.6, color: 0x8a8270, alpha: 0.35 });
    }
  }
}

// ----- 街区の中庭の木 -----

// 中世から近代までの都市の、建物のある街区の中庭（通りに面した区画の内側）に木を植える。
// add(depth) は、重ねる順 depth の新しい部品を返す。season は木の季節の名前
export function drawBlockTrees(add, site, places, { era, age, view, season }) {
  if (era < CITY || age <= ANCIENT || age > 4) return;
  const Bk = TOWN.block;
  const inner = Bk / 2 - TOWN.street / 2 - TOWN.depth - 3; // 中庭の広さの半分
  if (inner <= 2) return;
  const x = site.u * REGION.width;
  const y = site.v * REGION.height;
  const cu = y + x / 2;
  const cv = y - x / 2;
  const blocks = new Map();
  for (const place of places) {
    if (place.block && !place.main) blocks.set(place.block.join(","), place.block);
  }
  for (const [i, j] of blocks.values()) {
    seedIso(((i * 92821) ^ (j * 68917)) + Math.floor(site.u * 1e5));
    const n = 1 + Math.floor(rnd() * TOWN.yardTrees);
    for (let k = 0; k < n; k++) {
      const U = cu + i * Bk + rr(-inner, inner);
      const V = cv + j * Bk + rr(-inner, inner);
      const [u, v] = mapPoint(U, V);
      if (riverGap(u, v) < 0.01 || !isLand(u, v, 0.01)) continue;
      const p = view.toWorld(u, v);
      const g = add(p.y);
      g.position.set(p.x, p.y);
      g.scale.set(TOWN.treeScale);
      const type = rnd() < 0.15 ? "birch" : "broad";
      isoTree(g, 0, 0, 0, type, season, rr(0.85, 1.1));
    }
  }
}

// ----- 野営地（狩りの時代） -----

// 野営地の index 番目（count 張りのうち）のテントの場所: 焚き火（都市のまんなか）を囲む輪に並べる。
// place（区画）の seed で輪からの離れ方を少し変える。戻り値は place に場所を重ねた新しい区画（四角は持たない）
export function campPlace(site, place, index, count) {
  const x = site.u * REGION.width;
  const y = site.v * REGION.height;
  const a = (index / count) * Math.PI * 2 + 0.3;
  const r = (11 + 4 * place.seed + Math.max(0, count - 7) * 1.2) * K;
  const U = y + x / 2 + Math.cos(a) * r;
  const V = y - x / 2 + Math.sin(a) * r;
  const [u, v] = mapPoint(U, V);
  return { ...place, u, v, rect: null };
}

// 野営地の地面（踏み固めた所）と干し棚を置く。add(depth) は新しい部品を返す
export function drawCampGround(add, site, { view, count }) {
  const p = view.toWorld(site.u, site.v);
  const wide = 1 + Math.max(0, count - 7) * 0.1;
  const g = add(-1e7);
  g.position.set(p.x, p.y);
  g.scale.set(K);
  const disc = (ru, rv, c, a) => {
    const pts = circUV(0, 0, ru * wide, rv * wide, 20);
    const out = [];
    for (let k = 0; k < pts.length; k += 2) out.push(...P(pts[k], pts[k + 1], 0));
    fp(g, out, c, a);
  };
  disc(19, 17, 0xa89a6a, 0.55);
  disc(9, 8, 0x9a8a5a, 0.5);
  // 干し棚（焚き火の右奥）
  const [ru, rv] = [6, -8];
  const [, dy] = P(ru, rv, 0);
  const rack = add(p.y + dy * K);
  rack.position.set(p.x, p.y);
  rack.scale.set(K);
  B.dryingRack(rack, ru, rv, 0);
}

// ----- 城壁と門 -----

// アイソメの点 (U, V)（世界の座標の大きさ）の、地図の座標
function mapPoint(U, V) {
  return [(U - V) / REGION.width, (U + V) / 2 / REGION.height];
}

// 都市 site の城壁: 建物のある区画を囲む四角い壁（U と V に沿う辺）を建てる。
// 道が壁を横切る所は門の塔（道をまたぐアーチの通路）、角と、ところどころに丸い塔。
// 川と海の上には壁を建てず、両岸が陸の川の切れ目は、水の上をまたぐ水門で閉じる。
// 古代は日干しれんがの低い壁（門の塔はなく、道の所をあける）。
// 中世の、はじまりの土地の1つ目の都市（castle が true）は、壁の外に城を建てる（アイソメの見本と同じ）。
// 城を建てたら、木を除く円 { x, y, r }（世界の座標）を返す（ほかは null）。
// add(depth) は、重ねる順 depth の新しい部品（Graphics）を返す。roads は今ある道（map.js の roadsAt）
export function drawTownWall(add, site, places, roads, { age, view, castle = false }) {
  if (places.length === 0) return null;
  const W = TOWN.wall;
  const ancient = age <= ANCIENT;
  const stone = ancient ? W.mud : W.stone;
  const x = site.u * REGION.width;
  const y = site.v * REGION.height;
  const cu = y + x / 2;
  const cv = y - x / 2;
  // 壁の大きさ: 建物のある区画のいちばん外の角から、少し離す
  // 壁の広さ: U と V のそれぞれの向きの、まんなかから手前・奥までの長さ（向きごとに別に決める）
  const ext = [0, 0, 0, 0]; // [−U, +U, −V, +V]
  for (const place of places) {
    const [U, V] = [place.v * REGION.height + (place.u * REGION.width) / 2, place.v * REGION.height - (place.u * REGION.width) / 2];
    const [u0, v0, u1, v1] = place.rect ?? [0, 0, 0, 0];
    ext[0] = Math.max(ext[0], cu - (U + u0));
    ext[1] = Math.max(ext[1], U + u1 - cu);
    ext[2] = Math.max(ext[2], cv - (V + v0));
    ext[3] = Math.max(ext[3], V + v1 - cv);
  }
  const [a0, a1, b0, b1] = ext.map((e) => Math.ceil((e + W.gap) / W.step) * W.step);
  // 地面の高さ（世界の座標の大きさ）
  const heightAt = (U, V) => {
    const [u, v] = mapPoint(U, V);
    return view.flat(u, v).y - view.toWorld(u, v).y;
  };
  // (U0, V0) を原点とする部品を作り、部品の中の座標への直し方を渡して描く
  const piece = (U0, V0, front, draw) => {
    const [u, v] = mapPoint(U0, V0);
    const p = view.toWorld(u, v);
    const [fu, fv] = mapPoint(front[0], front[1]);
    const g = add(view.toWorld(fu, fv).y);
    g.position.set(p.x, p.y);
    g.scale.set(K);
    const h0 = heightAt(U0, V0);
    const local = (U, V) => [(U - U0) / K, (V - V0) / K];
    const zOf = (U, V) => (heightAt(U, V) - h0) / K;
    draw(g, local, zOf);
  };
  const ring = [
    [cu - a0, cv - b0],
    [cu + a1, cv - b0],
    [cu + a1, cv + b1],
    [cu - a0, cv + b1],
  ];
  const rw = W.road; // 道幅（部品の中の大きさ）
  const td = rw + 3.2; // 門の塔の奥行きの半分
  const hg = td * 1.5; // 門の塔の、壁に沿う長さの半分
  for (let k = 0; k < 4; k++) {
    const A = ring[k];
    const Bq = ring[(k + 1) % 4];
    const alongU = A[1] === Bq[1];
    const lo = Math.min(alongU ? A[0] : A[1], alongU ? Bq[0] : Bq[1]);
    const hi = Math.max(alongU ? A[0] : A[1], alongU ? Bq[0] : Bq[1]);
    const line = alongU ? A[1] : A[0];
    const at = (s) => (alongU ? [s, line] : [line, s]);
    // 門: 道（まっすぐな線）が、この辺を横切る所
    const gates = [];
    for (const road of roads) {
      const [au, av] = road.a;
      const [bu, bv] = road.b;
      const pa = [av * REGION.height + (au * REGION.width) / 2, av * REGION.height - (au * REGION.width) / 2];
      const pb = [bv * REGION.height + (bu * REGION.width) / 2, bv * REGION.height - (bu * REGION.width) / 2];
      const c0 = (alongU ? pa[1] : pa[0]) - line;
      const c1 = (alongU ? pb[1] : pb[0]) - line;
      if (c0 * c1 > 0 || c0 === c1) continue;
      const t = c0 / (c0 - c1);
      const s = (alongU ? pa[0] : pa[1]) + ((alongU ? pb[0] : pb[1]) - (alongU ? pa[0] : pa[1])) * t;
      if (s < lo + hg * K || s > hi - hg * K) continue;
      if (gates.some((q) => Math.abs(q - s) < hg * K * 2.2)) continue;
      gates.push(s);
    }
    // 門の所を抜いた、壁の区間
    let spans = [[lo, hi]];
    for (const s of gates) {
      const c0 = s - hg * K;
      const c1 = s + hg * K;
      spans = spans.flatMap(([x0, x1]) => {
        if (c1 <= x0 || c0 >= x1) return [[x0, x1]];
        const out = [];
        if (c0 > x0) out.push([x0, c0]);
        if (c1 < x1) out.push([c1, x1]);
        return out;
      });
    }
    for (const s of gates) {
      const [gu, gv] = at(s);
      if (!dry(gu, gv)) continue;
      const e = (alongU ? [hg, td] : [td, hg]).map((t) => t * K);
      piece(gu, gv, [gu + e[0], gv + e[1]], (g, local) => {
        const a = local(...at(s - hg * K));
        const b = local(...at(s + hg * K));
        if (ancient) {
          for (const p of [a, b]) B.tower(g, p[0], p[1], 0, 2.4, 6, stone, "flat", stone);
        } else {
          B2.gateHouse(g, a, b, 0, rw * 2, stone, W.roof, 12.5, td);
        }
      });
    }
    for (const [x0, x1] of spans) {
      const n = Math.max(1, Math.ceil((x1 - x0) / W.step));
      const wet = [];
      for (let i = 0; i < n; i++) {
        const [mu, mv] = at(x0 + ((x1 - x0) * (i + 0.5)) / n);
        wet.push(!dry(mu, mv));
      }
      for (let i = 0; i < n; i++) {
        const p0 = at(x0 + ((x1 - x0) * i) / n);
        const p1 = at(x0 + ((x1 - x0) * (i + 1)) / n);
        const front = [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1])];
        if (wet[i]) {
          // 両岸が陸の川の切れ目は水門で閉じる（切れ目の始まりで、まとめて描く）
          if (ancient || i === 0 || wet[i - 1]) continue;
          let j = i;
          while (j < n - 1 && wet[j + 1]) j++;
          if (j === n - 1) continue;
          const qa = p0;
          const qb = at(x0 + ((x1 - x0) * (j + 1)) / n);
          const qm = at(x0 + ((x1 - x0) * (i + j + 1)) / (2 * n));
          const [mu, mv] = mapPoint(...qm);
          if (!isLand(mu, mv, 0.006)) continue; // 海は閉じない
          piece(qa[0], qa[1], [Math.max(qa[0], qb[0]), Math.max(qa[1], qb[1])], (g, local, zOf) => {
            const zw = zOf(...qm) + 1;
            const zt = Math.max(zOf(...qa), zOf(...qb)) + 7.5;
            B2.waterGate(g, local(...qa), local(...qb), zw, zt, stone);
          });
          continue;
        }
        piece(p0[0], p0[1], front, (g, local, zOf) => {
          B.wallSeg(g, local(...p0), local(...p1), zOf(...p0), ancient ? 4.5 : 7.5, stone);
        });
        // 塔: 岸のきわと、ところどころ
        const shore = (i > 0 && wet[i - 1]) || (i < n - 1 && wet[i + 1]);
        if (!ancient && (shore || (i % 4 === 2 && i < n - 1))) {
          const q = shore && i > 0 && wet[i - 1] ? p0 : p1;
          piece(q[0], q[1], [q[0] + 4 * K, q[1] + 4 * K], (g) => {
            B.tower(g, 0, 0, 0, 3, 11, stone, "cone", W.roof);
          });
        }
      }
    }
    // 角の塔
    const [tu, tv] = A;
    if (dry(tu, tv)) {
      piece(tu, tv, [tu + 4 * K, tv + 4 * K], (g) => {
        if (ancient) B.tower(g, 0, 0, 0, 2.6, 6.5, stone, "flat", stone);
        else B.tower(g, 0, 0, 0, 3.8, 13, stone, "cone", W.roof);
      });
    }
  }
  if (!castle || age !== MEDIEVAL) return null;
  const spot = castleSpot(site, ring, roads, heightAt);
  if (!spot) return null;
  const [U, V] = spot;
  const R = W.castle.size * K;
  piece(U, V, [U + R, V + R], (g) => B.castle(g, 0, 0, 0));
  return { x: U - V, y: (U + V) / 2, r: R * W.castle.clear };
}

// 点 p から線分 a–b までの距離（U・V の座標）
function segmentGap([pu, pv], [au, av], [bu, bv]) {
  const du = bu - au;
  const dv = bv - av;
  const t = Math.max(0, Math.min(1, ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv || 1)));
  return Math.hypot(pu - (au + du * t), pv - (av + dv * t));
}

// 城を建てる所（U・V のまんなか）: 城壁 ring の4つの辺の外側に沿って候補を並べ、
// 乾いた平らな所で、畑と道にかからないもののうち、都市にいちばん近い所（画面の右の辺を少し選びやすくする）。
// なければ null
function castleSpot(site, ring, roads, heightAt) {
  const C = TOWN.wall.castle;
  const R = C.size * K; // 城の広がりの半分（世界の座標）
  const d = R + C.gap * K; // 壁から城のまんなかまで
  const [top, right, front, left] = ring; // 壁の四隅（−U−V・+U−V・+U+V・−U+V）
  // 辺ごとの [始まり, 終わり, 外への向き, 選びにくさ]（奥の右・手前の右・手前の左・奥の左の辺）
  const sides = [
    [top, right, [0, -1], 0],
    [right, front, [1, 0], 0.1],
    [front, left, [0, 1], 0.3],
    [left, top, [-1, 0], 0.3],
  ];
  const spots = [];
  for (const [a, b, [ou, ov], cost] of sides) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.floor((length - 2 * R) / (R / 2)));
    for (let k = 0; k <= n; k++) {
      const t = (R + ((length - 2 * R) * k) / n) / length;
      const U = a[0] + (b[0] - a[0]) * t + ou * d;
      const V = a[1] + (b[1] - a[1]) * t + ov * d;
      const [u, v] = mapPoint(U, V);
      spots.push({ at: [U, V], score: siteDistance(site, u, v) + cost });
    }
  }
  spots.sort((p, q) => p.score - q.score);
  const toUV = ([u, v]) => [v * REGION.height + (u * REGION.width) / 2, v * REGION.height - (u * REGION.width) / 2];
  const lines = roads.map((road) => [toUV(road.a), toUV(road.b)]);
  const fits = ([U, V]) => {
    const points = [
      [U, V],
      [U - R, V - R],
      [U + R, V - R],
      [U + R, V + R],
      [U - R, V + R],
    ];
    if (!points.every(([a, b]) => dry(a, b))) return false;
    const [u, v] = mapPoint(U, V);
    if (siteDistance(site, u, v) > C.reach) return false;
    const onFarm = ([a, b]) => {
      const [p, q] = mapPoint(a, b);
      return site.fields.some((field) => onField(field, p, q));
    };
    if (points.some(onFarm)) return false;
    if (lines.some(([a, b]) => segmentGap([U, V], a, b) < R + C.road * K)) return false;
    const hs = points.map(([a, b]) => heightAt(a, b));
    return Math.max(...hs) - Math.min(...hs) <= C.slope;
  };
  return spots.find((spot) => fits(spot.at))?.at ?? null;
}

// 雪の量 snow から、建物の形に渡す季節の名前（雪があれば冬）
export function seasonName(snow) {
  return snow > 0.3 ? "winter" : "summer";
}

