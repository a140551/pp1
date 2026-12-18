// 介入の演出: 起きてすぐの雨・ひらめきの光などを描く（毎フレーム描き直す）。
// 演出の進み具合は、介入の現実の時刻からの経過（Date から計算）で決める。
// 位置は世界の座標（カメラで動かす前）。view は地図の座標を世界の座標に直す関数と、
// 大きさの基準（world.js が作る）
import { CONFIG } from "./config.js";
import { fadeInOut } from "./draw.js";
import { drawFlames, hash } from "./buildings.js";
import { outlineOf, placeOf } from "./interventions.js";
import { riverAt } from "./map.js";

const TYPES = CONFIG.interventions.types;

// 介入 act の範囲 place（地図の上）を、世界の中心 center と半径 rx・ry にする
// （s は大きさの目安）
function screenArea(view, act) {
  const place = placeOf(act);
  const center = view.toWorld(place.u, place.v);
  return {
    view,
    place,
    center,
    rx: view.flat(place.u + place.rx, place.v).x - view.flat(place.u, place.v).x,
    ry: view.flat(place.u, place.v + place.ry).y - view.flat(place.u, place.v).y,
    s: view.size(place.v),
  };
}

// 雨: 雲がかかり、雨の筋が落ちて、大地が濡れる
function drawRain(g, { center, rx, ry, s }, { alpha, nowMs }) {
  const { look } = TYPES.rain;
  const cloud = center.y - s * 4.2; // 雲の下の端
  // 濡れた大地
  g.ellipse(center.x, center.y, rx, ry).fill({
    color: look.ground,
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
    color: look.streak,
    alpha: 0.6 * alpha,
  });
  // 雲
  for (let i = 0; i < 7; i++) {
    const x = center.x + (i / 6 - 0.5) * rx * 1.6;
    const y = cloud - s * (0.25 + 0.35 * hash(i, 4));
    const w = s * (0.9 + 0.5 * hash(i, 5));
    g.ellipse(x, y, w, w * 0.5).fill({ color: look.cloud, alpha: 0.9 * alpha });
  }
}

// 光の柱の色（上は透けて、下ほど明るい）。最初に使うときに作り、毎フレーム使い回す
let beamGradient = null;
function beamFill() {
  if (!beamGradient) {
    const { light } = TYPES.inspiration.look;
    const stop = (offset, alpha) => ({
      offset,
      color: new PIXI.Color(light).setAlpha(alpha),
    });
    beamGradient = new PIXI.FillGradient({
      type: "linear",
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [stop(0, 0), stop(0.6, 0.3), stop(1, 0.85)],
    });
  }
  return beamGradient;
}

// 光の柱の形: 高さ sky の所（幅 top）から、地面の楕円（半径 rx・ry）の手前の縁まで
function beamPoints(x, y, sky, top, rx, ry) {
  const points = [x - top, sky, x + top, sky];
  for (let i = 0; i <= 12; i++) {
    const angle = (Math.PI * i) / 12; // 右の端から、手前を通って左の端まで
    points.push(x + rx * Math.cos(angle), y + ry * Math.sin(angle));
  }
  return points;
}

// 4つの角を持つ星（きらめき）: 角は上下左右、くぼみは斜め。塗るのは呼んだ側
function sparkle(g, x, y, r) {
  const points = [];
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * i) / 4;
    const d = i % 2 === 0 ? r : r * 0.4;
    points.push({ x: x + d * Math.sin(angle), y: y - d * Math.cos(angle) });
  }
  g.poly(points);
}

// ひらめき: 空から都市へ光の柱が降りて、都市が明るくなり、きらめきが昇る。
// 起きた瞬間には、都市から光の輪が広がる
function drawInspiration(g, { center, rx, ry, s }, { alpha, age, nowMs }) {
  const { color, look } = TYPES.inspiration;
  const { x, y } = center;
  const burst = age / 1200; // 光の輪は1.2秒で広がって消える
  if (burst < 1) {
    g.ellipse(x, y, rx * (0.4 + burst), ry * (0.4 + burst)).stroke({
      width: Math.max(1.5, s * 0.12),
      color: look.light,
      alpha: 0.9 * (1 - burst),
    });
  }
  // 照らされた都市
  g.ellipse(x, y, rx, ry).fill({ color, alpha: 0.16 * alpha });
  g.ellipse(x, y, rx * 0.55, ry * 0.55).fill({
    color: look.light,
    alpha: 0.18 * alpha,
  });
  // 光の柱: 外側の淡い光と、まんなかの強い光
  for (const [top, width, a] of [
    [0.3, 1, 0.5],
    [0.08, 0.4, 0.7],
  ]) {
    const sky = y - s * 16; // 光の柱の上の端（都市の上の空）
    g.poly(beamPoints(x, y, sky, rx * top, rx * width, ry * width)).fill({
      fill: beamFill(),
      alpha: a * alpha,
    });
  }
  // きらめき: 都市の中から、ゆっくり昇って消える（2.6秒で昇る）
  for (let i = 0; i < 26; i++) {
    const k = (nowMs / 2600 + hash(i, 6)) % 1;
    const sx = x + (hash(i, 7) * 2 - 1) * rx * 0.85;
    const sy = y + (hash(i, 8) * 2 - 1) * ry * 0.6 - k * s * 6;
    sparkle(g, sx, sy, s * 0.3 * Math.sin(Math.PI * k));
  }
  g.fill({ color: look.sparkle, alpha: 0.95 * alpha });
}

