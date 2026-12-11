// 神の視点で見守る人類史
// ・画面に見せるものは、文字も含めてすべて PixiJS の部品で作り、舞台（stage）に置く
// ・時刻は毎フレーム Date から取る（フレーム数を足し上げて時間を進めない）

// ===== 設定 =====
const CONFIG = {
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
  hud: {
    margin: 16, // 画面の端から枠までの間隔
    padding: 14, // 枠の内側の余白
    radius: 14, // 枠の角の丸み
    panelAlpha: 0.55, // 枠の濃さ
  },
};

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

// ===== 現実の時刻を文字にする =====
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

// 画面が狭いときは、枠と文字を少し小さくする
function hudScale(screenWidth) {
  return Math.min(1, Math.max(0.7, screenWidth / 900));
}

// ===== 組み立て =====
async function main() {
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

  // 右上: 現実の時刻
  const clockPanel = new PIXI.Container();
  const clockBg = new PIXI.Graphics();
  const dateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const timeText = makeText({
    fontFamily: CONFIG.digitFont,
    fontSize: 36,
    fontWeight: "bold",
  });
  dateText.anchor.set(1, 0);
  timeText.anchor.set(1, 0);
  clockPanel.addChild(clockBg, dateText, timeText);
  app.stage.addChild(clockPanel);

  // 枠の大きさと置き場所を、中の文字と画面の大きさに合わせる
  function layoutClockPanel() {
    const { margin, padding } = CONFIG.hud;
    const width = Math.max(dateText.width, timeText.width) + padding * 2;
    dateText.position.set(width - padding, padding);
    timeText.position.set(width - padding, padding + dateText.height);
    const height = timeText.y + timeText.height + padding * 0.6;
    drawPanelBg(clockBg, width, height);

    const scale = hudScale(app.screen.width);
    clockPanel.scale.set(scale);
    clockPanel.position.set(app.screen.width - margin - width * scale, margin);
  }

  function layout() {
    sky.clear().rect(0, 0, app.screen.width, app.screen.height).fill(skyGradient);
    layoutClockPanel();
  }

  // 毎フレーム（1秒に約60回）: Date から今の時刻を取り、表示を更新する
  function update() {
    const now = new Date();
    const changedDate = setText(dateText, formatClockCaption(now));
    const changedTime = setText(timeText, formatTime(now));
    if (changedDate || changedTime) layoutClockPanel();
  }

  update();
  layout();
  app.renderer.on("resize", layout);
  app.ticker.add(update);
}

main();
