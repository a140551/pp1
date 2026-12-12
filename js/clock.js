// 時間: 今の時刻・経過時間・倍率・世界年と暦（月・日・時・分・秒）・季節・発展の時間と、時間の書き方。
// ・経過時間: ゲームの開始（config の worldStart）から今までの、現実の時間
// ・倍率: スライダーで決める、世界年が現実の何倍で進むか（1倍 ＝ 現実と同じ。どの時代でも同じ範囲）
// ・世界年: Σ（区間の現実の長さ × その区間の倍率）÷ 1年。区間は、倍率を変えた時刻で区切る
// ・発展の時間（単位は時間）: 世界年を、時代ごとに時代の年数（config の eras[].years。
//   発展の時間の1時間に進む世界年）で割って足したもの。発展度の伸び・介入の影響の長さ・
//   評判と関心の薄れ方は、これで数える。時代が変わる時点もこれで決まる（tech.js）
import { CONFIG } from "./config.js";

export const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const HOURS_PER_YEAR = 365 * 24; // 8,760時間
// 1年（365日）のミリ秒: 31,536,000,000
export const MS_PER_YEAR = HOURS_PER_YEAR * MS_PER_HOUR;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
// 世界年の暦の、月ごとの日数（平年）
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// 季節が始まる日（1月1日を 0 とした日数）: 春 3月1日・夏 6月1日・秋 9月1日・冬 12月1日
const SEASON_STARTS = [59, 151, 243, 334];

// 今の時刻（毎回 Date から取る）
export function getNow() {
  return new Date();
}

// 経過時間（現実のミリ秒）: ゲームの開始から、現実の時刻 nowMs まで
export function elapsedMs(nowMs) {
  return Math.max(0, nowMs - CONFIG.worldStart);
}

// ----- 倍率と世界年 -----
// rates は倍率の記録 [{ t, rate }]（「現実の時刻 t から、倍率 rate で進んだ」。時刻の順）

// 今の倍率（今の時刻までに記録された、いちばん新しい倍率）
export function rateAt(nowMs, rates) {
  let rate = rates[0].rate;
  for (const record of rates) {
    if (record.t <= nowMs) rate = record.rate;
  }
  return rate;
}

// 現実の時刻 nowMs の世界年（人類誕生から何年。小数を含む）
// ＝ Σ（区間の現実の長さ × その区間の倍率）÷ 1年。最後の区間は「最後に倍率を変えた時刻〜今」
export function worldYearAt(nowMs, rates) {
  let total = 0; // この世界で進んだミリ秒
  for (let i = 0; i < rates.length; i++) {
    const start = rates[i].t;
    const next = i + 1 < rates.length ? rates[i + 1].t : nowMs;
    const end = Math.min(next, nowMs);
    if (end > start) total += (end - start) * rates[i].rate;
  }
  return total / MS_PER_YEAR;
}

// 世界年が worldYear になった現実の時刻（倍率の記録を逆にたどる）。
// まだ来ていないなら、今の倍率のまま進んだときの時刻
export function realTimeOfYear(worldYear, nowMs, rates) {
  const target = worldYear * MS_PER_YEAR; // この世界で進んだミリ秒
  let total = 0;
  for (let i = 0; i < rates.length; i++) {
    const start = rates[i].t;
    const next = i + 1 < rates.length ? rates[i + 1].t : Infinity;
    const { rate } = rates[i];
    // 今も続いている区間か、この区間の中で worldYear に届くなら、ここで求まる
    if (next > nowMs || total + (next - start) * rate >= target) {
      return start + (target - total) / rate;
    }
    total += (next - start) * rate;
  }
  return nowMs;
}

// ----- 発展の時間 -----
// eras は時代の移り変わり [{ era, start }]（tech.js の researchAt。start は発展の時間）

// 時代の年数 eraYears の時代に、発展の時間 hours だけいたときに進む世界年
export function yearsIn(hours, eraYears) {
  return hours * eraYears;
}

