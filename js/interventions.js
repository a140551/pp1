// 神の介入: 起こす場所の決まり・記録と、文明への影響を計算する（描かない）。
// 影響は、記録と今の時刻から毎回計算し直す（フレーム数やタイマーは数えない）。
// 記録には現実の時刻 t だけを残す。影響の時点と長さは、すべて世界年で、
// 介入の時点 at は allActs で、現実の時刻と倍率の記録から求めて付ける
import { CONFIG } from "./config.js";
import { worldYearAt } from "./clock.js";
import { civilizationAt, formatScore } from "./civ.js";
import { faithAt, fearSpans, moodOf, templeTimes } from "./faith.js";
import {
  allSites,
  isLand,
  nearestRiver,
  nearestSite,
  riverAt,
  riverGapOf,
  townsAt,
} from "./map.js";
import { formatWait, powerAt } from "./power.js";
import { addIntervention } from "./store.js";
import { developmentAt, researchAt } from "./tech.js";

const TYPES = CONFIG.interventions.types;

// 介入の種類（ボタンの並び順）
export const INTERVENTIONS = Object.keys(TYPES);

// 起こせる場所（config の target）ごとの、選んでいるあいだの案内と、
// 合わない所を押したときの知らせ
export const TARGETS = {
  land: {
    hint: "大地をクリックして場所を選ぶ",
    miss: "大地の上をクリックしてください",
  },
  town: {
    hint: "人が住む所をクリックして選ぶ",
    miss: "人が住む所の近くをクリックしてください",
  },
  river: {
    hint: "川の近くをクリックして選ぶ",
    miss: "川の近くをクリックしてください",
  },
};

// 増減を「+1」「−3」「+1,234」の形にする（0 は「±0」）
function signed(n) {
  const number = Math.abs(n).toLocaleString("ja-JP");
  if (n === 0) return `±${number}`;
  return n < 0 ? `−${number}` : `+${number}`;
}

// 地図の上の2点の離れ具合（奥行きは、見た目に合わせて 1.5 倍に数える）
function gap(p, q) {
  return Math.hypot(p.u - q.u, (p.v - q.v) * 1.5);
}

// ----- 起きる場所と範囲 -----

// 都市 site で起きる介入の範囲（中心と、左右・奥行きの半径）
function townPlace(site) {
  const k = CONFIG.interventions.townArea;
  return { u: site.u, v: site.v, rx: site.rx * k, ry: site.ry * k };
}

// 起きた介入 act の範囲 { u, v, rx, ry }。人が住む所で起きる介入は、いちばん近い都市
// （はじまりの土地と大陸の都市から）で起きる。川で起きる介入の範囲（river にその川を持つ）は、
// いちばん近い川の、奥行き v の所を中心に、川岸から外へ rx まで、川に沿って上下に ry まで
export function placeOf(act) {
  const { target, area } = TYPES[act.type];
  if (target === "town") {
    return townPlace(nearestSite(allSites(), act.u, act.v).site);
  }
  if (target === "river") {
    const { river, v } = nearestRiver(act.u, act.v);
    const { u } = riverAt(v, river);
    return { u, v, rx: area.u, ry: area.v, river };
  }
  return { u: act.u, v: act.v, rx: area.u, ry: area.v };
}

// 文明 civ のときに、場所 [u, v] を選んで介入 type を起こすときの範囲（placeOf と同じ形）。
// 人が住む所で起きる介入は、建物のある都市（map.js の townsAt）のうち、範囲に入っている
// いちばん近い所に、川で起きる介入は、いちばん近い川の同じ奥行きの所に寄せる。
// 海の上と、起こせない場所なら null
export function placeFor(type, u, v, civ) {
  const { target, area } = TYPES[type];
  if (!isLand(u, v)) return null;
  if (target === "river") {
    const { river } = nearestRiver(u, v);
    return riverGapOf(river, u, v) < area.u ? placeOf({ type, u, v }) : null;
  }
  if (target !== "town") return placeOf({ type, u, v });
  const sites = townsAt(civ).map((part) => part.site);
  const near = nearestSite(sites, u, v);
  if (!near || near.distance > CONFIG.interventions.townArea) return null;
  return townPlace(near.site);
}

