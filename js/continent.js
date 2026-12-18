// 大陸の見た目: 海・砂浜・陸の形（海岸）と、遠くから見るときの地面・森・山を一度だけ描き、
// 近づいたときは、画面に見えている区画（はじまりの土地と同じ広さ）の木を1本ずつ描く。
// 海岸と遠くから見る絵は、ほかの大陸（earth.js）にも使う（makeLandmass）。
// 区画の木は、見えたときに1フレームに1つずつ作り、多くなったら長く見ていないものから消す。
// はじまりの土地の描く範囲の中の地面・木・山は world.js と land.js が描き、ここでは描かない
// （遠くから見るときは、ここの森のまだらと山に代わる）。位置は世界の座標（カメラで動かす前）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { bake, drawNature, drawPeak, grey } from "./land.js";
import { chunkTrees, overviewOf } from "./planet.js";

const WORLD = CONFIG.world;
const REGION = WORLD.region;
const CONTINENT = WORLD.continent;
const EARTH = WORLD.earth;

// 0〜1 をなめらかにつなぐ（範囲の外は 0 か 1）
function smooth(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// 範囲 area（u・v）を、世界の座標の長方形にする
export function areaRect(area) {
  const { width, height } = REGION;
  return {
    x: area.u[0] * width,
    y: area.v[0] * height,
    width: (area.u[1] - area.u[0]) * width,
    height: (area.v[1] - area.v[0]) * height,
  };
}

// 2つの長方形の重なり（重ならなければ null）
function overlap(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

// 長方形 a が、長方形 b にすっかり入っているか
function within(a, b) {
  return (
    a.x >= b.x &&
    a.y >= b.y &&
    a.x + a.width <= b.x + b.width &&
    a.y + a.height <= b.y + b.height
  );
}

// ----- 海岸の形 -----

// 範囲 area（u・v）に、step ごとの格子の点を並べ、陸の度合い land を調べたもの
function landGrid(land, area, step) {
  const rect = areaRect(area);
  const nx = Math.ceil(rect.width / step);
  const ny = Math.ceil(rect.height / step);
  const values = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = rect.x + i * step;
      const y = rect.y + j * step;
      values[j * (nx + 1) + i] = land(x / REGION.width, y / REGION.height);
    }
  }
  return { values, nx, ny, x0: rect.x, y0: rect.y, step };
}

// 格子 grid の値が level 以上の所を囲む輪（[x, y, x, y, …]。世界の座標）の並び。
// 升ごとに、角の値から境目の線を決め（マーチングスクエアという方法）、線をつないで輪にする。
// 角ばらないよう、輪の角を一度削る（チャイキンの方法）。小さな輪は捨てる
function contours(grid, level) {
  const { values, nx, ny, x0, y0, step } = grid;
  const at = (i, j) => values[j * (nx + 1) + i];
  // 升の辺の番号: 横の辺 (i, j)–(i+1, j) は偶数、縦の辺 (i, j)–(i, j+1) は奇数
  const across = (i, j) => (j * (nx + 1) + i) * 2;
  const down = (i, j) => (j * (nx + 1) + i) * 2 + 1;
  // 辺の上で、値がちょうど level になる点
  const point = (id) => {
    const cell = id >> 1;
    const i = cell % (nx + 1);
    const j = Math.floor(cell / (nx + 1));
    const [i2, j2] = id % 2 === 0 ? [i + 1, j] : [i, j + 1];
    const a = at(i, j);
    const b = at(i2, j2);
    const t = Math.min(1, Math.max(0, (level - a) / (b - a)));
    return [x0 + (i + (i2 - i) * t) * step, y0 + (j + (j2 - j) * t) * step];
  };
  const links = new Map(); // 辺 → つながる辺（2つ）
  const join = (p, q) => {
    if (!links.has(p)) links.set(p, []);
    if (!links.has(q)) links.set(q, []);
    links.get(p).push(q);
    links.get(q).push(p);
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = at(i, j) >= level; // 左上
      const b = at(i + 1, j) >= level; // 右上
      const c = at(i + 1, j + 1) >= level; // 右下
      const d = at(i, j + 1) >= level; // 左下
      const top = across(i, j);
      const right = down(i + 1, j);
      const bottom = across(i, j + 1);
      const left = down(i, j);
      const key = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0);
      // 対角の2つだけが陸の升は、まんなかの値で、陸がつながっているかを決める
      const middle =
        (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 >=
        level;
      switch (key) {
        case 1:
        case 14:
          join(left, bottom);
          break;
        case 2:
        case 13:
          join(bottom, right);
          break;
        case 3:
        case 12:
          join(left, right);
          break;
        case 4:
        case 11:
          join(top, right);
          break;
        case 6:
        case 9:
          join(top, bottom);
          break;
        case 7:
        case 8:
          join(left, top);
          break;
        case 5: // 右上と左下が陸
          if (middle) {
            join(left, top);
            join(bottom, right);
          } else {
            join(top, right);
            join(left, bottom);
          }
          break;
        case 10: // 左上と右下が陸
          if (middle) {
            join(top, right);
            join(left, bottom);
          } else {
            join(left, top);
            join(bottom, right);
          }
          break;
        default:
          break;
      }
    }
  }
  const loops = [];
  const used = new Set();
  for (const start of links.keys()) {
    if (used.has(start)) continue;
    const points = [];
    let previous = null;
    let current = start;
    while (current !== undefined && !used.has(current)) {
      used.add(current);
      // 格子の点の上でちょうど level になると、同じ点が続くので、続く同じ点は1つにする
      const [x, y] = point(current);
      const last = points[points.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > 0.01) {
        points.push([x, y]);
      }
      const [p, q] = links.get(current);
      const next = p !== previous ? p : q;
      previous = current;
      current = next;
    }
    if (points.length < 8) continue;
    const loop = [];
    for (let k = 0; k < points.length; k++) {
      const [ax, ay] = points[k];
      const [bx, by] = points[(k + 1) % points.length];
      loop.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25);
      loop.push(ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
    }
    loops.push(loop);
  }
  return loops;
}

