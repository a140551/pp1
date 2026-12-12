// 時間: 今の時刻・歩み・世界年・季節・歩みと現実の時刻の行き来と、時間の書き方。
// 歩みは、この世界の中の時計（標準の倍率なら現実の1時間に1進む）。
// コードの worldYear・year は歩み。画面に出す世界年（人類誕生から何年）は、
// 歩みに時代ごとの時の流れ（config の eras[].flow）を掛けて求める（worldYearOf）
import { CONFIG } from "./config.js";

// 1年（365日）のミリ秒: 31,536,000,000
export const MS_PER_YEAR = 365 * 24 * 60 * 60 * 1000;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

// 今の時刻（毎回 Date から取る）
export function getNow() {
  return new Date();
}

// 歩み ＝ Σ（区間の現実の長さ[ms] × その区間の倍率）÷ 1年のミリ秒
// 最後の区間は「最後に倍率を変えた時刻〜今」
export function worldYearAt(nowMs, speeds) {
  let total = 0;
  for (let i = 0; i < speeds.length; i++) {
    const start = speeds[i].t;
    const next = i + 1 < speeds.length ? speeds[i + 1].t : nowMs;
    const end = Math.min(next, nowMs);
    if (end > start) total += (end - start) * speeds[i].rate;
  }
  return total / MS_PER_YEAR;
}

// 今の倍率（今の時刻までに記録された、いちばん新しい倍率）
export function rateAt(nowMs, speeds) {
  let rate = speeds[0].rate;
  for (const speed of speeds) {
    if (speed.t <= nowMs) rate = speed.rate;
  }
  return rate;
}

// 歩み step の世界年（人類誕生から何年）。
// 世界年 ＝ Σ（その時代にいた歩み × その時代の時の流れ）。
// eras は時代の移り変わり [{ era, start }]（tech.js の researchAt。start は歩み）
export function worldYearOf(step, eras) {
  let years = 0;
  eras.forEach((period, i) => {
    if (step <= period.start) return;
    const end = i + 1 < eras.length ? eras[i + 1].start : Infinity;
    years +=
      (Math.min(step, end) - period.start) * CONFIG.eras[period.era].flow;
  });
  return years;
}

// 1年のうち、どこまで進んだか（世界年の小数部分。0〜1）
export function yearProgress(worldYear) {
  return worldYear - Math.floor(worldYear);
}

// 季節の番号: 0 春、1 夏、2 秋、3 冬
export function seasonIndex(worldYear) {
  return Math.min(3, Math.floor(yearProgress(worldYear) * 4));
}

// 季節が見えるか: 倍率 rate（歩み）・時の流れ flow のとき、1つの季節が現実の
// seasonMinMs より長く続くなら見える（短いと、めぐりが速すぎて見えない）
export function seasonShown(rate, flow) {
  const seasonMs = MS_PER_YEAR / 4 / (rate * flow);
  return seasonMs >= CONFIG.seasonMinMs;
}

// 歩み y になった現実の時刻（速さの記録を逆にたどる）。
// まだ来ていない歩みなら、今の倍率のまま進んだときの時刻
export function realTimeAtWorldYear(y, nowMs, speeds) {
  let years = 0;
  for (let i = 0; i < speeds.length; i++) {
    const start = speeds[i].t;
    const next = i + 1 < speeds.length ? speeds[i + 1].t : Infinity;
    const yearsPerMs = speeds[i].rate / MS_PER_YEAR;
    // 今も続いている区間か、この区間の中で y に届くなら、ここで求まる
    if (next > nowMs || years + (next - start) * yearsPerMs >= y) {
      return start + (y - years) / yearsPerMs;
    }
    years += (next - start) * yearsPerMs;
  }
  return nowMs;
}

// ----- 時間を文字にする -----
function pad2(n) {
  return String(n).padStart(2, "0");
}

// 例: 09:41:05
export function formatTime(date) {
  const h = pad2(date.getHours());
  const m = pad2(date.getMinutes());
  const s = pad2(date.getSeconds());
  return `${h}:${m}:${s}`;
}

