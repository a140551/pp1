// 時代の機械: 技術を発明すると現れるもの（都市のまわりの風車・川を行き来する帆船・道を走る汽車・
// 宇宙港とロケット）の、場所と形と動き。動きは、現実の時刻から毎回計算する（フレーム数は数えない）。
// 場所は地図の座標 u・v、形を描く位置 (x, y) は足もと（世界の座標）、s は大きさの基準
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { RIVERS, isLand, riverAt, riverGap, roadPoint } from "./map.js";
import { SIDE_X, SIDE_Y, box, hash, snowOn } from "./buildings.js";

const WORLD = CONFIG.world;
const P = WORLD.palette;
const MACHINES = WORLD.machines;
const REGION = WORLD.region;

const darker = (color, t) => mixColor(color, 0x000000, t);
const lighter = (color, t) => mixColor(color, 0xffffff, t);

// 0〜1 を行って戻る（0 → 1 → 0）。戻り値は { at（0〜1）, back（戻っているか） }
function backAndForth(phase) {
  const p = phase - Math.floor(phase);
  return p < 0.5 ? { at: p * 2, back: false } : { at: 2 - p * 2, back: true };
}

// ----- 場所 -----

// 点 [u, v] から、道 road（線分）までの距離（世界の座標の点）
function roadDistance(road, u, v) {
  const [[au, av], [bu, bv]] = [road.a, road.b];
  const ax = au * REGION.width;
  const ay = av * REGION.height;
  const dx = (bu - au) * REGION.width;
  const dy = (bv - av) * REGION.height;
  const px = u * REGION.width - ax;
  const py = v * REGION.height - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - dx * t, py - dy * t);
}

// 都市 site のまわりで、畑と畑のあいだの、陸の上で川と道から離れた所 { u, v }（なければ null）。
// ring は都市のまんなかからの距離（都市の広がりを 1 とする）。奥（画面の上）の側から探し、
// seed で探し始める所をずらす。clear は道から離す距離（世界の座標の点）
export function spotNear(site, roads, ring, seed, clear) {
  const count = WORLD.cities.fields;
  const angles = [];
  for (let k = 0; k < count; k++) {
    angles.push(Math.PI / 2 + ((k + 0.5) * 2 * Math.PI) / count);
  }
  // 奥の側（sin が小さい向き）を先に。同じくらいなら seed で並べ替える
  angles.sort(
    (a, b) =>
      Math.sin(a) + 0.3 * hash(seed, a) - (Math.sin(b) + 0.3 * hash(seed, b)),
  );
  for (const angle of angles) {
    const u = site.u + ring * site.rx * Math.cos(angle);
    const v = site.v + ring * site.ry * Math.sin(angle);
    if (!isLand(u, v, 0.03) || riverGap(u, v) < 0.03) continue;
    if (roads.some((road) => roadDistance(road, u, v) < clear)) continue;
    return { u, v };
  }
  return null;
}

// ----- 風車 -----

// 風車（水車と風車から）: 白い石の塔と、木の帽子。戻り値は { sails: 羽根の軸の位置と長さ }
export function drawWindmill(g, { x, y, s, snow }) {
  const base = s * 0.26;
  const top = s * 0.15;
  const h = s * 0.95;
  const wall = lighter(P.stone, 0.15);
  g.poly([x - base, y, x + base, y, x + top, y - h, x - top, y - h]).fill(wall);
  g.poly([
    x + base * 0.15,
    y,
    x + base,
    y,
    x + top,
    y - h,
    x + top * 0.15,
    y - h,
  ]).fill(darker(wall, 0.18));
  g.rect(x - s * 0.06, y - s * 0.2, s * 0.12, s * 0.2).fill(P.door);
  g.rect(x - s * 0.035, y - h * 0.62, s * 0.07, s * 0.08).fill(P.door);
  const cap = [
    x - top * 1.25,
    y - h,
    x - top * 0.3,
    y - h - s * 0.24,
    x + top * 0.3,
    y - h - s * 0.24,
    x + top * 1.25,
    y - h,
  ];
  g.poly(cap).fill(P.timber);
  snowOn(g, cap, snow);
  return { sails: { x, y: y - h - s * 0.06, r: s * 0.62 } };
}

// 風車の羽根（毎フレーム描き直す）: 4枚の羽根が、現実の時刻 nowMs に合わせて回る
export function drawSails(g, { x, y, r }, nowMs, seed) {
  const turn = 2 * Math.PI * (nowMs / MACHINES.windmill.turnMs + seed);
  const width = Math.max(1, r * 0.06);
  for (let k = 0; k < 4; k++) {
    const a = turn + (k * Math.PI) / 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const at = (along, across) => [
      x + cos * along - sin * across,
      y + sin * along + cos * across,
    ];
    // 羽根の布（軸の片側の長い四角）と、骨組みの棒
    g.poly([
      ...at(r * 0.2, 0),
      ...at(r, 0),
      ...at(r, r * 0.22),
      ...at(r * 0.2, r * 0.22),
    ]).fill({ color: P.sail, alpha: 0.92 });
    g.moveTo(...at(0, 0))
      .lineTo(...at(r, 0))
      .stroke({ width, color: P.timber });
  }
  g.circle(x, y, Math.max(1, r * 0.08)).fill(P.timber);
}