// ----- 遠くから見るときの地面と森 -----

// 範囲 area の地面（季節の色を掛ける）・乾いた草・岩肌のまだらと、広葉樹の森（季節の色を掛ける）・
// 針葉樹の森を、粗い絵にして返す: { ground, dry, rocks, forest, conifers }。
// 森は、小さな木の葉の丸をたくさん並べて、遠くから見た森の手ざわりにする。
// quality は絵の細かさ { bake, blur, forestBake, forestBlur }（config の continent か earth）
function makeOverviewGround(renderer, overview, area, quality) {
  const rect = areaRect(area);
  const { bake: resolution, blur, forestBake, forestBlur } = quality;
  const ground = new PIXI.Graphics();
  const dry = new PIXI.Graphics();
  const rocks = new PIXI.Graphics();
  const forest = new PIXI.Graphics();
  const conifers = new PIXI.Graphics();
  const pad = blur * 4;
  ground
    .rect(
      rect.x - pad,
      rect.y - pad,
      rect.width + pad * 2,
      rect.height + pad * 2,
    )
    .fill(grey(0.88));
  for (const p of overview.patches) {
    const color = grey(0.88 + 0.12 * p.tone);
    ground.ellipse(p.x, p.y, p.r, p.r * 0.75).fill({ color, alpha: 0.7 });
    if (p.dry > 0.05) {
      dry
        .ellipse(p.x, p.y, p.r * 0.8, p.r * 0.6)
        .fill({ color: WORLD.dryGrass, alpha: 0.45 * p.dry });
    }
    if (p.rock > 0.05) {
      rocks
        .ellipse(p.x, p.y, p.r, p.r * 0.75)
        .fill({ color: WORLD.highland, alpha: Math.min(1, p.rock * 1.2) });
    }
  }
  // 木の葉の丸: 影（右下にずらした暗い丸）を先に、葉をあとに描く
  const lit = mixColor(WORLD.evergreen, 0xffffff, 0.12);
  for (const f of overview.forests) {
    const target = f.conifer ? conifers : forest;
    for (const c of f.crowns) {
      target
        .circle(c.x + c.r * 0.35, c.y + c.r * 0.3, c.r)
        .fill({ color: 0x000000, alpha: 0.28 });
    }
    for (const c of f.crowns) {
      const color = f.conifer
        ? mixColor(WORLD.evergreen, lit, c.tone)
        : grey(0.72 + 0.26 * c.tone);
      target.circle(c.x, c.y, c.r).fill(color);
    }
  }
  const baked = (g) => bake(renderer, g, rect, resolution, blur);
  const fine = (g) => bake(renderer, g, rect, forestBake, forestBlur);
  return {
    ground: baked(ground),
    dry: baked(dry),
    rocks: baked(rocks),
    forest: fine(forest),
    conifers: fine(conifers),
  };
}

