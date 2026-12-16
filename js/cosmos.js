// 宇宙の計算（未来から。描かずに計算だけ）: 地球・月・惑星の位置（世界年から。周期は本物）と、
// 技術で広がる宇宙の進み具合（発明してからの世界年から）と、銀河・宇宙全体の並び（乱数の種から）。
// 長さの単位は地球の半径（ER）。太陽を (0, 0) に置き、x は右、y は上（北から見下ろす）
import { CONFIG } from "./config.js";

const SPACE = CONFIG.world.space;
const GALAXY = SPACE.galaxy;
const UNIVERSE = SPACE.universe;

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

// 平均 0・ばらつき 1 の乱数（ボックス＝ミュラー法）
function gauss(random) {
  const u = Math.max(1e-9, random());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

// 惑星の軌道の半径（ER）。本物の距離 au を見やすく縮める
export function orbitOf(au) {
  return SPACE.earthOrbit * Math.pow(au, SPACE.spread);
}

// 角度 a（ラジアン）、半径 r の点
function polar(r, a) {
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

// ----- 銀河と宇宙全体の並び -----

// 銀河の星（銀河の半径を 1 とする）: 2本の腕に沿って渦を巻き、まんなかにふくらみがある。
// 戻り値は [{ x, y, size（0〜1）, core（まんなかの星か） }]
function galaxyStars(random) {
  const stars = [];
  for (let i = 0; i < GALAXY.stars; i++) {
    const kind = random();
    if (kind < 0.22) {
      // まんなかのふくらみ
      const r = Math.abs(gauss(random)) * 0.11;
      const a = random() * 2 * Math.PI;
      stars.push({ ...polar(r, a), size: random(), core: true });
    } else if (kind < 0.85) {
      // 腕: 外へ行くほど巻いていく
      const r =
        GALAXY.armStart + Math.pow(random(), 0.9) * (1 - GALAXY.armStart);
      const arm = random() < 0.5 ? 0 : Math.PI;
      const a = armAngle(r) + arm + gauss(random) * 0.22;
      const spread = r * (1 + gauss(random) * 0.05);
      stars.push({ ...polar(spread, a), size: random(), core: false });
    } else {
      // 腕のあいだの、まばらな星
      const r = Math.sqrt(random()) * 0.98;
      stars.push({
        ...polar(r, random() * 2 * Math.PI),
        size: random() * 0.6,
        core: false,
      });
    }
  }
  return stars;
}

// 銀河の腕の、まんなかから r の所の角度（対数らせん。傾きは config の galaxy.pitch）
function armAngle(r) {
  const pitch = (GALAXY.pitch * Math.PI) / 180;
  const start = GALAXY.armStart;
  return Math.log(Math.max(r, start) / start) / Math.tan(pitch);
}

// この世界の宇宙の並び（乱数の種 seed から）を作る。戻り値は {
//   phases（月と惑星の最初の角度）,
//   galaxy: { center（ER）, stars, sun（銀河の中の太陽の位置。半径 1）, colonies（人が住む星。太陽に近い順） },
//   universe: { center（ER）, ours（宇宙の中の、この銀河の位置。半径 1）, galaxies（ほかの銀河。近い順） },
//   others（まわりのほかの宇宙 { x, y, radius }。宇宙の半径 1。渡る順）,
//   born（新しい宇宙が生まれる所 { x, y, radius }。宇宙の半径 1） }
export function makeCosmos(seed) {
  const random = makeRandom((seed ^ 0x51a7c0de) >>> 0);
  const phases = {
    moon: random() * 2 * Math.PI,
    planets: SPACE.planets.map(() => random() * 2 * Math.PI),
  };
  // 銀河: 太陽は、1本めの腕の上の sunAt の所にいる
  const stars = galaxyStars(random);
  const sun = polar(GALAXY.sunAt, armAngle(GALAXY.sunAt));
  const galaxyCenter = { x: -sun.x * GALAXY.radius, y: -sun.y * GALAXY.radius };
  const step = Math.max(1, Math.floor(stars.length / GALAXY.colonies));
  const colonies = stars
    .filter((star, i) => i % step === 0)
    .map((star) => ({ ...star, d: Math.hypot(star.x - sun.x, star.y - sun.y) }))
    .sort((a, b) => a.d - b.d);
  // 宇宙全体: 銀河の群れが網のように並ぶ。この銀河は ourAt の所にある
  const ours = polar(UNIVERSE.ourAt, random() * 2 * Math.PI);
  const groups = Array.from({ length: 14 }, () =>
    polar(Math.sqrt(random()) * 0.85, random() * 2 * Math.PI),
  );
  const galaxies = [];
  while (galaxies.length < UNIVERSE.galaxies) {
    const g = groups[Math.floor(random() * groups.length)];
    const x = g.x + gauss(random) * 0.12;
    const y = g.y + gauss(random) * 0.12;
    if (Math.hypot(x, y) > 0.94) continue;
    if (Math.hypot(x - ours.x, y - ours.y) < 0.07) continue;
    galaxies.push({
      x,
      y,
      size: 0.6 + random() * 0.8,
      angle: random() * 2 * Math.PI,
      tone: random(),
      d: Math.hypot(x - ours.x, y - ours.y),
    });
  }
  galaxies.sort((a, b) => a.d - b.d);
  const universeCenter = {
    x: galaxyCenter.x - ours.x * UNIVERSE.radius,
    y: galaxyCenter.y - ours.y * UNIVERSE.radius,
  };
  // まわりのほかの宇宙（画面の上下には表示の枠があるので、左右に3つずつ並べた6か所のうち5つ。
  // 残りの1つに、新しい宇宙が生まれる）
  const [near, far] = UNIVERSE.around;
  const spots = [-38, 0, 38, 142, 180, 218].map((deg) => {
    const a = ((deg + (random() - 0.5) * 6) * Math.PI) / 180;
    return {
      ...polar(near + random() * (far - near), a),
      radius: 0.4 + random() * 0.1,
    };
  });
  const [spot] = spots.splice(Math.floor(random() * spots.length), 1);
  const born = { ...spot, radius: 0.55 };
  // ほかの宇宙へは、この銀河に近い順に渡る
  const others = spots.sort(
    (a, b) =>
      Math.hypot(a.x - ours.x, a.y - ours.y) -
      Math.hypot(b.x - ours.x, b.y - ours.y),
  );
  return {
    phases,
    galaxy: { center: galaxyCenter, stars, sun, colonies },
    universe: { center: universeCenter, ours, galaxies },
    others,
    born,
  };
}

// 見せる広さの番号 level（0 太陽系、1 銀河、2 宇宙全体、3 新しい宇宙まで）の「全体」で
// 収める半径（ER）と、そのまんなか（0 太陽、1 銀河のまんなか、2・3 宇宙のまんなか）
export function wholeOf(level, cosmos) {
  if (level === 0) {
    const far = SPACE.planets[SPACE.planets.length - 1];
    return { center: { x: 0, y: 0 }, radius: orbitOf(far.au) * 1.12 };
  }
  if (level === 1)
    return { center: cosmos.galaxy.center, radius: GALAXY.radius * 1.12 };
  return {
    center: cosmos.universe.center,
    radius: UNIVERSE.radius * UNIVERSE.whole,
  };
}

// ----- 世界年で回るもの -----

// 世界年 worldYear の、地球・月・惑星の位置（ER）: { earth, moon, planets: [{ ...惑星, x, y, orbit }] }。
// 地球は世界の暦の1年で1周し、春分の日に太陽の右にいる。どれも北から見て左回り
export function orbitsAt(worldYear, phases) {
  const year = worldYear - SPACE.equinox / 365;
  const earth = polar(
    SPACE.earthOrbit,
    2 * Math.PI * (year - Math.floor(year)),
  );
  const months = (worldYear * 365) / SPACE.moon.days;
  const around = polar(
    SPACE.moon.orbit,
    phases.moon + 2 * Math.PI * (months - Math.floor(months)),
  );
  const moon = { x: earth.x + around.x, y: earth.y + around.y };
  const planets = SPACE.planets.map((planet, i) => {
    const turns = worldYear / planet.years;
    const orbit = orbitOf(planet.au);
    const at = polar(
      orbit,
      phases.planets[i] + 2 * Math.PI * (turns - Math.floor(turns)),
    );
    return { ...planet, ...at, orbit };
  });
  return { earth, moon, planets };
}

// ダイソン球のパネルが回った割合（0〜1。世界年から。dyson.days 日で1周）
export function dysonTurn(worldYear) {
  const turns = (worldYear * 365) / SPACE.dyson.days;
  return turns - Math.floor(turns);
}

// ----- 技術で広がる宇宙 -----

// 文明 civ（civ.js）で、技術 id を発明してからの世界年（まだなら null）
function yearsSince(civ, id) {
  const found = civ.inventions.find((i) => i.tech.id === id);
  return found ? civ.year - found.at : null;
}

// 発明してから years 年で、total 年かけて進むものの進み具合（0〜1。まだなら 0）
function share(years, total) {
  return years === null ? 0 : Math.min(1, Math.max(0, years / total));
}

// 文明 civ の宇宙の進み具合: {
//   level（見せる広さの番号）, fusion・antimatter（宇宙船が行く所が増えたか）,
//   terraform・dyson（0〜1）, colonies（銀河に人が住む星の広がり。0〜1）,
//   galaxies（宇宙の銀河への広がり。0〜1）, others（渡ったほかの宇宙の数）,
//   born（新しい宇宙が生まれてからの世界年。まだなら null） }
export function cosmosAt(civ) {
  const interstellar = yearsSince(civ, "interstellar");
  const multiverse = yearsSince(civ, "multiverse");
  const born = yearsSince(civ, "creator");
  let level = 0;
  if (interstellar !== null) level = 1;
  if (multiverse !== null) level = 2;
  if (born !== null) level = 3;
  let others = 0;
  if (multiverse !== null && multiverse >= UNIVERSE.othersFrom) {
    others = Math.min(
      UNIVERSE.others,
      1 + Math.floor((multiverse - UNIVERSE.othersFrom) / UNIVERSE.othersEvery),
    );
  }
  return {
    level,
    fusion: yearsSince(civ, "fusion") !== null,
    antimatter: yearsSince(civ, "antimatter") !== null,
    terraform: share(yearsSince(civ, "terraforming"), SPACE.terraformYears),
    dyson: share(yearsSince(civ, "dyson"), SPACE.dyson.years),
    colonies: share(interstellar, GALAXY.years),
    galaxies: share(multiverse, UNIVERSE.years),
    others,
    born,
  };
}
