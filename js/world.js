// 世界の見た目: 地平線から下の大地・丘・川・木を描く。
// 季節（世界年の小数部分）に合わせて、大地・木・川の色がなめらかに変わる
import { CONFIG } from "./config.js";
import { yearProgress } from "./clock.js";
import { riverAt, TREES, PATCHES } from "./map.js";

const WORLD = CONFIG.world;

// 2つの色を t（0〜1）の割合で混ぜる
function mixColor(a, b, t) {
  let color = 0;
  for (const shift of [16, 8, 0]) {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    color |= Math.round(x + (y - x) * t) << shift;
  }
  return color;
}

function mixNumber(a, b, t) {
  return a + (b - a) * t;
}

// 季節ごとの値 [春, 夏, 秋, 冬] を、1年の進み具合 p（0〜1）に合わせてつなぐ。
// それぞれの値は季節のまんなか（春 0.125・夏 0.375・秋 0.625・冬 0.875）のもので、
// 季節の変わり目（0.25 など）でちょうど半分ずつになる
function seasonal(values, p, mix) {
  const x = ((((p - 0.125) % 1) + 1) % 1) * 4;
  const i = Math.floor(x);
  const t = x - i;
  return mix(values[i], values[(i + 1) % 4], t * t * (3 - 2 * t));
}

// 1年の進み具合 p での、大地・木の葉・川の色と、雪と花の量
function seasonLook(p) {
  const colors = WORLD.seasonColors;
  return {
    ground: seasonal(colors.ground, p, mixColor),
    foliage: seasonal(colors.foliage, p, mixColor),
    water: seasonal(colors.water, p, mixColor),
    snow: seasonal(colors.snow, p, mixNumber),
    blossom: seasonal(colors.blossom, p, mixNumber),
  };
}

// 広葉樹の花の位置（葉の中心からのずれ。木の大きさを 1 とする）
const BLOSSOM_SPOTS = [
  [-0.3, -0.74],
  [0.3, -0.76],
  [-0.12, -1.08],
  [0.14, -1.1],
  [0, -0.86],
  [-0.22, -0.92],
  [0.24, -0.94],
];

// 山の稜線の高さ（0〜1）。2つの波を重ねて、なだらかな起伏にする
function ridge(u, a, b) {
  const wave = (k, shift) => Math.sin(2 * Math.PI * (k * u + shift));
  return 0.5 + 0.3 * wave(1.1, a) + 0.2 * wave(2.7, b);
}

// 帯の境目の位置（整数にそろえて、すき間も重なりもないようにする）
function bandEdges(top, height, count) {
  const edges = [];
  for (let i = 0; i <= count; i++) {
    edges.push(Math.round(top + (height * i) / count));
  }
  return edges;
}

