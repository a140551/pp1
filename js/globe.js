// 丸い地球（近代から。「全体」で見せる）: 世界地図を絵にして球に貼り、画面のまんなかに描く。
// カメラが見ている所（画面のまんなかの世界の位置）が球のまんなかに来るので、ドラッグすると
// 地球が回る。球は真正面から見た形（正射図法）で、まわりの星・大気の光・縁の暗さで丸く見せる。
// 太陽の位置（clock.js の sunAt）から夜の側を暗くし、夜の側の都市に明かりをともす。
// 雲は現実の時刻に合わせてゆっくり流す（フレーム数は数えない）
import { CONFIG } from "./config.js";
import { darkness, daylight, sunPoint } from "./earth.js";
import { geoOf, mapOf } from "./planet.js";

const EARTH = CONFIG.world.earth;
const GLOBE = EARTH.globe;
const NIGHT = EARTH.night;

// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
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

// 輪の絵（半径 1 の円の中。まんなかから外へ、明るさが変わる）: 半径 r（0〜1.25）の所の色と濃さを
// shade(r) → { color, alpha } で決め、細い輪を重ねて描き、絵にする
export function ringTexture(renderer, shade, outer = 1) {
  const size = 256;
  const half = size / 2;
  const g = new PIXI.Graphics();
  const steps = 64;
  for (let i = 0; i < steps; i++) {
    const r0 = (outer * i) / steps;
    const r1 = (outer * (i + 1)) / steps;
    const { color, alpha } = shade((r0 + r1) / 2);
    if (alpha <= 0) continue;
    g.circle(half, half, (r1 * half) / outer).fill({ color, alpha });
    if (r0 > 0) g.circle(half, half, (r0 * half) / outer).cut();
  }
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(0, 0, size, size),
  });
  g.destroy();
  return texture;
}

// 雲の絵（地球全体。左右の端はつながる）: 赤道と中緯度に多く、亜熱帯に少ない雲のかたまり
function cloudTexture(renderer) {
  const [width, height] = [1024, 512];
  const random = makeRandom(0x5eed1e5);
  const g = new PIXI.Graphics();
  // 緯度ごとの雲の多さ（0〜1）
  const weight = (lat) => {
    const a = Math.abs(lat);
    return (
      0.25 +
      0.75 *
        Math.max(Math.exp(-((a / 10) ** 2)), Math.exp(-(((a - 52) / 14) ** 2)))
    );
  };
  for (let n = 0; n < 260; n++) {
    let y;
    do {
      y = random() * height;
    } while (random() > weight(90 - (y / height) * 180));
    const x = random() * width;
    const count = 4 + Math.floor(random() * 6);
    const spread = 14 + random() * 26;
    for (let k = 0; k < count; k++) {
      const cx = x + (random() - 0.5) * spread * 2;
      const cy = y + (random() - 0.5) * spread * 0.5;
      const r = 2 + random() * 6;
      const alpha = 0.3 + 0.45 * random();
      for (const dx of [-width, 0, width]) {
        g.ellipse(cx + dx, cy, r * 2.2, r).fill({ color: 0xffffff, alpha });
      }
    }
  }
  g.filters = [new PIXI.BlurFilter({ strength: 1.5, quality: 3 })];
  const texture = renderer.generateTexture({
    target: g,
    frame: new PIXI.Rectangle(0, 0, width, height),
  });
  g.destroy();
  texture.source.style.addressMode = "repeat";
  texture.source.style.update();
  return texture;
}

// 球を分けた三角形: 点 points（[x, y]。半径 1 の円の中）と、三角形ごとの3つの点の番号 triangles。
// 輪は縁に近いほど細かくする（縁は、球の面が斜めに見えて縮むため）
function sphereMesh() {
  const { rings, segments } = GLOBE;
  const points = [[0, 0]];
  for (let i = 1; i <= rings; i++) {
    const r = Math.sin(((i / rings) * Math.PI) / 2);
    for (let j = 0; j < segments; j++) {
      const a = (2 * Math.PI * j) / segments;
      points.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  }
  const at = (i, j) => 1 + (i - 1) * segments + (j % segments);
  const triangles = [];
  for (let j = 0; j < segments; j++)
    triangles.push([0, at(1, j), at(1, j + 1)]);
  for (let i = 1; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      triangles.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)]);
      triangles.push([at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  }
  return { points, triangles };
}

