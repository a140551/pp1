// 速さのスライダー: 歩みの倍率を、1倍〜525,600倍（標準の 1/8760〜60倍）のあいだで変える。
// 溝・つまみ・目盛り・文字も、すべて PixiJS で描く。
// ・位置 p（0〜1）と倍率は対数で対応させる（倍率 ＝ 525,600 の p 乗）
// ・目盛りには標準の何倍かを出す。世界年がどれだけ速く進むかは、時代の時の流れで変わる
// ・動かしているあいだは 0.5秒に1回まで「現実の時刻・新しい倍率」を速さの記録に足し、
//   指を離したときにも1件足す。時刻は、main.js が毎フレーム Date から取ったものを使う
import { CONFIG } from "./config.js";
import { formatRate } from "./clock.js";
import { makeText, setText } from "./draw.js";

const SPEED = CONFIG.speed;
const LOG_MAX = Math.log(SPEED.maxRate);
const KNOB = 9; // つまみの半径
const TRACK = 6; // 溝の太さ
const BEYOND = 24; // 左端からこれより左へ動かすと、止められないことを知らせる

// 倍率 → スライダーの位置 p（0〜1）
function positionOf(rate) {
  return Math.log(rate) / LOG_MAX;
}

// スライダーの位置 p → 倍率（1倍きざみ。表示する倍率と、世界が進む倍率をそろえる）。
// 目盛りの近くでは、目盛りの倍率にぴったり合わせる（標準の速さへ正確に戻せるように）
function rateOf(p) {
  const near = SPEED.ticks.find(
    ({ rate }) => Math.abs(positionOf(rate) - p) < SPEED.snap,
  );
  if (near) return near.rate;
  return Math.round(Math.exp(Math.min(1, Math.max(0, p)) * LOG_MAX));
}

