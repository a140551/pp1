// 神の視点で見守る人類史
// ・画面に見せるものは、文字も含めてすべて PixiJS の部品で作り、舞台（stage）に置く
// ・時刻は毎フレーム Date から取る（フレーム数を足し上げて時間を進めない）
// ・世界年は「速さの記録」と今の時刻から、毎フレーム計算し直す

// ===== 設定 =====
const CONFIG = {
  // 世界の始まり（世界年 0）: 2026年12月11日 0:00（日本時間）
  worldStart: Date.parse("2026-12-11T00:00:00+09:00"),
  // 標準の倍率: 8,760倍（現実の1時間 ＝ この世界の1年）
  standardRate: 8760,
  // 記録を保存する localStorage のキー
  storageKey: "god-history-v1",

  // 時代。発展度が from 以上になると、その時代に入る
  eras: [
    {
      name: "狩りと採集の時代",
      from: 0,
      population: 150, // この時代のあいだに、人口が近づいていく目安
      buildings: [2, 8], // 建物の数 [時代に入ったとき, 人口が目安に届いたとき]
    },
    {
      name: "農耕と村の時代",
      from: 48,
      population: 1500,
      buildings: [6, 24],
    },
    {
      name: "都市と文字の時代",
      from: 96,
      population: 15000,
      buildings: [16, 48],
    },
    {
      name: "工業の時代",
      from: 144,
      population: 150000,
      buildings: [24, 64],
    },
    {
      // 最後の時代は、都市が育ち続ける（1年ごとに人口と建物が増える）
      name: "現代",
      from: 180,
      populationPerYear: 5000,
      buildings: [30],
      buildingsPerYear: 0.3,
    },
  ],
  firstPopulation: 30, // 人類誕生のときの人口
  eraGrowthYears: 12, // 人口が目安に近づく速さ（この年数で、目安までの約6割が埋まる）
  // 時代スコアがこの値以上なら次の時代は黄金時代、この値以下なら暗黒時代
  eraScore: { golden: 4, dark: -4 },
  // 時代の質。growth は人口の伸びやすさ（通常の時代を1とする）
  qualities: {
    normal: { name: "通常の時代", growth: 1, color: 0xa9b6cf },
    golden: { name: "黄金時代", growth: 1.5, color: 0xf2c84b },
    dark: { name: "暗黒時代", growth: 0.6, color: 0xa08fe0 },
    heroic: { name: "英雄の時代", growth: 1.8, color: 0xff8a5c },
  },
  // 時代が変わったときに、画面の真ん中に出す知らせの長さ（現実のミリ秒）
  eraBannerMs: 6000,

  // 文字の書体（OS に入っているものを前から順に使う）
  font: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, sans-serif',
  // 数字の幅がそろう書体（時刻の数字が左右にぶれないように）
  digitFont: 'Consolas, "SF Mono", Menlo, "Courier New", monospace',
  color: {
    skyTop: 0x16223d,
    skyBottom: 0x46699c,
    panel: 0x0a1020,
    text: 0xf4f6fb,
    subText: 0xa9b6cf,
  },
  // 季節の名前と色（世界年の小数部分が 0〜0.25 春、〜0.5 夏、〜0.75 秋、〜1 冬）
  seasons: [
    { name: "春", color: 0xf4a6c8 },
    { name: "夏", color: 0x5ccf7f },
    { name: "秋", color: 0xf29b45 },
    { name: "冬", color: 0xa9d0f5 },
  ],
  hud: {
    margin: 16, // 画面の端から枠までの間隔
    padding: 14, // 枠の内側の余白
    radius: 14, // 枠の角の丸み
    panelAlpha: 0.55, // 枠の濃さ
    ringRadius: 30, // 季節の輪の半径
    civMinWidth: 420, // 文明の枠の中身の最小の幅（文字が変わっても枠が揺れないように）
  },
};

