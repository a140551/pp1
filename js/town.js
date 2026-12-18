// アイソメの町: 都市の区画（map.js の makeLots）に、時代ごとの建物（iso-build.js などの形）を
// 1つずつ建て、街区のあいだの通りと広場を地面に描く。
// 建物は区画ごとの部品（Graphics）に、区画のまんなかを原点とする座標で描き、config の town.scale 倍にして
// 区画の場所（地面の高さの分だけ持ち上げた所）に置く。形の乱数は区画の seed から決めるので、
// 開くたびに同じ形になる
import { CONFIG } from "./config.js";
import { P, seed as seedIso, rnd, pick, circUV, fp } from "./iso.js";
import * as B from "./iso-build.js";
import * as B2 from "./iso-build2.js";
import * as X from "./iso-extra.js";
import { riverGap, isLand } from "./map.js";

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
// ギルドホール・段のある破風の家。まんなかは、中世は城、近世は時計塔のある市庁舎
function townLot(g, place, rect, b, out) {
  const { age, clock, index } = b;
  const [u0, v0, u1, v1] = rect;
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const medieval = age === MEDIEVAL;
  if (place.main) {
    if (medieval) {
      B.castle(g, mu, mv, 0, Math.min(u1 - u0, v1 - v0) / 40);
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
    if (place.seed < 0.5) B.tent(g, 0, 0, 0, 3 + place.seed * 1.2);
    else B.roundHut(g, 0, 0, 0, 3 + place.seed * 0.8, 0xa08060, 0xb89858);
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

// 雪の量 snow から、建物の形に渡す季節の名前（雪があれば冬）
export function seasonName(snow) {
  return snow > 0.3 ? "winter" : "summer";
}