// 発展の時間 hours の時点の世界年
export function worldYearOf(hours, eras) {
  let years = 0;
  eras.forEach((period, i) => {
    if (hours <= period.start) return;
    const end = i + 1 < eras.length ? eras[i + 1].start : Infinity;
    const eraYears = CONFIG.eras[period.era].years;
    years += yearsIn(Math.min(hours, end) - period.start, eraYears);
  });
  return years;
}

// 世界年 worldYear の時点の発展の時間（worldYearOf の逆）。
// 時代ごとに、その時代に進んだ世界年を時代の年数で割って足す
export function hoursOfYear(worldYear, eras) {
  let years = 0; // 前の時代までに進んだ世界年
  for (let i = 0; i < eras.length; i++) {
    const period = eras[i];
    const eraYears = CONFIG.eras[period.era].years;
    const end = i + 1 < eras.length ? eras[i + 1].start : Infinity;
    const span = yearsIn(end - period.start, eraYears); // この時代の世界年
    if (worldYear <= years + span) {
      return period.start + (worldYear - years) / eraYears;
    }
    years += span;
  }
  return 0;
}

// 現実の時刻 t の発展の時間（倍率の記録 rates で世界年にし、時代の移り変わり eras で直す）
export function hoursAt(t, rates, eras) {
  return hoursOfYear(worldYearAt(t, rates), eras);
}

// 発展の時間が hours になった現実の時刻（hoursAt の逆。まだ来ていないなら、
// 今の倍率のまま進んだときの時刻）
export function realTimeAt(hours, nowMs, rates, eras) {
  return realTimeOfYear(worldYearOf(hours, eras), nowMs, rates);
}

// ----- 世界年の暦と季節 -----

// 世界年 worldYear の暦: { year, month（1〜12）, day（1〜31）, hour（0〜23）, minute（0〜59）,
// second（0〜59）, days（1月1日0時からの日数。小数を含む） }。
// 1年は365日、1日は24時間。人類誕生は 0年1月1日 0:00:00
export function calendarOf(worldYear) {
  let year = Math.floor(worldYear);
  // その年の1月1日 0:00:00 からのミリ秒。ミリ秒に丸める
  // （小数の誤差で、ちょうど 0秒の時刻が、1つ前の 59秒に見えないように）
  let ms = Math.round((worldYear - year) * MS_PER_YEAR);
  if (ms >= MS_PER_YEAR) {
    year += 1;
    ms -= MS_PER_YEAR;
  }
  const days = ms / MS_PER_DAY;
  let day = Math.floor(days);
  let month = 0;
  while (month < 11 && day >= MONTH_DAYS[month]) {
    day -= MONTH_DAYS[month];
    month++;
  }
  // その日の 0:00:00 からの秒数
  const seconds = Math.floor((ms % MS_PER_DAY) / 1000);
  return {
    year,
    month: month + 1,
    day: day + 1,
    hour: Math.floor(seconds / 3600),
    minute: Math.floor(seconds / 60) % 60,
    second: seconds % 60,
    days,
  };
}

// 季節の番号: 0 春（3〜5月）、1 夏（6〜8月）、2 秋（9〜11月）、3 冬（12〜2月）
export function seasonIndex(worldYear) {
  return Math.floor(((calendarOf(worldYear).month + 9) % 12) / 3);
}

// 季節のめぐりの進み具合（0〜1。0 が春の初めの3月1日、0.25 が夏の初め、0.5 が秋の初め、
// 0.75 が冬の初め）。季節の中では、その季節の何日目かに合わせて進む（大地の色と季節の輪に使う）
export function seasonPhase(worldYear) {
  const { days } = calendarOf(worldYear);
  const d = days < SEASON_STARTS[0] ? days + 365 : days;
  let i = SEASON_STARTS.length - 1;
  while (i > 0 && d < SEASON_STARTS[i]) i--;
  const start = SEASON_STARTS[i];
  const end = i < 3 ? SEASON_STARTS[i + 1] : SEASON_STARTS[0] + 365;
  return (i + (d - start) / (end - start)) / 4;
}

