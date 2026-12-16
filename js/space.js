// 宇宙の見た目（未来から）: 背景と星・太陽系（太陽・惑星・月・軌道・ダイソン球・宇宙船）・
// 銀河と人の住む星・宇宙全体（銀河・まわりのほかの宇宙・新しい宇宙）を、画面の座標で描く。
// 近づき具合（地球の半径が画面で R 点）で、画面のまんなかに来る所を、地球 → 太陽 → 銀河のまんなか →
// 宇宙のまんなかと移していく。丸い地球（globe.js）は、ここで求めた地球の位置に world.js が置く。
// 惑星と月の位置は世界年から、宇宙船の位置は現実の時刻から計算する（フレーム数は数えない）
import { CONFIG } from "./config.js";
import { mixColor, verticalGradient } from "./draw.js";
import { ringTexture } from "./globe.js";
import { dysonTurn, orbitsAt, wholeOf } from "./cosmos.js";

const SPACE = CONFIG.world.space;
const GALAXY = SPACE.galaxy;
const UNIVERSE = SPACE.universe;
const LOCAL = 1000; // 銀河と宇宙全体の入れ物の中での、銀河・宇宙の半径
const GALAXY_PX = [1024, 480]; // 銀河の絵の大きさと、その中の銀河の半径（点）
const DOTS_PX = [512, 240]; // ほかの宇宙の絵の大きさと、その中の宇宙の半径（点）
const GLOBE_SHARE = CONFIG.world.earth.globe.size / 2; // 「全体」の丸い地球の半径（画面の短い辺の割合）

// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// 近づき具合: R が lo 以下なら 0、hi 以上なら 1（あいだは対数でなめらかに）
function near(R, lo, hi) {
  return smooth(Math.log(R / lo) / Math.log(hi / lo));
}

// 角度を −π〜π に
function wrapAngle(a) {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

// 種から、決まった順に 0〜1 の数を出す乱数（mulberry32）
function makeRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ----- 絵 -----

// 銀河の絵（cosmos.js の銀河の星を並べる。上が北）
function galaxyTexture(renderer, stars) {
  const [size, radius] = GALAXY_PX;
  const half = size / 2;
  const g = new PIXI.Graphics();
  for (const star of stars) {
    const x = half + star.x * radius;
    const y = half - star.y * radius;
    let color = star.size > 0.8 ? 0xbcd2ff : 0xe6ecff;
    if (star.core) color = 0xffe3b8;
    g.circle(x, y, 0.6 + star.size * 1.2).fill({
      color,
      alpha: 0.3 + 0.55 * star.size,
    });
  }
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(0, 0, size, size),
  });
  g.destroy();
  return texture;
}

// ほかの宇宙の絵（小さな銀河の点が、丸い宇宙の中に散らばる）
function universeTexture(renderer, seed) {
  const [size, radius] = DOTS_PX;
  const half = size / 2;
  const random = makeRandom(seed ^ 0x2b7e1516);
  const g = new PIXI.Graphics();
  for (let i = 0; i < 320; i++) {
    const r = Math.sqrt(random()) * 0.95 * radius;
    const a = random() * 2 * Math.PI;
    g.ellipse(
      half + r * Math.cos(a),
      half + r * Math.sin(a),
      1 + random() * 1.6,
      0.7 + random() * 0.8,
    ).fill({
      color: random() < 0.5 ? 0xdde6ff : 0xffe9cf,
      alpha: 0.35 + 0.5 * random(),
    });
  }
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(0, 0, size, size),
  });
  g.destroy();
  return texture;
}

