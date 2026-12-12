// 神の視点で見守る人類史（入口: 全体を組み立てるだけ。細かい処理はほかのファイル）
// ・画面に見せるものは、文字も含めてすべて PixiJS の部品で作り、舞台（stage）に置く
// ・時刻は毎フレーム Date から取る（フレーム数を足し上げて時間を進めない）
// ・歩みは「速さの記録」と今の時刻から、文明（技術・時代・世界年）は歩みと「介入の記録」から、
//   神の力は「最初に開いた時刻と介入の記録」と今の時刻から、毎フレーム計算し直す
import { CONFIG } from "./config.js";
import { addSpeed, openRecords, setLastSeen, setReligion } from "./store.js";
import {
  getNow,
  rateAt,
  seasonShown,
  worldYearAt,
  yearProgress,
} from "./clock.js";
import { civilizationAt } from "./civ.js";
import { allActs, civEffects, intervene, ruinsAt } from "./interventions.js";
import { faithAt } from "./faith.js";
import { powerAt } from "./power.js";
import { awayAt, historyAt } from "./history.js";
import { techBook } from "./tech.js";
import { createSky } from "./draw.js";
import { createWorld } from "./world.js";
import { createHud } from "./hud.js";
import { createUi } from "./ui.js";
import { createTimeline } from "./timeline.js";

async function main() {
  // ページを開いたら、まず記録（速さと介入）を読む（なければ作る）
  const records = openRecords(getNow().getTime());
  // 前に見ていた現実の時刻（はじめて開いたときは、ない）。「留守の間に起きたこと」に使う
  const lastSeen = records.lastSeen;
  let awayChecked = false;

  const app = new PIXI.Application();
  await app.init({
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
    background: CONFIG.color.skyTop,
  });
  document.body.appendChild(app.canvas);

  // 舞台に置く順（あとに置いたものが手前に見える）
  const sky = createSky(app);
  const world = createWorld(app);
  const hud = createHud(app, records);
  // 下の枠: 選んだ介入を、大地をクリックした場所で、その時の現実の時刻に起こす。
  // 速さのスライダーで変えた倍率は、変えた現実の時刻 t とともに速さの記録に足す
  const ui = createUi(app, {
    world,
    act: (type, u, v) => intervene(records, type, u, v, getNow().getTime()),
    changeRate: (rate, t) => addSpeed(records, { t, rate }),
    openTimeline: () => timeline.open(),
    openTech: () => timeline.openTech(),
  });
  // 年表と技術の一覧（いちばん手前。開いているあいだは、ほかを押せない）
  const timeline = createTimeline(app);

  // 画面の大きさが変わったら、並べ直す。
  // 世界の地平線は上の表示の下に置き、空は地平線まで描く
  let hudBottom = 0;
  function layout() {
    hud.layout();
    hudBottom = hud.bottom();
    sky.layout(world.layout(hudBottom));
    ui.layout();
    timeline.layout();
  }

  // 毎フレーム（1秒に約60回）: Date から今の時刻を取り、速さの記録から歩みを、
  // 歩みと介入の記録から文明（技術・時代・世界年）・神の評判・神殿を、
  // 今の時刻と記録から神の力を計算して、表示を更新する
  function update() {
    const now = getNow();
    const nowMs = now.getTime();
    const worldYear = worldYearAt(nowMs, records.speeds);
    const rate = rateAt(nowMs, records.speeds);
    const acts = allActs(records.interventions); // 記録した介入と、雨が続いて起きた洪水
    const effects = civEffects(acts); // 介入と、それで建った神殿の、文明への影響
    const civ = civilizationAt(worldYear, effects);
    const faith = faithAt(worldYear, acts);
    // 宗教が生まれたら、その時刻と歩みを記録する（年表に出すため）
    if (faith.religion && !records.religion) {
      setReligion(records, faith.religion);
    }
    const power = powerAt(nowMs, records, acts); // 神の力（現実の時間でたまる）
    const ruins = ruinsAt(acts, civ); // 焼けたり壊れたりして、まだ建て直されていない建物
    sky.update(faith.reputation);
    // 季節: 世界年の小数部分（めぐりが速すぎて見えないときは null。夏の色で止める）
    const season = seasonShown(rate, civ.flow)
      ? yearProgress(civ.yearOf(worldYear))
      : null;
    world.update({
      nowMs,
      worldYear,
      season,
      civ,
      acts,
      ruins,
      faith,
      templeYears: effects.temples,
    });
    hud.update({ now, nowMs, rate, civ, ruined: ruins.size, faith });
    ui.update(nowMs, civ, rate, power);
    // 年表と技術の一覧は、開いているときだけ中身を集める
    const speeds = records.speeds;
    timeline.update((mode) =>
      mode === "tech"
        ? techBook({ civ, nowMs, rate, speeds })
        : historyAt({ nowMs, speeds, acts, civ, religion: faith.religion }),
    );
    // 開いて最初のフレームで、前に見ていた時刻から今までに時代が変わったり技術を発明したり
    // していたら、「留守の間に起きたこと」を出す
    if (!awayChecked) {
      awayChecked = true;
      const away = awayAt({ from: lastSeen, nowMs, speeds, civ });
      if (away) timeline.showAway(away);
    }
    // 最後に見ていた時刻を、ときどき保存する（閉じたときに保存できなかった場合のため）
    if (!(nowMs - records.lastSeen < CONFIG.timeline.lastSeenEveryMs)) {
      setLastSeen(records, nowMs);
    }
    // 上の表示が下に伸びたら、並べ直して地平線を下げる
    // （縮んだときは、地平線が上下に揺れないよう、画面の大きさが変わるまでそのまま）
    if (hud.bottom() > hudBottom) layout();
  }

  update();
  layout();
  app.renderer.on("resize", layout);
  app.ticker.add(update);
  // ページを閉じるときと裏に回すときにも、最後に見ていた時刻を保存する
  const keepLastSeen = () => setLastSeen(records, getNow().getTime());
  window.addEventListener("pagehide", keepLastSeen);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") keepLastSeen();
  });
}

main();
