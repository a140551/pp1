// 画面の下の枠: 上の段に時の速さのスライダー（slider.js）、中の段に神の力、下の段に介入のボタン。
// 介入は、種類を選び、大地をクリックした場所で起こす。
// ボタン・案内・知らせの文・場所の目印・神の力の玉も、すべて PixiJS で描く。
// 知らせの文と目印の動きと、神の力の残り時間は、現実の時刻（main.js が Date から取る）で決める
import { CONFIG } from "./config.js";
import {
  createButton,
  drawPanelBg,
  drawPowerOrbs,
  fadeInOut,
  hudScale,
  makeText,
  setText,
} from "./draw.js";
import {
  INTERVENTIONS,
  TARGETS,
  outlineOf,
  placeFor,
} from "./interventions.js";
import { formatPower } from "./power.js";
import { createSlider } from "./slider.js";

const TYPES = CONFIG.interventions.types;
const UI = CONFIG.ui;
const PADDING = 8; // 下の枠の内側の余白

// 炎の形（先が上を向いたしずく形）。大きさを k 倍にして、下へ dy ずらす
function flame(g, s, k, dy) {
  const p = (x, y) => [x * s * k, y * s * k + dy];
  return g
    .moveTo(...p(0, -0.55))
    .bezierCurveTo(...p(0.12, -0.3), ...p(0.4, -0.1), ...p(0.32, 0.2))
    .bezierCurveTo(...p(0.26, 0.46), ...p(-0.26, 0.46), ...p(-0.32, 0.2))
    .bezierCurveTo(...p(-0.4, -0.06), ...p(-0.05, -0.22), ...p(0, -0.55));
}