// 川で起きる介入の範囲 place の、奥行き v で水が川岸から外へ広がる幅
// （まんなかほど広い。範囲の外なら 0）。grow は広がり具合（0〜1）
function spreadAt(place, v, grow = 1) {
  const t = (v - place.v) / place.ry;
  return Math.abs(t) < 1 ? place.rx * grow * Math.sqrt(1 - t * t) : 0;
}

// 場所 [u, v] が、範囲 place に入っているか
function inside(place, u, v) {
  if (place.river) return riverGapOf(place.river, u, v) < spreadAt(place, v);
  return Math.hypot((u - place.u) / place.rx, (v - place.v) / place.ry) < 1;
}

// 場所 [u, v] が、介入 act の範囲に入っているか
export function inArea(act, u, v) {
  return inside(placeOf(act), u, v);
}

// 範囲 place のふち（地図の [u, v] の並び）。grow は広がり具合（0〜1）。
// 川で起きる介入は、川の両岸から外へ水が広がった形になる
export function outlineOf(place, grow = 1) {
  if (!place.river) {
    const points = [];
    for (let i = 0; i < 40; i++) {
      const a = (2 * Math.PI * i) / 40;
      points.push([
        place.u + place.rx * grow * Math.cos(a),
        place.v + place.ry * grow * Math.sin(a),
      ]);
    }
    return points;
  }
  const { source, mouth } = place.river; // 川が流れている上下の範囲
  const from = Math.max(source, place.v - place.ry);
  const to = Math.min(mouth, place.v + place.ry);
  const right = [];
  const left = [];
  for (let i = 0; i <= 24; i++) {
    const v = from + ((to - from) * i) / 24;
    const river = riverAt(v, place.river);
    const w = river.half + spreadAt(place, v, grow);
    right.push([river.u + w, v]);
    left.push([river.u - w, v]);
  }
  return [...right, ...left.reverse()];
}

// ----- 記録 -----

// 記録した介入 → 時点 at（世界年）を付けた介入 { type, u, v, t, at, record }。
// record は元の記録（記録そのものには書き込まない）。
// 毎回同じものを使い、演出や壊れた建物と結びつける。介入の時点は、その時刻の世界年
// （倍率の記録から）。その時刻より前の倍率の記録だけで決まる（倍率の記録は、あとから時刻の順に
// 足すだけ）ので、一度求めれば変わらない
const timedActs = new WeakMap();

function timed(record, rates) {
  if (!timedActs.has(record)) {
    const at = worldYearAt(record.t, rates);
    timedActs.set(record, { ...record, at, record });
  }
  return timedActs.get(record);
}

// 雨 → その雨が続いて起きた洪水（毎回同じものを使い、演出や壊れた建物と結びつける）。
// 洪水は、雨にいちばん近い川の、雨と同じ奥行き（川が流れている範囲の中）で起きる
const floodsByRain = new WeakMap();

function floodFrom(rain) {
  if (!floodsByRain.has(rain)) {
    const { river, v } = nearestRiver(rain.u, rain.v);
    floodsByRain.set(rain, {
      type: "flood",
      u: riverAt(v, river).u,
      v,
      t: rain.t,
      at: rain.at,
      cause: rain,
    });
  }
  return floodsByRain.get(rain);
}

// 記録した介入（時点 at を付けたもの）に、雨が続いて起きた洪水を足したもの（起きた順）。
// rates は倍率の記録。
// 雨は、前の洪水のあとから数えて、years 年以内に count 回目を降らせると洪水になる
export function allActs(interventions, rates) {
  const { count, years } = TYPES.rain.flood;
  const acts = [];
  let rains = []; // 前の洪水のあとに降らせた雨
  for (const record of interventions) {
    const act = timed(record, rates);
    acts.push(act);
    if (act.type === "flood") rains = [];
    if (act.type !== "rain") continue;
    rains = rains.filter((rain) => act.at - rain.at < years);
    rains.push(act);
    if (rains.length >= count) {
      acts.push(floodFrom(act));
      rains = [];
    }
  }
  return acts;
}

