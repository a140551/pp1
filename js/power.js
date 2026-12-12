// 神の力: 介入に使う力（描かずに計算だけ）。
// 力は現実の時間でたまり、介入を1つ起こすたびに1つ減る。倍率を変えても、たまり方は変わらない。
// 今の力は、記録（このブラウザで最初に開いた時刻と、介入の記録）と今の現実の時刻から、
// 毎回計算し直す（タイマーやフレームの数を足し上げない）
import { CONFIG } from "./config.js";
import { formatDuration } from "./clock.js";

const POWER = CONFIG.power;
const MS_PER_MINUTE = 60 * 1000;

// 1つたまるのにかかる現実のミリ秒
function periodMs() {
  return POWER.minutes * MS_PER_MINUTE;
}

// 現実の時刻 from から to までにたまる力（1つ ＝ 1）
function chargedBetween(from, to) {
  return Math.max(0, to - from) / periodMs();
}

// 現実の時刻 nowMs の神の力。records は保存した記録（firstOpened と interventions を使う）。
// 戻り値は { amount, count, nextAt, minutes }:
// ・amount: たまっている量（0〜最大。小数の部分は、たまりかけの1つの割合）
// ・count: 使える力の数
// ・nextAt: 次の1つがたまる現実の時刻（満タンなら null）
// ・minutes: 1つたまるのにかかる現実の分
export function powerAt(nowMs, records) {
  const { max } = POWER;
  // このブラウザで最初に開いた時刻に、満タンから始まる
  let amount = max;
  let from = records.firstOpened ?? records.speeds[0].t;
  // 介入の記録を時刻の順にたどる。介入と介入のあいだにたまった分を足し（最大で止まる）、
  // 介入ごとに1つ引く。記録にあるのは神が選んで起こした介入だけなので、
  // 雨が続いて起きた洪水は力を使わない。力を使わずに起こせたころ（この機能を作る前）の
  // 介入では、0 より下には減らない
  for (const act of records.interventions) {
    if (act.t > nowMs) break;
    amount = Math.min(max, amount + chargedBetween(from, act.t));
    amount = Math.max(0, amount - 1);
    from = Math.max(from, act.t);
  }
  // 最後の介入から今までにたまった分を足したものが、今の力
  amount = Math.min(max, amount + chargedBetween(from, nowMs));
  // 割り算の誤差で 0.9999… になっても、1つたまったと数える
  const count = Math.min(max, Math.floor(amount + 1e-9));
  const nextAt =
    count >= max ? null : nowMs + (count + 1 - amount) * periodMs();
  return { amount, count, nextAt, minutes: POWER.minutes };
}

// 現実の残り時間 ms の書き方。秒の端数は切り上げる
// （「あと 0秒」と出ているのに、まだたまっていない、とならないように）
export function formatWait(ms) {
  return formatDuration(Math.max(1, Math.ceil(ms / 1000)) * 1000);
}

// 神の力の横に出す文（例: 「次の力まで あと 6分12秒（10分で1つ）」。満タンなら「力は満ちている」）
export function formatPower(power, nowMs) {
  if (power.nextAt === null) return "力は満ちている";
  const wait = formatWait(power.nextAt - nowMs);
  return `次の力まで あと ${wait}（${power.minutes}分で1つ）`;
}
