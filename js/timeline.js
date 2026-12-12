// 年表の枠: 画面の真ん中に開き、出来事を新しい順に並べる（すべて PixiJS で描く）。
// 開いたときに「留守の間に起きたこと」（閉じていたあいだの時代の変わり目）を出すのにも使う。
// 1行に、印・世界年・現実の日時・出来事を並べる。枠の外か「閉じる」を押すと閉じる。
// 行が多いときは、ホイールか、指でなぞってスクロールする。
// 開いているあいだは、押したことが大地（介入）まで届かないようにする
import { CONFIG } from "./config.js";
import { formatDateTime, formatYearSeason } from "./clock.js";
import { createButton, drawPanelBg, hudScale, makeText } from "./draw.js";

const TL = CONFIG.timeline;
const PAD = CONFIG.hud.padding;
const DOT = 4.5; // 印の丸の半径
const BAR = 4; // スクロールの棒の幅

// 年表の枠を作って舞台に置く（はじめは閉じている）。
// 戻り値は { layout, update, open, showAway, close, isOpen }
export function createTimeline(app) {
  const root = new PIXI.Container();
  root.visible = false;
  // 枠のうしろを暗くする幕（押すと閉じる）
  const backdrop = new PIXI.Graphics();
  backdrop.eventMode = "static";
  backdrop.cursor = "default";
  const panel = new PIXI.Container();
  panel.eventMode = "static";
  panel.cursor = "default";
  const bg = new PIXI.Graphics();
  const title = makeText({ fontSize: 20, fontWeight: "bold" });
  // 見出しの下の説明の文（幅に収まらなければ折り返す）
  const note = makeText({
    fontSize: 13,
    fill: CONFIG.color.subText,
    wordWrap: true,
    breakWords: true,
  });
  const closeButton = createButton("閉じる", close);
  const heads = ["世界年", "現実の日時", "出来事"].map((name) => {
    const head = makeText({ fontSize: 12, fill: CONFIG.color.subText });
    head.text = name;
    return head;
  });
  const list = new PIXI.Container(); // 行を並べる（mask の中だけ見える）
  const mask = new PIXI.Graphics();
  list.mask = mask;
  const scrollBar = new PIXI.Graphics();
  panel.addChild(bg, title, note, closeButton.view, ...heads);
  panel.addChild(list, mask, scrollBar);
  root.addChild(backdrop, panel);
  app.stage.addChild(root);

  // 押したことを、うしろ（大地の介入）へ届けない
  for (const target of [backdrop, panel]) {
    for (const name of ["pointerdown", "pointertap", "pointermove"]) {
      target.on(name, (event) => event.stopPropagation());
    }
  }
  backdrop.on("pointertap", close);

  let mode = "timeline"; // timeline（年表）か away（留守の間に起きたこと）
  let rows = []; // { view, dot, year, date, text }
  let shown = ""; // 今並べている出来事（変わったときだけ並べ直す）
  let size = { width: 0, height: 0, listTop: 0, listHeight: 0 };
  let contentHeight = 0;
  let scroll = 0; // いちばん上から、どれだけ下へずらしたか
  let drag = null; // 指でなぞっているとき { y, scroll }

  // ----- スクロール -----
  function scrollTo(value) {
    const most = Math.max(0, contentHeight - size.listHeight);
    scroll = Math.max(0, Math.min(most, value));
    list.y = size.listTop - scroll;
    drawScrollBar();
  }

  function drawScrollBar() {
    scrollBar.clear();
    const { width, listTop, listHeight } = size;
    if (contentHeight <= listHeight) return;
    const thumb = Math.max(24, (listHeight * listHeight) / contentHeight);
    const most = contentHeight - listHeight;
    const y = listTop + ((listHeight - thumb) * scroll) / most;
    const x = width - PAD / 2 - BAR / 2;
    scrollBar
      .roundRect(x, listTop, BAR, listHeight, BAR / 2)
      .fill({ color: 0xffffff, alpha: 0.08 })
      .roundRect(x, y, BAR, thumb, BAR / 2)
      .fill({ color: 0xffffff, alpha: 0.4 });
  }

  panel.on("wheel", (event) => {
    event.stopPropagation();
    scrollTo(scroll + event.deltaY);
  });
  panel.on("pointerdown", (event) => {
    const local = panel.toLocal(event.global);
    const inList =
      local.y >= size.listTop && local.y <= size.listTop + size.listHeight;
    if (inList) drag = { y: local.y, scroll };
  });
  panel.on("globalpointermove", (event) => {
    if (!drag) return;
    const local = panel.toLocal(event.global);
    scrollTo(drag.scroll - (local.y - drag.y));
  });
  const stopDrag = () => (drag = null);
  panel.on("pointerup", stopDrag);
  panel.on("pointerupoutside", stopDrag);

  // ----- 行 -----
  // 出来事の行を作り直す（events は history.js の historyAt の結果）
  function build(events) {
    for (const row of list.removeChildren()) row.destroy({ children: true });
    rows = events.map((event) => {
      const view = new PIXI.Container();
      const dot = new PIXI.Graphics().circle(0, 0, DOT).fill(event.color);
      const year = makeText({ fontSize: 14 });
      year.text = formatYearSeason(event.year);
      const date = makeText({ fontSize: 13, fill: CONFIG.color.subText });
      date.text = formatDateTime(new Date(event.t));
      // 出来事の文は、幅に収まらなければ折り返す（日本語は文字の切れ目で折る）
      const text = makeText({
        fontSize: 15,
        wordWrap: true,
        breakWords: true,
      });
      text.text = event.text;
      view.addChild(dot, year, date, text);
      list.addChild(view);
      return { view, dot, year, date, text };
    });
  }

  // 行を、列をそろえて上から並べる（width は行に使える幅）
  function arrange(width) {
    const gap = TL.columnGap;
    const yearWidth = Math.max(
      heads[0].width,
      ...rows.map((r) => r.year.width),
    );
    const dateWidth = Math.max(
      heads[1].width,
      ...rows.map((r) => r.date.width),
    );
    const yearX = DOT * 2 + 6;
    const dateX = yearX + yearWidth + gap;
    const textX = dateX + dateWidth + gap;
    const textWidth = Math.max(80, width - textX);
    let y = 0;
    for (const { view, dot, year, date, text } of rows) {
      if (text.style.wordWrapWidth !== textWidth) {
        text.style.wordWrapWidth = textWidth;
      }
      const line = text.style.fontSize * 1.3; // 1行目の高さ（印と世界年を1行目にそろえる）
      dot.position.set(DOT, line / 2);
      year.position.set(yearX, (line - year.height) / 2);
      date.position.set(dateX, (line - date.height) / 2 + 1);
      text.position.set(textX, 0);
      view.position.set(0, y);
      y += Math.max(line, text.height) + TL.rowGap;
    }
    contentHeight = Math.max(0, y - TL.rowGap);
    // 見出しも列にそろえる
    heads.forEach((head, i) => {
      head.x = PAD + [yearX, dateX, textX][i];
    });
  }

  // ----- 並べ方 -----
  function layout() {
    const screen = app.screen;
    const { margin } = CONFIG.hud;
    const scale = hudScale(screen.width);
    const width = Math.min(TL.width, (screen.width - margin * 2) / scale);
    const most = Math.min(TL.height, (screen.height - margin * 2) / scale);
    backdrop
      .clear()
      .rect(0, 0, screen.width, screen.height)
      .fill({ color: CONFIG.color.panel, alpha: TL.backdropAlpha });
    title.position.set(PAD, PAD);
    closeButton.view.position.set(width - PAD - closeButton.width, PAD - 2);
    const noteWidth = width - PAD * 2;
    if (note.style.wordWrapWidth !== noteWidth) {
      note.style.wordWrapWidth = noteWidth;
    }
    note.position.set(PAD, title.y + title.height + 4);
    const headY = note.y + note.height + 10;
    for (const head of heads) head.y = headY;
    const listTop = headY + heads[0].height + 6;
    list.x = PAD;
    arrange(width - PAD * 2 - BAR - 6);
    // 枠の高さ: 行が少なければ縮め、多ければ上限で止めて、スクロールで見せる
    const height = Math.min(most, listTop + contentHeight + PAD);
    const listHeight = Math.max(40, height - listTop - PAD);
    size = { width, height, listTop, listHeight };
    mask
      .clear()
      .rect(PAD, listTop, width - PAD * 2, listHeight)
      .fill(0xffffff);
    drawPanelBg(bg, width, height, TL.panelAlpha);
    panel.scale.set(scale);
    panel.position.set(
      (screen.width - width * scale) / 2,
      (screen.height - height * scale) / 2,
    );
    scrollTo(scroll);
  }

  // 毎フレーム: 年表を開いているときだけ、出来事を求めて（getEvents）、変わっていたら並べ直す
  function update(getEvents) {
    if (!root.visible || mode !== "timeline") return;
    const events = getEvents();
    const key = events.map((e) => `${e.t}|${e.text}`).join("\n");
    if (key === shown) return;
    shown = key;
    build(events);
    layout();
  }

  // 年表を開く
  function open() {
    mode = "timeline";
    title.text = "年表";
    note.text = "新しい出来事が上";
    root.visible = true;
    scroll = 0;
    shown = ""; // 次のフレームで並べ直す
  }

  // 留守の間に起きたこと（history.js の awayAt の結果）を出す。並べるのは開いたときの1回だけ
  function showAway(away) {
    mode = "away";
    title.text = "留守の間に起きたこと";
    note.text = away.note;
    root.visible = true;
    scroll = 0;
    shown = "";
    build(away.events);
    layout();
  }

  function close() {
    root.visible = false;
    drag = null;
  }

  return { layout, update, open, showAway, close, isOpen: () => root.visible };
}