// ----- 帆船 -----

// はじまりの土地の川を行き来する帆船 k 番目の、今の場所 { u, v, back（川上へ戻っているか） }
// （川が流れていない所にいるときは null）
export function shipAt(k, nowMs) {
  const { count, span, tripMs } = MACHINES.ships;
  const river = RIVERS[0];
  const top = Math.max(span[0], river.source + 0.1);
  const bottom = Math.min(span[1], river.mouth - 0.05);
  if (bottom <= top) return null;
  const trip = tripMs[0] + (tripMs[1] - tripMs[0]) * hash(k, 3.1);
  const { at, back } = backAndForth(nowMs / trip + k / count);
  const v = top + (bottom - top) * at;
  const water = riverAt(v, river);
  // 行きと帰りで、川のまんなかから左右に分かれて進む
  const u = water.u + water.half * 0.35 * (back ? 1 : -1);
  return { u, v, back };
}

// 帆船（全装帆船から）: 船体と3本の帆柱と白い帆。back なら左向き（川上へ）
export function drawShip(g, { x, y, s, back }) {
  const dir = back ? -1 : 1;
  const L = s * 0.62;
  const hullH = s * 0.12;
  g.ellipse(x, y + s * 0.02, L * 0.6, s * 0.07).fill({
    color: 0x000000,
    alpha: 0.18,
  });
  g.poly([
    x - (L / 2) * dir,
    y - hullH,
    x + (L / 2) * dir * 1.15,
    y - hullH,
    x + (L / 2) * dir * 0.8,
    y,
    x - (L / 2) * dir * 0.85,
    y,
  ]).fill(P.timber);
  g.rect(x - L / 2, y - hullH * 0.75, L, hullH * 0.18).fill(
    lighter(P.timber, 0.3),
  );
  for (const [f, tall] of [
    [-0.28, 0.62],
    [0.05, 0.78],
    [0.35, 0.6],
  ]) {
    const mx = x + f * L * dir;
    const mh = s * tall;
    g.moveTo(mx, y - hullH)
      .lineTo(mx, y - hullH - mh)
      .stroke({ width: Math.max(1, s * 0.025), color: darker(P.timber, 0.2) });
    for (const [from, to] of [
      [0.25, 0.55],
      [0.6, 0.9],
    ]) {
      const half = s * 0.11 * (1.1 - to * 0.4);
      g.poly([
        mx - half,
        y - hullH - mh * from,
        mx + half,
        y - hullH - mh * from,
        mx + half * 0.85,
        y - hullH - mh * to,
        mx - half * 0.85,
        y - hullH - mh * to,
      ]).fill(P.sail);
    }
  }
}

// ----- 汽車 -----

// 道 road を走る汽車の、今の車両の位置。i は道の番号（走り出す時をずらす）。
// 戻り値は車両ごとの { u, v, t（道の上の位置） } と、向き back（道の終わりから始まりへ戻っているか）
export function trainAt(road, i, nowMs) {
  const { tripMs, cars } = MACHINES.trains;
  const du = (road.b[0] - road.a[0]) * REGION.width;
  const dv = (road.b[1] - road.a[1]) * REGION.height;
  const length = Math.hypot(du, dv);
  const trip = (tripMs * length) / 1000;
  const { at, back } = backAndForth(nowMs / trip + hash(i, 7.7));
  const gap = (REGION.unit * WORLD.buildingScale * 0.42) / length;
  const list = [];
  for (let k = 0; k <= cars; k++) {
    // 機関車が先頭。うしろの車両は、進む向きと反対の側に並ぶ
    const t = Math.max(0, Math.min(1, at + (back ? k : -k) * gap));
    const [u, v] = roadPoint(road, t);
    list.push({ u, v, t });
  }
  return { cars: list, back };
}

