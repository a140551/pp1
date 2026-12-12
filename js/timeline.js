// 年表の枠: 画面の真ん中に開き、行を並べる（すべて PixiJS で描く）。3つの使い方がある:
// ・年表（timeline）: 出来事を新しい順に
// ・技術の一覧（tech）: 時代ごとに、制度の説明と技術を（開いたときは今の時代の見出しを上に見せる）
// ・留守の間に起きたこと（away）: 開いたときに、閉じていたあいだの時代の変わり目と技術の発明を
// 1行に、印・世界年・現実の日時・文を並べる。枠の外か「閉じる」を押すと閉じる。
// 行が多いときは、ホイールか、指でなぞってスクロールする。
// 開いているあいだは、押したことが大地（介入）まで届かないようにする
import { CONFIG } from "./config.js";
import { formatDateTime, formatWorldDate } from "./clock.js";
import {
  createButton,
  drawPanelBg,
  hudScale,
  makeText,
  setText,
} from "./draw.js";

const TL = CONFIG.timeline;
const PAD = CONFIG.hud.padding;
const DOT = 4.5; // 印の丸の半径
const BAR = 4; // スクロールの棒の幅

// 使い方ごとの、見出しと列の名前
const MODES = {
  timeline: {
    title: "年表",
    note: "新しい出来事が上",
    heads: ["世界年", "現実の日時", "出来事"],
  },
  tech: {
    title: "技術と制度",
    note: "技術を発明すると生産力が上がり、核の技術を発明すると次の時代に進む。次に研究する技術は、介入から生まれた人々の関心で決まる",
    heads: ["発明", "現実の日時", "技術と制度"],
  },
  away: {
    title: "留守の間に起きたこと",
    note: "",
    heads: ["世界年", "現実の日時", "出来事"],
  },
};

// 行の中身を文字にする。entry は history.js の出来事（world は世界年、t は現実の時刻）か、
// 書いてある文字（yearText・dateText）を持つ行（tech.js の techBook）
function cellsOf(entry) {
  return {
    year: entry.yearText ?? formatWorldDate(entry.world),
    date: entry.dateText ?? formatDateTime(new Date(entry.t)),
    text: entry.text,
  };
}

// 年表の枠を作って舞台に置く（はじめは閉じている）。
// 戻り値は { layout, update, open, openTech, showAway, close, isOpen }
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
  const heads = [0, 1, 2].map(() =>
    makeText({ fontSize: 12, fill: CONFIG.color.subText }),
  );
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

  let mode = "timeline";
  let rows = []; // { view, dot, year, date, text, strong, focus }
  let shown = null; // 今並べている行の中身（変わったときだけ書き直す）
  let size = { width: 0, height: 0, listTop: 0, listHeight: 0 };
  let contentHeight = 0;
  let scroll = 0; // いちばん上から、どれだけ下へずらしたか
  let drag = null; // 指でなぞっているとき { y, scroll }
  let focusPending = false; // 次に並べたら、focus の行を上に見せる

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
  // 1行を作る。strong の行（技術の一覧の、時代の見出し）は、文を太く、印の色で書く
  function makeRow(entry) {
    const view = new PIXI.Container();
    const dot = new PIXI.Graphics();
    const year = makeText({ fontSize: 14 });
    const date = makeText({ fontSize: 13, fill: CONFIG.color.subText });
    // 文は、幅に収まらなければ折り返す（日本語は文字の切れ目で折る）
    const text = makeText({
      fontSize: entry.strong ? 17 : 15,
      fontWeight: entry.strong ? "bold" : "normal",
      wordWrap: true,
      breakWords: true,
    });
    view.addChild(dot, year, date, text);
    list.addChild(view);
    return { view, dot, year, date, text, strong: Boolean(entry.strong) };
  }

  // 行の中身を entries に合わせる。行の数と形が同じなら文字だけを書き換え、
  // 違えば作り直す。戻り値は、何か変わったか
  function sync(entries) {
    const same =
      rows.length === entries.length &&
      rows.every((row, i) => row.strong === Boolean(entries[i].strong));
    if (!same) {
      for (const row of list.removeChildren()) row.destroy({ children: true });
      rows = entries.map(makeRow);
    }
    let changed = !same;
    entries.forEach((entry, i) => {
      const row = rows[i];
      const cells = cellsOf(entry);
      changed = setText(row.year, cells.year) || changed;
      changed = setText(row.date, cells.date) || changed;
      changed = setText(row.text, cells.text) || changed;
      row.focus = Boolean(entry.focus);
      if (row.color !== entry.color) {
        row.color = entry.color;
        row.dot.clear().circle(0, 0, DOT).fill(entry.color);
        if (row.strong) row.text.style.fill = entry.color;
      }
    });
    return changed;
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
    for (const row of rows) {
      const { view, dot, year, date, text } = row;
      if (text.style.wordWrapWidth !== textWidth) {
        text.style.wordWrapWidth = textWidth;
      }
      const line = text.style.fontSize * 1.3; // 1行目の高さ（印と世界年を1行目にそろえる）
      dot.position.set(DOT, line / 2);
      year.position.set(yearX, (line - year.height) / 2);
      date.position.set(dateX, (line - date.height) / 2 + 1);
      text.position.set(textX, 0);
      // 時代の見出しの前は、少しあける
      if (row.strong && y > 0) y += TL.rowGap * 2;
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
    // 開いたばかりなら、focus の行（今の時代の見出し）を上に見せる
    if (focusPending) {
      const focused = rows.find((row) => row.focus);
      if (focused) scroll = focused.view.y;
      focusPending = false;
    }
    scrollTo(scroll);
  }

  // 毎フレーム: 年表か技術の一覧を開いているときだけ、行の中身を求めて
  // （getEntries(mode)。年表は history.js の historyAt、技術の一覧は tech.js の techBook）、
  // 変わっていたら書き直す
  function update(getEntries) {
    if (!root.visible || mode === "away") return;
    const entries = getEntries(mode);
    const key = entries
      .map((e) => `${e.t}|${e.yearText}|${e.dateText}|${e.text}`)
      .join("\n");
    if (key === shown) return;
    shown = key;
    if (sync(entries)) layout();
  }

  // 使い方 next で開く（中身は次のフレームで並べる）
  function openAs(next) {
    mode = next;
    const { title: name, note: text, heads: names } = MODES[next];
    title.text = name;
    note.text = text;
    heads.forEach((head, i) => (head.text = names[i]));
    root.visible = true;
    scroll = 0;
    shown = null;
    focusPending = next === "tech";
  }

  // 年表を開く
  function open() {
    openAs("timeline");
  }

  // 技術の一覧を開く
  function openTech() {
    openAs("tech");
  }

  // 留守の間に起きたこと（history.js の awayAt の結果）を出す。並べるのは開いたときの1回だけ
  function showAway(away) {
    openAs("away");
    note.text = away.note;
    sync(away.events);
    layout();
  }

  function close() {
    root.visible = false;
    drag = null;
  }

  return {
    layout,
    update,
    open,
    openTech,
    showAway,
    close,
    isOpen: () => root.visible,
  };
}