// スライダーを作る。changeRate(rate, t) は「現実の時刻 t から、倍率 rate で進む」記録を足す。
// warn(text) は知らせの文を出す。戻り値は { view, layout, update }
export function createSlider({ changeRate, warn }) {
  const view = new PIXI.Container();
  const caption = makeText({ fontSize: 13, fill: CONFIG.color.subText });
  const rateText = makeText({ fontSize: 14, fontWeight: "bold" });
  const standardText = makeText({
    fontSize: 11,
    fontWeight: "bold",
    fill: SPEED.mark,
  });
  const track = new PIXI.Graphics(); // 溝・目盛り・標準の印
  const fill = new PIXI.Graphics(); // 溝のうち、つまみより左
  const knob = new PIXI.Graphics();
  caption.text = "時の速さ";
  rateText.text = formatRate(CONFIG.standardRate, CONFIG.eras[0].flow);
  standardText.text = "標準";
  standardText.anchor.set(0.5, 1);
  // 目盛りの名前（標準の目盛りは、印と同じ色にする）
  const labels = SPEED.ticks.map(({ rate, name }) => {
    const label = makeText({
      fontSize: 11,
      fill: rate === CONFIG.standardRate ? SPEED.mark : CONFIG.color.subText,
    });
    label.text = name;
    return { rate, label };
  });
  view.addChild(caption, rateText, standardText, track, fill, knob);
  for (const { label } of labels) view.addChild(label);
  view.eventMode = "static";
  view.cursor = "pointer";

  let x0 = 0; // 溝の左端（いちばん遅い倍率）
  let x1 = 0; // 溝の右端（いちばん速い倍率）
  let trackY = 0; // 溝のまんなかの高さ
  let dragging = false; // つまみを動かしているか
  let hovered = false; // ポインターが乗っているか
  let pending = null; // つまみの所の倍率（動かしているあいだと、離してから記録に足すまで）
  let released = false; // 指を離した（次のフレームで記録に足す）
  let beyond = false; // 左端よりさらに左へ動かしているか
  let savedAt = -Infinity; // 最後に速さの記録に足した現実の時刻
  let drawn = ""; // 描いたつまみの位置と大きさ（変わったときだけ描き直す）

  function xOf(rate) {
    return x0 + positionOf(rate) * (x1 - x0);
  }

  // ポインターの位置から、つまみの所の倍率を決める
  function follow(event) {
    const { x } = view.toLocal(event.global);
    pending = rateOf((x - x0) / (x1 - x0));
    // 左端よりさらに左へ動かそうとしたら、時間は止めることも戻すこともできないと知らせる
    const over = x < x0 - BEYOND;
    if (over && !beyond) warn(SPEED.limit);
    beyond = over;
  }

  // 押した所へつまみを動かし、そのまま動かせるようにする
  view.on("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = true;
    released = false;
    beyond = false;
    follow(event);
  });
  view.on("globalpointermove", (event) => {
    if (dragging) follow(event);
  });
  function release() {
    if (!dragging) return;
    dragging = false;
    released = true;
  }
  view.on("pointerup", release);
  view.on("pointerupoutside", release);
  view.on("pointerover", () => {
    hovered = true;
  });
  view.on("pointerout", () => {
    hovered = false;
  });

  // 幅 width に合わせて、文字・溝・目盛りを並べる。戻り値は高さ
  function layout(width) {
    rateText.position.set(caption.width + 10, caption.height - rateText.height);
    trackY = caption.height + 20;
    x0 = KNOB + 3;
    x1 = width - KNOB - 3;
    track
      .clear()
      .roundRect(
        x0 - TRACK / 2,
        trackY - TRACK / 2,
        x1 - x0 + TRACK,
        TRACK,
        TRACK / 2,
      )
      .fill({ color: 0xffffff, alpha: 0.18 });
    // 目盛り（溝の下の短い線と名前。名前は枠からはみ出さないように寄せる）
    const labelY = trackY + TRACK / 2 + 9;
    let bottom = labelY;
    for (const { rate, label } of labels) {
      const x = xOf(rate);
      track.moveTo(x, trackY + TRACK / 2 + 3).lineTo(x, labelY - 1);
      const left = Math.max(
        0,
        Math.min(width - label.width, x - label.width / 2),
      );
      label.position.set(left, labelY);
      bottom = Math.max(bottom, labelY + label.height);
    }
    track.stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
    // 標準の印（溝の上の金色の三角と「標準」の字）
    const xs = xOf(CONFIG.standardRate);
    const top = trackY - KNOB - 10;
    track.poly([xs - 5, top, xs + 5, top, xs, top + 6]).fill(SPEED.mark);
    standardText.position.set(xs, top);
    // 押せる所: 溝のまわりと目盛り
    const hitTop = trackY - KNOB - 6;
    view.hitArea = new PIXI.Rectangle(0, hitTop, width, bottom - hitTop);
    drawn = "";
    return bottom;
  }

  // 毎フレーム: nowMs は現実の時刻、rate は記録どおりの今の倍率、flow は今の時代の時の流れ。
  // つまみの所の倍率が記録と違えば、記録に足す
  // （動かしているあいだは 0.5秒に1回まで。指を離したときは、間隔によらず足す）
  function update(nowMs, rate, flow) {
    const due = released || nowMs - savedAt >= SPEED.saveEveryMs;
    if (pending !== null && pending !== rate && due) {
      changeRate(pending, nowMs);
      savedAt = nowMs;
      rate = pending;
    }
    if (released) {
      released = false;
      pending = null;
    }
    const shown = pending ?? rate;
    setText(rateText, formatRate(shown, flow));
    // つまみと、溝のうちつまみより左（動かしているときと、乗っているときは大きくする）
    const x = xOf(shown);
    const r = dragging || hovered ? KNOB + 2 : KNOB;
    const key = `${x} ${r}`;
    if (key === drawn) return;
    drawn = key;
    fill.clear();
    if (x > x0) {
      fill
        .roundRect(
          x0 - TRACK / 2,
          trackY - TRACK / 2,
          x - x0 + TRACK,
          TRACK,
          TRACK / 2,
        )
        .fill(SPEED.color);
    }
    knob.clear();
    if (r > KNOB) {
      knob.circle(0, 0, r + 5).fill({ color: SPEED.color, alpha: 0.25 });
    }
    knob
      .circle(0, 0, r)
      .fill(0xffffff)
      .stroke({ width: 2, color: SPEED.color });
    knob.position.set(x, trackY);
  }

  return { view, layout, update };
}