// 火事: 焼けた建物（lost）が燃えて、黒い煙が昇る。火は弱まりながら小さくなって消える
function drawFire(g, { center, rx, ry, lost }, { alpha, nowMs }) {
  const { look } = TYPES.fire;
  // 炎に照らされた町
  g.ellipse(center.x, center.y, rx, ry).fill({
    color: look.glow,
    alpha: 0.14 * alpha,
  });
  // 黒い煙（2.6秒で昇りながら広がる）
  for (const b of lost) {
    for (let i = 0; i < 4; i++) {
      const k = (nowMs / 2600 + hash(b.seed, i)) % 1;
      const x = b.x + b.s * (0.6 * k * k + 0.1 * Math.sin(k * 7 + i));
      const y = b.y - b.s * (0.6 + 2.6 * k);
      g.circle(x, y, b.s * (0.18 + 0.45 * k)).fill({
        color: look.smoke,
        alpha: 0.4 * (1 - k) * alpha,
      });
    }
  }
  // 炎（建物ごとに揺れ方をずらす）
  for (const b of lost) {
    drawFlames(
      g,
      { x: b.x, y: b.y, s: b.s * 1.3 * alpha },
      nowMs + b.seed * 1e4,
    );
  }
}

// 洪水: 川があふれて、水が両岸の外へ広がり（1.5秒）、下流へ波が流れる。
// 壊れた建物（lost）の所では、水しぶきが上がる
function drawFlood(g, { view, place, s, lost }, { alpha, age, nowMs }) {
  const { look } = TYPES.flood;
  const grow = Math.min(1, age / 1500);
  const outline = outlineOf(place, grow).map(([u, v]) => view.toWorld(u, v));
  g.poly(outline).fill({ color: look.water, alpha: 0.75 * alpha });
  // 波（上流から下流へ、2.4秒で流れる）
  for (let i = 0; i < 28; i++) {
    const t = ((nowMs / 2400 + hash(i, 9)) % 1) * 2 - 1;
    const v = place.v + t * place.ry;
    if (v < place.river.source || v > place.river.mouth) continue;
    const river = riverAt(v, place.river);
    const reach = river.half + place.rx * grow * Math.sqrt(1 - t * t);
    const across = (hash(i, 10) * 2 - 1) * reach * 0.8;
    const { x, y } = view.toWorld(river.u + across, v);
    const w = view.size(v) * 0.3;
    g.moveTo(x - w, y).quadraticCurveTo(x, y - w * 0.45, x + w, y);
  }
  g.stroke({
    width: Math.max(1, s * 0.05),
    color: look.foam,
    alpha: 0.7 * alpha,
  });
  // 水しぶき（0.9秒ごとに輪が広がる）
  for (const b of lost) {
    const k = ((nowMs + b.seed * 1e4) / 900) % 1;
    g.ellipse(b.x, b.y, b.s * (0.25 + 0.6 * k), b.s * (0.1 + 0.25 * k)).stroke({
      width: Math.max(1, b.s * 0.06),
      color: look.foam,
      alpha: 0.9 * (1 - k) * alpha,
    });
  }
}

// 介入の種類ごとの演出
const DRAW = {
  rain: drawRain,
  inspiration: drawInspiration,
  fire: drawFire,
  flood: drawFlood,
};

// 起きてすぐの介入の演出を、すべて描き直す（acts は interventions.js の recentActs）。
// ruins は焼けたり壊れたりした建物（interventions.js の ruinsAt）で、
// その介入で焼けたり壊れたりした建物の所に演出を出す
export function drawEffects(g, view, acts, nowMs, ruins) {
  g.clear();
  for (const act of acts) {
    const draw = DRAW[act.type];
    if (!draw) continue; // 演出のない種類
    const age = nowMs - act.t;
    const alpha = fadeInOut(age, CONFIG.interventions.shownMs);
    // その介入で焼けたり壊れたりした建物の、画面の上の位置（奥から順に）
    const lost = [];
    for (const [place, cause] of ruins) {
      if (cause !== act) continue;
      const { x, y } = view.toWorld(place.u, place.v);
      const s = view.size(place.v) * CONFIG.world.buildingScale;
      lost.push({ x, y, s, seed: place.seed });
    }
    lost.sort((a, b) => a.y - b.y);
    draw(g, { ...screenArea(view, act), lost }, { alpha, age, nowMs });
  }
}
