// 神の介入: 起こす場所の決まり・記録と、文明への影響を計算する（描かない）。
// 影響は、記録と今の世界年から毎回計算し直す（フレーム数やタイマーは数えない）
import { CONFIG } from "./config.js";
import { worldYearAt } from "./clock.js";
import { addIntervention } from "./store.js";

const TYPES = CONFIG.interventions.types;

// 介入の種類（ボタンの並び順）
export const INTERVENTIONS = Object.keys(TYPES);

// 増減を「+1」「−3」の形にする
function signed(n) {
  return n < 0 ? `−${-n}` : `+${n}`;
}

// 介入 type を、大地の場所 u・v で起こして記録する（nowMs は現実の時刻）。
// 戻り値は { ok, message }（画面に出す知らせ）
export function intervene(records, type, u, v, nowMs) {
  const { done, development, score } = TYPES[type];
  const year = worldYearAt(nowMs, records.speeds);
  addIntervention(records, { type, u, v, t: nowMs, year });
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

// 場所 [u, v] が、介入 act の範囲（area の楕円）に入っているか
export function inArea(act, u, v) {
  const { area } = TYPES[act.type];
  return Math.hypot((u - act.u) / area.u, (v - act.v) / area.v) < 1;
}