// 1年（365日）のミリ秒: 31,536,000,000
const MS_PER_YEAR = 365 * 24 * 60 * 60 * 1000;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

// ===== 確認用（release の前に外す） =====
// URL の最後に ?debug-hours=40 のように付けて開くと、時刻を40時間先にずらす。
// そのときの記録は本当の記録とは別のキーに保存して、本当の記録を汚さない
const DEBUG_PARAMS = new URLSearchParams(location.search);
const DEBUG = DEBUG_PARAMS.has("debug-hours");
const DEBUG_HOURS = Number(DEBUG_PARAMS.get("debug-hours")) || 0;
if (DEBUG) CONFIG.storageKey = `${CONFIG.storageKey}-debug`;

// ===== 保存（localStorage） =====
// 記録の形: { version, firstOpened, speeds: [{ t, rate }, …] }
// ・firstOpened: このブラウザで最初に開いた現実の時刻（ミリ秒）
// ・speeds: 「現実の時刻 t から、倍率 rate で進んだ」という記録。時刻の順に並ぶ

function loadRecords() {
  try {
    const raw = localStorage.getItem(CONFIG.storageKey);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.warn("記録を読めませんでした", error);
    return null;
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(records));
  } catch (error) {
    console.warn("記録を保存できませんでした", error);
  }
}

// ページを開いたとき: 記録を読む。記録がなければ「世界の始まりから今まで
// 標準の倍率で進んでいた」という記録を1件作って保存する
function openRecords(nowMs) {
  const saved = loadRecords();
  if (saved && Array.isArray(saved.speeds) && saved.speeds.length > 0) {
    return saved;
  }
  const records = {
    version: 1,
    firstOpened: nowMs,
    speeds: [{ t: CONFIG.worldStart, rate: CONFIG.standardRate }],
  };
  saveRecords(records);
  return records;
}

// ===== 時間の計算 =====

// 今の時刻（毎回 Date から取る。確認モードのときだけ、決めた時間だけずらす）
function getNow() {
  return new Date(Date.now() + DEBUG_HOURS * 60 * 60 * 1000);
}

