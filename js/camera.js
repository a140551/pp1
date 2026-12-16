// カメラ: 世界（world.js の scene）を拡大・縮小して動かす。
// ホイールか2本の指で拡大・縮小し、ドラッグで動かす。右端の「＋」「−」「全体」のボタンでも操作できる。
// 押してすぐ離したのか、ドラッグしたのかを見分ける（ドラッグしたときは介入を起こさない）。
// 縮小できるのは、世界が見せる範囲（world.bounds の fit）が収まるところまでで、描く範囲（extent）の
// 外は見せない。ボタンで動かすときのなめらかさは、前のフレームからの現実の時間（Date）で決める。
// 時代が進んで見せる広さ（world.bounds の stage）が変わったら、全体を見せていれば、
// 新しい全体へゆっくり引いていく。宇宙（未来から）を遠くから見ているときは、拡大・縮小を速くする。
// 宇宙の中のドラッグ・ホイール・2本の指は、world.js（space.js）に渡す（カメラは倍率だけを変え、
// どこを見せるかは space.js が決める）。丸い地球の上のドラッグと、丸い地球に近いときは、
// これまでと同じに地球を回し、ポインターの下の所へ近づく
import { CONFIG } from "./config.js";
import { createButton } from "./draw.js";

const CAMERA = CONFIG.camera;
const REGION = CONFIG.world.region;

// 範囲 lo〜hi に収める（範囲が逆さまなら、まんなか）
function clampTo(value, lo, hi) {
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(hi, Math.max(lo, value));
}