// 例: 2026年12月11日（金）
function formatDate(date) {
  const w = WEEKDAYS[date.getDay()];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日（${w}）`;
}

// 年表の現実の日時。例: 12月11日（金）9:05
export function formatDateTime(date) {
  const w = WEEKDAYS[date.getDay()];
  const time = `${date.getHours()}:${pad2(date.getMinutes())}`;
  return `${date.getMonth() + 1}月${date.getDate()}日（${w}）${time}`;
}

// 右上の枠の見出し。例: 現実の時刻　2026年12月11日（金）
export function formatClockCaption(date) {
  return `現実の時刻　${formatDate(date)}`;
}

// 例: 9,612年
function formatYear(worldYear) {
  return `${Math.floor(worldYear).toLocaleString("ja-JP")}年`;
}

// 例: 9,612年・秋
export function formatYearSeason(worldYear) {
  const season = CONFIG.seasons[seasonIndex(worldYear)].name;
  return `${formatYear(worldYear)}・${season}`;
}

// 例: 人類誕生から 9,612年・秋（季節が見えないときは、人類誕生から 9,612年）
export function formatWorldYear(worldYear, showSeason = true) {
  const year = showSeason ? formatYearSeason(worldYear) : formatYear(worldYear);
  return `人類誕生から ${year}`;
}

// 年数を、大きさに合わせた細かさで書く。例: 1.5年、14年、1,312年
export function formatYears(years) {
  if (years >= 10) return `${Math.round(years).toLocaleString("ja-JP")}年`;
  return `${Number(years.toFixed(1))}年`;
}

// 例: この年の 154日目
export function formatDayOfYear(worldYear) {
  const day = Math.floor(yearProgress(worldYear) * 365) + 1;
  return `この年の ${day}日目`;
}

// ミリ秒を「1時間」「1日12時間」「2分30秒」のように、大きい単位2つまでで表す
const DURATION_UNITS = [
  { name: "年", ms: MS_PER_YEAR },
  { name: "日", ms: 24 * 60 * 60 * 1000 },
  { name: "時間", ms: 60 * 60 * 1000 },
  { name: "分", ms: 60 * 1000 },
  { name: "秒", ms: 1000 },
];

export function formatDuration(ms) {
  for (let i = 0; i < DURATION_UNITS.length - 1; i++) {
    const big = DURATION_UNITS[i];
    const small = DURATION_UNITS[i + 1];
    const perBig = big.ms / small.ms;
    const total = Math.round(ms / small.ms); // 小さいほうの単位で丸める
    if (total < perBig) continue; // 大きいほうの単位の1つ分に届かない
    const a = Math.floor(total / perBig);
    const b = total % perBig;
    // 2日未満で端数があるときは「35時間36分」のように時間で表す
    if (big.name === "日" && a < 2 && b !== 0) continue;
    if (b === 0) return `${a}${big.name}`;
    if (big.name === "日" && a >= 10) return `${Math.round(ms / big.ms)}日`;
    return `${a}${big.name}${b}${small.name}`;
  }
  return `${Math.max(1, Math.round(ms / 1000))}秒`;
}

// 倍率 rate が標準の何倍か。例: 標準、標準の 6倍、標準の 1/24
function formatRelative(rate) {
  const k = rate / CONFIG.standardRate;
  if (Math.abs(k - 1) < 0.005) return "標準";
  if (k > 1) return `標準の ${k < 10 ? Number(k.toFixed(1)) : Math.round(k)}倍`;
  return `標準の 1/${Math.round(1 / k).toLocaleString("ja-JP")}`;
}

// 今の速さ（倍率 rate・時の流れ flow のとき、世界年がどれだけ速く進むか）。
// 例: 現実の1時間 ＝ 200年（標準） ／ 1年 ＝ 現実の 2時間（標準の 1/24）
export function formatRate(rate, flow) {
  const yearsPerHour = (rate * flow) / (365 * 24);
  const pace =
    yearsPerHour >= 1
      ? `現実の1時間 ＝ ${formatYears(yearsPerHour)}`
      : `1年 ＝ 現実の ${formatDuration(MS_PER_YEAR / (rate * flow))}`;
  return `${pace}（${formatRelative(rate)}）`;
}
