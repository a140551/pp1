// 年表: 時代の変わり目・介入・宗教の誕生を、世界年と現実の日時とともに集める（描かずに計算だけ）。
// どれも記録と今の時刻から毎回求め直す（年表の中身を別に保存しない）。
// 「留守の間に起きたこと」（閉じていたあいだの時代の変わり目）も、ここで求める
import { CONFIG } from "./config.js";
import {
  formatDateTime,
  formatDuration,
  realTimeAtWorldYear,
  worldYearAt,
} from "./clock.js";

const TYPES = CONFIG.interventions.types;

// 同じ世界年に起きた出来事の順（介入で宗教が生まれ、時代が変わる）
const ORDER = { act: 0, religion: 1, era: 2 };

// 時代の変わり目: 時代の一覧 periods（civ.js の civilizationAt）の、それぞれの始まり。
// 現実の日時は、速さの記録 speeds から求める（nowMs は今の現実の時刻）
export function eraEvents(periods, nowMs, speeds) {
  return periods.map((period, i) => {
    const { name } = CONFIG.eras[period.era];
    const quality = CONFIG.qualities[period.quality];
    const before = periods[i - 1];
    let text;
    if (!before) text = `人類が生まれた（${name}）`;
    else if (period.era > before.era)
      text = `${name}に入った（${quality.name}）`;
    else text = `${name}に戻った`; // 災いで発展度が下がって、前の時代へ戻った
    return {
      kind: "era",
      year: period.start,
      t: realTimeAtWorldYear(period.start, nowMs, speeds),
      text,
      color: quality.color,
    };
  });
}

// 世界年 worldYear までの年表（新しいものが先）: [{ kind, year, t, text, color }]。
// kind は era（時代の変わり目）・act（介入）・religion（宗教の誕生）、year は世界年、
// t は現実の時刻（ミリ秒）、text は出来事の文、color は年表の印の色。
// acts は雨が続いて起きた洪水も含めた介入（interventions.js の allActs）、
// periods は時代の一覧、religion は宗教の誕生 { t, year }（faith.js の faithAt。まだなら null）
export function historyAt({
  nowMs,
  worldYear,
  speeds,
  acts,
  periods,
  religion,
}) {
  const events = eraEvents(periods, nowMs, speeds);
  for (const act of acts) {
    if (act.year > worldYear) continue;
    // 雨が続いて起きた洪水は、雨の知らせの洪水の文にする
    const text = act.cause ? TYPES.rain.flood.done : TYPES[act.type].done;
    const color = TYPES[act.type].color;
    events.push({ kind: "act", year: act.year, t: act.t, text, color });
  }
  if (religion) {
    events.push({
      kind: "religion",
      year: religion.year,
      t: religion.t,
      text: "神を信じる宗教が生まれた",
      color: CONFIG.faith.colors.good,
    });
  }
  // 新しいものを先にする。同じ世界年なら、あとで起きたもの（時代 → 宗教 → 介入の順）を先に。
  // それも同じなら、あとで足したもの（雨のあとの洪水など）を先に
  return events
    .map((event, index) => ({ event, index }))
    .sort(
      (a, b) =>
        b.event.year - a.event.year ||
        ORDER[b.event.kind] - ORDER[a.event.kind] ||
        b.index - a.index,
    )
    .map(({ event }) => event);
}

// 留守の間に起きたこと: 前に見ていた現実の時刻 from から、今 nowMs までに変わった時代（起きた順）。
// 時代が変わっていなければ（はじめて開いたときも）null。
// 戻り値は { from, events, note }（note は「前に見ていたのは…」の文）
export function awayAt({ from, nowMs, speeds, periods }) {
  if (!(from < nowMs)) return null;
  const events = eraEvents(periods, nowMs, speeds).filter(
    (event) => event.t > from && event.t <= nowMs,
  );
  if (events.length === 0) return null;
  const real = formatDuration(nowMs - from);
  const years = worldYearAt(nowMs, speeds) - worldYearAt(from, speeds);
  const seen = formatDateTime(new Date(from));
  const note = `前に見ていたのは ${seen}。それから 現実の ${real}（この世界で ${years.toFixed(1)}年）がたった`;
  return { from, events, note };
}
