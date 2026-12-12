// 描画の部品: 空・文字・枠・小さいボタン・季節の輪・札・進み具合の棒・評判のメーター・神の力の玉など（PixiJS で描く）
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

// 上から下へ色が変わるグラデーション（stops は [位置 0〜1, 色, 濃さ]）
function verticalGradient(stops) {
  return new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: stops.map(([offset, color, alpha = 1]) => ({
      offset,
      color: new PIXI.Color(color).setAlpha(alpha),
    })),
  });
}

// 空（上から地平線へ、だんだん明るくなる）と、神の評判で空にのせる色。
// 戻り値は { layout（画面の大きさと地平線の高さに合わせて描き直す）, update（毎フレーム） }
export function createSky(app) {
  const { skyTop, skyBottom } = CONFIG.color;
  const tint = CONFIG.faith.sky;
  const gradient = verticalGradient([
    [0, skyTop],
    [1, skyBottom],
  ]);
  // 善い神: 地平線から暖かい光がさす。悪い神: 上から暗くなる
  const goodLight = verticalGradient([
    [0, tint.good, 0.15],
    [1, tint.good, 1],
  ]);
  const badDark = verticalGradient([
    [0, tint.bad, 1],
    [1, tint.bad, 0.45],
  ]);
  const sky = new PIXI.Graphics();
  const mood = new PIXI.Graphics();
  app.stage.addChild(sky, mood);
  let horizon = 0;
  let drawn = null; // 描いてある「色の濃さ・地平線の高さ」

  function layout(newHorizon) {
    horizon = newHorizon;
    sky.clear().rect(0, 0, app.screen.width, horizon).fill(gradient);
    drawn = null;
  }

  // 毎フレーム: 評判 reputation（−100〜+100）の大きさに合わせて、空に色をのせる
  function update(reputation) {
    const t = reputation / CONFIG.faith.limit;
    const strength = t >= 0 ? t * tint.goodAlpha : -t * tint.badAlpha;
    const alpha = Math.round(strength * 200) / 200; // 少し変わっただけでは描き直さない
    const key = `${Math.sign(t)} ${alpha} ${horizon} ${app.screen.width}`;
    if (key === drawn) return;
    drawn = key;
    mood.clear();
    if (alpha <= 0) return;
    mood
      .rect(0, 0, app.screen.width, horizon)
      .fill({ fill: t >= 0 ? goodLight : badDark, alpha });
  }

  return { layout, update };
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

// 半透明の角丸の枠（alpha は枠の濃さ）
export function drawPanelBg(g, width, height, alpha = CONFIG.hud.panelAlpha) {
  g.clear()
    .roundRect(0, 0, width, height, CONFIG.hud.radius)
    .fill({ color: CONFIG.color.panel, alpha });
}

// 小さいボタン（「年表」「閉じる」など）。onTap は押したときに呼ぶ関数。
// 押したことは、うしろ（大地の介入など）へは届けない。戻り値は { view, width, height }
export function createButton(label, onTap) {
  const view = new PIXI.Container();
  const bg = new PIXI.Graphics();
  const text = makeText({ fontSize: 14, fontWeight: "bold" });
  text.text = label;
  const width = text.width + 24;
  const height = text.height + 10;
  text.position.set(12, 5);
  const draw = (over) =>
    bg
      .clear()
      .roundRect(0, 0, width, height, height / 2)
      .fill({ color: CONFIG.color.panel, alpha: over ? 0.95 : 0.7 })
      .stroke({
        width: 1.2,
        color: CONFIG.color.subText,
        alpha: over ? 1 : 0.6,
      });
  draw(false);
  view.addChild(bg, text);
  view.eventMode = "static";
  view.cursor = "pointer";
  view.on("pointerover", () => draw(true));
  view.on("pointerout", () => draw(false));
  view.on("pointertap", (event) => {
    event.stopPropagation();
    draw(false);
    onTap();
  });
  return { view, width, height };
}

// 円弧を1本描く（中心は (0, 0)）
function strokeArc(g, radius, start, end, style) {
  g.moveTo(Math.cos(start) * radius, Math.sin(start) * radius)
    .arc(0, 0, radius, start, end)
    .stroke(style);
}

// 季節の輪: 季節のめぐり（春の初めの3月1日から次の3月1日まで）で1周する。
// 上から時計回りに 春→夏→秋→冬。progress は clock.js の seasonPhase（0〜1）。
// 春の初めから過ぎた部分を明るく塗り、今の位置に白い点を置く。
// progress が null（季節のめぐりが速すぎて見えない）なら、4つの季節を同じ薄さで描き、点は置かない
export function drawSeasonRing(g, progress) {
  const radius = CONFIG.hud.ringRadius;
  const width = radius * 0.3;
  const gap = 0.07; // 季節の区切りのすき間（ラジアン）
  const quarter = Math.PI / 2;

  g.clear();
  if (progress === null) {
    CONFIG.seasons.forEach((season, i) => {
      const start = -quarter + i * quarter + gap / 2;
      strokeArc(g, radius, start, start + quarter - gap, {
        width,
        color: season.color,
        alpha: 0.5,
      });
    });
    return;
  }
  const current = Math.min(3, Math.floor(progress * 4));
  let dotAngle = 0;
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

// 評判のメーター（左が悪い神、右が善い神。value は −100〜+100）。
// 善い神と悪い神の境（±40）に印を付け、今の評判の所に白い丸を置く
let meterGradient = null; // 1回だけ作って使い回す
export function drawMeter(g, width, value) {
  const { limit, good, fear, colors } = CONFIG.faith;
  const height = 8;
  meterGradient ??= new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: colors.bad },
      { offset: 0.5, color: colors.calm },
      { offset: 1, color: colors.good },
    ],
  });
  const xOf = (v) => ((v + limit) / (2 * limit)) * width;
  g.clear()
    .roundRect(0, 0, width, height, height / 2)
    .fill({ fill: meterGradient, alpha: 0.85 });
  for (const mark of [fear, good]) {
    g.rect(xOf(mark) - 1, -3, 2, height + 6).fill({
      color: 0xffffff,
      alpha: 0.7,
    });
  }
  g.circle(xOf(value), height / 2, height * 0.85)
    .fill(0xffffff)
    .stroke({ width: 2, color: CONFIG.color.panel });
}