// 山を並べた部品（影 → 山の順に重ねる）
function makePeaks(peaks) {
  const container = new PIXI.Container();
  const under = new PIXI.Graphics();
  const body = new PIXI.Graphics();
  for (const peak of peaks) drawPeak(body, under, peak);
  container.addChild(under, body);
  return container;
}

// ----- 大陸 -----

// 範囲 area（u・v）の陸地の見た目を作る（はじまりの大陸と、ほかの大陸に使う）。
// quality は細かさ（config の continent か earth）。戻り値は {
//   sea（やや浅い海・浅瀬・波打ちぎわ。深い海は描かない）, sand（砂浜）,
//   coast（海岸の輪。陸の形の型抜きに使う）, ground, dry, rocks（遠くから見るときの地面）,
//   forest（広葉樹の森）, conifers（針葉樹の森）, peaks（山）, homePeaks（はじまりの土地の山） }
export function makeLandmass(renderer, terrain, area, quality) {
  const overview = overviewOf(terrain, area, quality);
  const grid = landGrid(terrain.land, area, quality.grid);
  const [, middle, shallow] = CONTINENT.sea;
  const [near, far] = CONTINENT.depth;
  const coast = contours(grid, 0);
  const sea = new PIXI.Graphics();
  for (const loop of contours(grid, far)) sea.poly(loop).fill(middle);
  for (const loop of contours(grid, near)) sea.poly(loop).fill(shallow);
  for (const loop of coast) {
    sea.poly(loop).stroke({
      width: CONTINENT.beach * 2.2,
      color: 0xffffff,
      alpha: 0.3,
      join: "round",
    });
  }
  const sand = new PIXI.Graphics();
  for (const loop of coast) {
    sand.poly(loop).stroke({
      width: CONTINENT.beach,
      color: CONTINENT.sand,
      join: "round",
    });
  }
  const baked = makeOverviewGround(renderer, overview, area, quality);
  return {
    sea,
    sand,
    coast,
    ...baked,
    peaks: makePeaks(overview.peaks),
    homePeaks: makePeaks(overview.homePeaks),
  };
}

