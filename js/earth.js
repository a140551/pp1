// 地球の世界地図（近代から）: ほかの大陸（海岸・砂浜・遠くから見る地面と森と山）と南北の氷を、
// 初めて地球を見せるときに、1フレームに1つずつ作る（一度に作ると、画面が止まって見えるため）。
// 航路と船（近代から）・空路と飛行機（現代から）と、昼と夜（夜の暗さと都市の明かり）を描く。
// 太陽の位置は世界の暦の時刻と日付（clock.js の sunAt）から、船と飛行機の位置は現実の時刻から、
// 毎フレーム計算する（フレーム数は数えない）。位置は世界の座標（カメラで動かす前）。
// 遠くから見るときの市街地（urban.js の粗い升目）を、灰色の広がりとして少しずつ描く
import { CONFIG } from "./config.js";
import { areaRect, makeLandmass } from "./continent.js";
import { routePoint, SITES } from "./map.js";
import { geoOf, mapOf } from "./planet.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const EARTH = WORLD.earth;
const URBAN = WORLD.urban;
const NIGHT = EARTH.night;
const ROUTE = EARTH.routes;
const MODERN = 4; // 近代（航路と船）
const CONTEMPORARY = 5; // 現代（飛行機）
// 都市の明かりの輪（半径の割合, 濃さ）
const GLOW = [
  [1, 0.06],
  [0.72, 0.08],
  [0.48, 0.12],
  [0.3, 0.22],
  [0.16, 0.5],
];

// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// 地図の座標 u・v を、世界の座標に
function toWorld(u, v) {
  return { x: u * REGION.width, y: v * REGION.height };
}

// ----- 太陽 -----