// ボタンの絵（中心が (0, 0)、大きさ s）
const ICONS = {
  // 雲と雨の筋
  rain(g, s, color) {
    g.circle(-s * 0.22, -s * 0.12, s * 0.24).fill(color);
    g.circle(s * 0.1, -s * 0.24, s * 0.3).fill(color);
    g.circle(s * 0.36, -s * 0.08, s * 0.2).fill(color);
    g.rect(-s * 0.4, -s * 0.12, s * 0.9, s * 0.2).fill(color);
    for (const dx of [-0.25, 0.05, 0.35]) {
      g.moveTo(s * dx, s * 0.2).lineTo(s * (dx - 0.1), s * 0.48);
    }
    g.stroke({ width: Math.max(1.5, s * 0.09), color, cap: "round" });
  },
  // 電球と、まわりに出る光
  inspiration(g, s, color) {
    const cy = -s * 0.08; // 電球の玉のまんなか
    g.circle(0, cy, s * 0.27).fill(color);
    // 玉から口金へ細くなる首と、口金
    g.poly([
      { x: -s * 0.15, y: s * 0.1 },
      { x: s * 0.15, y: s * 0.1 },
      { x: s * 0.1, y: s * 0.28 },
      { x: -s * 0.1, y: s * 0.28 },
    ]).fill(color);
    g.roundRect(-s * 0.11, s * 0.32, s * 0.22, s * 0.12, s * 0.04).fill(color);
    // 玉のまわりの光（上半分に5本）
    for (const deg of [-160, -125, -90, -55, -20]) {
      const dx = Math.cos((deg * Math.PI) / 180) * s;
      const dy = Math.sin((deg * Math.PI) / 180) * s;
      g.moveTo(dx * 0.4, cy + dy * 0.4).lineTo(dx * 0.55, cy + dy * 0.55);
    }
    g.stroke({ width: Math.max(1.5, s * 0.08), color, cap: "round" });
  },
  // 炎と、なかの明るい炎
  fire(g, s, color) {
    flame(g, s, 1, 0).fill(color);
    flame(g, s, 0.5, s * 0.16).fill(CONFIG.world.palette.fire[1]);
  },
  // 3本の波
  flood(g, s, color) {
    for (const row of [-0.28, 0.02, 0.32]) {
      for (let i = 0; i <= 16; i++) {
        const x = s * (-0.45 + (0.9 * i) / 16);
        const y = s * (row + 0.08 * Math.sin((i / 16) * Math.PI * 3));
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    }
    g.stroke({ width: Math.max(1.5, s * 0.1), color, cap: "round" });
  },
};

// 下の枠を作って舞台に置く。world は画面の位置と地図の位置を直す関数
// （toMap・toScreen）を持つ。camera はドラッグしたかを知らせる（camera.js）。
// act(type, u, v) は介入を起こし、{ ok, message } を返す。
// changeRate(rate, t) は「現実の時刻 t から、倍率 rate で進む」倍率の記録を足す。
// openTimeline() は年表を、openTech() は技術の一覧を開く。戻り値は { layout, update, top }
export function createUi(
  app,
  { world, camera, act, changeRate, openTimeline, openTech },
) {
  const marker = new PIXI.Graphics(); // 場所の目印（ポインターの所）
  const bar = new PIXI.Container();
  const barBg = new PIXI.Graphics();
  // 枠の上を押したときは、世界を動かさない（カメラは、世界の上で押したときだけ動く）
  barBg.eventMode = "static";
  bar.addChild(barBg);
  // 選んでいるあいだの案内と、起こしたときの知らせ。
  // 文字のまわりを暗く縁取って、雪の上でも読めるようにする
  const outline = { color: CONFIG.color.panel, width: 4, join: "round" };
  const hint = makeText({ fontSize: 15, stroke: outline });
  const message = makeText({
    fontSize: 15,
    fontWeight: "bold",
    stroke: outline,
    align: "center", // 2行になったとき（神殿が建ったときなど）も、まんなかにそろえる
  });
  hint.anchor.set(0.5, 1);
  message.anchor.set(0.5, 1);
  app.stage.addChild(marker, bar, hint, message);

  let selected = null; // 選んでいる介入の種類
  let hovered = null; // ポインターが乗っているボタン
  let pointer = null; // 最後のポインターの位置
  let pressedOnBar = false; // 押し始めた所が、下の枠の上だったか
  let messageAt = -Infinity; // 知らせを出した現実の時刻（null なら次のフレームから）
  let powerFaith = false; // 神の力が、信仰の恵みで速くたまっているか（文字の色を変えたか）

  // 時の速さのスライダー（左端よりさらに左へ動かそうとしたときは、知らせの文を出す）
  const slider = createSlider({
    changeRate,
    warn: (text) => say(text, false),
  });
  bar.addChild(slider.view);

  // 神の力の段: 「神の力」の字、力の玉、次の1つがたまるまでの現実の残り時間
  const powerRow = new PIXI.Container();
  const powerLabel = makeText({ fontSize: 15, fontWeight: "bold" });
  powerLabel.text = "神の力";
  const orbs = new PIXI.Graphics();
  const powerText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  powerLabel.anchor.set(0, 0.5);
  powerText.anchor.set(0, 0.5);
  powerRow.addChild(powerLabel, orbs, powerText);
  bar.addChild(powerRow);

  // 年表と技術の一覧のボタン（スライダーの段の右上に、右から 年表・技術）
  const timelineButton = createButton("年表", openTimeline);
  const techButton = createButton("技術", openTech);
  bar.addChild(timelineButton.view, techButton.view);

  const buttons = INTERVENTIONS.map((type) => {
    const { name, color } = TYPES[type];
    const button = new PIXI.Container();
    const bg = new PIXI.Graphics();
    const icon = new PIXI.Graphics();
    const label = makeText({ fontSize: 17, fontWeight: "bold" });
    label.text = name;
    label.anchor.set(0, 0.5);
    const h = UI.buttonHeight;
    ICONS[type](icon, h * 0.5, color);
    icon.position.set(h * 0.55, h / 2);
    label.position.set(h, h / 2);
    button.addChild(bg, icon, label);
    button.eventMode = "static";
    button.cursor = "pointer";
    // ボタンを押すと選ぶ。選んでいるボタンをもう一度押すと、やめる
    button.on("pointertap", (event) => {
      event.stopPropagation();
      selected = selected === type ? null : type;
      drawButtons();
    });
    button.on("pointerover", () => {
      hovered = type;
      drawButtons();
    });
    button.on("pointerout", () => {
      if (hovered === type) hovered = null;
      drawButtons();
    });
    bar.addChild(button);
    return { type, color, button, bg, label };
  });
  // ボタンの幅: いちばん長い名前が入る幅（UI.buttonWidth より狭くはしない）
  const buttonWidth = Math.max(
    UI.buttonWidth,
    ...buttons.map(({ label }) => UI.buttonHeight + label.width + 14),
  );

  // ボタンの地と縁（選んでいるボタンは明るく、縁を太くする）
  function drawButtons() {
    const { buttonHeight: h } = UI;
    const w = buttonWidth;
    for (const { type, color, bg } of buttons) {
      const on = selected === type;
      const over = hovered === type;
      bg.clear()
        .roundRect(0, 0, w, h, 12)
        .fill({
          color: on ? color : CONFIG.color.panel,
          alpha: on ? 0.35 : 0.75,
        })
        .stroke({
          width: on ? 2.5 : 1.2,
          color,
          alpha: on || over ? 1 : 0.55,
        });
    }
  }

  // ポインターの位置が、下の枠の上か
  function onBar({ x, y }) {
    return (
      x >= bar.x &&
      x <= bar.x + bar.width &&
      y >= bar.y &&
      y <= bar.y + bar.height
    );
  }

  // 知らせの文を出す（出し始めは次のフレームの時刻）
  function say(text, ok) {
    setText(message, text);
    message.style.fill = ok ? CONFIG.color.text : UI.error;
    messageAt = null;
  }

  // 大地をクリックしたら、選んでいる介入をその場所で起こす。
  // 下の枠で押し始めたとき（スライダーを動かして、大地の上で離したときなど）と、
  // 世界をドラッグして動かしたときと、押せる枠やボタンの上を押したときは起こさない
  app.stage.eventMode = "static";
  app.stage.hitArea = app.screen;
  app.stage.on("pointermove", (event) => {
    pointer = { x: event.global.x, y: event.global.y };
  });
  app.stage.on("pointerdown", (event) => {
    pressedOnBar = onBar(event.global);
  });
  app.stage.on("pointertap", (event) => {
    const point = { x: event.global.x, y: event.global.y };
    pointer = point;
    if (!selected || pressedOnBar || onBar(point) || camera.dragged()) return;
    if (event.target !== app.stage) return;
    const place = world.toMap(point.x, point.y);
    if (!place) {
      // 宇宙を遠くから見ているときと、ほかの天体を見ているときは、まず地球に近づいてもらう
      const miss = world.inSpace()
        ? UI.spaceMiss
        : TARGETS[TYPES[selected].target].miss;
      say(miss, false);
      return;
    }
    const result = act(selected, place.u, place.v);
    say(result.message, result.ok);
    if (result.ok) {
      selected = null;
      drawButtons();
    }
  });

  function layout() {
    const { buttonHeight: h, gap, rowGap } = UI;
    const w = buttonWidth;
    const { margin } = CONFIG.hud;
    const screen = app.screen;
    // 上の段にスライダー、中の段に神の力、下の段にボタン
    // （スライダーの幅は、ボタンの並びの幅にそろえる）
    const rowWidth = buttons.length * w + (buttons.length - 1) * gap;
    slider.view.position.set(PADDING + 4, PADDING + 4);
    const powerTop = slider.view.y + slider.layout(rowWidth - 8) + rowGap;
    const powerHeight = Math.max(
      powerLabel.height,
      CONFIG.power.orb.radius * 2 + 4,
    );
    powerRow.position.set(PADDING + 4, powerTop);
    powerLabel.position.set(0, powerHeight / 2);
    orbs.position.set(powerLabel.width + 12, powerHeight / 2);
    powerText.position.set(
      orbs.x + drawPowerOrbs(orbs, 0, 0) + 14,
      powerHeight / 2,
    );
    const buttonsTop = powerTop + powerHeight + rowGap;
    buttons.forEach(({ button }, i) => {
      button.position.set(PADDING + i * (w + gap), buttonsTop);
    });
    const width = PADDING * 2 + rowWidth;
    const height = buttonsTop + h + PADDING;
    drawPanelBg(barBg, width, height, UI.panelAlpha);
    timelineButton.view.position.set(
      PADDING + rowWidth - timelineButton.width,
      PADDING,
    );
    techButton.view.position.set(
      timelineButton.view.x - 8 - techButton.width,
      PADDING,
    );
    drawButtons();
    // 狭い画面では小さくする（画面の幅に収まるように）
    const scale = Math.min(
      hudScale(screen.width),
      (screen.width - margin) / width,
    );
    for (const item of [bar, hint, message]) item.scale.set(scale);
    bar.position.set(
      (screen.width - width * scale) / 2,
      screen.height - margin - height * scale,
    );
    hint.position.set(screen.width / 2, bar.y - 8);
  }

  // 場所の目印: 今クリックしたら選んでいる介入が起きる範囲を描く（ゆっくり明滅する）。
  // 人が住む所で起きる介入はその所を囲み、川で起きる介入は水があふれる所を囲む。
  // civ は今の文明
  function drawMarker(nowMs, civ) {
    marker.clear();
    if (!selected || !pointer || onBar(pointer)) return;
    const point = world.toMap(pointer.x, pointer.y);
    const place = point && placeFor(selected, point.u, point.v, civ);
    if (!place) return;
    const { color } = TYPES[selected];
    const outline = outlineOf(place).map(([u, v]) => world.toScreen(u, v));
    const pulse = 0.75 + 0.25 * Math.sin(nowMs / 250);
    marker
      .poly(outline)
      .fill({ color, alpha: 0.12 * pulse })
      .stroke({ width: 2, color, alpha: 0.85 * pulse });
  }

  // 毎フレーム: スライダー・神の力・案内・知らせ・目印を、現実の時刻 nowMs と、
  // 今の文明 civ と、倍率の記録どおりの今の倍率 rate と、今の神の力 power（power.js）に合わせる
  function update(nowMs, civ, rate, power) {
    slider.update(nowMs, rate);
    const glow =
      0.5 + 0.5 * Math.sin((nowMs / CONFIG.power.pulseMs) * Math.PI * 2);
    drawPowerOrbs(orbs, power.amount, glow);
    setText(powerText, formatPower(power, nowMs));
    // 信仰の恵みで速くたまっているあいだは、善い神の色で出す
    // （色を変えると文字を描き直すので、変わったときだけ変える）
    if (power.faith !== powerFaith) {
      powerFaith = power.faith;
      powerText.style.fill = powerFaith
        ? CONFIG.faith.colors.good
        : CONFIG.color.subText;
    }
    // 力が1つもないあいだは、介入のボタンを暗くする（選ぶことはできる。
    // 大地を押すと、力が足りないことと、次の力までの残り時間を知らせる）
    const alpha = power.count < 1 ? UI.emptyAlpha : 1;
    for (const { button } of buttons) button.alpha = alpha;
    if (messageAt === null) messageAt = nowMs;
    message.alpha = fadeInOut(nowMs - messageAt, UI.messageMs);
    message.visible = message.alpha > 0;
    hint.visible = Boolean(selected);
    if (selected) {
      const { name, target } = TYPES[selected];
      setText(
        hint,
        `${name}：${TARGETS[target].hint}（ボタンをもう一度押すとやめる）`,
      );
    }
    const above = hint.visible ? hint.height + 6 : 0;
    message.position.set(app.screen.width / 2, hint.y - above);
    drawMarker(nowMs, civ);
    // ポインターの形: ドラッグしているあいだはつかんだ手、介入を選んでいるあいだは十字、
    // それ以外は開いた手（ドラッグで世界を動かせることを見せる）
    let cursor = selected ? "crosshair" : "grab";
    if (camera.dragging()) cursor = "grabbing";
    app.stage.cursor = cursor;
  }

  // 下の枠の上の端（カメラの「全体」では、世界をここより上に見せる）
  function top() {
    return bar.y;
  }

  return { layout, update, top };
}
