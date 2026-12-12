// 神の介入: 起こす場所の決まり・記録と、文明への影響を計算する（描かない）。
// 影響は、記録と今の世界年から毎回計算し直す（フレーム数やタイマーは数えない）
import { CONFIG } from "./config.js";
import { worldYearAt } from "./clock.js";
import { civilizationAt } from "./civ.js";
import { SITES, nearestSite, sitesInEra } from "./map.js";
import { addIntervention } from "./store.js";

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
};

// 増減を「+1」「−3」の形にする
function signed(n) {
  return n < 0 ? `−${-n}` : `+${n}`;
}

// 都市 site で起きる介入の範囲（中心と、左右・奥行きの半径）
function townPlace(site) {
  const k = CONFIG.interventions.townArea;
  return { u: site.u, v: site.v, rx: site.rx * k, ry: site.ry * k };
}

// 起きた介入 act の範囲 { u, v, rx, ry }
export function placeOf(act) {
  const { target, area } = TYPES[act.type];
  if (target === "town") {
    return townPlace(nearestSite(SITES, act.u, act.v).site);
  }
  return { u: act.u, v: act.v, rx: area.u, ry: area.v };
}

// 時代 era に、場所 [u, v] を選んで介入 type を起こすときの範囲 { u, v, rx, ry }。
// 人が住む所で起きる介入は、建物のある都市のうち、範囲に入っているいちばん近い所に寄せる。
// 起こせない場所なら null
export function placeFor(type, u, v, era) {
  if (TYPES[type].target !== "town") return placeOf({ type, u, v });
  const near = nearestSite(sitesInEra(era), u, v);
  if (!near || near.distance > CONFIG.interventions.townArea) return null;
  return townPlace(near.site);
}

// 介入 type を、大地の場所 u・v を選んで起こし、記録する（nowMs は現実の時刻）。
// 戻り値は { ok, message }（画面に出す知らせ）。起こせない場所なら記録しない
export function intervene(records, type, u, v, nowMs) {
  const { target, done, development, score } = TYPES[type];
  const year = worldYearAt(nowMs, records.speeds);
  const civ = civilizationAt(year, civEffects(records.interventions));
  const place = placeFor(type, u, v, civ.current.era);
  if (!place) return { ok: false, message: TARGETS[target].miss };
  addIntervention(records, { type, u: place.u, v: place.v, t: nowMs, year });
  const effects = `発展度 ${signed(development)}・時代スコア ${signed(score)}`;
  return { ok: true, message: `${done}（${effects}）` };
}

// 文明への影響（civ.js の civilizationAt に渡す）:
// changes は発展度の増減、scoreEvents は時代スコアの出来事、boosts は人口が育ちやすい期間
export function civEffects(interventions) {
  const effects = { changes: [], scoreEvents: [], boosts: [] };
  for (const act of interventions) {
    const type = TYPES[act.type];
    if (!type) continue; // 知らない種類の記録は使わない
    const { year } = act;
    effects.changes.push({ start: year, end: year, amount: type.development });
    effects.scoreEvents.push({ worldYear: year, score: type.score });
    if (type.boost) {
      const { years, factor } = type.boost;
      effects.boosts.push({ start: year, end: year + years, factor });
    }
  }
  return effects;
}

// 起きてから、世界年で years 年たっていない介入 type（雨で畑が潤っているあいだなど）
export function actsWithin(interventions, type, worldYear, years) {
  return interventions.filter(
    (act) =>
      act.type === type &&
      worldYear >= act.year &&
      worldYear - act.year < years,
  );
}

// すぐ起きる演出を見せている介入（起きてから、現実の時間で shownMs たっていないもの）
export function recentActs(interventions, nowMs) {
  const { shownMs } = CONFIG.interventions;
  return interventions.filter(
    (act) => nowMs >= act.t && nowMs - act.t < shownMs,
  );
}

// 場所 [u, v] が、介入 act の範囲（楕円）に入っているか
export function inArea(act, u, v) {
  const place = placeOf(act);
  return Math.hypot((u - place.u) / place.rx, (v - place.v) / place.ry) < 1;
}
