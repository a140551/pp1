// 年表: 時代の変わり目・技術の発明・介入・宗教の誕生を、世界年と現実の日時とともに集める
// （描かずに計算だけ）。どれも記録と今の時刻から毎回求め直す（年表の中身を別に保存しない）。
// 「留守の間に起きたこと」（閉じていたあいだの時代の変わり目と技術の発明）も、ここで求める。
// year は歩み、world は画面に出す世界年（civ.js の yearOf で歩みから直す）
import { CONFIG } from "./config.js";
import {
  formatDateTime,
  formatDuration,
  formatYears,
  realTimeAtWorldYear,
  worldYearAt,
} from "./clock.js";

const TYPES = CONFIG.interventions.types;

// 同じ歩みに起きた出来事の順（介入で宗教が生まれ、技術を発明し、時代が変わる）
const ORDER = { act: 0, religion: 1, tech: 2, era: 3 };

// 時代の変わり目: 時代の一覧 periods（civ.js の civilizationAt）の、それぞれの始まり。
// 現実の日時は、速さの記録 speeds から求める（nowMs は今の現実の時刻）
function eraEvents(civ, nowMs, speeds) {
  return civ.periods.map((period, i) => {
    const { name } = CONFIG.eras[period.era];
    const quality = CONFIG.qualities[period.quality];
    const text =
      i === 0
        ? `人類が生まれた（${name}）`
        : `${name}に入った（${quality.name}）`;
    return {
      kind: "era",
      year: period.start,
      world: civ.yearOf(period.start),
      t: realTimeAtWorldYear(period.start, nowMs, speeds),
      text,
      color: quality.color,
    };
  });
}

// 技術の発明（今までに発明したもの）
function techEvents(civ, nowMs, speeds) {
  return civ.inventions.map(({ tech, year }) => ({
    kind: "tech",
    year,
    world: civ.yearOf(year),
    t: realTimeAtWorldYear(year, nowMs, speeds),
    text: `${tech.name}を発明した`,
    color: CONFIG.techs.color,
  }));
}

// 新しいものを先にする。同じ歩みなら、あとで起きたもの（時代 → 技術 → 宗教 → 介入の順）を先に。
// それも同じなら、あとで足したもの（雨のあとの洪水・あとで発明した技術など）を先に
function newestFirst(events) {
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

// 今（civ の歩み）までの年表（新しいものが先）: [{ kind, year, world, t, text, color }]。
// kind は era（時代の変わり目）・tech（技術の発明）・act（介入）・religion（宗教の誕生）、
// t は現実の時刻（ミリ秒）、text は出来事の文、color は年表の印の色。
// acts は雨が続いて起きた洪水も含めた介入（interventions.js の allActs）、
// civ は今の文明（civ.js の civilizationAt）、
// religion は宗教の誕生 { t, year }（faith.js の faithAt。まだなら null）
export function historyAt({ nowMs, speeds, acts, civ, religion }) {
  const events = [
    ...eraEvents(civ, nowMs, speeds),
    ...techEvents(civ, nowMs, speeds),
  ];
  for (const act of acts) {
    if (act.year > civ.worldYear) continue;
    // 雨が続いて起きた洪水は、雨の知らせの洪水の文にする
    const text = act.cause ? TYPES.rain.flood.done : TYPES[act.type].done;
    const color = TYPES[act.type].color;
    const world = civ.yearOf(act.year);
    events.push({ kind: "act", year: act.year, world, t: act.t, text, color });
  }
  if (religion) {
    events.push({
      kind: "religion",
      year: religion.year,
      world: civ.yearOf(religion.year),
      t: religion.t,
      text: "神を信じる宗教が生まれた",
      color: CONFIG.faith.colors.good,
    });
  }
  return newestFirst(events);
}

// 留守の間に起きたこと: 前に見ていた現実の時刻 from から、今 nowMs までの
// 時代の変わり目と技術の発明（起きた順）。何もなければ（はじめて開いたときも）null。
// 戻り値は { from, events, note }（note は「前に見ていたのは…」の文）
export function awayAt({ from, nowMs, speeds, civ }) {
  if (!(from < nowMs)) return null;
  const events = newestFirst([
    ...eraEvents(civ, nowMs, speeds),
    ...techEvents(civ, nowMs, speeds),
  ])
    .filter((event) => event.t > from && event.t <= nowMs)
    .reverse();
  if (events.length === 0) return null;
  const real = formatDuration(nowMs - from);
  const years = formatYears(
    civ.yearOf(civ.worldYear) - civ.yearOf(worldYearAt(from, speeds)),
  );
  const seen = formatDateTime(new Date(from));
  const note = `前に見ていたのは ${seen}。それから 現実の ${real}（この世界で ${years}）がたった`;
  return { from, events, note };
}