// 宇宙を作る。cosmos は宇宙の並び（cosmos.js の makeCosmos）、seed はこの世界の乱数の種。戻り値は {
//   view（舞台に置く入れ物。画面の座標。世界の地図より奥に置く）,
//   update({ R, side, area, worldYear, nowMs, progress, level, reputation, facing })
//   → { earth（地球の画面の位置） } }
export function createSpace(app, cosmos, seed) {
  const { renderer } = app;
  const view = new PIXI.Container();
  view.eventMode = "none";
  const back = new PIXI.Graphics(); // 背景（評判で色が変わる）
  const stars = new PIXI.Graphics(); // 背景の星
  const glowTexture = ringTexture(renderer, (r) => ({
    color: 0xffffff,
    alpha: Math.pow(1 - smooth(r), 2.2),
  }));
  const bubbleTexture = ringTexture(
    renderer,
    (r) => ({
      color: 0xffffff,
      alpha:
        r <= 1
          ? 0.05 + 0.4 * Math.pow(smooth((r - 0.8) / 0.2), 2)
          : 0.45 * (1 - smooth((r - 1) / 0.1)),
    }),
    1.12,
  );
  const galaxyLook = galaxyTexture(renderer, cosmos.galaxy.stars);
  const dotsLook = universeTexture(renderer, seed);

  // 丸い絵の部品（半径 radius。入れ物の座標）
  function round(texture, radius, outer = 1) {
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.width = sprite.height = 2 * radius * outer;
    return sprite;
  }

  // ひとつの宇宙（ほかの宇宙と、新しい宇宙）の部品。place は cosmos.js の { x, y, radius }
  function universeBox(place) {
    const box = new PIXI.Container();
    box.position.set(place.x * LOCAL, -place.y * LOCAL);
    const r = place.radius * LOCAL;
    const dots = round(dotsLook, r, DOTS_PX[0] / 2 / DOTS_PX[1]);
    const bubble = round(bubbleTexture, r, 1.12);
    bubble.tint = UNIVERSE.color;
    box.addChild(dots, bubble);
    return { box, dots, bubble };
  }

  // 宇宙全体（入れ物の中では、この宇宙の半径が LOCAL。上が北）。遠くの銀河は、傾いた
  // 小さな光で描く（人が住むと金色になる）
  const universe = new PIXI.Container();
  const ourBubble = round(bubbleTexture, LOCAL, 1.12);
  ourBubble.tint = UNIVERSE.color;
  const galaxyRadius = (GALAXY.radius / UNIVERSE.radius) * LOCAL;
  const farGalaxy = (x, y, size, angle, flat) => {
    const sprite = new PIXI.Sprite(glowTexture);
    sprite.anchor.set(0.5);
    sprite.width = 2 * galaxyRadius * size * 1.5;
    sprite.height = sprite.width * flat;
    sprite.position.set(x * LOCAL, -y * LOCAL);
    sprite.rotation = angle;
    sprite.blendMode = "add";
    return sprite;
  };
  const galaxies = cosmos.universe.galaxies.map((g) =>
    farGalaxy(g.x, g.y, g.size, g.angle, 0.35 + 0.55 * g.tone),
  );
  const tints = cosmos.universe.galaxies.map((g) =>
    mixColor(0xb8c8ff, 0xffe2c2, g.tone),
  );
  // この銀河（遠くから見るとき。近くでは銀河の絵に代える）
  const ours = cosmos.universe.ours;
  const ourGalaxy = farGalaxy(ours.x, ours.y, 1.2, 0.4, 0.8);
  const others = cosmos.others.map(universeBox);
  const born = universeBox(cosmos.born);
  const flash = round(glowTexture, cosmos.born.radius * LOCAL * 1.6);
  flash.position.copyFrom(born.box.position);
  flash.blendMode = "add";
  universe.addChild(
    ourBubble,
    ourGalaxy,
    ...galaxies,
    ...others.map((o) => o.box),
    born.box,
    flash,
  );

  // 銀河（入れ物の中では、銀河の半径が LOCAL）
  const galaxy = new PIXI.Container();
  const disc = round(galaxyLook, LOCAL, GALAXY_PX[0] / 2 / GALAXY_PX[1]);
  const core = round(glowTexture, LOCAL * 0.32);
  core.tint = 0xffe2b0;
  core.blendMode = "add";
  galaxy.addChild(disc, core);
  const marks = new PIXI.Graphics(); // 人の住む星と、太陽の印（画面の座標）

  // 太陽系（画面の座標）
  const sunGlow = new PIXI.Sprite(glowTexture);
  sunGlow.anchor.set(0.5);
  sunGlow.tint = SPACE.sun.glow;
  sunGlow.blendMode = "add";
  const solar = new PIXI.Graphics();
  view.addChild(back, stars, universe, galaxy, marks, sunGlow, solar);

  // ダイソン球のパネルの場所（球の上に均等に並べ、赤道に近い順。できる順）
  const dysonPanels = Array.from({ length: SPACE.dyson.panels }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SPACE.dyson.panels;
    return { lat: Math.asin(y), lon: i * Math.PI * (3 - Math.sqrt(5)) };
  }).sort((a, b) => Math.abs(a.lat) - Math.abs(b.lat));

  let backKey = null; // 描いてある背景の「画面の大きさ・評判」
  let backFill = null; // 背景のグラデーション
  let starKey = null; // 星を並べた画面の大きさ
  let reachedKey = null; // 色を変えてある、人の住む銀河とほかの宇宙

  // ----- 背景 -----

  // 背景: 上から下へ暗くなる。評判 reputation が善いほど暖かく、悪いほど暗く赤い色を混ぜる
  function drawBack(reputation) {
    const { width, height } = app.screen;
    const t = Math.round((reputation / CONFIG.faith.limit) * 40) / 40;
    const key = `${width} ${height} ${t}`;
    if (key === backKey) return;
    backKey = key;
    const tint = t >= 0 ? SPACE.mood.good : SPACE.mood.bad;
    const k = Math.abs(t) * SPACE.mood.strength;
    const [top, bottom] = SPACE.background;
    backFill?.destroy();
    backFill = verticalGradient([
      [0, mixColor(top, tint, k)],
      [1, mixColor(bottom, tint, k * 0.5)],
    ]);
    back.clear().rect(0, 0, width, height).fill(backFill);
  }

  // 背景の星（画面の大きさが変わったときに並べ直す。決まった種の乱数で）
  function drawStars() {
    const { width, height } = app.screen;
    const key = `${width} ${height}`;
    if (key === starKey) return;
    starKey = key;
    stars.clear();
    const random = makeRandom(0x5eedcafe);
    for (let i = 0; i < SPACE.stars; i++) {
      const x = random() * width;
      const y = random() * height;
      const tone = random();
      let color = 0xffffff;
      if (tone < 0.15) color = 0xffe2c0;
      else if (tone < 0.3) color = 0xc8d8ff;
      stars
        .circle(x, y, 0.4 + random() * 1.1)
        .fill({ color, alpha: 0.25 + 0.6 * random() });
    }
  }

  // ----- 太陽系 -----

  // 太陽の側が明るい丸（惑星・月・小さな地球）。sun は太陽の画面の位置
  function planetDisc(p, r, color, sun, alpha = 1) {
    solar.circle(p.x, p.y, r).fill({ color, alpha });
    const a = Math.atan2(sun.y - p.y, sun.x - p.x);
    const a0 = a + Math.PI / 2;
    solar
      .moveTo(p.x + r * Math.cos(a0), p.y + r * Math.sin(a0))
      .arc(p.x, p.y, r, a0, a0 + Math.PI)
      .closePath()
      .fill({ color: SPACE.night, alpha: 0.72 * alpha });
  }

  // 画面の中に（半径 r の丸が）見えるか
  function onScreen(p, r) {
    const { width, height } = app.screen;
    return p.x + r > 0 && p.x - r < width && p.y + r > 0 && p.y - r < height;
  }

  // 軌道の線（画面を横切るものだけ）。center は画面の位置、radius は画面の点
  function orbitLine(center, radius, alpha) {
    const { width, height } = app.screen;
    if (radius < 3 || radius > 200000) return;
    const dx = Math.abs(center.x - width / 2);
    const dy = Math.abs(center.y - height / 2);
    const nearest = Math.hypot(
      Math.max(0, dx - width / 2),
      Math.max(0, dy - height / 2),
    );
    const farthest = Math.hypot(dx + width / 2, dy + height / 2);
    if (radius < nearest || radius > farthest) return;
    solar
      .circle(center.x, center.y, radius)
      .stroke({ width: 1, color: SPACE.orbitLine, alpha });
  }

  // ダイソン球: 太陽を包む球の面に、できた分だけパネルを並べる（赤道の帯から、南北へ広がる）。
  // 球は dyson.days 日で1周する。裏側のパネルは暗く、太陽に隠れる所は描かない
  function drawDyson(sun, sunPx, R, share, turn) {
    const { orbit, color } = SPACE.dyson;
    const rho = Math.max(orbit * R, sunPx * 1.7);
    const shown = Math.round(dysonPanels.length * share);
    const s = Math.max(0.7, Math.min(2.5, rho / 45));
    for (let i = 0; i < shown; i++) {
      const { lat, lon } = dysonPanels[i];
      const a = lon + 2 * Math.PI * turn;
      const z = Math.cos(lat) * Math.cos(a);
      const x = sun.x + rho * Math.cos(lat) * Math.sin(a);
      const y = sun.y - rho * Math.sin(lat);
      if (z < 0 && Math.hypot(x - sun.x, y - sun.y) < sunPx) continue;
      const k = 0.75 + 0.25 * z; // 手前ほど大きく
      solar
        .rect(x - s * k, y - s * k * 0.7, s * k * 2, s * k * 1.4)
        .fill({ color, alpha: z >= 0 ? 0.9 : 0.35 });
    }
  }

  // 宇宙船: 地球と行き先を、片道 seconds 秒（現実の時間）で行き来する
  function drawShips(at, earthP, place, progress, nowMs) {
    const { ships } = SPACE;
    const routes = [
      ...(progress.fusion ? ships.fusion : []),
      ...(progress.antimatter ? ships.antimatter : []),
    ];
    for (const [name, seconds] of routes) {
      const target =
        name === "moon" ? at.moon : at.planets.find((p) => p.name === name);
      const b = place(target);
      const length = Math.hypot(b.x - earthP.x, b.y - earthP.y);
      if (length < 10) continue;
      for (let k = 0; k < ships.count; k++) {
        const phase = (nowMs / 1000 / seconds + (2 * k) / ships.count) % 2;
        const going = phase < 1;
        const s = smooth(going ? phase : 2 - phase);
        const p = {
          x: earthP.x + (b.x - earthP.x) * s,
          y: earthP.y + (b.y - earthP.y) * s,
        };
        if (!onScreen(p, 8)) continue;
        // 来た方へ、短い光の尾
        const from = going ? earthP : b;
        const tail = Math.min(7, Math.hypot(from.x - p.x, from.y - p.y));
        const ux =
          (from.x - p.x) / (Math.hypot(from.x - p.x, from.y - p.y) || 1);
        const uy =
          (from.y - p.y) / (Math.hypot(from.x - p.x, from.y - p.y) || 1);
        solar
          .moveTo(p.x, p.y)
          .lineTo(p.x + ux * tail, p.y + uy * tail)
          .stroke({ width: 1, color: ships.color, alpha: 0.45 });
        solar.circle(p.x, p.y, 1.5).fill({ color: ships.color, alpha: 0.95 });
      }
    }
  }

  // 太陽系を描く。sA は見せる濃さ、place は宇宙の位置（ER）を画面の位置にする関数
  function drawSolar({ R, sA, at, place, progress, worldYear, nowMs }) {
    solar.clear();
    solar.visible = sA > 0.002;
    sunGlow.visible = solar.visible;
    if (!solar.visible) return;
    solar.alpha = sA;
    const sun = place({ x: 0, y: 0 });
    const earthP = place(at.earth);
    // 軌道（地球に近づいたら消す）
    const lines = 1 - near(R, 8, 40);
    if (lines > 0) {
      for (const p of at.planets) orbitLine(sun, p.orbit * R, 0.14 * lines);
      orbitLine(sun, SPACE.earthOrbit * R, 0.22 * lines);
      orbitLine(earthP, SPACE.moon.orbit * R, 0.1 * lines);
    }
    // 太陽（ダイソン球ができるほど暗くなる）
    const sunPx = Math.max(SPACE.sun.minPx, SPACE.sun.radius * R);
    const bright = 1 - SPACE.dyson.dim * progress.dyson;
    sunGlow.position.set(sun.x, sun.y);
    sunGlow.width = sunGlow.height = sunPx * 8;
    sunGlow.alpha = sA * (0.35 + 0.6 * bright);
    if (onScreen(sun, sunPx * 2)) {
      solar
        .circle(sun.x, sun.y, sunPx)
        .fill({ color: SPACE.sun.color, alpha: 0.4 + 0.6 * bright });
    }
    if (progress.dyson > 0) {
      drawDyson(sun, sunPx, R, progress.dyson, dysonTurn(worldYear));
    }
    // 惑星（テラフォーミングで、金星と火星が緑と青になる）
    for (const p of at.planets) {
      const at2 = place(p);
      const r = Math.max(p.minPx, p.radius * R);
      if (!onScreen(at2, r * 3)) continue;
      const color = p.terraform
        ? mixColor(p.color, p.terraform, progress.terraform)
        : p.color;
      if (p.ring) {
        solar.ellipse(at2.x, at2.y, r * 2.3, r * 0.8).stroke({
          width: Math.max(1, r * 0.22),
          color: 0xd9c89c,
          alpha: 0.75,
        });
      }
      planetDisc(at2, r, color, sun);
    }
    // 月（地球のそばにいるときだけ）
    const moonAlpha = near(R, 0.4, 1.2);
    const moonP = place(at.moon);
    const moonR = Math.max(SPACE.moon.minPx, SPACE.moon.radius * R);
    if (moonAlpha > 0 && onScreen(moonP, moonR)) {
      planetDisc(moonP, moonR, SPACE.moon.color, sun, moonAlpha);
    }
    // 丸い地球が小さすぎて描けないときは、地球を点で描く
    const dotAlpha = 1 - near(R, SPACE.dot[0], SPACE.dot[1]);
    if (dotAlpha > 0 && onScreen(earthP, 6)) {
      const r = Math.max(SPACE.earth.minPx, R);
      planetDisc(earthP, r, SPACE.earth.color, sun, dotAlpha);
    }
    drawShips(at, earthP, place, progress, nowMs);
  }

  // ----- 銀河と宇宙全体 -----

  // 人の住む星（太陽に近い順に広がる）と、太陽の印
  function drawMarks({ R, gA, sA, place, progress }) {
    marks.clear();
    marks.visible = gA > 0.002;
    if (!marks.visible) return;
    marks.alpha = gA;
    const G = cosmos.galaxy;
    const galaxyPx = GALAXY.radius * R;
    const r = Math.min(1.8, Math.max(0.5, galaxyPx / 160));
    if (progress.colonies > 0) {
      const reach = progress.colonies * G.colonies[G.colonies.length - 1].d;
      for (const star of G.colonies) {
        if (star.d > reach) break;
        const p = place({
          x: G.center.x + star.x * GALAXY.radius,
          y: G.center.y + star.y * GALAXY.radius,
        });
        if (!onScreen(p, r)) continue;
        marks.circle(p.x, p.y, r).fill({ color: GALAXY.color, alpha: 0.9 });
      }
    }
    // 太陽の印（太陽系が見えなくなってから）
    const sun = place({ x: 0, y: 0 });
    if (galaxyPx > 40 && sA < 0.98) {
      marks
        .circle(sun.x, sun.y, 6)
        .stroke({ width: 1.2, color: GALAXY.color, alpha: 0.85 * (1 - sA) });
    }
  }

  // 宇宙全体: 人が住む銀河と、渡ったほかの宇宙を光らせる。新しい宇宙は、生まれてからふくらむ
  function updateUniverse(progress, level) {
    const list = cosmos.universe.galaxies;
    const count = Math.round(progress.galaxies * list.length);
    const key = `${count} ${progress.others} ${level}`;
    if (key !== reachedKey) {
      reachedKey = key;
      ourGalaxy.tint = level >= 1 ? GALAXY.color : 0xffe9c8;
      galaxies.forEach((sprite, i) => {
        const done = i < count;
        sprite.tint = done ? GALAXY.color : tints[i];
        sprite.alpha = done ? 1 : 0.7;
      });
      others.forEach((o, i) => {
        const done = i < progress.others;
        o.dots.tint = done ? 0xffe2a0 : 0xffffff;
        o.bubble.tint = done ? GALAXY.color : UNIVERSE.color;
        o.box.alpha = done ? 1 : 0.7;
      });
    }
    born.box.visible = progress.born !== null;
    flash.visible = born.box.visible;
    if (born.box.visible) {
      const grown = 1 - Math.exp(-progress.born / UNIVERSE.newYears);
      born.box.scale.set(Math.max(0.01, grown));
      born.box.alpha = 0.4 + 0.6 * grown;
      flash.alpha = Math.exp(-progress.born / 0.6);
    }
  }

  // 前に見ていたもの（地球・太陽…）を、まんなかから向き (dx, dy) へどこまで離してよいか
  // （画面の点。画面の幅と、見せる所の高さ tall の config の edge 倍の箱の中）
  function edgeToward(dx, dy, tall) {
    const d = Math.hypot(dx, dy) || 1;
    const w =
      (app.screen.width * SPACE.edge[0]) / Math.max(1e-6, Math.abs(dx) / d);
    const h = (tall * SPACE.edge[1]) / Math.max(1e-6, Math.abs(dy) / d);
    return Math.min(w, h);
  }

  // ----- 毎フレーム -----

  // R は地球の半径の画面の点、side は画面の短いほうの辺、area は上の表示と下の枠のあいだ
  // { top, bottom }（なければ画面全体）、worldYear は世界年、nowMs は現実の時刻、
  // progress は宇宙の進み具合（cosmos.js の cosmosAt）、level は見せる広さの番号、reputation は評判、
  // facing は丸い地球の上での太陽の向き（globe.js の facing。夜を描かないときは null）
  function update({
    R,
    side,
    area,
    worldYear,
    nowMs,
    progress,
    level,
    reputation,
    facing,
  }) {
    drawBack(reputation);
    drawStars();
    const at = orbitsAt(worldYear, cosmos.phases);
    const earth = at.earth;
    // 近くでは、太陽と月の向きを丸い地球の昼の側に合わせて回す（地球の上から見た向き）
    let turn = 0;
    if (facing) {
      const toward = Math.hypot(facing.x, facing.y);
      const sunWay = Math.atan2(-earth.y, -earth.x);
      const globeWay = Math.atan2(facing.y, facing.x);
      turn =
        near(R, 2, 20) * smooth(toward / 0.15) * wrapAngle(globeWay - sunWay);
    }
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const turned = (p) => ({
      x: earth.x + (p.x - earth.x) * cos - (p.y - earth.y) * sin,
      y: earth.y + (p.x - earth.x) * sin + (p.y - earth.y) * cos,
    });
    // まんなかに来る所: 引くほど、地球 → 太陽 → 銀河のまんなか → 宇宙のまんなかへ移る。
    // 前に見ていたものは、まんなかから離しすぎない（次のものが見えてくるまで、画面に残す）
    const viewPx = SPACE.view * side;
    const whole = [0, 1].map((l) => viewPx / wholeOf(l, cosmos).radius);
    const globeR = GLOBE_SHARE * side;
    const legs = [
      [earth, turned({ x: 0, y: 0 }), globeR * 0.1, globeR * 0.5],
      [{ x: 0, y: 0 }, cosmos.galaxy.center, whole[0] * 0.2, whole[0] * 0.7],
      [
        cosmos.galaxy.center,
        cosmos.universe.center,
        whole[1] * 0.2,
        whole[1] * 0.7,
      ],
    ];
    const top = area?.top ?? 0;
    const bottom = area?.bottom ?? app.screen.height;
    const focus = { ...earth };
    for (const [from, to, lo, hi] of legs) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const d = Math.hypot(dx, dy);
      const reach = edgeToward(dx, dy, bottom - top);
      const f = (1 - near(R, lo, hi)) * Math.min(1, reach / (d * R));
      focus.x += dx * f;
      focus.y += dy * f;
    }
    // 画面のまんなか: 遠くから見るときは、上の表示と下の枠のあいだのまんなか。丸い地球を
    // 「全体」で見せる大きさに近づくにつれて、平らな地図と同じ画面のまんなかに戻す
    const cx = app.screen.width / 2;
    const between = 1 - near(R, globeR * 0.5, globeR);
    const cy =
      app.screen.height / 2 +
      ((top + bottom) / 2 - app.screen.height / 2) * between;
    const toScreen = (p) => ({
      x: cx + (p.x - focus.x) * R,
      y: cy - (p.y - focus.y) * R,
    });
    const place = (p) => toScreen(turned(p));
    // 宇宙全体
    const uA = 1 - near(R, whole[1] * 0.25, whole[1] * 0.9);
    universe.visible = uA > 0.002;
    if (universe.visible) {
      universe.alpha = uA;
      const p = toScreen(cosmos.universe.center);
      universe.position.set(p.x, p.y);
      universe.scale.set((R * UNIVERSE.radius) / LOCAL);
      updateUniverse(progress, level);
    }
    // 銀河（宇宙全体を見るほど遠くでは、宇宙全体の中の小さな光に代える）
    // 近づいて、銀河の絵の1点が画面で大きくなりすぎたら（粗く見えるので）、銀河の絵を消して、
    // 人の住む星の点と背景の星だけにする
    const small = 1 - near(R, whole[1] * 0.08, whole[1] * 0.3);
    ourGalaxy.alpha = small;
    const gA = (1 - near(R, whole[0] * 0.25, whole[0] * 0.9)) * (1 - small);
    const texel = (R * GALAXY.radius) / GALAXY_PX[1];
    const discA = gA * (1 - near(texel, 1, 3));
    galaxy.visible = discA > 0.002;
    if (galaxy.visible) {
      galaxy.alpha = discA;
      const p = toScreen(cosmos.galaxy.center);
      galaxy.position.set(p.x, p.y);
      galaxy.scale.set((R * GALAXY.radius) / LOCAL);
    }
    // 太陽系
    const sA = near(R, whole[0] * 0.08, whole[0] * 0.4);
    drawMarks({ R, gA, sA, place: toScreen, progress });
    drawSolar({ R, sA, at, place, progress, worldYear, nowMs });
    return { earth: toScreen(earth) };
  }

  return { view, update };
}
