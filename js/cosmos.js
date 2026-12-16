// 宇宙の計算（未来から。描かずに計算だけ）: 地球・月・惑星の位置（世界年から。周期は本物）と、
// 技術で広がる宇宙の進み具合（発明してからの世界年から）と、銀河・宇宙全体の並び（乱数の種から）。
// ほかの恒星系（星の色・大きさ・重さと惑星。乱数の種から）と、その惑星の位置（世界年から。周期は
// ケプラーの法則で決める）も計算する。
// 長さの単位は地球の半径（ER）。太陽を (0, 0) に置き、x は右、y は上（北から見下ろす）
import { CONFIG } from "./config.js";

const SPACE = CONFIG.world.space;
const GALAXY = SPACE.galaxy;
const UNIVERSE = SPACE.universe;
const SYSTEMS = SPACE.systems;
const NAMES = SPACE.names;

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

// 銀河の星 stars（銀河の半径 1）に、番号 i と、太陽に近すぎて置かないか hidden と、いちばん近い星
// （太陽も入れる）までの距離 gap を足す（gap は、近くの升だけを調べるので、升の大きさまで）
function arrangeStars(stars, sun) {
  const cell = SYSTEMS.clear;
  const grid = new Map();
  const keyOf = (gx, gy) => `${gx},${gy}`;
  stars.forEach((star, i) => {
    star.i = i;
    star.hidden = Math.hypot(star.x - sun.x, star.y - sun.y) < SYSTEMS.clear;
    if (star.hidden) return;
    const key = keyOf(Math.floor(star.x / cell), Math.floor(star.y / cell));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(star);
  });
  for (const star of stars) {
    if (star.hidden) continue;
    let gap = Math.min(cell, Math.hypot(star.x - sun.x, star.y - sun.y));
    const gx = Math.floor(star.x / cell);
    const gy = Math.floor(star.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of grid.get(keyOf(gx + dx, gy + dy)) ?? []) {
          if (other === star) continue;
          gap = Math.min(gap, Math.hypot(other.x - star.x, other.y - star.y));
        }
      }
    }
    star.gap = gap;
  }
}

// この世界の宇宙の並び（乱数の種 seed から）を作る。戻り値は {
//   seed, phases（月と惑星の最初の角度）,
//   galaxy: { center（ER）, stars（{ x, y, size, core, i, hidden, gap, colony, d }。半径 1）,
//     sun（銀河の中の太陽の位置。半径 1）, colonies（人が住む星。太陽に近い順） },
//   universe: { center（ER）, ours（宇宙の中の、この銀河の位置。半径 1）, galaxies（ほかの銀河。近い順） },
//   others（まわりのほかの宇宙 { x, y, radius }。宇宙の半径 1。渡る順）,
//   born（新しい宇宙が生まれる所 { x, y, radius }。宇宙の半径 1）, systems（作った恒星系。systemOf が使う） }
export function makeCosmos(seed) {
  const random = makeRandom((seed ^ 0x51a7c0de) >>> 0);
  const phases = {
    moon: random() * 2 * Math.PI,
    planets: SPACE.planets.map(() => random() * 2 * Math.PI),
  };
  // 銀河: 太陽は、1本めの腕の上の sunAt の所にいる（太陽に近すぎる星は置かない）
  const stars = galaxyStars(random);
  const sun = polar(GALAXY.sunAt, armAngle(GALAXY.sunAt));
  arrangeStars(stars, sun);
  const galaxyCenter = { x: -sun.x * GALAXY.radius, y: -sun.y * GALAXY.radius };
  const step = Math.max(1, Math.floor(stars.length / GALAXY.colonies));
  const colonies = stars
    .filter((star, i) => i % step === 0 && !star.hidden)
    .sort(
      (a, b) =>
        Math.hypot(a.x - sun.x, a.y - sun.y) -
        Math.hypot(b.x - sun.x, b.y - sun.y),
    );
  for (const star of colonies) {
    star.colony = true;
    star.d = Math.hypot(star.x - sun.x, star.y - sun.y);
  }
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
    seed,
    phases,
    galaxy: { center: galaxyCenter, stars, sun, colonies },
    universe: { center: universeCenter, ours, galaxies },
    others,
    born,
    systems: new Map(),
  };
}

