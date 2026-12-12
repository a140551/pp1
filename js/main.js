// 神の視点で見守る人類史（入口: 全体を組み立てるだけ。細かい処理はほかのファイル）
// ・画面に見せるものは、文字も含めてすべて PixiJS の部品で作り、舞台（stage）に置く
// ・時刻は毎フレーム Date から取る（フレーム数を足し上げて時間を進めない）
// ・世界年は「倍率の記録」と今の時刻から、文明（発展の時間・技術・時代）はそれと「介入の記録」から、
//   神の力は「最初に開いた時刻と介入の記録」と今の時刻から、毎フレーム計算し直す。
//   世界年 ＝ Σ（区間の現実の長さ × その区間の倍率）（clock.js）
import { CONFIG } from "./config.js";
import { addRate, openRecords, setLastSeen, setReligion } from "./store.js";
import {
  getNow,
  hoursOfYear,
  rateAt,
  seasonPhase,
  seasonShown,
  worldYearAt,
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
  // ページを開いたら、まず記録（倍率と介入）を読む（なければ作る）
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
  // 時の速さのスライダーで変えた倍率は、変えた現実の時刻 t とともに倍率の記録に足す
  const ui = createUi(app, {
    world,
    act: (type, u, v) => intervene(records, type, u, v, getNow().getTime()),
    changeRate: (rate, t) => addRate(records, { t, rate }),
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

  // 毎フレーム（1秒に約60回）: Date から今の時刻を取り、倍率の記録から世界年を、
  // それと介入の記録から文明（発展の時間・技術・時代）・神の評判・神殿を、
  // 今の時刻と記録から神の力を計算して、表示を更新する
  function update() {
    const now = getNow();
    const nowMs = now.getTime();
    const rates = records.rates;
    const rate = rateAt(nowMs, rates); // 今の倍率
    const worldYear = worldYearAt(nowMs, rates); // 世界年
    // 記録した介入（時点を付けたもの）と、雨が続いて起きた洪水
    const acts = allActs(records.interventions, rates);
    const effects = civEffects(acts); // 介入と、それで建った神殿の、文明への影響
    const { eras } = effects.research; // 時代の移り変わり
    const hours = hoursOfYear(worldYear, eras); // 発展の時間
    const civ = civilizationAt(hours, effects);
    const faith = faithAt(hours, acts);
    // 宗教が生まれたら、その現実の時刻を記録する（年表に出すため）
    if (faith.religion && !records.religion) {
      setReligion(records, { t: faith.religion.t });
    }
    const power = powerAt(nowMs, records, acts, eras); // 神の力（現実の時間でたまる）
    const ruins = ruinsAt(acts, civ); // 焼けたり壊れたりして、まだ建て直されていない建物
    sky.update(faith.reputation);
    // 季節: 世界年の暦の月日から決める、季節のめぐりの進み具合
    // （めぐりが速すぎて見えないときは null。夏の色で止める）
    const season = seasonShown(rate) ? seasonPhase(worldYear) : null;
    world.update({
      nowMs,
      hours,
      season,
      civ,
      acts,
      ruins,
      faith,
      templeTimes: effects.temples,
    });
    hud.update({ now, nowMs, rate, worldYear, civ, ruined: ruins.size, faith });
    ui.update(nowMs, civ, rate, power);
    // 年表と技術の一覧は、開いているときだけ中身を集める
    timeline.update((mode) =>
      mode === "tech"
        ? techBook({ civ, nowMs, rate, rates })
        : historyAt({ nowMs, rates, acts, civ, religion: faith.religion }),
    );
    // 開いて最初のフレームで、前に見ていた時刻から今までに時代が変わったり技術を発明したり
    // していたら、「留守の間に起きたこと」を出す
    if (!awayChecked) {
      awayChecked = true;
      const away = awayAt({ from: lastSeen, nowMs, rates, civ });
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