// 神の力の玉を横に並べる（左端の玉の中心が (半径, 0)。戻り値は並べた幅）。
// amount はたまっている量。たまった玉は塗って光らせ（glow は光の強さ 0〜1）、
// たまりかけの玉は、たまった割合だけ縁を上から時計回りに満たす
export function drawPowerOrbs(g, amount, glow) {
  const { max, color, orb } = CONFIG.power;
  const r = orb.radius;
  const top = -Math.PI / 2;
  g.clear();
  for (let i = 0; i < max; i++) {
    const x = r + i * (r * 2 + orb.gap);
    const filled = Math.min(1, Math.max(0, amount - i));
    if (filled >= 1 - 1e-9) {
      g.circle(x, 0, r * 1.5).fill({ color, alpha: 0.12 + 0.14 * glow });
      g.circle(x, 0, r).fill(color);
      g.circle(x - r * 0.3, -r * 0.3, r * 0.32).fill({
        color: 0xffffff,
        alpha: 0.65,
      });
      continue;
    }
    g.circle(x, 0, r)
      .fill({ color, alpha: 0.08 })
      .stroke({ width: 1.5, color, alpha: 0.35 });
    if (filled > 0) {
      g.moveTo(x, -r)
        .arc(x, 0, r, top, top + filled * Math.PI * 2)
        .stroke({ width: 2.5, color, cap: "round" });
    }
  }
  return max * r * 2 + (max - 1) * orb.gap;
}

// 現れて、しばらく見えて、消えていく（t は出始めてからのミリ秒）
export function fadeInOut(t, total) {
  return Math.max(0, Math.min(1, t / 400, (total - t) / 1500));
}

// 画面が狭いときは、枠と文字を少し小さくする
export function hudScale(screenWidth) {
  return Math.min(1, Math.max(0.7, screenWidth / 900));
}
