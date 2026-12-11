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

  // 2つの枠を画面の上に置く。横に並ばないときは、縦に重ねる
  function layoutPanels() {
    const { margin } = CONFIG.hud;
    const screenWidth = app.screen.width;
    const scale = hudScale(screenWidth);
    const world = layoutWorldPanel();
    const clock = layoutClockPanel();
    worldPanel.scale.set(scale);
    clockPanel.scale.set(scale);
    worldPanel.position.set(margin, margin);
    if ((world.width + clock.width) * scale + margin * 3 <= screenWidth) {
      const x = screenWidth - margin - clock.width * scale;
      clockPanel.position.set(x, margin);
    } else {
      clockPanel.position.set(margin, margin * 1.5 + world.height * scale);
    }
  }

  function layout() {
    const { width, height } = app.screen;
    const { margin } = CONFIG.hud;
    sky.clear().rect(0, 0, width, height).fill(skyGradient);
    layoutPanels();
    debugBadge.position.set(margin, height - margin - debugBadge.height);
  }

  // 毎フレーム（1秒に約60回）: Date から今の時刻を取り、
  // 速さの記録から世界年を計算して、上の表示を更新する
  function update() {
    const now = getNow();
    const nowMs = now.getTime();
    const worldYear = worldYearAt(nowMs, records.speeds);
    const rate = rateAt(nowMs, records.speeds);
    const season = CONFIG.seasons[seasonIndex(worldYear)];

    const changes = [
      setText(dateText, formatClockCaption(now)),
      setText(timeText, formatTime(now)),
      setText(rateText, formatRate(rate)),
      setText(yearText, formatWorldYear(worldYear)),
      setText(dayText, formatDayOfYear(worldYear)),
    ];
    if (setText(ringLabel, season.name)) ringLabel.style.fill = season.color;
    drawSeasonRing(ring, yearProgress(worldYear));
    if (changes.includes(true)) layoutPanels();
  }

  update();
  layout();
  app.renderer.on("resize", layout);
  app.ticker.add(update);
}

main();