// 介入 type を、大地の場所 u・v を選んで起こし、記録する（nowMs は現実の時刻）。
// 戻り値は { ok, message }（画面に出す知らせ）。
// 神の力が1つもないときと、起こせない場所のときは、記録しない（力も使わない）。
// 力は記録から計算するので、記録に足すことが、力を1つ使うことになる（power.js）
export function intervene(records, type, u, v, nowMs) {
  const acts = allActs(records.interventions, records.rates);
  const before = civEffects(acts); // 介入の前の、文明への影響
  const power = powerAt(nowMs, records, acts);
  if (power.count < 1) {
    const wait = formatWait(power.nextAt - nowMs);
    return {
      ok: false,
      message: `神の力が足りない（次の力まで あと ${wait}）`,
    };
  }
  // 今の時点（allActs で、この介入に付く時点と同じ求め方）
  const at = worldYearAt(nowMs, records.rates);
  const civ = civilizationAt(at, before);
  const place = placeFor(type, u, v, civ);
  if (!place) return { ok: false, message: TARGETS[TYPES[type].target].miss };
  const act = { type, u: place.u, v: place.v, t: nowMs };
  addIntervention(records, act);
  // 雨が続いて洪水になったら、洪水の分も合わせて知らせる
  const after = allActs(records.interventions, records.rates);
  const flood = after.find((a) => a.cause?.record === act);
  const happened = flood ? [TYPES[type], TYPES.flood] : [TYPES[type]];
  const total = (key) => happened.reduce((sum, t) => sum + (t[key] ?? 0), 0);
  const changed = civEffects(after); // 介入のあとの、文明への影響
  const effects = [];
  // 発展度の増減は、介入の前とあとの、今の発展度の差（研究を始めた時点より下には戻らない分も含めて）
  if (happened.some((t) => t.development)) {
    const gained =
      developmentAt(changed.research.profile, at) -
      developmentAt(before.research.profile, at);
    effects.push(`発展度 ${signed(Math.round(gained))}`);
  }
  effects.push(`繁栄度 ${formatScore(total("score"))}`);
  effects.push(`評判 ${signed(total("reputation"))}`);
  const factor = happened.reduce((k, t) => k * (1 + (t.population ?? 0)), 1);
  const percent = Math.round((factor - 1) * 100);
  if (percent !== 0) effects.push(`人口 ${signed(percent)}%`);
  const done = flood ? TYPES.rain.flood.done : TYPES[type].done;
  const lines = [`${done}（${effects.join("・")}）`];
  // この介入で評判が上がって神殿が建ったら、2行目に知らせる
  const built = changed.temples.filter((y) => y === at).length;
  if (built > 0) {
    const count = built > 1 ? `${built}つ` : "";
    const score = signed(built * CONFIG.faith.temple.score);
    lines.push(`神殿が${count}建った（繁栄度 ${score}）`);
  }
  // この介入で、人々が神を恐れはじめたり、恐れがやわらいだりしたら、知らせる
  const wasBad = moodOf(faithAt(at, acts).reputation) === "bad";
  const isBad = moodOf(faithAt(at, after).reputation) === "bad";
  if (!wasBad && isBad)
    lines.push("人々が神を恐れはじめた（人口の伸びが鈍る）");
  if (wasBad && !isBad) lines.push("人々の神への恐れがやわらいだ");
  return { ok: true, message: lines.join("\n") };
}

// ----- 文明への影響 -----

