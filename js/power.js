// 神の力: 介入に使う力（描かずに計算だけ）。
// 力は現実の時間でたまり、介入を1つ起こすたびに1つ減る。倍率を変えても、たまり方は変わらない。
// 宗教があり評判が +40 以上のあいだは、速くたまる（信仰の恵み）。
// 今の力は、記録（このブラウザで最初に開いた時刻と、介入の記録）と今の現実の時刻から、
// 毎回計算し直す（タイマーやフレームの数を足し上げない）
import { CONFIG } from "./config.js";
import { formatDuration, realTimeAt } from "./clock.js";
import { goodSpans } from "./faith.js";

const POWER = CONFIG.power;
const MS_PER_MINUTE = 60 * 1000;
const NORMAL_MS = POWER.minutes * MS_PER_MINUTE; // ふだん、1つたまるのにかかる現実のミリ秒
const FAITH_MS = POWER.faithMinutes * MS_PER_MINUTE; // 信仰の恵みのあいだ

// 宗教があり評判が +40 以上のあいだを、現実の時刻にする: [{ start, end }]（時刻の順）。
// 評判が +40 を下回る時点（faith.js の goodSpans。発展の時間）を、時代の移り変わり eras で
// 世界年にし、倍率の記録 rates で現実の時刻に直す。まだ来ていない時点は、今の倍率のまま
// 進んだときの時刻（倍率を変えれば、次のフレームで求め直す）
function faithTimes(acts, nowMs, rates, eras) {
  return goodSpans(acts).map(({ start, end }) => ({
    start: realTimeAt(start, nowMs, rates, eras),
    end: realTimeAt(end, nowMs, rates, eras),
  }));
}

// 現実の時刻 from から to までにたまる力（1つ ＝ 1）。
// ふだんの速さでたまった分に、恵みのあいだに重なった時間の分だけ上乗せする
function chargedBetween(from, to, times) {
  let charged = Math.max(0, to - from) / NORMAL_MS;
  for (const { start, end } of times) {
    const overlap = Math.min(to, end) - Math.max(from, start);
    if (overlap > 0) charged += overlap * (1 / FAITH_MS - 1 / NORMAL_MS);
  }
  return charged;
}

// 現実の時刻 from から、力が need だけたまる現実の時刻
function chargedAt(from, need, times) {
  let t = from;
  let left = need;
  for (const { start, end } of times) {
    if (end <= t) continue;
    // 恵みの前の、ふだんの速さのあいだ
    if (start > t) {
      const gain = (start - t) / NORMAL_MS;
      if (gain >= left) return t + left * NORMAL_MS;
      left -= gain;
      t = start;
    }
    // 恵みのあいだ
    const gain = (end - t) / FAITH_MS;
    if (gain >= left) return t + left * FAITH_MS;
    left -= gain;
    t = end;
  }
  return t + left * NORMAL_MS;
}

// 現実の時刻 nowMs の神の力。records は保存した記録（firstOpened・interventions・rates を使う）。
// acts は雨が続いて起きた洪水も含めた介入（interventions.js の allActs。評判を求めるのに使う）、
// eras は時代の移り変わり（tech.js の researchAt）。
// 戻り値は { amount, count, nextAt, minutes, faith }:
// ・amount: たまっている量（0〜最大。小数の部分は、たまりかけの1つの割合）
// ・count: 使える力の数
// ・nextAt: 次の1つがたまる現実の時刻（満タンなら null）
// ・minutes: 今、1つたまるのにかかる現実の分
// ・faith: 今、信仰の恵みで速くたまっているか
export function powerAt(nowMs, records, acts, eras) {
  const { max } = POWER;
  const times = faithTimes(acts, nowMs, records.rates, eras);
  // このブラウザで最初に開いた時刻に、満タンから始まる
  let amount = max;
  let from = records.firstOpened ?? records.rates[0].t;
  // 介入の記録を時刻の順にたどる。介入と介入のあいだにたまった分を足し（最大で止まる）、
  // 介入ごとに1つ引く。記録にあるのは神が選んで起こした介入だけなので、
  // 雨が続いて起きた洪水は力を使わない。力を使わずに起こせたころ（この機能を作る前）の
  // 介入では、0 より下には減らない
  for (const act of records.interventions) {
    if (act.t > nowMs) break;
    amount = Math.min(max, amount + chargedBetween(from, act.t, times));
    amount = Math.max(0, amount - 1);
    from = Math.max(from, act.t);
  }
  // 最後の介入から今までにたまった分を足したものが、今の力
  amount = Math.min(max, amount + chargedBetween(from, nowMs, times));
  // 割り算の誤差で 0.9999… になっても、1つたまったと数える
  const count = Math.min(max, Math.floor(amount + 1e-9));
  const nextAt =
    count >= max ? null : chargedAt(nowMs, count + 1 - amount, times);
  const faith = times.some(({ start, end }) => start <= nowMs && nowMs < end);
  const minutes = faith ? POWER.faithMinutes : POWER.minutes;
  return { amount, count, nextAt, minutes, faith };
}

// 現実の残り時間 ms の書き方。秒の端数は切り上げる
// （「あと 0秒」と出ているのに、まだたまっていない、とならないように）
export function formatWait(ms) {
  return formatDuration(Math.max(1, Math.ceil(ms / 1000)) * 1000);
}

// 神の力の横に出す文（例: 「次の力まで あと 6分12秒（10分で1つ）」、
// 信仰の恵みのあいだは「（信仰で 8分に1つ）」。満タンなら「力は満ちている」）
export function formatPower(power, nowMs) {
  if (power.nextAt === null) return "力は満ちている";
  const wait = formatWait(power.nextAt - nowMs);
  const pace = power.faith
    ? `信仰で ${power.minutes}分に1つ`
    : `${power.minutes}分で1つ`;
  return `次の力まで あと ${wait}（${pace}）`;
}
