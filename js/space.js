// 宇宙の見た目（未来から）: 背景と星・太陽系（太陽・惑星・月・軌道・ダイソン球・宇宙船）・
// 銀河と人の住む星・ほかの恒星系・宇宙全体（銀河・まわりのほかの宇宙・新しい宇宙）を、画面の座標で描く。
// 「全体」からの見え方では、近づき具合（地球の半径が画面で R 点）で、画面のまんなかに来る所を、
// 地球 → 太陽 → 銀河のまんなか → 宇宙のまんなかと移していく。
// ドラッグ・ホイール・2本の指で、宇宙の中を自由に動ける。拡大・縮小やドラッグをした所のいちばん
// 近くの天体を「見ている天体」にし、その天体が公転で動いても視点がついていく（名前と公転周期などを出す）。
// 丸い地球（globe.js）は、ここで求めた地球の位置に world.js が置く。
// 惑星と月の位置は世界年から、宇宙船の位置は現実の時刻から計算する（フレーム数は数えない）
import { CONFIG } from "./config.js";
import {
  hudScale,
  makeText,
  mixColor,
  setText,
  verticalGradient,
} from "./draw.js";
import { ringTexture } from "./globe.js";
import {
  dysonTurn,
  galaxyName,
  orbitsAt,
  planetsAt,
  starPlace,
  systemOf,
  wholeOf,
} from "./cosmos.js";

const SPACE = CONFIG.world.space;
const GALAXY = SPACE.galaxy;
const UNIVERSE = SPACE.universe;
const FREE = SPACE.free;
const SYSTEMS = SPACE.systems;
const NAMES = SPACE.names;
const LOCAL = 1000; // 銀河と宇宙全体の入れ物の中での、銀河・宇宙の半径
const GALAXY_PX = [1024, 480]; // 銀河の絵の大きさと、その中の銀河の半径（点）
const DOTS_PX = [512, 240]; // ほかの宇宙の絵の大きさと、その中の宇宙の半径（点）
const DOT_PX = 32; // 星の点の絵の大きさ（その中の丸の半径は、これの半分から 1 引いたもの）
const GLOBE_SHARE = CONFIG.world.earth.globe.size / 2; // 「全体」の丸い地球の半径（画面の短いほうの辺の割合）
const STAR_REACH = 2600; // ほかの恒星系のいちばん外の軌道の、おおよその最大（ER）
// 縞の位置（惑星の半径を 1 とした高さ。下から上へ。暗い縞と明るい縞をかわるがわる）
const BANDS = [
  [-0.62, -0.46],
  [-0.3, -0.12],
  [0.08, 0.26],
  [0.44, 0.6],
];
// テラフォーミングのあとの陸（惑星の半径を 1 とした [x, y（上が正）, 半径]）
const LANDS = [
  [-0.3, 0.2, 0.28],
  [0.25, -0.15, 0.3],
  [0.05, 0.42, 0.18],
  [-0.15, -0.4, 0.22],
  [0.42, 0.25, 0.16],
];
// 「見ている天体」の種類: level はあらわれる見せる広さ（cosmos.js の cosmosAt）、fill は近づける大きさ
// （config の free.fill の番号）、room はほかの天体を含む広がり（天体のない所と同じ細かさまで近づける）
const KINDS = {
  sun: { level: 0, fill: 0 },
  earth: { level: 0 },
  moon: { level: 0, fill: 0 },
  planet: { level: 0, fill: 0 },
  system: { level: 0, room: true },
  star: { level: 1, fill: 0 },
  exo: { level: 1, fill: 0 },
  home: { level: 1, room: true },
  galaxy: { level: 2, fill: 1 },
  ours: { level: 2, room: true },
  other: { level: 2, fill: 1 },
  born: { level: 3, fill: 1 },
};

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