// 丸い地球を作る。戻り値は {
//   view（舞台に置く入れ物。画面の座標）,
//   bake(source)（世界地図の部品 source を絵にして、球の表面にする。source は壊す）,
//   update({ alpha, scale, center, sun, shade, towns, nowMs, at, space }), toMap(x, y),
//   toScreen(u, v), facing(lon, lat) }
export function createGlobe(app) {
  const { renderer } = app;
  const view = new PIXI.Container();
  view.eventMode = "none";
  const stars = new PIXI.Graphics();
  const halo = new PIXI.Sprite(
    ringTexture(
      renderer,
      (r) => ({
        color: GLOBE.atmosphere,
        alpha: r < 0.97 ? 0 : 0.55 * (1 - smooth((r - 1) / 0.2)),
      }),
      1.25,
    ),
  );
  halo.anchor.set(0.5);
  // 球の上に重ねるもの（半径 1 の円の座標。上が北。入れ物ごと画面の大きさにする）
  const body = new PIXI.Container();
  const mesh = sphereMesh();
  const count = mesh.triangles.length * 3;
  const positions = new Float32Array(count * 2);
  mesh.triangles.forEach((tri, t) => {
    tri.forEach((p, k) => {
      positions[(t * 3 + k) * 2] = mesh.points[p][0];
      positions[(t * 3 + k) * 2 + 1] = mesh.points[p][1];
    });
  });
  const indices = new Uint32Array(count).map((_, i) => i);
  const geometry = (uvs) =>
    new PIXI.MeshGeometry({ positions: positions.slice(), uvs, indices });
  const surfaceUvs = new Float32Array(count * 2);
  const cloudUvs = new Float32Array(count * 2);
  const nightUvs = new Float32Array(count * 2);
  const surface = new PIXI.Mesh({
    geometry: geometry(surfaceUvs),
    texture: PIXI.Texture.WHITE,
  });
  surface.tint = 0x1f4a78; // 表面の絵ができるまでは海の色
  const clouds = new PIXI.Mesh({
    geometry: geometry(cloudUvs),
    texture: cloudTexture(renderer),
  });
  clouds.alpha = GLOBE.clouds;
  // 夜の側（earth.js の夜の暗さの絵を、太陽の経度に合わせてずらして貼る）
  const night = new PIXI.Mesh({
    geometry: geometry(nightUvs),
    texture: PIXI.Texture.EMPTY,
  });
  night.alpha = NIGHT.alpha[1];
  const lights = new PIXI.Graphics();
  lights.blendMode = "add";
  const shade = new PIXI.Sprite(
    ringTexture(renderer, (r) => ({
      color: 0x000000,
      alpha: 0.5 * Math.pow(smooth((r - 0.45) / 0.55), 1.6),
    })),
  );
  const rim = new PIXI.Sprite(
    ringTexture(renderer, (r) => ({
      color: GLOBE.atmosphere,
      alpha: 0.55 * Math.pow(smooth((r - 0.86) / 0.14), 2),
    })),
  );
  rim.blendMode = "add";
  for (const sprite of [shade, rim]) {
    sprite.anchor.set(0.5);
    sprite.width = 2;
    sprite.height = 2;
  }
  body.addChild(surface, clouds, night, shade, rim);
  view.addChild(stars, halo, body, lights);

  let lonC = 0; // 球のまんなかの経度と緯度
  let latC = 0;
  let radius = 1; // 球の半径（画面の点）
  let middle = { x: 0, y: 0 }; // 球のまんなか（画面の位置。宇宙では、まんなかからずれる）
  let centerKey = null; // 表面の位置を計算した、まんなかの経度・緯度
  let starKey = null; // 星を並べた画面の大きさ

  // ----- 球の上の位置 -----

  // 経度 lon・緯度 lat を、球の座標 { x, y（上が北）, z（手前が正。裏は負） } に
  function project(lon, lat) {
    const d = lon - lonC;
    const px = Math.cos(lat) * Math.sin(d);
    const py = Math.sin(lat);
    const pz = Math.cos(lat) * Math.cos(d);
    return {
      x: px,
      y: py * Math.cos(latC) - pz * Math.sin(latC),
      z: py * Math.sin(latC) + pz * Math.cos(latC),
    };
  }

  // 球の座標 (x, y) を、経度・緯度 { lon, lat } に（球の外なら null）
  function unproject(x, y) {
    const r2 = x * x + y * y;
    if (r2 > 1) return null;
    const z = Math.sqrt(1 - r2);
    const py = y * Math.cos(latC) + z * Math.sin(latC);
    const pz = -y * Math.sin(latC) + z * Math.cos(latC);
    return {
      lon: lonC + Math.atan2(x, pz),
      lat: Math.asin(Math.max(-1, Math.min(1, py))),
    };
  }

  // 表面の絵の位置（三角形ごと。経度が −180°/180° をまたぐ三角形は、つながるように 1 を足す）
  function placeSurface() {
    const key = `${lonC.toFixed(5)} ${latC.toFixed(5)}`;
    if (key === centerKey) return;
    centerKey = key;
    const us = new Float32Array(mesh.points.length);
    const vs = new Float32Array(mesh.points.length);
    mesh.points.forEach(([x, y], i) => {
      const geo = unproject(x * 0.99999, y * 0.99999);
      us[i] = geo.lon / (2 * Math.PI) + 0.5;
      us[i] -= Math.floor(us[i]);
      vs[i] = 0.5 - geo.lat / Math.PI;
    });
    mesh.triangles.forEach((tri, t) => {
      const u = tri.map((p) => us[p]);
      const wrap = Math.max(...u) - Math.min(...u) > 0.5;
      tri.forEach((p, k) => {
        const i = (t * 3 + k) * 2;
        surfaceUvs[i] = wrap && u[k] < 0.5 ? u[k] + 1 : u[k];
        surfaceUvs[i + 1] = vs[p];
      });
    });
    surface.geometry.getBuffer("aUV").update();
  }

  // 表面の位置を、左右に shift（絵の幅の割合）だけずらして、mesh の位置 uvs にする
  function shifted(target, uvs, shift) {
    for (let i = 0; i < surfaceUvs.length; i += 2) {
      uvs[i] = surfaceUvs[i] - shift;
      uvs[i + 1] = surfaceUvs[i + 1];
    }
    target.geometry.getBuffer("aUV").update();
  }

  // ----- 都市の明かりと星 -----

  // 都市の明かり: 夜の側の、手前に見える町 towns（map.js の townsAt）を光らせる（画面の座標で描く）。
  // 球が「全体」で見せるときより小さいときは（宇宙で）、明かりも小さくする
  function drawLights(sunAt, towns) {
    lights.clear();
    const { x: cx, y: cy } = middle;
    const side = Math.min(app.screen.width, app.screen.height);
    const small = Math.min(1, radius / ((GLOBE.size / 2) * side));
    for (const part of towns) {
      const { site, places } = part;
      if (places.length === 0) continue;
      const { lon, lat } = geoOf(site.u, site.v);
      const p = project(lon, lat);
      if (p.z < 0.05) continue;
      const dark = darkness(daylight(lon, lat, sunAt)) * smooth(p.z / 0.25);
      if (dark < 0.02) continue;
      const r = (1.5 + 2.5 * Math.sqrt(places.length / 20)) * small;
      const [x, y] = [cx + p.x * radius, cy - p.y * radius];
      lights
        .circle(x, y, r * 2.4)
        .fill({ color: NIGHT.light, alpha: 0.22 * dark });
      lights.circle(x, y, r).fill({ color: NIGHT.light, alpha: 0.6 * dark });
      lights
        .circle(x, y, r * 0.45)
        .fill({ color: 0xfff3d6, alpha: 0.9 * dark });
    }
  }

  // まわりの星（画面の大きさが変わったときに並べ直す。同じ並びになるよう、決まった種の乱数で）
  function placeStars() {
    const { width, height } = app.screen;
    const key = `${width} ${height}`;
    if (key === starKey) return;
    starKey = key;
    stars.clear();
    const random = makeRandom(0x57a125);
    for (let i = 0; i < GLOBE.stars; i++) {
      const r = 0.5 + random() * 1.1;
      stars
        .circle(random() * width, random() * height, r)
        .fill({ color: 0xffffff, alpha: 0.25 + 0.6 * random() });
    }
  }

  // ----- 毎フレーム -----

  // alpha は見せる濃さ（0 なら描かない）、scale はカメラの倍率、center は画面のまんなかに来る
  // 地図の座標 { u, v }、sun は太陽（clock.js の sunAt。夜を描かないときは null）、
  // shade は夜の暗さの絵（earth.js の nightOf。sun があるとき）、towns は町（map.js の townsAt）、
  // nowMs は現実の時刻。at は球のまんなかを置く画面の位置（なければ画面のまんなか）、
  // space が true なら、まわりの星を描かない（宇宙の背景は space.js が描く）
  function update({
    alpha,
    scale,
    center,
    sun,
    shade,
    towns,
    nowMs,
    at,
    space,
  }) {
    // 夜の暗さの絵は1枚で、描き直して使い続ける（貼るのは、はじめの1回だけ）
    if (shade) night.texture = shade.texture;
    view.visible = alpha > 0.001;
    if (!view.visible) return;
    view.alpha = alpha;
    const { width } = areaWidth();
    radius = (scale * width) / (2 * Math.PI);
    const geo = geoOf(center.u, center.v);
    lonC = geo.lon;
    latC = geo.lat;
    middle = at ?? { x: app.screen.width / 2, y: app.screen.height / 2 };
    const { x: cx, y: cy } = middle;
    body.position.set(cx, cy);
    body.scale.set(radius, -radius);
    halo.position.set(cx, cy);
    halo.width = halo.height = radius * 2.5;
    stars.visible = !space;
    if (!space) placeStars();
    placeSurface();
    // 雲は、現実の時刻に合わせて東へ流す
    shifted(clouds, cloudUvs, (nowMs / GLOBE.cloudLapMs) % 1);
    night.visible = Boolean(sun);
    if (sun) {
      shifted(night, nightUvs, shade.shift);
      drawLights(sunPoint(sun), towns);
    } else {
      lights.clear();
    }
  }

  // 地球全体の幅（世界の座標）
  function areaWidth() {
    const { u } = EARTH.extent;
    return { width: (u[1] - u[0]) * CONFIG.world.region.width };
  }

  // 世界地図の部品 source（Container）を絵にして、球の表面にする（source は壊す）
  function bake(source) {
    const [width, height] = GLOBE.texture;
    const { u, v } = EARTH.extent;
    const { region } = CONFIG.world;
    const frame = new PIXI.Rectangle(
      u[0] * region.width,
      v[0] * region.height,
      (u[1] - u[0]) * region.width,
      (v[1] - v[0]) * region.height,
    );
    const texture = renderer.generateTexture({
      target: source,
      frame,
      resolution: Math.min(width / frame.width, height / frame.height),
    });
    source.destroy({ children: true });
    texture.source.style.addressMode = "repeat";
    texture.source.style.update();
    const old = surface.texture;
    surface.texture = texture;
    surface.tint = 0xffffff;
    if (old !== PIXI.Texture.WHITE) old.destroy(true);
  }

  // 画面の位置 (x, y) の、地図の座標 { u, v }（球の外なら null）
  function toMap(x, y) {
    const { x: cx, y: cy } = middle;
    const geo = unproject((x - cx) / radius, -(y - cy) / radius);
    if (!geo) return null;
    let lon = geo.lon;
    lon =
      ((((lon + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) -
      Math.PI;
    return mapOf(lon, geo.lat);
  }

  // 地図の座標 u・v の、画面の位置 { x, y }（裏側の所は、縁に寄せる）
  function toScreen(u, v) {
    const { lon, lat } = geoOf(u, v);
    let p = project(lon, lat);
    if (p.z < 0) {
      const n = Math.hypot(p.x, p.y) || 1;
      p = { x: p.x / n, y: p.y / n };
    }
    return { x: middle.x + p.x * radius, y: middle.y - p.y * radius };
  }

  // 経度 lon・緯度 lat の所が、今の球の上でどちらを向いているか { x, y（上が北）, z（手前が正） }
  //（宇宙で、太陽の向きを地球の昼の側に合わせるのに使う）
  function facing(lon, lat) {
    return project(lon, lat);
  }

  return { view, bake, update, toMap, toScreen, facing };
}