// カメラを作り、ボタンを舞台に置く。world は { scene, bounds(), toMap(x, y), globeShare(scale),
// spaceZoom・spaceGrab・spacePan・spaceDrop・spaceAuto } を持つ（world.js。bounds() は
// { stage, fit, extent, globe（丸い地球を見せる段階か）, space（宇宙を見せる段階か）,
// globeScale（宇宙で、丸い地球を「全体」で見せる倍率）, maxScale（近づける倍率の上限。なければ config） }）。
// 丸い地球を見せる段階では、丸い地球だけのあいだは左右がつながっていて、何周でも回せる。
// 戻り値は { layout(area), update(nowMs), dragged(), dragging() }。
// area は世界がよく見える画面の上下の範囲 { top, bottom }（上の表示と下の枠のあいだ）
export function createCamera(app, world) {
  const { scene } = world;
  let area = { top: 0, bottom: app.screen.height };
  let shown = null; // 今のカメラ { x, y（画面のまんなかに来る世界の位置）, scale（倍率） }
  let goal = null; // 向かう先のカメラ
  let lastMs = null; // 前のフレームの現実の時刻
  const pointers = new Map(); // 押している指やマウス（pointerId → 画面の位置）
  let grab = null; // ドラッグ { x, y（押した所）, from（押したときのカメラ） }
  let pinch = null; // 2本の指 { distance, from, x, y（2本のまんなかに来ていた世界の位置） }
  let moved = false; // 今の押し方で、ドラッグしたか（押してすぐ離したのではないか）
  let whole = true; // 全体を見せているか（動かしていなければ、並べ直しても全体を見せる）
  let stage = null; // 見せる広さの番号（前のフレームの）
  let easeMs = CAMERA.easeMs; // 向かう先へ近づくなめらかさ（見せる広さが変わったときは、ゆっくり）

  // 右端のボタン（上から ＋・−・全体）
  const buttons = new PIXI.Container();
  const list = [
    createButton("＋", () => zoomAround(center(), buttonStep(), true, true)),
    createButton("−", () => zoomAround(center(), 1 / buttonStep(), true, true)),
    createButton("全体", () => showAll()),
  ];
  for (const button of list) buttons.addChild(button.view);
  app.stage.addChild(buttons);

  // 画面のまんなか
  function center() {
    return { x: app.screen.width / 2, y: app.screen.height / 2 };
  }

  // 宇宙を遠くから見ているか（倍率 scale が、丸い地球を「全体」で見せる倍率より小さい）
  function farInSpace(scale) {
    const { space, globeScale } = world.bounds();
    return Boolean(space) && scale < globeScale;
  }

  // 「＋」「−」のボタンで1回に変える倍率（宇宙を遠くから見ているときは、大きく変える）
  function buttonStep() {
    const far = farInSpace((goal ?? wholeView()).scale);
    return Math.pow(CAMERA.step, far ? CAMERA.spaceZoom : 1);
  }

  // ドラッグで動かす割合に使う倍率（宇宙では、地球が小さくても、丸い地球を「全体」で
  // 見せているときと同じ速さで回す）
  function dragScale(scale) {
    const { space, globeScale } = world.bounds();
    return space ? Math.max(scale, globeScale) : scale;
  }

  // 拡大できる範囲 { min, max } と、見せる範囲 fit・描く範囲 extent（世界の座標）
  function limits() {
    const { width, height } = app.screen;
    const { fit, extent, globe, space, globeScale, maxScale } = world.bounds();
    const fits =
      Math.min(width / fit.width, height / fit.height) * CAMERA.fitMargin;
    // 地図が画面をおおう倍率（丸い地球を見せる段階では、地図の外が見えてもよい）
    const cover = globe
      ? 0
      : Math.max(width / extent.width, height / extent.height);
    const min = Math.max(fits, cover);
    // 宇宙でほかの天体を見ているときは、その天体に合わせた上限まで
    const max = Math.max(min, maxScale ?? CAMERA.maxScale);
    return { min, max, fit, extent, globe, space, globeScale };
  }

  // カメラを、拡大できる範囲と描く範囲に収める。丸い地球を見せる段階では、左右は地球の幅で
  // つながる（地図の左端から右端へ回りこむ）。上下は緯度 config の camera.globeLat まで。
  // 平らな地図に近づくほど、画面に地図の外が見えないように寄せる
  function clamp({ x, y, scale }) {
    const { min, max, extent, globe } = limits();
    const s = Math.min(max, Math.max(min, scale));
    let halfW = app.screen.width / 2 / s;
    let halfH = app.screen.height / 2 / s;
    let top = extent.y;
    let bottom = extent.y + extent.height;
    if (globe) {
      // 平らな地図が見えはじめたら、早めに地図の端の外を見せないようにする
      const flat = Math.min(1, 3 * (1 - world.globeShare(s)));
      halfW *= flat;
      halfH *= flat;
      const width = extent.width;
      x = extent.x + ((((x - extent.x) % width) + width) % width);
      const pole = extent.height * (0.5 - CAMERA.globeLat / 180);
      top += pole;
      bottom -= pole;
    }
    return {
      x: clampTo(x, extent.x + halfW, extent.x + extent.width - halfW),
      y: clampTo(
        y,
        Math.max(top, extent.y + halfH),
        Math.min(bottom, extent.y + extent.height - halfH),
      ),
      scale: s,
    };
  }

  // 見せる範囲の全体（画面いっぱいに収め、まんなかを上の表示と下の枠のあいだのまんなかに寄せる）。
  // 宇宙では、地球のかたむけ方を、丸い地球を「全体」で見せるときと同じにする
  function wholeView() {
    const { min, fit, space, globeScale } = limits();
    const middle = (area.top + area.bottom) / 2;
    const tilt = space ? Math.max(min, globeScale) : min;
    return clamp({
      x: fit.x + fit.width / 2,
      y: fit.y + fit.height / 2 + (app.screen.height / 2 - middle) / tilt,
      scale: min,
    });
  }

  // 「全体」: 宇宙でも、「全体」からの見え方に戻す
  function showAll() {
    world.spaceAuto();
    goal = wholeView();
    whole = true;
    easeMs = CAMERA.easeMs;
  }

  // 画面の点 point の下にある世界の位置を動かさずに、factor 倍に拡大する。
  // smooth が true なら、なめらかに動かす（ボタン）。false ならすぐ動かす（ホイール・指）。
  // centred はボタン（画面のまんなかで）か。
  // 丸い地球を見せているときは、球の上でポインターの下にある所を、ポインターの下に寄せていく。
  // 宇宙の中で、宇宙が受け持つとき（space.js の zoomAt）は、倍率だけを変える（ポインターの下の所は
  // space.js が動かさない）。受け持たず、ポインターが地球の上にないときは、画面のまんなかを中心にする
  function zoomAround(point, factor, smooth, centred = false) {
    const base = goal ?? wholeView();
    if (world.spaceZoom(point, factor, centred)) {
      const { min, max } = limits();
      goal = clamp({
        x: base.x,
        y: base.y,
        scale: Math.min(max, Math.max(min, base.scale * factor)),
      });
      if (!smooth) shown = goal;
      whole = false;
      easeMs = CAMERA.easeMs;
      return;
    }
    const { x: cx, y: cy } = center();
    let wx = base.x + (point.x - cx) / base.scale;
    let wy = base.y + (point.y - cy) / base.scale;
    const { globe, space } = world.bounds();
    if (globe && world.globeShare(base.scale) >= 0.5) {
      const at = world.toMap(point.x, point.y);
      if (!at && space) {
        point = center();
        wx = base.x;
        wy = base.y;
      }
      if (at) {
        wx = at.u * REGION.width;
        wy = at.v * REGION.height;
        // 地図の左右の端をまたぐときは、今のカメラに近い側の同じ所にする
        const width = limits().extent.width;
        wx += Math.round((base.x - wx) / width) * width;
      }
    }
    const { min, max } = limits();
    const scale = Math.min(max, Math.max(min, base.scale * factor));
    goal = clamp({
      x: wx - (point.x - cx) / scale,
      y: wy - (point.y - cy) / scale,
      scale,
    });
    if (!smooth) shown = goal;
    whole = false;
    easeMs = CAMERA.easeMs;
  }

  // ----- ドラッグと2本の指 -----

  // 2本の指のまんなかと、あいだの長さ
  function pinchShape() {
    const [a, b] = [...pointers.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  // 今押している指から、ドラッグか2本の指の操作を始め直す。
  // 宇宙の中を動かしていたら、いったん終える（画面のまんなかの天体を、見ている天体にする）
  function restart() {
    easeMs = CAMERA.easeMs;
    world.spaceDrop();
    const from = goal ?? wholeView();
    grab = null;
    pinch = null;
    if (pointers.size === 1) {
      const [p] = pointers.values();
      grab = {
        x: p.x,
        y: p.y,
        from,
        scale: dragScale(from.scale),
        space: world.spaceGrab(p, false), // 宇宙の中を動かすか（地球を回すのではなく）
      };
    } else if (pointers.size >= 2) {
      const shape = pinchShape();
      const { x: cx, y: cy } = center();
      // 宇宙の中では、2本の指のまんなかの所を見ている天体に留めて、倍率だけを変え、
      // まんなかの動きで宇宙を動かす
      const space =
        world.spaceZoom(shape, 1, false) && world.spaceGrab(shape, true);
      // 宇宙を遠くから見ているときは、画面のまんなかを中心に拡大する
      const still = farInSpace(from.scale);
      pinch = {
        distance: shape.distance,
        from,
        still,
        space,
        x: still ? from.x : from.x + (shape.x - cx) / from.scale,
        y: still ? from.y : from.y + (shape.y - cy) / from.scale,
      };
    }
  }

  app.stage.eventMode = "static";
  app.stage.hitArea = app.screen;
  // 押し始め: 世界の上（ボタンや枠の上ではない所）で押したときだけ、動かし始める
  app.stage.on("pointerdown", (event) => {
    if (pointers.size === 0) moved = false;
    if (event.target !== app.stage) return;
    pointers.set(event.pointerId, { x: event.global.x, y: event.global.y });
    restart();
  });
  app.stage.on("globalpointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    const p = { x: event.global.x, y: event.global.y };
    pointers.set(event.pointerId, p);
    const { x: cx, y: cy } = center();
    if (pinch && pointers.size >= 2) {
      moved = true;
      const shape = pinchShape();
      const { min, max } = limits();
      const scale = Math.min(
        max,
        Math.max(min, (pinch.from.scale * shape.distance) / pinch.distance),
      );
      if (pinch.space) {
        world.spacePan(shape);
        goal = clamp({ x: pinch.from.x, y: pinch.from.y, scale });
      } else {
        const at = pinch.still ? center() : shape;
        goal = clamp({
          x: pinch.x - (at.x - cx) / scale,
          y: pinch.y - (at.y - cy) / scale,
          scale,
        });
      }
      shown = goal;
      whole = false;
      return;
    }
    if (!grab) return;
    const dx = p.x - grab.x;
    const dy = p.y - grab.y;
    if (!moved && Math.hypot(dx, dy) < CAMERA.dragPx) return;
    moved = true;
    if (grab.space) {
      world.spacePan(p);
      whole = false;
      return;
    }
    const { from } = grab;
    goal = clamp({
      x: from.x - dx / grab.scale,
      y: from.y - dy / grab.scale,
      scale: from.scale,
    });
    shown = goal;
    whole = false;
  });
  const release = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    restart();
  };
  app.stage.on("pointerup", release);
  app.stage.on("pointerupoutside", release);

  // ホイール: ポインターの下を中心に拡大・縮小する（年表など、枠の上では動かさない）。
  // トラックパッドで指を広げたとき（ctrl とホイール）は、ブラウザの拡大の代わりに世界を拡大する
  app.canvas.addEventListener(
    "wheel",
    (event) => {
      const point = { x: event.offsetX, y: event.offsetY };
      const target = app.renderer.events.rootBoundary.hitTest(point.x, point.y);
      if (target && target !== app.stage) return;
      event.preventDefault();
      const unit = [1, 16, 400][event.deltaMode] ?? 1; // 点・行・ページ
      let rate = event.ctrlKey ? CAMERA.pinchWheel : CAMERA.wheel;
      if (farInSpace((goal ?? wholeView()).scale)) rate *= CAMERA.spaceZoom;
      zoomAround(point, Math.exp(-event.deltaY * unit * rate), false);
    },
    { passive: false },
  );

  // ----- 並べ方と毎フレーム -----

  // 画面の大きさが変わったとき: ボタンを右端に並べ、カメラを範囲に収め直す。
  // newArea は世界がよく見える画面の上下の範囲 { top, bottom }
  function layout(newArea) {
    area = newArea;
    const { margin } = CONFIG.hud;
    const gap = CAMERA.buttonGap;
    const width = Math.max(...list.map((button) => button.width));
    const height = list.reduce((sum, b) => sum + b.height, 0);
    let y = (area.top + area.bottom) / 2 - (height + gap * 2) / 2;
    for (const button of list) {
      button.view.position.set(
        app.screen.width - margin - (width + button.width) / 2,
        y,
      );
      y += button.height + gap;
    }
    stage = world.bounds().stage;
    if (!goal || whole) {
      goal = wholeView();
      shown = goal;
    } else {
      goal = clamp(goal);
      shown = clamp(shown);
    }
  }

  // 毎フレーム: 今のカメラを、向かう先へ近づけて、世界に当てる。
  // 近づく割合は、前のフレームからの現実の時間（nowMs は Date から取った時刻）で決める
  function update(nowMs) {
    if (!goal) layout(area);
    // 見せる広さが変わったら、全体を見せていれば新しい全体へゆっくり引き、
    // そうでなければ新しい範囲に収める
    const now = world.bounds().stage;
    if (now !== stage) {
      stage = now;
      if (whole) {
        world.spaceAuto();
        goal = wholeView();
        easeMs = CAMERA.stageMs;
      } else {
        goal = clamp(goal);
      }
    }
    const dt = lastMs === null ? 0 : Math.min(200, Math.max(0, nowMs - lastMs));
    lastMs = nowMs;
    // 丸い地球で、向かう先が地図の端の向こう側に回りこんだときは、近い向きに回す
    const { extent, globe } = limits();
    if (globe) {
      const width = extent.width;
      shown = {
        ...shown,
        x: shown.x + Math.round((goal.x - shown.x) / width) * width,
      };
    }
    const k = 1 - Math.exp(-dt / easeMs);
    const ratio = goal.scale / shown.scale;
    shown = {
      x: shown.x + (goal.x - shown.x) * k,
      y: shown.y + (goal.y - shown.y) * k,
      scale: shown.scale * Math.pow(ratio, k),
    };
    const near =
      Math.abs(goal.x - shown.x) * shown.scale < 0.3 &&
      Math.abs(goal.y - shown.y) * shown.scale < 0.3 &&
      Math.abs(ratio - 1) < 0.001;
    if (near) shown = goal;
    const { x: cx, y: cy } = center();
    scene.scale.set(shown.scale);
    scene.position.set(cx - shown.x * shown.scale, cy - shown.y * shown.scale);
  }

  return {
    layout,
    update,
    // 今の押し方でドラッグしたか（押してすぐ離したときは false。介入を起こすかどうかに使う）
    dragged: () => moved,
    // 今ドラッグしているか
    dragging: () => moved && pointers.size > 0,
  };
}
