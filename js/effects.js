// 介入の演出: 起きてすぐの雨などを描く（毎フレーム描き直す）。
// 演出の進み具合は、介入の現実の時刻からの経過（Date から計算）で決める。
// view は画面の中の大地の位置と大きさ（world.js が作る）
import { CONFIG } from "./config.js";
import { fadeInOut } from "./draw.js";
import { hash } from "./buildings.js";

const TYPES = CONFIG.interventions.types;

// 雨: 雲がかかり、雨の筋が落ちて、大地が濡れる。age は起きてからの現実のミリ秒
function drawRain(g, view, act, age, nowMs) {
  const alpha = fadeInOut(age, CONFIG.interventions.shownMs);
  const { area } = TYPES.rain;
  const center = view.toScreen(act.u, act.v);
  const rx = view.toScreen(act.u + area.u, act.v).x - center.x;
  const ry = view.toScreen(act.u, act.v + area.v).y - center.y;
  const s = view.size(act.v);
  const cloud = center.y - s * 4.2; // 雲の下の端
  // 濡れた大地
  g.ellipse(center.x, center.y, rx, ry).fill({
    color: 0x1d3350,
    alpha: 0.22 * alpha,
  });
  // 雨の筋: 雲から、それぞれの落ちる所まで（0.7秒で落ちる）
  for (let i = 0; i < 48; i++) {
    const x = center.x + (hash(i, 1) * 2 - 1) * rx * 0.9;
    const ground = center.y + (hash(i, 2) * 2 - 1) * ry * 0.8;
    const k = (nowMs / 700 + hash(i, 3)) % 1;
    const y = cloud + (ground - cloud) * k;
    g.moveTo(x, y).lineTo(x - s * 0.06, y + s * 0.45);
  }
  g.stroke({
    width: Math.max(1, s * 0.04),
    color: 0x9fbde0,
    alpha: 0.6 * alpha,
  });
  // 雲
  for (let i = 0; i < 7; i++) {
    const x = center.x + (i / 6 - 0.5) * rx * 1.6;
    const y = cloud - s * (0.25 + 0.35 * hash(i, 4));
    const w = s * (0.9 + 0.5 * hash(i, 5));
    g.ellipse(x, y, w, w * 0.5).fill({ color: 0x8794a6, alpha: 0.9 * alpha });
  }
}

// 起きてすぐの介入の演出を、すべて描き直す（acts は interventions.js の recentActs）
export function drawEffects(g, view, acts, nowMs) {
  g.clear();
  for (const act of acts) {
    const age = nowMs - act.t;
    if (act.type === "rain") drawRain(g, view, act, age, nowMs);
  }
}