// 世界を作って舞台に置く。戻り値は { layout, update }
export function createWorld(app) {
  // 動かないもの: 季節が1段階進んだときと、画面の大きさが変わったときに描き直す
  const scene = new PIXI.Graphics();
  // 川のきらめき: 毎フレーム描き直す
  const shimmer = new PIXI.Graphics();
  app.stage.addChild(scene, shimmer);
  // かすみ: 地平線の空の色を、手前に向かって透明にしていく
  const haze = CONFIG.color.skyBottom;
  const hazeGradient = new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [0, 0.25, 0.5, 0.75, 1].map((offset) => ({
      offset,
      color: new PIXI.Color(haze).setAlpha(0.55 * (1 - offset) ** 2),
    })),
  });

  let view = null; // 画面の中の大地の位置と大きさ
  let look = null; // 今の季節の色
  let drawnStep = null; // 描いてある季節の段階

  // u・v を画面の位置に直す
  function toScreen(u, v) {
    return { x: u * view.width, y: view.horizon + v * view.ground };
  }

  // 奥ほど小さく描くための倍率
  function depth(v) {
    return 0.45 + 0.75 * v;
  }

  // 画面の大きさに合わせて大地の位置を決める。top は上の表示の下の端。
  // 戻り値は地平線の高さ（空はそこまで描く）
  function layout(top) {
    const { width, height } = app.screen;
    const horizon = Math.round(
      Math.max(top + WORLD.horizonGap, height * WORLD.horizonMin),
    );
    const ground = height - horizon;
    // 木や建物の大きさの基準（狭い画面でも小さくなりすぎないようにする）
    const unit = Math.min(Math.max(width / 42, 13), ground / 16);
    view = { width, height, horizon, ground, unit };
    drawnStep = null; // 次のフレームで描き直す
    return horizon;
  }

  // 地平線の向こうの山（遠くは青く、近くは季節の色を少しかすませる）
  function drawHills() {
    const { width, height, horizon } = view;
    const near = mixColor(look.ground, haze, 0.55);
    const layers = [
      { color: WORLD.farHills, size: height * 0.055, a: 0.15, b: 0.6 },
      { color: near, size: height * 0.03, a: 0.55, b: 0.1 },
    ];
    for (const { color, size, a, b } of layers) {
      const points = [0, horizon];
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        points.push(u * width, horizon - size * ridge(u, a, b));
      }
      points.push(width, horizon);
      scene.poly(points).fill(color);
    }
  }

  // 奥行き v での大地の色（手前ほど少し暗い）
  function groundAt(v) {
    return mixColor(look.ground, 0x000000, 0.3 * v);
  }

  // 大地: 帯を重ねて、色を少しずつ変える。その上に、明るい所と暗い所のまだらを置く
  function drawGround() {
    const { width, horizon, ground } = view;
    const count = 40;
    const edges = bandEdges(horizon, ground, count);
    for (let i = 0; i < count; i++) {
      const color = groundAt((i + 0.5) / count);
      scene.rect(0, edges[i], width, edges[i + 1] - edges[i]).fill(color);
    }
    for (const patch of PATCHES) {
      const { x, y } = toScreen(patch.u, patch.v);
      const rx = patch.size * width * depth(patch.v);
      const toward = patch.tone > 0 ? 0xffffff : 0x000000;
      const color = mixColor(groundAt(patch.v), toward, 0.045);
      scene.ellipse(x, y, rx, rx * 0.2).fill(color);
    }
  }

  // 川の形（両岸の点を並べた多角形）。extra(v) の分だけ太らせる
  function riverShape(extra) {
    const left = [];
    const right = [];
    for (let i = 0; i <= 60; i++) {
      const v = i / 60;
      const river = riverAt(v);
      const half = river.half + extra(v);
      const l = toScreen(river.u - half, v);
      const r = toScreen(river.u + half, v);
      left.push(l.x, l.y);
      right.unshift(r.x, r.y);
    }
    return [...left, ...right];
  }

  // 川: 岸の土を少し広めに塗り、その上に水を塗る（冬は岸にも雪が積もる）
  function drawRiver() {
    const bank = mixColor(WORLD.bank, look.ground, 0.25 + 0.6 * look.snow);
    scene.poly(riverShape((v) => 0.003 + 0.01 * v)).fill(bank);
    scene.poly(riverShape(() => 0)).fill(look.water);
  }

  // 木: 広葉樹は季節で葉の色が変わる（春は花、秋は紅葉、冬は雪）。
  // 針葉樹は一年中緑で、冬は先に雪が積もる。index は木の番号（花の散る順をずらす）
  function drawTree(tree, index) {
    const { x, y } = toScreen(tree.u, tree.v);
    const s = view.unit * depth(tree.v) * tree.size;
    scene
      .ellipse(x, y, s * 0.42, s * 0.1)
      .fill({ color: 0x000000, alpha: 0.18 });
    scene.rect(x - s * 0.06, y - s * 0.5, s * 0.12, s * 0.5).fill(WORLD.trunk);
    if (tree.evergreen) {
      for (let k = 0; k < 3; k++) {
        const top = y - s * (1.7 - k * 0.38);
        const half = s * (0.26 + k * 0.1);
        const bottom = top + s * 0.62;
        scene
          .poly([x, top, x - half, bottom, x + half, bottom])
          .fill(WORLD.evergreen);
        if (look.snow > 0.05) {
          const cap = top + s * 0.25;
          const capHalf = half * 0.4;
          scene
            .poly([x, top, x - capHalf, cap, x + capHalf, cap])
            .fill({ color: 0xf4f7fb, alpha: look.snow });
        }
      }
    } else {
      const shade = mixColor(look.foliage, 0x000000, 0.15);
      scene.circle(x - s * 0.22, y - s * 0.72, s * 0.3).fill(shade);
      scene.circle(x + s * 0.24, y - s * 0.74, s * 0.3).fill(shade);
      scene.circle(x, y - s * 0.95, s * 0.4).fill(look.foliage);
      // 花は数で表す（色を混ぜると、桃色と緑のあいだで灰色になるため）。
      // 花の量が減ると、木ごとに違う順で1つずつ散っていく
      BLOSSOM_SPOTS.forEach(([dx, dy], k) => {
        const order = ((k + 0.5) / BLOSSOM_SPOTS.length + index * 0.37) % 1;
        if (order < look.blossom) {
          scene.circle(x + s * dx, y + s * dy, s * 0.17).fill(WORLD.blossom);
        }
      });
    }
  }

  // 遠くのものほど、地平線の空の色にかすませる（奥行き 0.4 まで届く）
  function drawHaze() {
    const { width, horizon, ground } = view;
    scene.rect(0, horizon, width, ground * 0.4).fill(hazeGradient);
  }

  function drawScene() {
    scene.clear();
    drawHills();
    drawGround();
    drawRiver();
    TREES.forEach((tree, index) => drawTree(tree, index));
    drawHaze();
  }

  // 川のきらめき: 光の筋が川下（手前）へゆっくり流れていく。
  // 位置は現実の時刻から計算する（フレーム数は数えない）。凍った川は光らない
  function drawShimmer(nowMs) {
    shimmer.clear();
    const strength = 1 - look.snow;
    if (strength < 0.05) return;
    const count = 16;
    for (let k = 0; k < count; k++) {
      const v = (k / count + nowMs / 60000) % 1;
      const river = riverAt(v);
      const side = 0.5 * Math.sin(k * 2.3);
      const { x, y } = toScreen(river.u + river.half * side, v);
      const length = view.unit * depth(v) * 0.5;
      const alpha = 0.4 * Math.sin(Math.PI * v) * strength;
      shimmer
        .moveTo(x - length / 2, y)
        .lineTo(x + length / 2, y)
        .stroke({ width: Math.max(1, depth(v) * 1.5), color: 0xffffff, alpha });
    }
  }

  // 毎フレーム: 季節が1段階進んでいたら描き直し、きらめきを動かす
  function update({ nowMs, worldYear }) {
    if (!view) return;
    const step = Math.floor(yearProgress(worldYear) * WORLD.seasonSteps);
    if (step !== drawnStep) {
      drawnStep = step;
      // 段階のまんなかの色で描く
      look = seasonLook((step + 0.5) / WORLD.seasonSteps);
      drawScene();
    }
    drawShimmer(nowMs);
  }

  return { layout, update };
}