// 太陽 sun（clock.js の sunAt）が真上にある所の経度と緯度（ラジアン）。
// はじまりの土地（経度 0）の 12:00 に、太陽が経度 0 の真上に来る
export function sunPoint(sun) {
  let lon = Math.PI - 2 * Math.PI * sun.day;
  lon =
    ((((lon + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) -
    Math.PI;
  return { lon, lat: sun.declination };
}

// 経度 lon・緯度 lat の所の、太陽の高さ（太陽の向きとの内積。−1〜1。0 より小さいと夜）
export function daylight(lon, lat, sunAt) {
  return (
    Math.sin(lat) * Math.sin(sunAt.lat) +
    Math.cos(lat) * Math.cos(sunAt.lat) * Math.cos(lon - sunAt.lon)
  );
}

// 夜の深さ（0 昼〜1 夜）。太陽の高さ light から決める（夕方はなめらかに暗くなる）
export function darkness(light) {
  return smooth(-light / 0.15);
}

// 経度 lon の所で、太陽の高さが −k になる緯度（それより極の側が夜。太陽が北にあるときは南の側）。
// sunLat は太陽が真上にある緯度（0 以上）、dLon は太陽からの経度の差
function nightEdge(sunLat, dLon, k) {
  const a = Math.sin(sunLat);
  const b = Math.cos(sunLat) * Math.cos(dLon);
  const m = Math.hypot(a, b);
  if (m < 1e-9) return k < 0 ? Math.PI / 2 : -Math.PI / 2; // 境目の上（太陽が地平線にある）
  const t = -k / m;
  if (t <= -1) return -Math.PI / 2; // この経度は夜にならない
  if (t >= 1) return Math.PI / 2; // この経度はすべて夜
  return Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, Math.asin(t) - Math.atan2(b, a)),
  );
}

// ----- 夜の暗さの絵 -----

const SHADE_SIZE = [512, 256]; // 夜の暗さの絵の大きさ

// 夜の暗さの絵（左右が太陽からの経度の差 −180°〜180°、上下が緯度 90°〜−90°）の入れ物を作る。
// 左右の端はつながる。中身は drawNight で描く
function nightTexture() {
  const [width, height] = SHADE_SIZE;
  const texture = PIXI.RenderTexture.create({ width, height });
  texture.source.style.addressMode = "repeat";
  texture.source.style.update();
  return texture;
}

// 夜の暗さの絵 texture に、太陽が真上に来る緯度 declination（ラジアン）のときの夜を描く。
// 太陽の高さが夕方の幅（config の night.twilight）のそれぞれより低い所を重ねて塗り、ぼかして、
// 夜の深い所ほど濃くする。絵は取りかえずに描き直す（貼ってある地図と丸い地球が、そのまま使える）
function drawNight(renderer, texture, declination) {
  const [width, height] = SHADE_SIZE;
  const pad = 24;
  const g = new PIXI.Graphics();
  const [from, to] = NIGHT.twilight;
  const layers = NIGHT.layers;
  const each = 1 - Math.pow(0.02, 1 / layers);
  const north = declination >= 0; // 太陽が北にあれば、夜は南の側
  const n = 72;
  for (let l = 0; l < layers; l++) {
    const k = from + ((to - from) * l) / (layers - 1);
    const points = [];
    for (let i = 0; i <= n; i++) {
      const x = -pad + ((width + pad * 2) * i) / n;
      const dLon = (x / width - 0.5) * 2 * Math.PI;
      const edge = nightEdge(Math.abs(declination), dLon, k);
      const lat = north ? edge : -edge;
      points.push(x, (0.5 - lat / Math.PI) * height);
    }
    const end = north ? height + pad : -pad;
    points.push(width + pad, end, -pad, end);
    g.poly(points).fill({ color: NIGHT.color, alpha: each });
  }
  g.filters = [new PIXI.BlurFilter({ strength: 3, quality: 3 })];
  const root = new PIXI.Container();
  root.addChild(g);
  renderer.render({ container: root, target: texture, clear: true });
  root.destroy({ children: true });
}

// ----- 地球の世界地図 -----

// 地球の世界地図の部品を作る。renderer は絵にするときに使う。terrain は planet.js の makeTerrain。
// groups は、ほかの大陸の部品を入れる所（world.js が並べる。はじまりの大陸の同じ部品と同じ入れ物）:
// { sea, mask, ground, dry, rocks, broadleaf, conifers, sand, peaks }。
// 戻り値は { ice, routes, ships, night, lights, planes（world.js が世界に置く）,
//   build()（作りかけなら、次の1つを作る。作り終えたら true）, landmasses（作ったほかの大陸）,
//   nightOf(sun)（夜の暗さの絵と、太陽の経度のずれ { texture, shift }。丸い地球にも使う）,
//   update({ rect, scale, nowMs, sun, towns, era, detail, list }) }
// urban は市街地（urban.js の makeUrban）、groups は部品を入れる入れ物（city は市街地）
export function createEarth(renderer, terrain, urban, groups) {
  const ice = new PIXI.Graphics(); // 南北の氷
  const routes = new PIXI.Graphics(); // 航路の線（倍率が変わったときに描き直す）
  const ships = new PIXI.Graphics(); // 船（毎フレーム描き直す）
  // 夜の暗さ: 夜の暗さの絵を、太陽の経度に合わせて地球の幅ずつ2枚並べる（左右の端でつながる）
  const night = new PIXI.Container();
  const nightSprites = [new PIXI.Sprite(), new PIXI.Sprite()];
  night.addChild(...nightSprites);
  night.alpha = NIGHT.alpha[0];
  let shade = null; // 夜の暗さの絵（はじめて夜を描くときに作り、あとは描き直して使い続ける）
  let shadeAt = null; // 夜の暗さの絵を描いたときの、太陽が真上に来る緯度
  const lights = new PIXI.Graphics(); // 都市の明かり（毎フレーム）
  lights.blendMode = "add";
  const planes = new PIXI.Graphics(); // 飛行機と飛行機雲（毎フレーム）
  const landmasses = [];
  // 作る順: 氷、ほかの大陸（1つずつ）
  const tasks = [
    drawIce,
    ...terrain.continents.map((c) => () => addLandmass(c)),
  ];
  let routeKey = null;
  // 遠くから見るときの市街地: 描いている時代と都市の数・次に調べる升目の列
  const cities = new PIXI.Container();
  groups.city.addChild(cities);
  let cityKey = null;
  let cityRow = Infinity;

  // 南北の氷: 縁は経度ごとに少しでこぼこにし、縁の外側に薄い氷の帯を重ねる
  function drawIce() {
    const { u: us } = EARTH.extent;
    const n = 240;
    for (const [band, alpha] of [
      [1.5, 0.45],
      [0, 1],
    ]) {
      const north = [];
      const south = [];
      for (let i = 0; i <= n; i++) {
        const u = us[0] + ((us[1] - us[0]) * i) / n;
        const [top, bottom] = terrain.iceEdges(u);
        const lat = (deg) => (deg * Math.PI) / 180;
        const a = toWorld(u, mapOf(0, lat(top - band)).v);
        const b = toWorld(u, mapOf(0, lat(bottom + band)).v);
        north.push(a.x, a.y);
        south.push(b.x, b.y);
      }
      const rect = areaRect(EARTH.extent);
      north.push(rect.x + rect.width, rect.y, rect.x, rect.y);
      const bottom = rect.y + rect.height;
      south.push(rect.x + rect.width, bottom, rect.x, bottom);
      ice.poly(north).fill({ color: EARTH.iceColor, alpha });
      ice.poly(south).fill({ color: EARTH.iceColor, alpha });
    }
  }

  // ほかの大陸 c（planet.js の continents の1つ）を作って、入れ物に入れる
  function addLandmass(c) {
    const land = makeLandmass(renderer, terrain, c.box, EARTH);
    for (const loop of land.coast) groups.mask.poly(loop).fill(0xffffff);
    groups.sea.addChild(land.sea);
    groups.ground.addChild(land.ground);
    groups.dry.addChild(land.dry);
    groups.rocks.addChild(land.rocks);
    groups.broadleaf.addChild(land.forest);
    groups.conifers.addChild(land.conifers);
    groups.sand.addChild(land.sand);
    groups.peaks.addChild(land.peaks);
    landmasses.push(land);
  }

  function build() {
    const task = tasks.shift();
    if (task) task();
    return tasks.length === 0;
  }

  // ----- 遠くから見るときの市街地 -----

  // 時代 age の市街地を、世界地図に升目の灰色の広がりとして描く（都心ほど濃い色）。
  // 一度に描くと画面が止まるので、1フレームに時間の目安の分だけ升目の列を調べて足す。
  // 描き終えたフレームで true を返す（丸い地球の表面を描き直すため）
  function paintCities(age) {
    const key = `${age} ${urban.version}`;
    const { i0, i1, j0, j1 } = urban.farGrid;
    if (key !== cityKey) {
      cityKey = key;
      for (const child of cities.removeChildren()) child.destroy();
      cityRow = age >= MODERN ? j0 : Infinity;
    }
    if (cityRow > j1) return false;
    const n = age - MODERN;
    const g = new PIXI.Graphics();
    let drawn = false;
    const start = performance.now();
    while (cityRow <= j1 && performance.now() - start < URBAN.farBudgetMs) {
      for (let i = i0; i <= i1; i++) {
        const k = urban.farCell(i, cityRow, age);
        if (k <= 0) continue;
        const core = k > URBAN.core[n] ? 1 : 0;
        const color = (core ? URBAN.farCore : URBAN.farTown)[n];
        g.poly(urban.farCorners(i, cityRow).flat()).fill({ color, alpha: URBAN.farAlpha[core] });
        drawn = true;
      }
      cityRow++;
    }
    if (drawn) cities.addChild(g);
    else g.destroy();
    return cityRow > j1;
  }

  // ----- 昼と夜 -----

  // 太陽 sun のときの、夜の暗さの絵と、太陽の経度のずれ（絵の左右の割合）: { texture, shift }。
  // 絵は1枚だけで、太陽が真上に来る緯度が 0.2° 変わったときだけ描き直す
  function nightOf(sun) {
    const sunAt = sunPoint(sun);
    if (!shade) {
      shade = nightTexture();
      for (const sprite of nightSprites) sprite.texture = shade;
    }
    if (shadeAt === null || Math.abs(shadeAt - sunAt.lat) > 0.0035) {
      drawNight(renderer, shade, sunAt.lat);
      shadeAt = sunAt.lat;
    }
    return { texture: shade, shift: sunAt.lon / (2 * Math.PI) };
  }

  // 夜の暗さを、地図の上の太陽の経度に合わせて置く
  function placeNight(sun) {
    const { texture, shift } = nightOf(sun);
    const rect = areaRect(EARTH.extent);
    const x0 = rect.x + shift * rect.width;
    nightSprites.forEach((sprite, i) => {
      sprite.texture = texture;
      sprite.position.set(x0 - i * rect.width, rect.y);
      sprite.width = rect.width;
      sprite.height = rect.height;
    });
    night.visible = true;
  }

  // 都市の明かり: 夜の側の町 towns（map.js の townsAt）を、建物の数に合わせた大きさで光らせる。
  // 遠くから見ても見えるよう、画面で小さくなりすぎないようにする。近づくと薄くして、
  // 木を1本ずつ描くほど近づいたら消す（窓の明かりが見える）
  function drawLights(sunAt, towns, scale, detail) {
    lights.clear();
    const fade = 1 - detail;
    if (fade < 0.02) return;
    for (const part of towns) {
      const { site, places } = part;
      const { lon, lat } = geoOf(site.u, site.v);
      const dark = darkness(daylight(lon, lat, sunAt));
      if (dark < 0.02 || places.length === 0) continue;
      const { x, y } = toWorld(site.u, site.v);
      const size = Math.sqrt(places.length / 20);
      const r = Math.max(site.rx * REGION.width * 1.3 * size, 7 / scale);
      const alpha = dark * fade;
      // 輪を重ねて、まんなかほど明るく、縁はぼんやりさせる（色を足して重ねる）
      for (const [k, a] of GLOW) {
        const color = k < 0.2 ? 0xfff3d6 : NIGHT.light;
        lights.circle(x, y, r * k).fill({ color, alpha: a * alpha });
      }
    }
  }

  // ----- 航路と船 -----

  // 航路の線（画面でいつも同じ太さに見えるよう、倍率が1割変わったら描き直す）
  function drawRoutes(list, scale) {
    const key = `${list.length} ${Math.round(Math.log(scale) / 0.1)}`;
    if (key === routeKey) return;
    routeKey = key;
    routes.clear();
    for (const route of list) {
      const points = route.points.flatMap(([u, v]) => {
        const p = toWorld(u, v);
        return [p.x, p.y];
      });
      routes.poly(points, false).stroke({
        width: 1.6 / scale,
        color: ROUTE.line,
        alpha: 0.35,
        cap: "round",
        join: "round",
      });
    }
  }

  // 船を1つ描く（位置 x・y、進む向き angle、大きさ s）。うしろに白い波を引く
  function drawShip(x, y, angle, s) {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const at = (px, py) => [x + px * c - py * sn, y + px * sn + py * c];
    const shape = (list) => list.flatMap(([px, py]) => at(px * s, py * s));
    ships
      .poly(
        shape([
          [-2.6, -0.5],
          [-1, 0],
          [-2.6, 0.5],
        ]),
      )
      .fill({ color: 0xffffff, alpha: 0.35 });
    ships
      .poly(
        shape([
          [-1, -0.38],
          [0.8, -0.38],
          [1.25, 0],
          [0.8, 0.38],
          [-1, 0.38],
        ]),
      )
      .fill(ROUTE.hull);
    ships
      .poly(
        shape([
          [-0.7, -0.24],
          [0.3, -0.24],
          [0.3, 0.24],
          [-0.7, 0.24],
        ]),
      )
      .fill(ROUTE.deck);
    const [fx, fy] = at(-0.25 * s, 0);
    ships.circle(fx, fy, 0.14 * s).fill(0x2a2d33);
  }

  // 船: 航路ごとに数隻が、行きと帰りをくり返す。位置は現実の時刻 nowMs から決める
  function drawShips(list, nowMs, scale, era, rect) {
    ships.clear();
    const count = ROUTE.ships[era >= CONTEMPORARY ? 1 : 0];
    const s = Math.max(REGION.unit * 0.9, 6 / scale);
    for (const route of list) {
      const period = ((2 * route.length) / ROUTE.shipSpeed) * 1000;
      for (let i = 0; i < count; i++) {
        const phase = (nowMs / period + i / count) % 1;
        const back = phase >= 0.5;
        const t = back ? 2 - 2 * phase : 2 * phase;
        const p = routePoint(route, t);
        const { x, y } = toWorld(p.u, p.v);
        if (!near(rect, x, y, s * 4)) continue;
        drawShip(x, y, p.angle + (back ? Math.PI : 0), s);
      }
    }
  }

  // ----- 空路と飛行機 -----

  // 空路: はじまりの土地の最初の都市と、ほかの大陸ごとの、人が住んでいる最初の都市を結ぶ
  // （はじまりの土地から各大陸へと、大陸どうしを順に）
  function airways(towns) {
    const hubs = [];
    const seen = new Set();
    for (const part of towns) {
      const { continent } = part.site;
      if (continent === undefined || seen.has(continent)) continue;
      seen.add(continent);
      hubs.push(part.site);
    }
    const home = SITES[0];
    const pairs = hubs.map((hub) => [home, hub]);
    for (let i = 1; i < hubs.length; i++) pairs.push([hubs[i - 1], hubs[i]]);
    return pairs;
  }

  // 空路 [a, b] の上の位置 t（0〜1）の点。北へふくらんだ弧にする
  function arcPoint(a, b, t) {
    const pa = toWorld(a.u, a.v);
    const pb = toWorld(b.u, b.v);
    const length = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    const cx = (pa.x + pb.x) / 2;
    const cy = (pa.y + pb.y) / 2 - length * 0.22;
    const q = 1 - t;
    return {
      x: q * q * pa.x + 2 * q * t * cx + t * t * pb.x,
      y: q * q * pa.y + 2 * q * t * cy + t * t * pb.y,
      length,
    };
  }

  // 飛行機: 空路ごとに数機が、行きと帰りをくり返す。うしろに飛行機雲を引く
  function drawPlanes(towns, nowMs, scale, rect) {
    planes.clear();
    const s = Math.max(REGION.unit * 1.1, 8 / scale);
    for (const [a, b] of airways(towns)) {
      const { length } = arcPoint(a, b, 0);
      const period = ((2 * length) / ROUTE.planeSpeed) * 1000;
      for (let i = 0; i < ROUTE.planes; i++) {
        const phase = (nowMs / period + i / ROUTE.planes) % 1;
        const back = phase >= 0.5;
        const t = back ? 2 - 2 * phase : 2 * phase;
        const p = arcPoint(a, b, t);
        if (!near(rect, p.x, p.y, s * 30)) continue;
        // 飛行機雲（うしろへ、だんだん薄く）
        const tail = [];
        for (let k = 0; k <= 8; k++) {
          const tk = t + (back ? 1 : -1) * k * 0.006;
          if (tk < 0 || tk > 1) break;
          const q = arcPoint(a, b, tk);
          tail.push(q.x, q.y);
        }
        if (tail.length >= 4) {
          planes.poly(tail, false).stroke({
            width: s * 0.25,
            color: 0xffffff,
            alpha: 0.35,
            cap: "round",
          });
        }
        const ahead = arcPoint(
          a,
          b,
          Math.min(1, Math.max(0, t + (back ? -0.002 : 0.002))),
        );
        const angle = Math.atan2(ahead.y - p.y, ahead.x - p.x);
        const c = Math.cos(angle);
        const sn = Math.sin(angle);
        const shape = (list) =>
          list.flatMap(([px, py]) => [
            p.x + (px * c - py * sn) * s,
            p.y + (px * sn + py * c) * s,
          ]);
        planes
          .poly(
            shape([
              [1, 0],
              [0.2, -0.12],
              [-0.1, -0.85],
              [-0.3, -0.85],
              [-0.2, -0.12],
              [-0.8, -0.1],
              [-1, -0.4],
              [-1.05, 0],
              [-1, 0.4],
              [-0.8, 0.1],
              [-0.2, 0.12],
              [-0.3, 0.85],
              [-0.1, 0.85],
              [0.2, 0.12],
            ]),
          )
          .fill(ROUTE.plane);
      }
    }
  }

  // 点 (x, y) が、長方形 rect のまわり margin の中にあるか
  function near(rect, x, y, margin) {
    return (
      x > rect.x - margin &&
      x < rect.x + rect.width + margin &&
      y > rect.y - margin &&
      y < rect.y + rect.height + margin
    );
  }

  // 毎フレーム: 昼と夜・都市の明かり・航路と船・飛行機を描く。
  // rect は画面に見えている範囲（世界の座標）、scale はカメラの倍率、nowMs は現実の時刻、
  // sun は太陽（clock.js の sunAt。夜を描かないときは null）、towns は町（map.js の townsAt）、
  // era は時代の番号、detail は近づき具合（0〜1）、list は航路（map.js の routesAt）
  function update({ rect, scale, nowMs, sun, towns, era, detail, list }) {
    if (sun) {
      placeNight(sun);
      drawLights(sunPoint(sun), towns, scale, detail);
    } else {
      night.visible = false;
      lights.clear();
    }
    const shown = era >= MODERN ? list : [];
    drawRoutes(shown, scale);
    drawShips(shown, nowMs, scale, era, rect);
    if (era >= CONTEMPORARY) drawPlanes(towns, nowMs, scale, rect);
    else planes.clear();
  }

  return {
    ice,
    routes,
    ships,
    night,
    lights,
    planes,
    build,
    paintCities,
    landmasses,
    nightOf,
    update,
  };
}