// 文明への影響（civ.js の civilizationAt に渡す）。acts は allActs で洪水を足した記録:
// changes は発展度の増減（tech.js の researchAt。介入したときに研究している技術の、
// 必要な発展度に対する割合 share。洪水のあとの実りは、from〜to のあいだに少しずつ増える）、
// interests は技術への関心、research は研究のたどり方（tech.js の researchAt）、
// scoreEvents は繁栄度の出来事（神殿の建設も含む）、
// boosts は人口の育ちやすさが変わる期間（人々が神を恐れて、伸びが鈍るあいだ）、
// populationChanges は人口がすぐに変わった出来事 { at, factor }、
// temples は都市ごとの神殿が建った時点（faith.js の templeTimes）
export function civEffects(acts) {
  const effects = {
    changes: [],
    interests: [],
    scoreEvents: [],
    boosts: [],
    populationChanges: [],
  };
  for (const act of acts) {
    const type = TYPES[act.type];
    if (!type) continue; // 知らない種類の記録は使わない
    const { at } = act;
    if (type.development) {
      effects.changes.push({ at, share: type.development });
    }
    if (type.harvest) {
      // after 年後から years 年のあいだ実りが増え、発展度が少しずつ上がる
      const { after, years, development } = type.harvest;
      const from = at + after;
      effects.changes.push({ at, share: development, from, to: from + years });
    }
    const tags = CONFIG.techs.interest[act.type];
    if (tags) effects.interests.push({ at, tags });
    effects.scoreEvents.push({ at, score: type.score });
    if (type.population) {
      effects.populationChanges.push({ at, factor: 1 + type.population });
    }
  }
  // 神殿は、建つたびに繁栄度を上げる。神殿が建つかどうかは人が住む都市（大地の見た目）で決まり、
  // 大地の見た目の移り変わりは発展度と関心だけで決まるので、繁栄度より先に求められる
  effects.research = researchAt(effects);
  effects.temples = templeTimes(acts, effects.research.looks);
  for (const at of effects.temples) {
    if (at === null) continue;
    effects.scoreEvents.push({ at, score: CONFIG.faith.temple.score });
  }
  // 人々が神を恐れているあいだは、人口の伸びが鈍る
  for (const span of fearSpans(acts)) {
    effects.boosts.push({ ...span, factor: CONFIG.faith.fearGrowth });
  }
  return effects;
}

// 時点 y に、起きてから after 年たったあと、years 年のあいだにある介入 type
// （雨で畑が潤っているあいだ、洪水のあとで畑の実りが増えているあいだなど）
export function actsWithin(acts, type, y, years, after = 0) {
  return acts.filter((act) => {
    const age = y - act.at;
    return act.type === type && age >= after && age < after + years;
  });
}

// すぐ起きる演出を見せている介入（起きてから、現実の時間で shownMs たっていないもの）
export function recentActs(acts, nowMs) {
  const { shownMs } = CONFIG.interventions;
  return acts.filter((act) => nowMs >= act.t && nowMs - act.t < shownMs);
}

// ----- 焼けたり壊れたりした建物 -----

// 介入 act で焼けたり壊れたりした建物の区画と、それぞれが建て直される時点:
// [{ place, rebuilt }]。町の建物は、介入の前の記録から計算した、その時の町のもの。
// 火事は火元（現実の時刻で決める）に近い順に share の割合が焼け、
// 洪水は水の来た所の建物が壊れる。どちらも外側から1棟ずつ建て直す
function lostPlaces(act, acts) {
  const { target, ruin } = TYPES[act.type];
  const before = acts.filter((other) => other.t < act.t);
  const civ = civilizationAt(act.at, civEffects(before));
  const town = townsAt(civ);
  let origin;
  let lost;
  if (target === "river") {
    origin = placeOf(act);
    lost = town
      .flatMap((t) => t.places)
      .filter((place) => inside(origin, place.u, place.v));
  } else {
    const { site } = nearestSite(allSites(), act.u, act.v);
    const places = town.find((t) => t.site === site)?.places ?? [];
    if (places.length === 0) return [];
    origin = places[act.t % places.length];
    const count = Math.round(places.length * ruin.share);
    lost = [...places]
      .sort((a, b) => gap(a, origin) - gap(b, origin))
      .slice(0, Math.min(ruin.most, Math.max(1, count)));
  }
  lost.sort((a, b) => gap(b, origin) - gap(a, origin));
  return lost.map((place, k) => ({
    place,
    rebuilt: act.at + (ruin.years * (k + 1)) / lost.length,
  }));
}

// 今（civ の時点）まだ建て直されていない建物の区画と、焼いたり壊したりした介入:
// Map（区画 → 介入）。今の町にある区画だけを数える。acts は allActs で洪水を足した介入
export function ruinsAt(acts, civ) {
  const ruins = new Map();
  const y = civ.year;
  const recent = acts.filter((act) => {
    const ruin = TYPES[act.type]?.ruin;
    return ruin && y >= act.at && y - act.at < ruin.years;
  });
  if (recent.length === 0) return ruins;
  const town = townsAt(civ);
  const standing = new Set(town.flatMap((t) => t.places));
  for (const act of recent) {
    for (const { place, rebuilt } of lostPlaces(act, acts)) {
      if (y < rebuilt && standing.has(place)) ruins.set(place, act);
    }
  }
  return ruins;
}