// 点 v を、角度 a（北から見て左回り）だけ回す
function rotate(v, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

// 2つの点のあいだ（t が 0 なら a、1 なら b）
function mixPoint(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function clampTo(value, lo, hi) {
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(hi, Math.max(lo, value));
}

// 公転周期（地球の年 years）の書き方: 1年より短ければ日、長ければ年
function periodText(years) {
  if (years < 1) return `公転周期 ${Math.round(years * 365.25)}日`;
  return `公転周期 ${Number(years.toPrecision(4))}年`;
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

// 銀河の絵（cosmos.js の銀河の星を並べる。上が北。太陽に近すぎて置かない星は描かない）
function galaxyTexture(renderer, stars) {
  const [size, radius] = GALAXY_PX;
  const half = size / 2;
  const g = new PIXI.Graphics();
  for (const star of stars) {
    if (star.hidden) continue;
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

// 星の点の絵（白い丸。色は部品に掛ける）
function dotTexture(renderer) {
  const g = new PIXI.Graphics();
  g.circle(DOT_PX / 2, DOT_PX / 2, DOT_PX / 2 - 1).fill(0xffffff);
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(0, 0, DOT_PX, DOT_PX),
  });
  g.destroy();
  return texture;
}

// 円の、高さ y0〜y1（半径 1 とした高さ。上が正）のあいだの帯の形を g に描く（縞や極の氷に使う）
function band(g, p, r, y0, y1) {
  const steps = 8;
  const points = [];
  for (let s = 0; s <= steps; s++) {
    const t = y0 + ((y1 - y0) * s) / steps;
    points.push(p.x + r * Math.sqrt(1 - t * t), p.y - r * t);
  }
  for (let s = steps; s >= 0; s--) {
    const t = y0 + ((y1 - y0) * s) / steps;
    points.push(p.x - r * Math.sqrt(1 - t * t), p.y - r * t);
  }
  return g.poly(points);
}

// 宇宙を作る。cosmos は宇宙の並び（cosmos.js の makeCosmos）、seed はこの世界の乱数の種。戻り値は {
//   view（舞台に置く入れ物。画面の座標。世界の地図より奥に置く）,
//   update({ R, side, area, worldYear, nowMs, progress, level, reputation, facing })
//   → { earth（地球の画面の位置） },
//   zoomAt(point, factor, centred)（拡大・縮小を宇宙で受け持つなら true）, grab(point, force),
//   pan(point), drop(), auto()（「全体」からの見え方に戻す）,
//   earthFocused()（地球を見ているか）, maxR(side)（近づける R の上限。地球なら Infinity） }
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
  const dotLook = dotTexture(renderer);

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
  // 小さな光で描き、近づくと銀河の絵に代える（人が住むと金色になる）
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
  const list = cosmos.universe.galaxies;
  const galaxies = list.map((g) =>
    farGalaxy(g.x, g.y, g.size, g.angle, 0.35 + 0.55 * g.tone),
  );
  const tints = list.map((g) => mixColor(0xb8c8ff, 0xffe2c2, g.tone));
  const galaxyBase = list.map(() => 0.7); // 銀河の光の濃さ（人が住むと 1）
  const otherBase = cosmos.others.map(() => 0.7); // ほかの宇宙の濃さ（人が渡ると 1）
  // 近くから見るほかの銀河の絵（この銀河の絵を、傾けて回す。半分は裏返す）
  const details = list.map((g) => {
    const sprite = new PIXI.Sprite(galaxyLook);
    sprite.anchor.set(0.5);
    const size = 2 * galaxyRadius * g.size * (GALAXY_PX[0] / 2 / GALAXY_PX[1]);
    sprite.width = size;
    sprite.height = size * (0.35 + 0.55 * g.tone);
    if (g.tone > 0.5) sprite.scale.x *= -1;
    sprite.position.set(g.x * LOCAL, -g.y * LOCAL);
    sprite.rotation = g.angle;
    sprite.blendMode = "add";
    sprite.visible = false;
    return sprite;
  });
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
    ...details,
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
  // 近づいたときの銀河の星（1つずつの点）と、大きく見える星のまわりの光
  const halos = new PIXI.Container();
  const starDots = new PIXI.Container();
  const dotPool = [];
  const haloPool = [];
  let dotCount = 0;
  let haloCount = 0;
  // ほかの恒星系（大きく見える星・軌道・惑星。画面の座標）
  const systemsLayer = new PIXI.Graphics();

  // 太陽系（画面の座標）
  const sunGlow = new PIXI.Sprite(glowTexture);
  sunGlow.anchor.set(0.5);
  sunGlow.tint = SPACE.sun.glow;
  sunGlow.blendMode = "add";
  const solar = new PIXI.Graphics();
  // 見ている天体の名前と、公転周期など
  const outline = { color: SPACE.night, width: 4, join: "round" };
  const label = new PIXI.Container();
  const nameText = makeText({
    fontSize: FREE.name,
    fontWeight: "bold",
    stroke: outline,
  });
  const infoText = makeText({
    fontSize: FREE.info,
    fill: CONFIG.color.subText,
    stroke: outline,
  });
  nameText.anchor.set(0.5, 0);
  infoText.anchor.set(0.5, 0);
  label.addChild(nameText, infoText);
  label.visible = false;
  view.addChild(
    back,
    stars,
    universe,
    galaxy,
    marks,
    halos,
    starDots,
    systemsLayer,
    sunGlow,
    solar,
    label,
  );

  // ダイソン球のパネルの場所（球の上に均等に並べ、赤道に近い順。できる順）
  const dysonPanels = Array.from({ length: SPACE.dyson.panels }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SPACE.dyson.panels;
    return { lat: Math.asin(y), lon: i * Math.PI * (3 - Math.sqrt(5)) };
  }).sort((a, b) => Math.abs(a.lat) - Math.abs(b.lat));

  let backKey = null; // 描いてある背景の「画面の大きさ・評判」
  let backFill = null; // 背景のグラデーション
  let starKey = null; // 星を並べた画面の大きさ
  let reachedKey = null; // 色を変えてある、人の住む銀河とほかの宇宙

  // 視点: mode は "auto"（「全体」からの見え方）か "free"（自由に動かしている）。
  // pin は自由に動かしているときの留め方 { anchor（見ている天体 { kind, i, j }）,
  // offset（その天体から、留めた所まで。ER）, at（留めた所を見せる画面の位置） }
  let mode = "auto";
  let pin = null;
  let autoShare = 1; // 「全体」からの見え方の割合（「全体」へ戻るとき、なめらかに 0 から 1 へ）
  let turnShare = 1; // 地球のまわりを、地球の昼の側に合わせて回す割合
  let lastMs = null; // 前のフレームの現実の時刻
  let last = null; // 前のフレームの写し方（拡大・縮小やドラッグを、見えていたとおりに受け取るため）
  let picks = []; // 前のフレームの、選べる天体 [{ anchor, x, y, r（画面の半径）, radius（ER） }]
  let grabbing = null; // 宇宙のドラッグ { last（前の位置）, started（動かしはじめたか） }
  let dropPending = false; // 次のフレームで、画面のまんなかの天体を選び直すか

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

  // ----- 惑星 -----

  // 太陽の側が明るい丸（惑星・月・小さな地球）。light は光を出す星の画面の位置。
  // look は、丸が大きいときに重ねる模様（縞・極の氷・陸）を描く関数
  function planetDisc(g, p, r, color, light, alpha = 1, look = null) {
    g.circle(p.x, p.y, r).fill({ color, alpha });
    if (look && r >= SPACE.pattern) look(p, r, alpha);
    const a = Math.atan2(light.y - p.y, light.x - p.x);
    const a0 = a + Math.PI / 2;
    g.moveTo(p.x + r * Math.cos(a0), p.y + r * Math.sin(a0))
      .arc(p.x, p.y, r, a0, a0 + Math.PI)
      .closePath()
      .fill({ color: SPACE.night, alpha: 0.72 * alpha });
  }

  // 縞の模様（木星・土星・ほかのガスの惑星）。colors は [暗い縞, 明るい縞]
  const bandsOn = (g, colors) => (p, r, alpha) => {
    BANDS.forEach(([y0, y1], k) =>
      band(g, p, r, y0, y1).fill({ color: colors[k % 2], alpha: 0.55 * alpha }),
    );
  };

  // 太陽系の惑星 planet の模様: 縞、テラフォーミングのあとの陸、極の氷
  function solarLook(planet, terraform) {
    if (planet.bands) return bandsOn(solar, planet.bands);
    if (!planet.terraform && !planet.poles) return null;
    return (p, r, alpha) => {
      const t = planet.terraform ? terraform : 0;
      if (t > 0) {
        for (const [x, y, size] of LANDS) {
          solar
            .ellipse(p.x + x * r, p.y - y * r, size * r * 1.3, size * r)
            .fill({ color: SPACE.terraformed.land, alpha: alpha * t });
        }
      }
      if (planet.poles) {
        band(solar, p, r, 0.86, 1).fill({ color: planet.poles, alpha });
        band(solar, p, r, -1, -0.9).fill({ color: planet.poles, alpha });
      }
    };
  }

  // 画面の中に（半径 r の丸が）見えるか
  function onScreen(p, r) {
    const { width, height } = app.screen;
    return p.x + r > 0 && p.x - r < width && p.y + r > 0 && p.y - r < height;
  }

  // 軌道の線（画面を横切るものだけ）。center は画面の位置、radius は画面の点
  function orbitLine(g, center, radius, alpha) {
    const { width, height } = app.screen;
    if (radius < 3 || radius > 200000 || alpha <= 0.002) return;
    const dx = Math.abs(center.x - width / 2);
    const dy = Math.abs(center.y - height / 2);
    const nearest = Math.hypot(
      Math.max(0, dx - width / 2),
      Math.max(0, dy - height / 2),
    );
    const farthest = Math.hypot(dx + width / 2, dy + height / 2);
    if (radius < nearest || radius > farthest) return;
    g.circle(center.x, center.y, radius).stroke({
      width: 1,
      color: SPACE.orbitLine,
      alpha,
    });
  }

  // ----- 太陽系 -----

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

  // 太陽系を描く。sA は見せる濃さ、place は宇宙の位置（ER）を画面の位置にする関数。
  // 見えている天体を、選べる天体 picks に足す
  function drawSolar({ R, side, sA, at, place, progress, worldYear, nowMs }) {
    solar.clear();
    solar.visible = sA > 0.002;
    sunGlow.visible = solar.visible;
    if (!solar.visible) return;
    solar.alpha = sA;
    const pickable = sA > 0.3;
    const sun = place({ x: 0, y: 0 });
    const earthP = place(at.earth);
    // 軌道（地球に近づいたら消す）
    const lines = 1 - near(R, 8, 40);
    if (lines > 0) {
      for (const p of at.planets) {
        orbitLine(solar, sun, p.orbit * R, 0.14 * lines);
      }
      orbitLine(solar, sun, SPACE.earthOrbit * R, 0.22 * lines);
      orbitLine(solar, earthP, SPACE.moon.orbit * R, 0.1 * lines);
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
      if (pickable) {
        picks.push({
          anchor: { kind: "sun" },
          ...sun,
          r: sunPx,
          radius: SPACE.sun.radius,
        });
      }
    }
    if (progress.dyson > 0) {
      drawDyson(sun, sunPx, R, progress.dyson, dysonTurn(worldYear));
    }
    // 惑星（テラフォーミングで、金星と火星が緑と青になる。近くでは、陸と海に分かれる）
    at.planets.forEach((p, i) => {
      const at2 = place(p);
      const r = Math.max(p.minPx, p.radius * R);
      if (!onScreen(at2, r * 3)) return;
      const t = p.terraform ? progress.terraform : 0;
      const far = p.terraform ? mixColor(p.color, p.terraform, t) : p.color;
      const color =
        r >= SPACE.pattern ? mixColor(p.color, SPACE.terraformed.sea, t) : far;
      if (p.ring) {
        solar.ellipse(at2.x, at2.y, r * 2.3, r * 0.8).stroke({
          width: Math.max(1, r * 0.22),
          color: 0xd9c89c,
          alpha: 0.75,
        });
      }
      planetDisc(solar, at2, r, color, sun, 1, solarLook(p, t));
      if (pickable) {
        picks.push({
          anchor: { kind: "planet", i },
          ...at2,
          r,
          radius: p.radius,
        });
      }
    });
    // 月（地球のそばにいるときだけ）
    const moonAlpha = near(R, 0.4, 1.2);
    const moonP = place(at.moon);
    const moonR = Math.max(SPACE.moon.minPx, SPACE.moon.radius * R);
    if (moonAlpha > 0 && onScreen(moonP, moonR)) {
      planetDisc(solar, moonP, moonR, SPACE.moon.color, sun, moonAlpha);
      if (pickable && moonAlpha > 0.3) {
        picks.push({
          anchor: { kind: "moon" },
          ...moonP,
          r: moonR,
          radius: SPACE.moon.radius,
        });
      }
    }
    // 丸い地球が小さすぎて描けないときは、地球を点で描く
    const dotAlpha = 1 - near(R, SPACE.dot[0], SPACE.dot[1]);
    const earthR = Math.max(SPACE.earth.minPx, R);
    if (dotAlpha > 0 && onScreen(earthP, 6)) {
      planetDisc(solar, earthP, earthR, SPACE.earth.color, sun, dotAlpha);
    }
    // 地球は、まんなかへ寄せはじめる大きさまで選べる（それより近くでは、これまでと同じに近づく）
    if (pickable && earthLock(R, side) < 0.5 && onScreen(earthP, earthR)) {
      picks.push({
        anchor: { kind: "earth" },
        ...earthP,
        r: earthR,
        radius: 1,
      });
    }
    drawShips(at, earthP, place, progress, nowMs);
  }

  // ----- 銀河と宇宙全体 -----

  // 人の住む星（太陽に近い順に広がる。近づいて星を1つずつ描くようになったら消す）と、太陽の印
  function drawMarks({ R, gA, sA, starA, place, progress }) {
    marks.clear();
    marks.visible = gA > 0.002;
    if (!marks.visible) return;
    marks.alpha = gA;
    const G = cosmos.galaxy;
    const galaxyPx = GALAXY.radius * R;
    const r = Math.min(1.8, Math.max(0.5, galaxyPx / 160));
    if (progress.colonies > 0 && starA < 0.998) {
      const reach = progress.colonies * G.colonies[G.colonies.length - 1].d;
      for (const star of G.colonies) {
        if (star.d > reach) break;
        const p = place(starPlace(cosmos, star));
        if (!onScreen(p, r)) continue;
        marks
          .circle(p.x, p.y, r)
          .fill({ color: GALAXY.color, alpha: 0.9 * (1 - starA) });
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

  // 部品の入れ物 pool の n 番目（なければ作る）
  function pooled(pool, parent, texture, n) {
    let sprite = pool[n];
    if (!sprite) {
      sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(0.5);
      if (texture === glowTexture) sprite.blendMode = "add";
      parent.addChild(sprite);
      pool.push(sprite);
    }
    sprite.visible = true;
    return sprite;
  }

  // 銀河の星を1つずつ描く（近づいて、銀河の絵が粗く見えるころから）。星が大きく見えたら丸と光で描き、
  // まわりの惑星と軌道が見える大きさの恒星系は、画面のまんなかに近いものから描く。
  // 人の住む星は金色。starA は星を見せる濃さ
  function drawGalaxyStars({ R, sA, starA, place, progress, worldYear }) {
    systemsLayer.clear();
    let dots = 0;
    let glows = 0;
    const nearby = []; // 惑星まで描く恒星系の候補
    if (starA > 0.002) {
      const { width, height } = app.screen;
      const G = cosmos.galaxy;
      const farthest = G.colonies[G.colonies.length - 1];
      const reach = progress.colonies * (farthest ? farthest.d : 0);
      const margin = 40 + STAR_REACH * R;
      // 太陽（太陽系が見えてくるまでは、星の点で）
      const sun = place({ x: 0, y: 0 });
      if (sA < 0.998 && onScreen(sun, 2)) {
        const sprite = pooled(dotPool, starDots, dotLook, dots++);
        sprite.position.set(sun.x, sun.y);
        sprite.width = sprite.height = (1.8 * 2 * DOT_PX) / (DOT_PX - 2);
        sprite.tint = SPACE.sun.color;
        sprite.alpha = starA * (1 - sA);
      }
      for (const star of G.stars) {
        if (star.hidden) continue;
        const p = place(starPlace(cosmos, star));
        if (
          p.x < -margin ||
          p.x > width + margin ||
          p.y < -margin ||
          p.y > height + margin
        ) {
          continue;
        }
        const system = systemOf(cosmos, star.i);
        const discPx = system.radius * R;
        const home = Boolean(star.colony) && star.d <= reach;
        const dotPx = (0.6 + star.size * 1.2) * (home ? 1.3 : 1);
        const r = Math.max(dotPx, discPx);
        if (onScreen(p, r * 4)) {
          const color = home && discPx < 3 ? GALAXY.color : system.color;
          if (discPx < 6) {
            if (dots < SYSTEMS.dots) {
              const sprite = pooled(dotPool, starDots, dotLook, dots++);
              sprite.position.set(p.x, p.y);
              sprite.width = sprite.height = (r * 2 * DOT_PX) / (DOT_PX - 2);
              sprite.tint = color;
              sprite.alpha =
                starA * (discPx >= dotPx ? 1 : 0.5 + 0.5 * star.size);
            }
          } else {
            systemsLayer
              .circle(p.x, p.y, discPx)
              .fill({ color: system.color, alpha: starA });
          }
          if (discPx >= 2 && glows < 24) {
            const glow = pooled(haloPool, halos, glowTexture, glows++);
            glow.position.set(p.x, p.y);
            glow.width = glow.height = discPx * 8;
            glow.tint = system.color;
            glow.alpha = 0.55 * starA;
          }
          picks.push({
            anchor: { kind: "star", i: star.i },
            ...p,
            r,
            radius: system.radius,
          });
        }
        const outerPx = system.outer * R;
        if (
          system.planets.length > 0 &&
          outerPx >= SYSTEMS.show[0] &&
          onScreen(p, outerPx)
        ) {
          const d = Math.hypot(p.x - width / 2, p.y - height / 2);
          nearby.push({ star, system, p, outerPx, d });
        }
      }
    }
    for (let k = dots; k < dotCount; k++) dotPool[k].visible = false;
    for (let k = glows; k < haloCount; k++) haloPool[k].visible = false;
    dotCount = dots;
    haloCount = glows;
    // 恒星系の軌道と惑星（光は、その星から）
    nearby.sort((a, b) => a.d - b.d);
    const lines = 1 - near(R, 8, 40);
    for (const { star, system, p, outerPx } of nearby.slice(0, SYSTEMS.most)) {
      const [lo, hi] = SYSTEMS.show;
      const a = starA * smooth((outerPx - lo) / (hi - lo));
      const center = starPlace(cosmos, star);
      planetsAt(system, worldYear, center).forEach((planet, j) => {
        orbitLine(systemsLayer, p, planet.orbit * R, 0.12 * a * lines);
        const q = place(planet);
        const kind = planet.gas ? SYSTEMS.gas : SYSTEMS.rocky;
        const r = Math.max(kind.minPx, planet.radius * R);
        if (!onScreen(q, r * 3)) return;
        if (planet.ring) {
          systemsLayer.ellipse(q.x, q.y, r * 2.3, r * 0.8).stroke({
            width: Math.max(1, r * 0.22),
            color: 0xd9c89c,
            alpha: 0.75 * a,
          });
        }
        const look = planet.gas
          ? bandsOn(systemsLayer, [
              mixColor(planet.color, 0x000000, 0.2),
              mixColor(planet.color, 0xffffff, 0.25),
            ])
          : null;
        planetDisc(systemsLayer, q, r, planet.color, p, a, look);
        if (a > 0.3) {
          picks.push({
            anchor: { kind: "exo", i: star.i, j },
            ...q,
            r,
            radius: planet.radius,
          });
        }
      });
    }
  }

  // 宇宙全体: 人が住む銀河と、渡ったほかの宇宙を光らせる。新しい宇宙は、生まれてからふくらむ。
  // ほかの銀河は、大きく見えるほど光の点を銀河の絵に代える。銀河もほかの宇宙も、近づきすぎて
  // 絵が粗く見えたら消す。宇宙全体を見せる段階（level 2 から）では、近くから見ていても描く
  function updateUniverse({ R, uA, level, progress, place, angle }) {
    const wide = level >= 2;
    universe.visible = wide || uA > 0.002;
    if (!universe.visible) return;
    universe.alpha = wide ? 1 : uA;
    const p = place(cosmos.universe.center);
    universe.position.set(p.x, p.y);
    universe.scale.set((R * UNIVERSE.radius) / LOCAL);
    universe.rotation = -angle;
    ourBubble.alpha = uA;
    ourBubble.visible = uA > 0.002;
    const count = Math.round(progress.galaxies * list.length);
    const key = `${count} ${progress.others} ${level}`;
    if (key !== reachedKey) {
      reachedKey = key;
      ourGalaxy.tint = level >= 1 ? GALAXY.color : 0xffe9c8;
      galaxies.forEach((sprite, i) => {
        const done = i < count;
        sprite.tint = done ? GALAXY.color : tints[i];
        details[i].tint = done
          ? mixColor(0xffffff, GALAXY.color, 0.6)
          : mixColor(0xffffff, tints[i], 0.5);
        galaxyBase[i] = done ? 1 : 0.7;
      });
      others.forEach((o, i) => {
        const done = i < progress.others;
        o.dots.tint = done ? 0xffe2a0 : 0xffffff;
        o.bubble.tint = done ? GALAXY.color : UNIVERSE.color;
        otherBase[i] = done ? 1 : 0.7;
      });
    }
    // 宇宙の絵の1点が、画面で大きくなりすぎたら消す（半径 radius ER の宇宙）
    const sharpUniverse = (radius) =>
      1 - near((R * radius) / DOTS_PX[1], 1.5, 4);
    others.forEach((o, i) => {
      o.box.alpha =
        otherBase[i] * sharpUniverse(cosmos.others[i].radius * UNIVERSE.radius);
      o.box.visible = o.box.alpha > 0.002;
    });
    const [lo, hi] = UNIVERSE.detail;
    galaxies.forEach((glow, i) => {
      const g = list[i];
      const px = GALAXY.radius * g.size * R;
      const sharp = 1 - near(px / GALAXY_PX[1], 1.5, 4);
      const detail = near(px, lo, hi);
      glow.alpha = galaxyBase[i] * (1 - 0.85 * detail) * sharp;
      glow.visible = glow.alpha > 0.002;
      details[i].alpha = detail * sharp * (0.55 + 0.45 * galaxyBase[i]);
      details[i].visible = details[i].alpha > 0.002;
      if (wide) {
        const q = place({
          x: cosmos.universe.center.x + g.x * UNIVERSE.radius,
          y: cosmos.universe.center.y + g.y * UNIVERSE.radius,
        });
        const r = Math.max(3, px * 1.2);
        if (onScreen(q, r)) {
          picks.push({
            anchor: { kind: "galaxy", i },
            ...q,
            r,
            radius: GALAXY.radius * g.size,
          });
        }
      }
    });
    born.box.visible = progress.born !== null;
    let grown = 0;
    if (born.box.visible) {
      grown = 1 - Math.exp(-progress.born / UNIVERSE.newYears);
      const sharp = sharpUniverse(
        cosmos.born.radius * UNIVERSE.radius * Math.max(0.01, grown),
      );
      born.box.scale.set(Math.max(0.01, grown));
      born.box.alpha = (0.4 + 0.6 * grown) * sharp;
      born.box.visible = born.box.alpha > 0.002;
      // 生まれたときの光は、近づいて画面で大きくなるほど薄くする（画面が光で埋まらないよう）
      const [near0, near1] = UNIVERSE.flash;
      const flashPx = cosmos.born.radius * UNIVERSE.radius * 1.6 * R;
      flash.alpha =
        Math.exp(-progress.born / 0.6) *
        sharp *
        (1 - near(flashPx, near0, near1));
    }
    flash.visible = born.box.visible && flash.alpha > 0.002;
    if (!wide) return;
    // ほかの宇宙と新しい宇宙と、この銀河（遠くから見る小さな姿のとき）も選べる
    const spots = cosmos.others.map((o, i) => ({
      anchor: { kind: "other", i },
      place: o,
      radius: o.radius,
    }));
    if (progress.born !== null) {
      spots.push({
        anchor: { kind: "born" },
        place: cosmos.born,
        radius: cosmos.born.radius * Math.max(0.01, grown),
      });
    }
    for (const spot of spots) {
      const q = place({
        x: cosmos.universe.center.x + spot.place.x * UNIVERSE.radius,
        y: cosmos.universe.center.y + spot.place.y * UNIVERSE.radius,
      });
      const r = spot.radius * UNIVERSE.radius * R;
      if (onScreen(q, r)) {
        picks.push({
          anchor: spot.anchor,
          ...q,
          r,
          radius: spot.radius * UNIVERSE.radius,
        });
      }
    }
    const home = place(cosmos.galaxy.center);
    const homePx = GALAXY.radius * R;
    if (homePx < 30 && onScreen(home, homePx)) {
      picks.push({
        anchor: { kind: "home" },
        ...home,
        r: homePx,
        radius: GALAXY.radius,
      });
    }
  }

  // ----- 見ている天体 -----

  // 天体 anchor の、今の位置（ER）・大きさ（半径 ER）・名前・時間にかかわること。
  // frame は { at（cosmos.js の orbitsAt）, worldYear, progress, level }
  function bodyOf(anchor, { at, worldYear, progress }) {
    const universeAt = (p) => ({
      x: cosmos.universe.center.x + p.x * UNIVERSE.radius,
      y: cosmos.universe.center.y + p.y * UNIVERSE.radius,
    });
    switch (anchor.kind) {
      case "sun":
        return {
          x: 0,
          y: 0,
          radius: SPACE.sun.radius,
          name: NAMES.sun,
          info: NAMES.sunLight,
        };
      case "earth":
        return {
          ...at.earth,
          radius: 1,
          name: NAMES.earth,
          info: periodText(1),
        };
      case "moon":
        return {
          ...at.moon,
          radius: SPACE.moon.radius,
          name: NAMES.moon,
          info: `公転周期 ${SPACE.moon.days}日`,
        };
      case "planet": {
        const p = at.planets[anchor.i];
        return { ...p, info: periodText(p.years) };
      }
      case "system": {
        const far = at.planets[at.planets.length - 1];
        return {
          x: 0,
          y: 0,
          radius: far.orbit,
          name: NAMES.system,
          info: `惑星 ${at.planets.length + 1}つ`,
        };
      }
      case "star": {
        const star = cosmos.galaxy.stars[anchor.i];
        const system = systemOf(cosmos, anchor.i);
        const G = cosmos.galaxy;
        const reach = progress.colonies * G.colonies[G.colonies.length - 1].d;
        const count = system.planets.length;
        const planets = count > 0 ? `惑星 ${count}つ` : "惑星なし";
        const home = star.colony && star.d <= reach ? "・人が住む" : "";
        return {
          ...starPlace(cosmos, star),
          radius: system.radius,
          name: system.name,
          info: planets + home,
        };
      }
      case "exo": {
        const star = cosmos.galaxy.stars[anchor.i];
        const system = systemOf(cosmos, anchor.i);
        const p = planetsAt(system, worldYear, starPlace(cosmos, star))[
          anchor.j
        ];
        return { ...p, info: periodText(p.years) };
      }
      case "home":
        return {
          ...cosmos.galaxy.center,
          radius: GALAXY.radius,
          name: NAMES.home,
          info: NAMES.homeTurn,
        };
      case "galaxy": {
        const g = list[anchor.i];
        const count = Math.round(progress.galaxies * list.length);
        return {
          ...universeAt(g),
          radius: GALAXY.radius * g.size,
          name: galaxyName(anchor.i),
          info: anchor.i < count ? "人が住む銀河" : "",
        };
      }
      case "ours":
        return {
          ...cosmos.universe.center,
          radius: UNIVERSE.radius,
          name: NAMES.ours,
          info: NAMES.oursAge,
        };
      case "other": {
        const o = cosmos.others[anchor.i];
        return {
          ...universeAt(o),
          radius: o.radius * UNIVERSE.radius,
          name: `${NAMES.other} ${anchor.i + 1}`,
          info: anchor.i < progress.others ? "人が渡った" : "",
        };
      }
      default: {
        // 新しい宇宙
        const years = progress.born ?? 0;
        const grown = Math.max(0.01, 1 - Math.exp(-years / UNIVERSE.newYears));
        return {
          ...universeAt(cosmos.born),
          radius: cosmos.born.radius * UNIVERSE.radius * grown,
          name: NAMES.born,
          info:
            years < 1
              ? "生まれたばかり"
              : `生まれてから ${Math.floor(years)}年`,
        };
      }
    }
  }

  // 天体 anchor が、今の見せる広さにあるか
  function available(anchor, { level, progress }) {
    if (KINDS[anchor.kind].level > level) return false;
    if (anchor.kind === "born") return progress.born !== null;
    return true;
  }

  function sameAnchor(a, b) {
    return a.kind === b.kind && a.i === b.i && a.j === b.j;
  }

  // 名前と公転周期などの2行が、画面でとる高さ（画面の点のおよそ）
  function labelRoom() {
    return (FREE.name + FREE.info) * 1.4 * hudScale(app.screen.width);
  }

  // 天体の種類 kind（半径 radius ER）に近づける R の上限。天体は、上の表示と下の枠のあいだの高さ
  // tall に、下の名前といっしょに収まる大きさまで（side は画面の短いほうの辺）
  function maxRFor(kind, radius, side, tall) {
    if (kind === "earth") return Infinity;
    const k = KINDS[kind];
    if (k.room) return (FREE.fill[0] * side) / FREE.finest;
    const fits = (tall - labelRoom()) / 2 - 2 * FREE.gap;
    return Math.max(16, Math.min(FREE.fill[k.fill] * side, fits)) / radius;
  }

  // 地球を見ているとき、地球をまんなかへ寄せる割合（R が「全体」の丸い地球に近づくほど 1）
  function earthLock(R, side) {
    const globeR = GLOBE_SHARE * side;
    const [lo, hi] = FREE.earthLock;
    return near(R, globeR * lo, globeR * hi);
  }

  // 前のフレームの写し方で、画面の位置 p の所の宇宙の位置（ER）と、宇宙の位置 q の画面の位置
  function fromScreen(p) {
    const { R, Q, angle, c } = last;
    const v = rotate({ x: (p.x - c.x) / R, y: -(p.y - c.y) / R }, -angle);
    return { x: Q.x + v.x, y: Q.y + v.y };
  }
  function screenOf(q) {
    const { R, Q, angle, c } = last;
    const v = rotate({ x: q.x - Q.x, y: q.y - Q.y }, angle);
    return { x: c.x + v.x * R, y: c.y - v.y * R };
  }

  // 画面の点 point のまわり px 点（と天体の半径）より近くで、R を need まで上げられる天体のうち、
  // いちばん近いもの（天体の大きさに比べた近さで選ぶ）
  function pick(point, px, need) {
    let best = null;
    let bestScore = Infinity;
    for (const p of picks) {
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d > p.r + px) continue;
      if (maxRFor(p.anchor.kind, p.radius, last.side, last.tall) < need)
        continue;
      const score = d / Math.max(p.r, 4);
      if (score < bestScore) {
        best = p;
        bestScore = score;
      }
    }
    return best;
  }

  // 画面の点 point の所を含む、いちばん内側の広がり（太陽系・この銀河・この宇宙）
  function roomAt(point) {
    const q = fromScreen(point);
    const { level, frame } = last;
    const far = frame.at.planets[frame.at.planets.length - 1].orbit;
    if (level === 0 || Math.hypot(q.x, q.y) <= far * 1.2) {
      return { kind: "system" };
    }
    const G = cosmos.galaxy.center;
    if (
      level === 1 ||
      Math.hypot(q.x - G.x, q.y - G.y) <= GALAXY.radius * 1.1
    ) {
      return { kind: "home" };
    }
    return { kind: "ours" };
  }

  // 画面の点 point が、見ている天体の近く（その半径と、画面の短い辺の free.keep の割合）にあるか
  function nearAnchor(point) {
    const body = bodyOf(pin.anchor, last.frame);
    const p = screenOf(body);
    const r = body.radius * last.R;
    return (
      Math.hypot(p.x - point.x, p.y - point.y) <= r + FREE.keep * last.side
    );
  }

  // 天体 anchor に留めて、自由に動かす見え方にする（見え方は変えない）。天体なら、その中心を留める
  // （拡大・縮小は天体の中心を中心にする。ポインターが少しずれていても、天体が外れていかないよう）。
  // 広がり（太陽系・この銀河・この宇宙）なら、画面の点 point の所を留める
  function pinAt(point, anchor) {
    const { R, Q, c, frame, earth, spin, side } = last;
    const body = bodyOf(anchor, frame);
    const spot = KINDS[anchor.kind].room ? point : screenOf(body);
    const q = fromScreen(spot);
    // 今の見え方の、地球のまわりを回す割合を引き継ぐ
    turnShare = pin ? turnShare + (1 - turnShare) * autoShare : 1;
    autoShare = 0;
    mode = "free";
    pin = {
      anchor,
      offset: { x: q.x - body.x, y: q.y - body.y },
      at: { x: spot.x, y: spot.y },
      fit: false, // 近づいて大きくなった天体を、上の表示と下の枠のあいだに収めるか
    };
    // 地球を見ているときは、地球をまんなかへ寄せる分を差し引いて留める（見え方が飛ばないよう）
    const k = anchor.kind === "earth" ? earthLock(R, side) : 0;
    if (k > 0 && k < 1) {
      const target = {
        x: (Q.x - k * earth.x) / (1 - k),
        y: (Q.y - k * earth.y) / (1 - k),
      };
      const v = rotate(
        { x: q.x - target.x, y: q.y - target.y },
        spin * turnShare,
      );
      pin.at = { x: c.x + v.x * R, y: c.y - v.y * R };
    }
  }

  // 「全体」からの見え方か、地球を見ていて、丸い地球に近いか（そのときは、カメラがこれまでと同じに
  // ポインターの下の所へ近づき、ドラッグで地球を回す）
  function nearEarth() {
    const earthy = mode === "auto" || pin?.anchor.kind === "earth";
    return earthy && earthLock(last.R, last.side) >= 0.5;
  }

  // 画面の点 point を中心に、factor 倍に拡大・縮小するとき（centred はボタンで、画面のまんなか）:
  // 宇宙で受け持つなら、point のいちばん近くの天体を見ている天体にして true を返す
  function zoomAt(point, factor, centred) {
    if (!last || !view.visible) return false;
    if (mode === "auto" && centred) return false;
    if (nearEarth()) return false;
    const need = factor > 1 ? last.R * 1.05 : last.R * factor;
    let anchor = pick(point, FREE.pickPx, need)?.anchor;
    if (!anchor && mode === "free" && !KINDS[pin.anchor.kind].room) {
      if (nearAnchor(point)) anchor = pin.anchor;
    }
    if (!anchor && mode === "auto" && last.R >= 2) anchor = { kind: "earth" };
    pinAt(point, anchor ?? roomAt(point));
    // 天体に近づくときは、大きくなった天体を見える所に寄せる（地球は、近づくとまんなかへ寄る）
    const { kind } = pin.anchor;
    if (factor > 1 && !KINDS[kind].room && kind !== "earth") pin.fit = true;
    return true;
  }

  // ドラッグを始めるとき: 宇宙の中を動かすなら true（丸い地球の上と、丸い地球に近いときは、
  // カメラが地球を回す）。force が true なら、2本の指のまんなかの動きで宇宙を動かす
  function grab(point, force = false) {
    grabbing = null;
    if (!last || !view.visible) return false;
    if (!force) {
      if (nearEarth()) return false;
      const e = last.earthAt;
      const onGlobe =
        last.R >= SPACE.dot[0] &&
        Math.hypot(point.x - e.x, point.y - e.y) < last.R;
      if (onGlobe) return false;
    }
    grabbing = { last: { x: point.x, y: point.y }, started: false };
    return true;
  }

  // ドラッグ中: 押している所が point に動いた
  function pan(point) {
    if (!grabbing || !last) return;
    if (!grabbing.started) {
      grabbing.started = true;
      if (mode === "auto") {
        const from = grabbing.last;
        const found = pick(from, FREE.pickPx, last.R)?.anchor;
        const fallback = last.R >= 2 ? { kind: "earth" } : roomAt(from);
        pinAt(from, found ?? fallback);
      }
      pin.fit = false;
    }
    pin.at.x += point.x - grabbing.last.x;
    pin.at.y += point.y - grabbing.last.y;
    grabbing.last = { x: point.x, y: point.y };
  }

  // ドラッグを終えた: 次のフレームで、画面のまんなかに近い天体を見ている天体にする
  function drop() {
    if (grabbing?.started) dropPending = true;
    grabbing = null;
  }

  function repick() {
    if (mode !== "free" || !pin) return;
    const { c, side, R } = last;
    const found = pick(c, FREE.drop * side, R);
    if (found) {
      if (!sameAnchor(found.anchor, pin.anchor)) {
        pinAt({ x: found.x, y: found.y }, found.anchor);
      }
      return;
    }
    if (!KINDS[pin.anchor.kind].room && !nearAnchor(c)) pinAt(c, roomAt(c));
  }

  // 見ている天体の名前と、公転周期など（天体の下。入らなければ上。上の表示と下の枠のあいだに収める）
  function drawLabel({ R, side, frame, place, top, bottom }) {
    label.visible = false;
    if (mode !== "free" || !pin) return;
    const { kind } = pin.anchor;
    if (kind === "earth" && R >= GLOBE_SHARE * side * FREE.earthLock[0]) return;
    const body = bodyOf(pin.anchor, frame);
    const p = place(body);
    const r = Math.max(3, body.radius * R);
    if (KINDS[kind].room && r > 0.3 * side) return;
    if (!onScreen(p, r)) return;
    setText(nameText, body.name);
    setText(infoText, body.info);
    infoText.visible = Boolean(body.info);
    infoText.position.set(0, nameText.height + 2);
    const { width } = app.screen;
    const s = hudScale(width);
    label.scale.set(s);
    const half = (Math.max(nameText.width, infoText.width) * s) / 2;
    const height = (nameText.height + 2 + infoText.height) * s;
    let y = p.y + r + FREE.gap;
    const above = p.y - r - FREE.gap - height;
    if (y > bottom - height - 4 && above >= top + 4) y = above;
    label.position.set(
      clampTo(p.x, half + 8, width - half - 8),
      clampTo(y, top + 4, bottom - height - 4),
    );
    label.visible = true;
  }

  // 「全体」からの見え方で、画面のまんなかに来る所（ER）: 引くほど、地球 → 太陽 → 銀河のまんなか →
  // 宇宙のまんなかへ移る。前に見ていたものは、まんなかから離しすぎない（次のものが見えてくるまで、
  // 画面に残す）。近くでは、まわりを地球の昼の側に合わせて spin だけ回した見え方にする
  function autoCenter({ R, side, spin, earth, tall }) {
    const viewPx = SPACE.view * side;
    const whole = [0, 1].map((l) => viewPx / wholeOf(l, cosmos).radius);
    const globeR = GLOBE_SHARE * side;
    const turned = rotate({ x: -earth.x, y: -earth.y }, spin);
    const sun = { x: earth.x + turned.x, y: earth.y + turned.y };
    const legs = [
      [earth, sun, globeR * 0.1, globeR * 0.5],
      [{ x: 0, y: 0 }, cosmos.galaxy.center, whole[0] * 0.2, whole[0] * 0.7],
      [
        cosmos.galaxy.center,
        cosmos.universe.center,
        whole[1] * 0.2,
        whole[1] * 0.7,
      ],
    ];
    const focus = { ...earth };
    for (const [from, to, lo, hi] of legs) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const d = Math.hypot(dx, dy);
      const reach = edgeToward(dx, dy, tall);
      const f = (1 - near(R, lo, hi)) * Math.min(1, reach / (d * R));
      focus.x += dx * f;
      focus.y += dy * f;
    }
    // 回した見え方の focus を、回す前の位置に戻す（地球のまわりに回す）
    const v = rotate({ x: focus.x - earth.x, y: focus.y - earth.y }, -spin);
    return { x: earth.x + v.x, y: earth.y + v.y };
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

  // 自由に動かしている見え方で、画面のまんなか c に来る所（ER）と回す角度。
  // 留めた所が、画面の pin.at に来る。動ける範囲（今の見せる広さの「全体」）の外へは出ない。
  // 天体に近づいているあいだは、大きくなった天体を、上の表示と下の枠のあいだになめらかに寄せる
  // （dt は前のフレームからの現実のミリ秒）
  function freeCenter({ R, side, c, spin, frame, earth, ease, area, dt }) {
    const { kind } = pin.anchor;
    // 地球と月を見ているときは、まわりを地球の昼の側に合わせて回す（ほかの天体では回さない）
    let goal = 0;
    if (kind === "earth" || kind === "moon") goal = 1;
    else if (KINDS[kind].room) goal = turnShare;
    turnShare += (goal - turnShare) * ease;
    const angle = spin * turnShare;
    const body = bodyOf(pin.anchor, frame);
    if (pin.fit) {
      const r = body.radius * R + FREE.gap;
      const k = 1 - Math.exp(-dt / FREE.fitMs);
      const x = clampTo(pin.at.x, r, app.screen.width - r);
      const y = clampTo(
        pin.at.y,
        area.top + r,
        area.bottom - r - FREE.gap - labelRoom(),
      );
      pin.at.x += (x - pin.at.x) * k;
      pin.at.y += (y - pin.at.y) * k;
    }
    const P = { x: body.x + pin.offset.x, y: body.y + pin.offset.y };
    const v = rotate(
      { x: (pin.at.x - c.x) / R, y: -(pin.at.y - c.y) / R },
      -angle,
    );
    let center = { x: P.x - v.x, y: P.y - v.y };
    const whole = wholeOf(frame.level, cosmos);
    const room = Math.max(0, whole.radius - (FREE.room * 0.5 * side) / R);
    const d = Math.hypot(center.x - whole.center.x, center.y - whole.center.y);
    if (d > room) {
      center = mixPoint(whole.center, center, room / d);
      const w = rotate({ x: P.x - center.x, y: P.y - center.y }, angle);
      pin.at = { x: c.x + w.x * R, y: c.y - w.y * R };
    }
    if (kind === "earth") center = mixPoint(center, earth, earthLock(R, side));
    return { center, angle };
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
    const { width, height } = app.screen;
    const dt = lastMs === null ? 0 : Math.min(200, Math.max(0, nowMs - lastMs));
    lastMs = nowMs;
    const ease = 1 - Math.exp(-dt / FREE.settleMs);
    const at = orbitsAt(worldYear, cosmos.phases);
    const earth = at.earth;
    const frame = { at, worldYear, progress, level };
    // 見ている天体が、今の見せる広さにないとき（時代を戻したときなど）は、「全体」からの見え方に戻す
    if (pin && !available(pin.anchor, frame)) {
      mode = "auto";
      pin = null;
      autoShare = 1;
      turnShare = 1;
    }
    // 画面の大きさが変わったら、留めた所を、画面のまんなかといっしょに動かす
    if (pin && last && (last.width !== width || last.height !== height)) {
      pin.at.x += (width - last.width) / 2;
      pin.at.y += (height - last.height) / 2;
    }
    // 近くでは、太陽と月の向きを丸い地球の昼の側に合わせて回す（地球の上から見た向き）
    let spin = 0;
    if (facing) {
      const toward = Math.hypot(facing.x, facing.y);
      const sunWay = Math.atan2(-earth.y, -earth.x);
      const globeWay = Math.atan2(facing.y, facing.x);
      spin =
        near(R, 2, 20) * smooth(toward / 0.15) * wrapAngle(globeWay - sunWay);
    }
    // 画面のまんなか: 遠くから見るときは、上の表示と下の枠のあいだのまんなか。丸い地球を
    // 「全体」で見せる大きさに近づくにつれて、平らな地図と同じ画面のまんなかに戻す
    const top = area?.top ?? 0;
    const bottom = area?.bottom ?? height;
    const globeR = GLOBE_SHARE * side;
    const between = 1 - near(R, globeR * 0.5, globeR);
    const c = {
      x: width / 2,
      y: height / 2 + ((top + bottom) / 2 - height / 2) * between,
    };
    // まんなかに来る所と回す角度: 「全体」からの見え方と、自由に動かしている見え方を混ぜる
    // （「全体」へ戻るときは、なめらかに移す）
    let Q = autoCenter({ R, side, spin, earth, tall: bottom - top });
    let angle = spin;
    if (pin) {
      if (mode === "auto") autoShare += (1 - autoShare) * ease;
      const free = freeCenter({
        R,
        side,
        c,
        spin,
        frame,
        earth,
        ease,
        area: { top, bottom },
        dt,
      });
      Q = mixPoint(free.center, Q, autoShare);
      angle = free.angle + (spin - free.angle) * autoShare;
      if (mode === "auto" && autoShare > 0.999) {
        pin = null;
        autoShare = 1;
        turnShare = 1;
      }
    }
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const place = (p) => {
      const dx = p.x - Q.x;
      const dy = p.y - Q.y;
      return {
        x: c.x + (dx * cos - dy * sin) * R,
        y: c.y - (dx * sin + dy * cos) * R,
      };
    };
    const earthAt = place(earth);
    last = { R, side, Q, angle, spin, c, earth, earthAt, frame, width, height };
    last.level = level;
    last.tall = bottom - top;
    picks = [];
    // 宇宙全体
    const viewPx = SPACE.view * side;
    const whole = [0, 1].map((l) => viewPx / wholeOf(l, cosmos).radius);
    const uA = 1 - near(R, whole[1] * 0.25, whole[1] * 0.9);
    updateUniverse({ R, uA, level, progress, place, angle });
    // 銀河（宇宙全体を見るほど遠くでは、宇宙全体の中の小さな光に代える）
    // 近づいて、銀河の絵の1点が画面で大きくなりすぎたら（粗く見えるので）、銀河の絵を消して、
    // 銀河の星を1つずつ描く
    const small = 1 - near(R, whole[1] * 0.08, whole[1] * 0.3);
    ourGalaxy.alpha = small;
    ourGalaxy.visible = small > 0.002;
    const gA = (1 - near(R, whole[0] * 0.25, whole[0] * 0.9)) * (1 - small);
    const texel = (R * GALAXY.radius) / GALAXY_PX[1];
    const starA = level >= 1 ? near(texel, 1, 3) : 0;
    const discA = gA * (1 - near(texel, 1, 3));
    galaxy.visible = discA > 0.002;
    if (galaxy.visible) {
      galaxy.alpha = discA;
      const p = place(cosmos.galaxy.center);
      galaxy.position.set(p.x, p.y);
      galaxy.scale.set((R * GALAXY.radius) / LOCAL);
      galaxy.rotation = -angle;
    }
    // 太陽系
    const sA = near(R, whole[0] * 0.08, whole[0] * 0.4);
    drawMarks({ R, gA, sA, starA, place, progress });
    drawGalaxyStars({ R, sA, starA, place, progress, worldYear });
    drawSolar({ R, side, sA, at, place, progress, worldYear, nowMs });
    // 太陽系が見えないほど遠くでは、太陽の印を選べる
    if (sA <= 0.3 && level >= 1 && Math.max(gA, starA) > 0.3) {
      const sun = place({ x: 0, y: 0 });
      picks.push({
        anchor: { kind: "sun" },
        ...sun,
        r: 6,
        radius: SPACE.sun.radius,
      });
    }
    if (dropPending) {
      dropPending = false;
      repick();
    }
    drawLabel({ R, side, frame, place, top, bottom });
    return { earth: earthAt };
  }

  return {
    view,
    update,
    zoomAt,
    grab,
    pan,
    drop,
    // 「全体」からの見え方に、なめらかに戻す
    auto: () => {
      mode = "auto";
      grabbing = null;
    },
    // 地球を見ているか（「全体」からの見え方のときも）
    earthFocused: () => !pin || pin.anchor.kind === "earth",
    // 近づける R の上限（地球を見ているときと「全体」からの見え方では Infinity）
    maxR: (side) => {
      if (!pin || mode === "auto" || !last) return Infinity;
      const body = bodyOf(pin.anchor, last.frame);
      return maxRFor(pin.anchor.kind, body.radius, side, last.tall);
    },
  };
}
