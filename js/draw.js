// 描画の部品: 空・文字・枠・季節の輪・札・進み具合の棒など（PixiJS で描く）
import { CONFIG } from "./config.js";

// 2つの色を t（0〜1）の割合で混ぜる
export function mixColor(a, b, t) {
  let color = 0;
  for (const shift of [16, 8, 0]) {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    color |= Math.round(x + (y - x) * t) << shift;
  }
  return color;
}

// 空（上から地平線へ、だんだん明るくなる）。
// 戻り値は、画面の大きさと地平線の高さに合わせて描き直す関数
export function createSky(app) {
  const gradient = new PIXI.FillGradient({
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
  return function layoutSky(horizon) {
    sky.clear().rect(0, 0, app.screen.width, horizon).fill(gradient);
  };
}

export function makeText(style) {
  return new PIXI.Text({
    text: "",
    style: { fontFamily: CONFIG.font, fill: CONFIG.color.text, ...style },
  });
}

// 文字が変わったときだけ書き換える（毎フレーム書き換えると重くなる）
export function setText(textObj, value) {
  if (textObj.text === value) return false;
  textObj.text = value;
  return true;
}

// 半透明の角丸の枠
export function drawPanelBg(g, width, height) {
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
export function drawSeasonRing(g, progress) {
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
export function drawBadge(g, width, height, color) {
  g.clear()
    .roundRect(0, 0, width, height, height / 2)
    .fill({ color, alpha: 0.2 })
    .stroke({ width: 1, color, alpha: 0.8 });
}

// 進み具合の棒（fraction は 0〜1）
export function drawProgressBar(g, width, fraction, color) {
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
export function fadeInOut(t, total) {
  return Math.max(0, Math.min(1, t / 400, (total - t) / 1500));
}

// 画面が狭いときは、枠と文字を少し小さくする
export function hudScale(screenWidth) {
  return Math.min(1, Math.max(0.7, screenWidth / 900));
}
