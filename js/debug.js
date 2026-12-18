// 確認用（release の前に外す）: アドレスに ?debug を付けて開いたときだけ、左端に枠を出し、
// 時代・次の発明・季節へ飛ぶボタンと、最初からやり直すボタンを並べる。
// 記録は、本当の記録とは別のキーに保存する（store.js）。
// 飛ぶときは、確認用の記録の「倍率の記録」を書き換えて、今の時刻（Date）での世界年が
// 目的の年になるようにする。そのあとは、ふだんどおり記録と Date から計算して進む
import { CONFIG } from "./config.js";
import { MS_PER_YEAR, getNow, rateAt, worldYearAt } from "./clock.js";
import { civEffects } from "./interventions.js";
import { clearDebugRecords, rewriteRecords } from "./store.js";
import { createButton, drawPanelBg, makeText, setText } from "./draw.js";

const PADDING = 10; // 枠の内側の余白
const GAP = 6; // ボタンのあいだ
const LABEL_WIDTH = 42; // 行の名前（「時代」など）の幅
const ROW_WIDTH = 250; // ボタンを並べる幅（これを超えたら次の行へ）
const JUMP_MS = 3600000; // 飛ぶとき、ゲームの開始を今の1時間前にする（現実のミリ秒）

// 季節のまんなかの日（1月1日から数えた日。春 4月中ごろ・夏 7月中ごろ・秋 10月中ごろ・冬 1月中ごろ）
const SEASON_DAYS = [
  { name: "春", day: 105 },
  { name: "夏", day: 197 },
  { name: "秋", day: 288 },
  { name: "冬", day: 15 },
];

// 年 year を「12,345年」の形にする
function yearText(year) {
  return `${Math.floor(year).toLocaleString("ja-JP")}年`;
}

// 確認用の枠を作って舞台に置く。records は確認用の記録（main.js が開いたもの）。
// 戻り値は { layout(top) }（top は枠を置く高さ）
export function createDebug(app, records) {
  const panel = new PIXI.Container();
  const bg = new PIXI.Graphics();
  // 枠の上を押しても、世界を動かしたり介入を起こしたりしない
  bg.eventMode = "static";
  const title = makeText({ fontSize: 14, fontWeight: "bold", fill: 0xffd98a });
  title.text = "確認用（本当の記録とは別）";
  const status = makeText({
    fontSize: 12,
    fill: CONFIG.color.subText,
    wordWrap: true,
    breakWords: true,
    wordWrapWidth: LABEL_WIDTH + ROW_WIDTH,
  });
  status.text = "ボタンを押すと、その時点へ飛ぶ";
  panel.addChild(bg, title, status);
  app.stage.addChild(panel);

  let top = 0; // 枠を置く高さ

  // 知らせの文を出し、枠の大きさを合わせ直す
  function say(text) {
    setText(status, text);
    layout(top);
  }

  // 介入のない記録で求めた、研究のたどり方（時代の変わり目と発明の時点）。
  // 飛ぶと確認用の介入の記録は消えるので、介入のないものを使う
  const research = civEffects([]).research;

  // 今の時刻での世界年が year になるように記録を書き換える（介入と宗教の記録は消す）。
  // rate は飛んだあとの倍率
  function jumpTo(year, rate) {
    const nowMs = getNow().getTime();
    const first = nowMs - JUMP_MS;
    rewriteRecords(records, {
      firstOpened: first,
      rates: [
        { t: first, rate: (year * MS_PER_YEAR) / JUMP_MS },
        { t: nowMs, rate },
      ],
      interventions: [],
      religion: undefined,
      lastSeen: nowMs,
    });
  }

  // 今の倍率と世界年
  function current() {
    const nowMs = getNow().getTime();
    return {
      rate: rateAt(nowMs, records.rates),
      year: worldYearAt(nowMs, records.rates),
    };
  }

  // 時代 index に入った直後（1年後）へ飛ぶ。倍率は今のまま
  function toEra(index) {
    const era = research.eras.find((e) => e.era === index);
    if (!era) return;
    const year = era.start + 1;
    jumpTo(year, current().rate);
    say(`${CONFIG.eras[index].name}に入った直後（${yearText(year)}）へ飛んだ`);
  }

  // 次の技術を発明した直後へ飛ぶ。倍率は今のまま
  function toNextInvention() {
    const { rate, year } = current();
    const next = research.inventions.find((inv) => inv.at > year + 0.001);
    if (!next) {
      say("もう発明する技術がない");
      return;
    }
    jumpTo(next.at + 0.01, rate);
    say(`「${next.tech.name}」を発明した直後（${yearText(next.at)}）へ飛んだ`);
  }

  // 今の年のその季節のまんなかの日の正午へ飛ぶ（昼の見え方で確かめる）。季節の色が止まらないよう、倍率を1倍にする
  function toSeason({ name, day }) {
    const year = Math.floor(current().year) + (day + 0.5) / 365;
    jumpTo(year, 1);
    say(`${yearText(year)}の${name}へ飛んだ（倍率 1倍）`);
  }

  // 確認用の記録を消して、開き直す（新しい乱数の種で、人類誕生からやり直す）
  function restart() {
    clearDebugRecords();
    location.reload();
  }

  // 行: 名前と、ボタンの並び
  const rows = [
    {
      label: "時代",
      buttons: CONFIG.eras.map((era, i) =>
        createButton(era.name.replace("時代", ""), () => toEra(i)),
      ),
    },
    { label: "発明", buttons: [createButton("次の発明へ", toNextInvention)] },
    {
      label: "季節",
      buttons: SEASON_DAYS.map((season) =>
        createButton(season.name, () => toSeason(season)),
      ),
    },
    {
      label: "",
      buttons: [createButton("最初から（別の世界）", restart)],
    },
  ];
  for (const row of rows) {
    row.text = makeText({ fontSize: 13, fill: CONFIG.color.subText });
    row.text.text = row.label;
    panel.addChild(row.text, ...row.buttons.map((button) => button.view));
  }

  // 中身を並べ、枠を描く。newTop は枠を置く高さ
  function layout(newTop) {
    top = newTop;
    let y = PADDING;
    title.position.set(PADDING, y);
    y += title.height + GAP;
    for (const row of rows) {
      row.text.position.set(PADDING, y + 4);
      let x = PADDING + LABEL_WIDTH;
      let rowHeight = 0;
      for (const button of row.buttons) {
        if (x + button.width > PADDING + LABEL_WIDTH + ROW_WIDTH) {
          x = PADDING + LABEL_WIDTH;
          y += rowHeight + GAP;
          rowHeight = 0;
        }
        button.view.position.set(x, y);
        x += button.width + GAP;
        rowHeight = Math.max(rowHeight, button.height);
      }
      y += rowHeight + GAP;
    }
    status.position.set(PADDING, y);
    y += status.height + PADDING;
    drawPanelBg(bg, PADDING * 2 + LABEL_WIDTH + ROW_WIDTH, y);
    panel.position.set(CONFIG.hud.margin, top + 12);
  }

  return { layout };
}
