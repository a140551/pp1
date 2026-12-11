// 画面の下のボタン: 介入の種類を選び、大地をクリックした場所で介入を起こす。
// ボタン・案内・知らせの文・場所の目印も、すべて PixiJS で描く。
// 知らせの文と目印の動きは、現実の時刻（main.js が Date から取る）で決める
import { CONFIG } from "./config.js";
import { drawPanelBg, fadeInOut, hudScale, makeText, setText } from "./draw.js";
import { INTERVENTIONS } from "./interventions.js";

const TYPES = CONFIG.interventions.types;
const UI = CONFIG.ui;
const PADDING = 8; // ボタンの並びの枠の内側の余白

// ボタンの絵（中心が (0, 0)、大きさ s）
function drawIcon(g, type, s, color) {
  if (type === "rain") {
    // 雲と雨の筋
    g.circle(-s * 0.22, -s * 0.12, s * 0.24).fill(color);
    g.circle(s * 0.1, -s * 0.24, s * 0.3).fill(color);
    g.circle(s * 0.36, -s * 0.08, s * 0.2).fill(color);
    g.rect(-s * 0.4, -s * 0.12, s * 0.9, s * 0.2).fill(color);
    for (const dx of [-0.25, 0.05, 0.35]) {
      g.moveTo(s * dx, s * 0.2).lineTo(s * (dx - 0.1), s * 0.48);
    }
    g.stroke({ width: Math.max(1.5, s * 0.09), color, cap: "round" });
  }
}

// ボタンを並べて舞台に置く。world は画面の位置と地図の位置を直す関数
// （toMap・toScreen）を持つ。act(type, u, v) は介入を起こし、{ ok, message } を返す。
// 戻り値は { layout, update }
export function createUi(app, { world, act }) {
  const marker = new PIXI.Graphics(); // 場所の目印（ポインターの所）
  const bar = new PIXI.Container();
  const barBg = new PIXI.Graphics();
  bar.addChild(barBg);
  // 選んでいるあいだの案内と、起こしたときの知らせ。
  // 文字のまわりを暗く縁取って、雪の上でも読めるようにする
  const outline = { color: CONFIG.color.panel, width: 4, join: "round" };
  const hint = makeText({ fontSize: 15, stroke: outline });
  const message = makeText({
    fontSize: 15,
    fontWeight: "bold",
    stroke: outline,
  });
  hint.anchor.set(0.5, 1);
  message.anchor.set(0.5, 1);
  app.stage.addChild(marker, bar, hint, message);

  let selected = null; // 選んでいる介入の種類
  let hovered = null; // ポインターが乗っているボタン
  let pointer = null; // 最後のポインターの位置
  let messageAt = -Infinity; // 知らせを出した現実の時刻（null なら次のフレームから）

  const buttons = INTERVENTIONS.map((type) => {
    const { name, blessing } = TYPES[type];
    const color = blessing ? UI.blessing : UI.disaster;
    const button = new PIXI.Container();
    const bg = new PIXI.Graphics();
    const icon = new PIXI.Graphics();
    const label = makeText({ fontSize: 17, fontWeight: "bold" });
    label.text = name;
    label.anchor.set(0, 0.5);
    const h = UI.buttonHeight;
    drawIcon(icon, type, h * 0.5, color);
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
    return { type, color, button, bg };
  });

  // ボタンの地と縁（選んでいるボタンは明るく、縁を太くする）
  function drawButtons() {
    const { buttonWidth: w, buttonHeight: h } = UI;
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

  // ポインターの位置が、ボタンの並びの枠の上か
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

  // 大地をクリックしたら、選んでいる介入をその場所で起こす
  app.stage.eventMode = "static";
  app.stage.hitArea = app.screen;
  app.stage.on("pointermove", (event) => {
    pointer = { x: event.global.x, y: event.global.y };
  });
  app.stage.on("pointertap", (event) => {
    const point = { x: event.global.x, y: event.global.y };
    pointer = point;
    if (!selected || onBar(point)) return;
    const place = world.toMap(point.x, point.y);
    if (!place) {
      say("大地の上をクリックしてください", false);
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
    const { buttonWidth: w, buttonHeight: h, gap } = UI;
    const { margin } = CONFIG.hud;
    const screen = app.screen;
    buttons.forEach(({ button }, i) => {
      button.position.set(PADDING + i * (w + gap), PADDING);
    });
    const width = PADDING * 2 + buttons.length * w + (buttons.length - 1) * gap;
    const height = PADDING * 2 + h;
    drawPanelBg(barBg, width, height);
    drawButtons();
    const scale = hudScale(screen.width);
    for (const item of [bar, hint, message]) item.scale.set(scale);
    bar.position.set(
      (screen.width - width * scale) / 2,
      screen.height - margin - height * scale,
    );
    hint.position.set(screen.width / 2, bar.y - 8);
  }

  // 場所の目印: 選んでいる介入が起きる範囲を、ポインターの所に描く（ゆっくり明滅する）
  function drawMarker(nowMs) {
    marker.clear();
    if (!selected || !pointer || onBar(pointer)) return;
    const place = world.toMap(pointer.x, pointer.y);
    if (!place) return;
    const { area, blessing } = TYPES[selected];
    const color = blessing ? UI.blessing : UI.disaster;
    const center = world.toScreen(place.u, place.v);
    const side = world.toScreen(place.u + area.u, place.v);
    const front = world.toScreen(place.u, place.v + area.v);
    const pulse = 0.75 + 0.25 * Math.sin(nowMs / 250);
    marker
      .ellipse(center.x, center.y, side.x - center.x, front.y - center.y)
      .fill({ color, alpha: 0.12 * pulse })
      .stroke({ width: 2, color, alpha: 0.85 * pulse });
  }

  // 毎フレーム: 案内・知らせ・目印を、現実の時刻 nowMs に合わせる
  function update(nowMs) {
    if (messageAt === null) messageAt = nowMs;
    message.alpha = fadeInOut(nowMs - messageAt, UI.messageMs);
    message.visible = message.alpha > 0;
    hint.visible = Boolean(selected);
    if (selected) {
      const { name } = TYPES[selected];
      setText(
        hint,
        `${name}：大地をクリックして場所を選ぶ（ボタンをもう一度押すとやめる）`,
      );
    }
    const above = hint.visible ? hint.height + 6 : 0;
    message.position.set(app.screen.width / 2, hint.y - above);
    drawMarker(nowMs);
    app.stage.cursor = selected ? "crosshair" : "default";
  }

  return { layout, update };
}