// 世界年 ＝ Σ（区間の現実の長さ[ms] × その区間の倍率）÷ 1年のミリ秒
// 最後の区間は「最後に倍率を変えた時刻〜今」
function worldYearAt(nowMs, speeds) {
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
function rateAt(nowMs, speeds) {
  let rate = speeds[0].rate;
  for (const speed of speeds) {
    if (speed.t <= nowMs) rate = speed.rate;
  }
  return rate;
}

// 1年のうち、どこまで進んだか（世界年の小数部分。0〜1）
function yearProgress(worldYear) {
  return worldYear - Math.floor(worldYear);
}

// 季節の番号: 0 春、1 夏、2 秋、3 冬
function seasonIndex(worldYear) {
  return Math.min(3, Math.floor(yearProgress(worldYear) * 4));
}

// 世界年 y になった現実の時刻（速さの記録を逆にたどる）。
// まだ来ていない世界年なら、今の倍率のまま進んだときの時刻
function realTimeAtWorldYear(y, nowMs, speeds) {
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

// ===== 文明（発展度・時代・人口） =====
// 発展度 ＝ 世界年 ＋ 介入による増減の合計。
// 介入による増減は { start, end, amount }（start と end は世界年）で表す。
// start と end が同じなら、その時点で一度に増減する。
// 違うなら、そのあいだに少しずつ増減する

// 増減1件の、世界年 y の時点での量
function changeAt(change, y) {
  if (y < change.start) return 0;
  if (y >= change.end) return change.amount;
  return (change.amount * (y - change.start)) / (change.end - change.start);
}

function developmentAt(y, changes) {
  return changes.reduce((dev, change) => dev + changeAt(change, y), y);
}

// 区切り a〜b のあいだに、発展度が世界年1年あたりどれだけ増えるか
function developmentSlope(a, b, changes) {
  let slope = 1;
  for (const c of changes) {
    if (c.start < c.end && c.start <= a && b <= c.end) {
      slope += c.amount / (c.end - c.start);
    }
  }
  return slope;
}

// 増減の区切りになる世界年のうち、a より後で b 以下のものを小さい順に
function changeMarks(changes, a, b) {
  const marks = new Set();
  for (const c of changes) {
    if (c.start > a && c.start <= b) marks.add(c.start);
    if (c.end > a && c.end <= b) marks.add(c.end);
  }
  return [...marks].sort((p, q) => p - q);
}

// 発展度から時代の番号を決める
function eraIndexOf(development) {
  let index = 0;
  CONFIG.eras.forEach((era, i) => {
    if (development >= era.from) index = i;
  });
  return index;
}

// 世界年 0 から y までの時代の移り変わり: [{ era, start }]
// 区切りのあいだでは発展度がなめらかに増えるので、境目を越える世界年を計算で求める。
// 区切りの時点では、介入で発展度が一度に動き、時代が進んだり戻ったりする
function eraTimeline(y, changes) {
  const periods = [];
  const enter = (era, start) => {
    let last = periods[periods.length - 1];
    if (last && last.start === start) {
      periods.pop(); // 同じ時点で2回変わったときは、あとのほうだけ残す
      last = periods[periods.length - 1];
    }
    if (!last || last.era !== era) periods.push({ era, start });
  };
  const points = [0, ...changeMarks(changes, 0, y)];
  points.forEach((a, i) => {
    const b = i + 1 < points.length ? points[i + 1] : y;
    const devA = developmentAt(a, changes);
    enter(eraIndexOf(devA), a);
    if (b <= a) return;
    const slope = developmentSlope(a, b, changes);
    const now = periods[periods.length - 1].era;
    for (let e = now + 1; e < CONFIG.eras.length; e++) {
      const reach = a + (CONFIG.eras[e].from - devA) / slope;
      if (reach > b) break;
      enter(e, reach);
    }
  });
  return periods;
}

// 次の時代の質を、前の時代の時代スコアで決める
function nextQuality(previous) {
  const { golden, dark } = CONFIG.eraScore;
  if (previous.score >= golden) {
    // 暗黒時代のあとに黄金時代へ入ったら、英雄の時代
    return previous.quality === "dark" ? "heroic" : "golden";
  }
  if (previous.score <= dark) return "dark";
  return "normal";
}

// 時代の移り変わりに、終わり・時代スコア・時代の質を付ける。
// scoreEvents は [{ worldYear, score }]。時代の変わり目ちょうどの出来事は、
// 終わる側の時代に数える（その出来事で時代が変わったときのため）
function eraPeriods(y, changes, scoreEvents) {
  const periods = eraTimeline(y, changes);
  periods.forEach((period, i) => {
    period.end = i + 1 < periods.length ? periods[i + 1].start : null;
    const until = period.end ?? y;
    period.score = 0;
    for (const event of scoreEvents) {
      if (event.worldYear > period.start && event.worldYear <= until) {
        period.score += event.score;
      }
    }
    period.quality = i === 0 ? "normal" : nextQuality(periods[i - 1]);
  });
  return periods;
}

// 時代に入ってから人口が育った年数（時代の質による伸びやすさを掛ける）
function growthYears(period, y) {
  const growth = CONFIG.qualities[period.quality].growth;
  return Math.max(0, y - period.start) * growth;
}

// 時代に入ったときの人口 p0 から、世界年 y の人口を求める。
// 人口は時代の目安に近づいていく。最後の時代は、1年ごとに増え続ける
function populationIn(period, p0, y) {
  const era = CONFIG.eras[period.era];
  const g = growthYears(period, y);
  if (era.populationPerYear) return p0 + era.populationPerYear * g;
  const rest = Math.exp(-g / CONFIG.eraGrowthYears);
  return era.population + (p0 - era.population) * rest;
}

// 建物の数: 人口が「前の時代の目安」から「この時代の目安」までの、どこにいるかで決める
function buildingsIn(period, population, y) {
  const era = CONFIG.eras[period.era];
  const [atStart, atFull] = era.buildings;
  if (era.buildingsPerYear) {
    return Math.floor(atStart + era.buildingsPerYear * growthYears(period, y));
  }
  const previous = CONFIG.eras[period.era - 1];
  const low = previous ? previous.population : CONFIG.firstPopulation;
  const ratio = (population - low) / (era.population - low);
  const f = Math.min(1, Math.max(0, ratio));
  return Math.round(atStart + (atFull - atStart) * f);
}

// これ以上介入がなければ、次の時代に入る世界年（最後の時代なら null）
function nextEraYear(y, changes, eraIndex) {
  const next = CONFIG.eras[eraIndex + 1];
  if (!next) return null;
  let a = y;
  for (const b of [...changeMarks(changes, y, Infinity), Infinity]) {
    const devA = developmentAt(a, changes);
    if (devA >= next.from) return a;
    const reach = a + (next.from - devA) / developmentSlope(a, b, changes);
    if (reach <= b) return reach;
    a = b;
  }
  return null;
}

// 世界年 y の文明のようす（毎フレーム、記録から計算し直す）
function civilizationAt(y, changes, scoreEvents) {
  const periods = eraPeriods(y, changes, scoreEvents);
  // 人口は、時代ごとに「入ったときの人口」から順に求める
  let population = CONFIG.firstPopulation;
  for (const period of periods) {
    period.startPopulation = population;
    population = populationIn(period, population, period.end ?? y);
  }
  const current = periods[periods.length - 1];
  return {
    worldYear: y,
    development: developmentAt(y, changes),
    periods,
    current,
    population,
    buildings: buildingsIn(current, population, y),
    nextEraYear: nextEraYear(y, changes, current.era),
  };
}

// ===== 文字にする =====
function pad2(n) {
  return String(n).padStart(2, "0");
}

// 例: 09:41:05
function formatTime(date) {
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

// 右上の枠の見出し。例: 現実の時刻　2026年12月11日（金）
function formatClockCaption(date) {
  return `現実の時刻　${formatDate(date)}`;
}

// 例: 人類誕生から 248年・秋
function formatWorldYear(worldYear) {
  const season = CONFIG.seasons[seasonIndex(worldYear)].name;
  return `人類誕生から ${Math.floor(worldYear)}年・${season}`;
}

// 例: この年の 154日目
function formatDayOfYear(worldYear) {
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

function formatDuration(ms) {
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

// 例: 1年 ＝ 現実の 1時間（8,760倍）
function formatRate(rate) {
  const length = formatDuration(MS_PER_YEAR / rate);
  const times =
    rate < 1.5 ? "等速" : `${Math.round(rate).toLocaleString("ja-JP")}倍`;
  return `1年 ＝ 現実の ${length}（${times}）`;
}

// 例: 発展度 52.3　人口 1,234人　建物 24棟
function formatCivStats(civ) {
  const development = civ.development.toFixed(1);
  const population = Math.round(civ.population).toLocaleString("ja-JP");
  return `発展度 ${development}　人口 ${population}人　建物 ${civ.buildings}棟`;
}

// 例: 次の「都市と文字の時代」まで あと 43.6年（現実の 43時間36分）
// 現実の残り時間は、今の倍率のまま進んだときのもの
function formatNextEra(civ, rate) {
  const next = CONFIG.eras[civ.current.era + 1];
  if (!next) return "最後の時代。都市はこれからも育ち続ける";
  const years = civ.nextEraYear - civ.worldYear;
  const real = formatDuration((years * MS_PER_YEAR) / rate);
  return `次の「${next.name}」まで あと ${years.toFixed(1)}年（現実の ${real}）`;
}

// ===== 描画の部品 =====
function makeText(style) {
  return new PIXI.Text({
    text: "",
    style: { fontFamily: CONFIG.font, fill: CONFIG.color.text, ...style },
  });
}

// 文字が変わったときだけ書き換える（毎フレーム書き換えると重くなる）
function setText(textObj, value) {
  if (textObj.text === value) return false;
  textObj.text = value;
  return true;
}

// 半透明の角丸の枠
function drawPanelBg(g, width, height) {
  const { radius, panelAlpha } = CONFIG.hud;
  g.clear()
    .roundRect(0, 0, width, height, radius)
    .fill({ color: CONFIG.color.panel, alpha: panelAlpha });
}

// 円弧を1本描く（中心は (0, 0)）
function strokeArc(g, radius, start, end, style) {
  g.moveTo(Math.cos(start) * radius, Math.sin(start) * radius)
    .arc(0, 0, radius, start, end)
    .stroke(style);
}

// 季節の輪: 1年で1周する。上から時計回りに 春→夏→秋→冬。
// 今年すでに過ぎた部分を明るく塗り、今の位置に白い点を置く
function drawSeasonRing(g, progress) {
  const radius = CONFIG.hud.ringRadius;
  const width = radius * 0.3;
  const gap = 0.07; // 季節の区切りのすき間（ラジアン）
  const quarter = Math.PI / 2;
  const current = Math.min(3, Math.floor(progress * 4));
  let dotAngle = 0;

  g.clear();
  CONFIG.seasons.forEach((season, i) => {
    const start = -quarter + i * quarter + gap / 2;
    const span = quarter - gap;
    strokeArc(g, radius, start, start + span, {
      width,
      color: season.color,
      alpha: 0.22,
    });
    const done = Math.min(1, Math.max(0, progress * 4 - i));
    if (done > 0) {
      strokeArc(g, radius, start, start + span * done, {
        width,
        color: season.color,
      });
    }
    if (i === current) dotAngle = start + span * done;
  });
  g.circle(
    Math.cos(dotAngle) * radius,
    Math.sin(dotAngle) * radius,
    width * 0.75,
  ).fill(0xffffff);
}

// 時代の質の札（角丸の地に、細い縁）
function drawBadge(g, width, height, color) {
  g.clear()
    .roundRect(0, 0, width, height, height / 2)
    .fill({ color, alpha: 0.2 })
    .stroke({ width: 1, color, alpha: 0.8 });
}

// 進み具合の棒（fraction は 0〜1）
function drawProgressBar(g, width, fraction, color) {
  const height = 6;
  g.clear()
    .roundRect(0, 0, width, height, height / 2)
    .fill({ color: 0xffffff, alpha: 0.15 });
  if (fraction > 0) {
    const filled = Math.max(height, width * Math.min(1, fraction));
    g.roundRect(0, 0, filled, height, height / 2).fill(color);
  }
}

// 現れて、しばらく見えて、消えていく（t は出始めてからのミリ秒）
function fadeInOut(t, total) {
  return Math.max(0, Math.min(1, t / 400, (total - t) / 1500));
}

// 画面が狭いときは、枠と文字を少し小さくする
function hudScale(screenWidth) {
  return Math.min(1, Math.max(0.7, screenWidth / 900));
}

// ===== 組み立て =====
async function main() {
  // ページを開いたら、まず速さの記録を読む（なければ作る）
  const records = openRecords(getNow().getTime());

  const app = new PIXI.Application();
  await app.init({
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
    background: CONFIG.color.skyTop,
  });
  document.body.appendChild(app.canvas);

  // 空（上から下へ色が変わる）
  const skyGradient = new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: CONFIG.color.skyTop },
      { offset: 1, color: CONFIG.color.skyBottom },
    ],
  });
  const sky = new PIXI.Graphics();
  app.stage.addChild(sky);

  // 左上: この世界の時間（季節の輪・世界年と季節・その年の何日目か）
  const worldPanel = new PIXI.Container();
  const worldBg = new PIXI.Graphics();
  const ring = new PIXI.Graphics();
  const ringLabel = makeText({ fontSize: 22, fontWeight: "bold" });
  const worldCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const yearText = makeText({ fontSize: 28, fontWeight: "bold" });
  const dayText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  ringLabel.anchor.set(0.5);
  worldCaption.text = "この世界の時間";
  worldPanel.addChild(worldBg, ring, ringLabel);
  worldPanel.addChild(worldCaption, yearText, dayText);
  app.stage.addChild(worldPanel);

  // 右上: 現実の時刻と、今の倍率
  const clockPanel = new PIXI.Container();
  const clockBg = new PIXI.Graphics();
  const dateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const timeText = makeText({
    fontFamily: CONFIG.digitFont,
    fontSize: 36,
    fontWeight: "bold",
  });
  const rateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  dateText.anchor.set(1, 0);
  timeText.anchor.set(1, 0);
  rateText.anchor.set(1, 0);
  clockPanel.addChild(clockBg, dateText, timeText, rateText);
  app.stage.addChild(clockPanel);

  // 上の真ん中: 文明（今の時代と質・発展度・人口・建物・次の時代まで）
  const civPanel = new PIXI.Container();
  const civBg = new PIXI.Graphics();
  const civCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraText = makeText({ fontSize: 24, fontWeight: "bold" });
  const qualityBadge = new PIXI.Graphics();
  const qualityText = makeText({ fontSize: 13, fontWeight: "bold" });
  const statsText = makeText({ fontSize: 14 });
  const nextText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraBar = new PIXI.Graphics();
  civCaption.text = "文明";
  civPanel.addChild(civBg, civCaption, eraText, qualityBadge, qualityText);
  civPanel.addChild(statsText, nextText, eraBar);
  app.stage.addChild(civPanel);
  let qualityColor = null; // 今の時代の質の色
  let eraBarWidth = 0;

  // 画面の真ん中: 時代が変わってから少しのあいだ、知らせを出す
  const banner = new PIXI.Container();
  const bannerBg = new PIXI.Graphics();
  const bannerCaption = makeText({ fontSize: 16, fill: CONFIG.color.subText });
  const bannerTitle = makeText({ fontSize: 40, fontWeight: "bold" });
  const bannerQuality = makeText({ fontSize: 20, fontWeight: "bold" });
  for (const text of [bannerCaption, bannerTitle, bannerQuality]) {
    text.anchor.set(0.5, 0);
  }
  banner.addChild(bannerBg, bannerCaption, bannerTitle, bannerQuality);
  banner.visible = false;
  app.stage.addChild(banner);

  // 確認用（release の前に外す）: 確認モードのときは、左下に札を出す
  const debugBadge = new PIXI.Container();
  if (DEBUG) {
    const sign = DEBUG_HOURS > 0 ? "+" : "";
    const label = makeText({ fontSize: 13, fontWeight: "bold" });
    label.text = `確認モード：時刻を ${sign}${DEBUG_HOURS}時間ずらしています（記録は別に保存）`;
    label.position.set(10, 6);
    const bg = new PIXI.Graphics()
      .roundRect(0, 0, label.width + 20, label.height + 12, 8)
      .fill({ color: 0xb3261e, alpha: 0.9 });
    debugBadge.addChild(bg, label);
    app.stage.addChild(debugBadge);
  }

  // 枠の大きさを中の文字に合わせる。戻り値は枠の大きさ
  function layoutWorldPanel() {
    const { padding, ringRadius } = CONFIG.hud;
    const ringSize = ringRadius * 2 + ringRadius * 0.3;
    const textX = padding + ringSize + 14;
    worldCaption.position.set(textX, padding);
    yearText.position.set(textX, worldCaption.y + worldCaption.height);
    dayText.position.set(textX, yearText.y + yearText.height);
    const textWidth = Math.max(
      worldCaption.width,
      yearText.width,
      dayText.width,
    );
    const width = textX + textWidth + padding;
    const height = dayText.y + dayText.height + padding * 0.8;
    ring.position.set(padding + ringSize / 2, height / 2);
    ringLabel.position.copyFrom(ring.position);
    drawPanelBg(worldBg, width, height);
    return { width, height };
  }

  function layoutClockPanel() {
    const { padding } = CONFIG.hud;
    const width =
      Math.max(dateText.width, timeText.width, rateText.width) + padding * 2;
    dateText.position.set(width - padding, padding);
    timeText.position.set(width - padding, dateText.y + dateText.height);
    rateText.position.set(width - padding, timeText.y + timeText.height);
    const height = rateText.y + rateText.height + padding * 0.8;
    drawPanelBg(clockBg, width, height);
    return { width, height };
  }

  function layoutCivPanel() {
    const { padding, civMinWidth } = CONFIG.hud;
    civCaption.position.set(padding, padding);
    eraText.position.set(padding, civCaption.y + civCaption.height);
    // 時代の質の札は、時代の名前の右に置く
    const badgeWidth = qualityText.width + 16;
    const badgeHeight = qualityText.height + 4;
    qualityBadge.position.set(
      eraText.x + eraText.width + 10,
      eraText.y + (eraText.height - badgeHeight) / 2,
    );
    qualityText.position.set(qualityBadge.x + 8, qualityBadge.y + 2);
    drawBadge(qualityBadge, badgeWidth, badgeHeight, qualityColor);
    statsText.position.set(padding, eraText.y + eraText.height + 2);
    nextText.position.set(padding, statsText.y + statsText.height);
    eraBar.position.set(padding, nextText.y + nextText.height + 6);
    // 文字が少し変わっただけで枠の幅が揺れないように、幅は40ずつ変える
    const contentWidth = Math.max(
      civMinWidth,
      qualityBadge.x + badgeWidth - padding,
      statsText.width,
      nextText.width,
    );
    eraBarWidth = Math.ceil(contentWidth / 40) * 40;
    const width = eraBarWidth + padding * 2;
    const height = eraBar.y + 6 + padding;
    drawPanelBg(civBg, width, height);
    return { width, height };
  }

  // 3つの枠を画面の上に置く。横に並ばないときは、2段・3段に重ねる
  function layoutPanels() {
    const { margin } = CONFIG.hud;
    const screenWidth = app.screen.width;
    const scale = hudScale(screenWidth);
    const world = layoutWorldPanel();
    const civ = layoutCivPanel();
    const clock = layoutClockPanel();
    for (const panel of [worldPanel, civPanel, clockPanel]) {
      panel.scale.set(scale);
    }
    const clockX = screenWidth - margin - clock.width * scale;
    const allWidth = world.width + civ.width + clock.width;
    const oneRow = allWidth * scale + margin * 4;
    const twoInRow = (world.width + clock.width) * scale + margin * 3;
    worldPanel.position.set(margin, margin);
    if (oneRow <= screenWidth) {
      // 1段: 左・真ん中・右
      const left = margin + world.width * scale;
      civPanel.position.set((left + clockX - civ.width * scale) / 2, margin);
      clockPanel.position.set(clockX, margin);
    } else if (twoInRow <= screenWidth) {
      // 2段: 上に左と右、その下に文明
      clockPanel.position.set(clockX, margin);
      const top = Math.max(world.height, clock.height) * scale;
      civPanel.position.set(margin, margin * 1.5 + top);
    } else {
      // 3段: 縦に重ねる
      clockPanel.position.set(margin, margin * 1.5 + world.height * scale);
      const top = clockPanel.y + clock.height * scale;
      civPanel.position.set(margin, top + margin / 2);
    }
  }

  // 真ん中の知らせの中身を並べる
  function layoutBanner() {
    const padding = 28;
    bannerTitle.position.set(0, bannerCaption.height + 4);
    bannerQuality.position.set(0, bannerTitle.y + bannerTitle.height + 2);
    const width =
      Math.max(bannerCaption.width, bannerTitle.width, bannerQuality.width) +
      padding * 2;
    const height = bannerQuality.y + bannerQuality.height;
    bannerBg
      .clear()
      .roundRect(-width / 2, -padding * 0.8, width, height + padding * 1.6, 18)
      .fill({ color: CONFIG.color.panel, alpha: 0.75 });
    const screen = app.screen;
    banner.position.set(screen.width / 2, (screen.height - height) / 2);
  }

  function layout() {
    const { width, height } = app.screen;
    const { margin } = CONFIG.hud;
    sky.clear().rect(0, 0, width, height).fill(skyGradient);
    layoutPanels();
    layoutBanner();
    debugBadge.position.set(margin, height - margin - debugBadge.height);
  }

  // 時代の進み具合の棒（今の時代の始まり〜次の時代の始まり）
  function drawEraProgress(civ) {
    const next = CONFIG.eras[civ.current.era + 1];
    eraBar.visible = Boolean(next);
    if (!next) return;
    const from = CONFIG.eras[civ.current.era].from;
    const fraction = (civ.development - from) / (next.from - from);
    drawProgressBar(eraBar, eraBarWidth, fraction, qualityColor);
  }

  // 今の時代に入ってから少しのあいだ（現実の時間で）、真ん中に知らせを出す
  function updateBanner(civ, nowMs) {
    const { periods, current } = civ;
    const { speeds } = records;
    const enteredAt = realTimeAtWorldYear(current.start, nowMs, speeds);
    const shown = nowMs - enteredAt;
    banner.visible =
      periods.length > 1 && shown >= 0 && shown < CONFIG.eraBannerMs;
    if (!banner.visible) return;
    const previous = periods[periods.length - 2];
    const quality = CONFIG.qualities[current.quality];
    const changes = [
      setText(
        bannerCaption,
        previous.era > current.era ? "文明が後退した" : "新しい時代",
      ),
      setText(bannerTitle, CONFIG.eras[current.era].name),
      setText(bannerQuality, quality.name),
    ];
    if (changes.includes(true)) {
      bannerQuality.style.fill = quality.color;
      layoutBanner();
    }
    banner.alpha = fadeInOut(shown, CONFIG.eraBannerMs);
  }

  // 毎フレーム（1秒に約60回）: Date から今の時刻を取り、
  // 速さの記録から世界年を、世界年から文明のようすを計算して、表示を更新する
  function update() {
    const now = getNow();
    const nowMs = now.getTime();
    const worldYear = worldYearAt(nowMs, records.speeds);
    const rate = rateAt(nowMs, records.speeds);
    const season = CONFIG.seasons[seasonIndex(worldYear)];
    // 介入はまだないので、発展度の増減と時代スコアの出来事は、どちらも空
    const civ = civilizationAt(worldYear, [], []);
    const quality = CONFIG.qualities[civ.current.quality];
    if (quality.color !== qualityColor) {
      qualityColor = quality.color;
      qualityText.style.fill = quality.color;
    }

    const changes = [
      setText(dateText, formatClockCaption(now)),
      setText(timeText, formatTime(now)),
      setText(rateText, formatRate(rate)),
      setText(yearText, formatWorldYear(worldYear)),
      setText(dayText, formatDayOfYear(worldYear)),
      setText(eraText, CONFIG.eras[civ.current.era].name),
      setText(qualityText, quality.name),
      setText(statsText, formatCivStats(civ)),
      setText(nextText, formatNextEra(civ, rate)),
    ];
    if (setText(ringLabel, season.name)) ringLabel.style.fill = season.color;
    drawSeasonRing(ring, yearProgress(worldYear));
    if (changes.includes(true)) layoutPanels();
    drawEraProgress(civ);
    updateBanner(civ, nowMs);
  }

  update();
  layout();
  app.renderer.on("resize", layout);
  app.ticker.add(update);
}

main();