// ----- ほかの恒星系 -----

// 銀河の i 番目の星の名前（S-0412 など）と、ほかの銀河の i 番目の名前（G-037 など）
export function starName(i) {
  return `${NAMES.star}${String(i).padStart(4, "0")}`;
}
export function galaxyName(i) {
  return `${NAMES.galaxy}${String(i + 1).padStart(3, "0")}`;
}

// 銀河の星 star の位置（ER）
export function starPlace(cosmos, star) {
  const { center } = cosmos.galaxy;
  return {
    x: center.x + star.x * GALAXY.radius,
    y: center.y + star.y * GALAXY.radius,
  };
}

// 範囲 [lo, hi] の乱数
function within(random, [lo, hi]) {
  return lo + random() * (hi - lo);
}

// 銀河の i 番目の星の恒星系（乱数の種とその星の番号で決める。一度作ったら覚えておく）: {
//   name, color, radius（ER）, mass（太陽 = 1）, outer（いちばん外の軌道の半径。ER）,
//   planets: [{ name, au, years（公転周期。地球の年）, phase, orbit（ER）, radius, color, gas, ring }] }。
// 公転周期はケプラーの法則で、軌道の半径の1.5乗に比例し、星の重さの平方根に反比例する。
// 軌道は、太陽系と同じに縮め、まわりの星の恒星系に重ならないよう収める
export function systemOf(cosmos, i) {
  const known = cosmos.systems.get(i);
  if (known) return known;
  const star = cosmos.galaxy.stars[i];
  const random = makeRandom((cosmos.seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  let type = SYSTEMS.core;
  if (!star.core) {
    type = SYSTEMS.bright;
    if (star.size <= 0.8) {
      let r = random();
      type = SYSTEMS.types.find((t) => (r -= t.share) < 0) ?? SYSTEMS.types[0];
    }
  }
  const room = SYSTEMS.room * (star.gap ?? SYSTEMS.clear) * GALAXY.radius;
  // 星どうしがとても近いときは、星も重ならない大きさにする
  const radius = Math.min(within(random, type.radius), room);
  const mass = within(random, type.mass);
  const count = Math.floor(random() * (SYSTEMS.planets + 1));
  const name = starName(i);
  const planets = [];
  let au = within(random, SYSTEMS.firstAu);
  for (let j = 0; j < count; j++) {
    const gas = random() < (au < SYSTEMS.gasFrom ? 0.15 : 0.7);
    const look = gas ? SYSTEMS.gas : SYSTEMS.rocky;
    planets.push({
      au,
      years: Math.pow(au, 1.5) / Math.sqrt(mass),
      phase: random() * 2 * Math.PI,
      radius: within(random, look.radius),
      color: look.colors[Math.floor(random() * look.colors.length)],
      gas,
      ring: gas && random() < SYSTEMS.gas.ring,
    });
    au *= within(random, SYSTEMS.ratio);
  }
  // 軌道（ER）。縮めて星に近づきすぎた惑星は除く
  const far = planets.length ? orbitOf(planets[planets.length - 1].au) : 0;
  const shrink = far > room ? room / far : 1;
  const kept = planets
    .map((p) => ({ ...p, orbit: orbitOf(p.au) * shrink }))
    .filter((p) => p.orbit > radius * 1.6 + p.radius * 2)
    .map((p, j) => ({ ...p, name: `${name} ${"bcdefg"[j]}` }));
  const system = {
    name,
    color: type.color,
    radius,
    mass,
    outer: kept.length ? kept[kept.length - 1].orbit : radius,
    planets: kept,
  };
  cosmos.systems.set(i, system);
  return system;
}

// 恒星系 system の、世界年 worldYear の惑星の位置（ER）。center は星の位置。北から見て左回り
export function planetsAt(system, worldYear, center) {
  return system.planets.map((p) => {
    const turns = worldYear / p.years;
    const a = p.phase + 2 * Math.PI * (turns - Math.floor(turns));
    return {
      ...p,
      x: center.x + p.orbit * Math.cos(a),
      y: center.y + p.orbit * Math.sin(a),
    };
  });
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