// 汽車（鉄道から）: 機関車と客車を、道の向き（a → b、世界の座標）に沿って描く。
// points は車両ごとの位置（世界の座標）、modern なら電車（色を変え、煙突をなくす）
export function drawTrain(g, { points, a, b, s, modern }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const half = s * 0.17; // 車両の長さの半分
  const wide = s * 0.09; // 車両の幅の半分
  const tall = s * 0.16; // 車両の高さ
  points.forEach((p, k) => {
    const engine = k === 0;
    const color = modern ? P.train[2] : engine ? P.train[0] : P.train[1];
    const corner = (along, across) => [
      p.x + ux * along - uy * across,
      p.y + uy * along + ux * across,
    ];
    const foot = [
      ...corner(-half, -wide),
      ...corner(half, -wide),
      ...corner(half, wide),
      ...corner(-half, wide),
    ];
    g.poly(foot).fill(darker(color, 0.35));
    const roof = foot.map((value, j) => (j % 2 === 1 ? value - tall : value));
    // 手前の側面（下の辺と、その上の屋根の辺のあいだ）
    const low = [0, 1, 2, 3].map((j) => [foot[j * 2], foot[j * 2 + 1]]);
    const front = low.reduce(
      (best, q, j) =>
        q[1] + low[(j + 1) % 4][1] > best.sum
          ? { j, sum: q[1] + low[(j + 1) % 4][1] }
          : best,
      { j: 0, sum: -Infinity },
    );
    const q1 = low[front.j];
    const q2 = low[(front.j + 1) % 4];
    g.poly([
      q1[0],
      q1[1],
      q2[0],
      q2[1],
      q2[0],
      q2[1] - tall,
      q1[0],
      q1[1] - tall,
    ]).fill(color);
    g.poly(roof).fill(lighter(color, 0.2));
    if (engine && !modern) {
      const [cx, cy] = corner(half * 0.5, 0);
      g.rect(cx - s * 0.03, cy - tall - s * 0.1, s * 0.06, s * 0.1).fill(
        P.train[0],
      );
    }
  });
}

// ----- 宇宙港 -----

// 宇宙港（未来）: 灰色の発射台と、骨組みの塔。戻り値は { rocket: ロケットの足もと }
export function drawSpaceport(g, { x, y, s, snow }) {
  const w = s * 1.0;
  const d = s * 0.7;
  const x0 = x - (w + d * SIDE_X) / 2;
  box(g, {
    x0,
    y,
    w,
    d,
    h: s * 0.1,
    front: P.pad,
    side: darker(P.pad, 0.2),
    top: lighter(P.pad, 0.1),
    snow,
  });
  const cx = x0 + (w + d * SIDE_X) / 2;
  const cy = y - s * 0.1 + (d * SIDE_Y) / 2;
  // 骨組みの塔（ロケットの左）
  const tx = cx - s * 0.32;
  const top = cy - s * 1.5;
  g.moveTo(tx - s * 0.06, cy)
    .lineTo(tx - s * 0.06, top)
    .moveTo(tx + s * 0.06, cy)
    .lineTo(tx + s * 0.06, top);
  for (let k = 0; k < 8; k++) {
    const y1 = cy - ((cy - top) * k) / 8;
    const y2 = cy - ((cy - top) * (k + 1)) / 8;
    g.moveTo(tx - s * 0.06, y1).lineTo(tx + s * 0.06, y2);
  }
  g.stroke({ width: Math.max(1, s * 0.025), color: 0xb84a3a });
  return { rocket: { x: cx, y: cy } };
}

// ロケット（毎フレーム描き直す）: 発射台に立ち、config の launchMs ごとに炎を出して昇っていく。
// 昇りきったら、次のロケットが発射台に立っている
export function drawRocket(g, { x, y, s }, nowMs, seed) {
  const { launchMs, flightMs } = MACHINES.spaceport;
  const phase = (nowMs / launchMs + seed) % 1;
  const flight = flightMs / launchMs;
  let rise = 0;
  let flame = 0;
  if (phase < flight) {
    const t = phase / flight;
    rise = t * t * s * 30;
    flame = 1;
  } else if (phase > 1 - 0.04) {
    flame = (phase - 0.96) / 0.04; // 打ち上げの直前は、小さな炎
  }
  const w = s * 0.17;
  const h = s * 1.05;
  const by = y - rise;
  if (flame > 0) {
    const fl = s * (0.25 + 0.35 * flame) * (0.85 + 0.15 * Math.sin(nowMs / 40));
    g.poly([x - w * 0.45, by, x, by + fl, x + w * 0.45, by]).fill({
      color: P.fire[0],
      alpha: 0.9,
    });
    g.poly([x - w * 0.25, by, x, by + fl * 0.6, x + w * 0.25, by]).fill(
      P.fire[1],
    );
    if (rise < s * 2) {
      g.ellipse(x, y + s * 0.02, s * (0.4 + 0.5 * flame), s * 0.12).fill({
        color: P.smoke,
        alpha: 0.5,
      });
    }
  }
  g.rect(x - w / 2, by - h, w, h).fill(P.rocket);
  g.rect(x, by - h, w / 2, h).fill(darker(P.rocket, 0.15));
  g.poly([x - w / 2, by - h, x, by - h - s * 0.28, x + w / 2, by - h]).fill(
    P.rocketTip,
  );
  g.poly([
    x - w / 2,
    by,
    x - w * 1.1,
    by + s * 0.04,
    x - w / 2,
    by - s * 0.22,
  ]).fill(P.rocketTip);
  g.poly([
    x + w / 2,
    by,
    x + w * 1.1,
    by + s * 0.04,
    x + w / 2,
    by - s * 0.22,
  ]).fill(P.rocketTip);
}