// 季節が見えるか: 倍率 rate のとき、1つの季節（4分の1年）が現実の seasonMinMs より
// 長く続くなら見える（短いと、めぐりが速すぎて見えない）
export function seasonShown(rate) {
  return MS_PER_YEAR / 4 / rate >= CONFIG.seasonMinMs;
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

// 経過時間（ゲームの開始から nowMs まで）。例: 経過時間　1日 15:32:10（1日に満たなければ 15:32:10）
export function formatElapsed(nowMs) {
  const s = Math.floor(elapsedMs(nowMs) / 1000);
  const days = Math.floor(s / 86400);
  const clock = `${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
  return `経過時間　${days > 0 ? `${days}日 ` : ""}${clock}`;
}

// 例: 9,612年（暦と同じく、ミリ秒に丸めた時刻の年）
function formatYear(worldYear) {
  return `${calendarOf(worldYear).year.toLocaleString("ja-JP")}年`;
}

// 例: 人類誕生から 9,612年
export function formatWorldYear(worldYear) {
  return `人類誕生から ${formatYear(worldYear)}`;
}

// 世界年の月・日・時・分・秒。1けたなら 0 を付ける。例: 03月14日 15:32:10
function formatMonthDayTime(worldYear) {
  const { month, day, hour, minute, second } = calendarOf(worldYear);
  const time = `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
  return `${pad2(month)}月${pad2(day)}日 ${time}`;
}

// 上の表示の、その年の月・日・時・分・秒と季節
// （数字の幅がそろう書体で書き、毎フレーム変わっても文字の幅が揺れないようにする）。
// 例: 「03月14日 15:32:10・春」。季節が見えないときは「03月14日 15:32:10・季節はめぐりが速すぎて見えない」
export function formatMonthDay(worldYear, showSeason = true) {
  const season = showSeason
    ? CONFIG.seasons[seasonIndex(worldYear)].name
    : "季節はめぐりが速すぎて見えない";
  return `${formatMonthDayTime(worldYear)}・${season}`;
}

// 年表などの世界年。例: 9,612年 03月14日 15:32:10
export function formatWorldDate(worldYear) {
  return `${formatYear(worldYear)} ${formatMonthDayTime(worldYear)}`;
}

// 年数を、大きさに合わせた細かさで書く。例: 1.5年、14年、1,312年
export function formatYears(years) {
  if (years >= 10) return `${Math.round(years).toLocaleString("ja-JP")}年`;
  return `${Number(years.toFixed(1))}年`;
}

// ミリ秒を「1時間」「1日12時間」「2分30秒」のように、大きい単位2つまでで表す
const DURATION_UNITS = [
  { name: "年", ms: MS_PER_YEAR },
  { name: "日", ms: MS_PER_DAY },
  { name: "時間", ms: MS_PER_HOUR },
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
    const count = a.toLocaleString("ja-JP"); // 1,379年 のように3けたごとに区切る
    if (b === 0) return `${count}${big.name}`;
    if (big.name === "日" && a >= 10) {
      return `${Math.round(ms / big.ms).toLocaleString("ja-JP")}日`;
    }
    return `${count}${big.name}${b}${small.name}`;
  }
  return `${Math.max(1, Math.round(ms / 1000))}秒`;
}

// 右上の枠の、今の倍率（世界年が現実の何倍で進むか）。例: 倍率 876,000倍、倍率 1倍
export function formatMultiplier(rate) {
  const n = rate >= 100 ? Math.round(rate) : Number(rate.toFixed(1));
  return `倍率 ${n.toLocaleString("ja-JP")}倍`;
}

// 今の進み方（倍率 rate のとき、世界年がどれだけ速く進むか）。
// 右上の枠の倍率の下の行と、スライダーの横に出す。
// 例: 現実の1時間 ＝ 100年 ／ 1年 ＝ 現実の 2時間 ／ 1年 ＝ 現実の 1年（倍率1倍）
export function formatPace(rate) {
  const yearsPerHour = rate / HOURS_PER_YEAR;
  return yearsPerHour >= 1
    ? `現実の1時間 ＝ ${formatYears(yearsPerHour)}`
    : `1年 ＝ 現実の ${formatDuration(MS_PER_YEAR / rate)}`;
}