// 大陸の見た目を作る。renderer は絵にするときに使う。terrain は planet.js の makeTerrain、
// nature は区画の木を置く所 { under, evergreen, snow, canopy, blossom, frost }（world.js の、
// はじまりの土地の木と同じ入れ物。季節の色はそこで掛ける）。lift(x, y) は世界の座標の所の
// 地面の高さ（アイソメの大地。木をその分だけ上に置く）。
// 戻り値は {
//   deep（深い海。地球全体）, sea（大陸のまわりの海と波打ちぎわ）, sand（砂浜。陸の地面の上に重ねる）,
//   mask（陸の形。地面を海の上に描かないための型抜き。ほかの大陸の形も、あとからここに足す）,
//   ground, dry, rocks（遠くから見るときの地面）, forests（遠くから見るときの森。
//   広葉樹の森の入れ物 broadleaf には季節の色を掛ける。針葉樹の森の入れ物は conifers）,
//   peaks（はじまりの土地の外の山）, homePeaks（遠くから見るときの、はじまりの土地の山）,
//   update({ rect, scale, stage })（毎フレーム。近づき具合 0〜1 を返す） }
export function createContinent(renderer, terrain, nature, lift = () => 0) {
  // 深い海（地球全体。大陸のまわりより先は、近代から見える）
  const earth = areaRect(EARTH.extent);
  const deep = new PIXI.Graphics();
  deep.rect(earth.x, earth.y, earth.width, earth.height).fill(CONTINENT.sea[0]);
  const land = makeLandmass(renderer, terrain, CONTINENT.extent, CONTINENT);
  const { sea, sand, ground, dry, rocks, forest, conifers, peaks, homePeaks } =
    land;
  // 陸の形（地面を海の上に描かないための型抜き）
  const mask = new PIXI.Graphics();
  for (const loop of land.coast) mask.poly(loop).fill(0xffffff);
  // 遠くから見るときの森: 広葉樹（季節の色を掛ける）と針葉樹の入れ物（ほかの大陸の森も、あとから足す）
  const broadleaf = new PIXI.Container();
  broadleaf.addChild(forest);
  const evergreens = new PIXI.Container();
  evergreens.addChild(conifers);
  const forests = new PIXI.Container();
  forests.addChild(broadleaf, evergreens);

  // 区画の木: "ci,cj" → { layers（nature と同じ名前の Graphics。木がなければ null）, used, shown }
  const chunks = new Map();
  const homeRect = areaRect(REGION.extent);
  let frame = 0;

  function makeChunk(ci, cj) {
    const trees = chunkTrees(terrain, ci, cj);
    if (trees.length === 0) return { layers: null, used: frame, shown: false };
    // アイソメの大地では、木を立っている所の高さに置く
    for (const tree of trees) tree.y -= lift(tree.x, tree.y);
    const layers = {};
    for (const name of Object.keys(nature)) {
      layers[name] = new PIXI.Graphics();
      layers[name].zIndex = cj; // 上（奥）の区画から順に描く
    }
    drawNature(layers, { peaks: [], trees }, 0, true);
    for (const [name, g] of Object.entries(layers)) {
      g.visible = false;
      nature[name].addChild(g);
    }
    return { layers, used: frame, shown: false };
  }

  function show(chunk, shown) {
    if (!chunk.layers || chunk.shown === shown) return;
    chunk.shown = shown;
    for (const g of Object.values(chunk.layers)) g.visible = shown;
  }

  // 毎フレーム: カメラの倍率 scale で、遠くから見るときの森と山を、区画の木と入れ替える。
  // rect は画面に見えている範囲、stage は今の段階で見せてよい範囲（どちらも世界の座標）。
  // 戻り値は近づき具合（0 は遠くから見るとき、1 は木を1本ずつ描くとき）
  function update({ rect: view, scale, stage }) {
    frame++;
    const [near0, near1] = CONTINENT.detail;
    const detail = smooth((scale - near0) / (near1 - near0));
    forests.alpha = 1 - detail;
    forests.visible = detail < 0.99;
    homePeaks.alpha = 1 - detail;
    homePeaks.visible = detail < 0.99;
    const wanted = new Set();
    let next = null; // 次に作る区画（画面のまんなかに近いもの）
    const seen = detail > 0 ? overlap(view, stage) : null;
    if (seen) {
      const { width, height } = REGION;
      const cx = view.x + view.width / 2;
      const cy = view.y + view.height / 2;
      for (
        let cj = Math.floor(seen.y / height);
        cj * height < seen.y + seen.height;
        cj++
      ) {
        for (
          let ci = Math.floor(seen.x / width);
          ci * width < seen.x + seen.width;
          ci++
        ) {
          const area = overlap(
            { x: ci * width, y: cj * height, width, height },
            seen,
          );
          if (!area || within(area, homeRect)) continue;
          const key = `${ci},${cj}`;
          wanted.add(key);
          const chunk = chunks.get(key);
          if (chunk) {
            chunk.used = frame;
            continue;
          }
          const d = Math.hypot(
            (ci + 0.5) * width - cx,
            (cj + 0.5) * height - cy,
          );
          if (!next || d < next.d) next = { ci, cj, key, d };
        }
      }
    }
    if (next) chunks.set(next.key, makeChunk(next.ci, next.cj));
    for (const [key, chunk] of chunks) show(chunk, wanted.has(key));
    // 多くなったら、長く見ていない区画から消す
    if (chunks.size > CONTINENT.chunks) {
      const old = [...chunks.entries()]
        .filter(([key]) => !wanted.has(key))
        .sort((a, b) => a[1].used - b[1].used);
      for (const [key, chunk] of old.slice(0, chunks.size - CONTINENT.chunks)) {
        if (chunk.layers) {
          for (const g of Object.values(chunk.layers)) g.destroy();
        }
        chunks.delete(key);
      }
    }
    return detail;
  }

  return {
    deep,
    sea,
    sand,
    mask,
    ground,
    dry,
    rocks,
    forests,
    broadleaf,
    conifers: evergreens,
    peaks,
    homePeaks,
    update,
  };
}
