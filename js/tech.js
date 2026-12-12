// 技術: 発展度（生産力の積み重ね）の伸びと、技術を発明する順番と時期、
// それで決まる時代と大地の見た目の移り変わりを計算する（描かずに計算だけ）。
// 技術の一覧の枠に並べる行（techBook）もここで作る。
// 時点と長さは、すべて発展の時間（時間。世界年を時代の年数で割ったもの。clock.js）。
// どれも介入の記録から毎回計算し直す（発明したことを別に保存しない）
import { CONFIG } from "./config.js";
import {
  MS_PER_YEAR,
  formatDateTime,
  formatDuration,
  formatWorldDate,
  realTimeAt,
} from "./clock.js";

const TECH = CONFIG.techs;
export const TECHS = TECH.list;

// ----- 発展度 -----
// 発展度は1時間で1ずつ伸び、介入による増減 changes（{ start, end, amount }）を足す。
// start と end が同じなら、その時点で一度に増える（恵みの上乗せ）。
// 違うなら、そのあいだに少しずつ増減する（災いのあいだは、伸びが鈍る）。
// 伸びは1時間で minRate より遅くしないので、発展度は減らない

// 区切り a〜b のあいだの、1時間あたりの伸び
function slopeBetween(a, b, changes) {
  let slope = 1;
  for (const c of changes) {
    if (c.start < c.end && c.start <= a && b <= c.end) {
      slope += c.amount / (c.end - c.start);
    }
  }
  return Math.max(TECH.minRate, slope);
}

// 発展度の伸び方: 区切りごとの { a, b, dev, slope }（dev は a の時点の発展度で、
// a ちょうどの一度の増加も含める。最後の区切りの b は Infinity）
export function developmentProfile(changes) {
  const marks = new Set([0]);
  for (const c of changes) {
    if (c.start > 0) marks.add(c.start);
    if (c.end > 0) marks.add(c.end);
  }
  const points = [...marks].sort((p, q) => p - q);
  // 時点 h ちょうどの、一度の増加
  const jump = (h) =>
    changes.reduce(
      (sum, c) =>
        c.start === c.end && Math.max(0, c.start) === h
          ? sum + Math.max(0, c.amount)
          : sum,
      0,
    );
  const segments = [];
  let dev = 0;
  points.forEach((a, i) => {
    const b = i + 1 < points.length ? points[i + 1] : Infinity;
    dev += jump(a);
    const slope = slopeBetween(a, b, changes);
    segments.push({ a, b, dev, slope });
    if (b !== Infinity) dev += slope * (b - a);
  });
  return segments;
}

// 時点 h の発展度
export function developmentAt(profile, h) {
  let segment = null;
  for (const s of profile) {
    if (s.a > h) break;
    segment = s;
  }
  if (!segment) return 0;
  return segment.dev + segment.slope * (h - segment.a);
}

// 発展度が d に届く、いちばん早い時点
function timeOfDevelopment(profile, d) {
  for (const s of profile) {
    if (s.dev >= d) return s.a;
    const end = s.b === Infinity ? Infinity : s.dev + s.slope * (s.b - s.a);
    if (d <= end) return s.a + (d - s.dev) / s.slope;
  }
  return Infinity;
}

// ----- 技術 -----

// 時点 h の、人々の関心: { 向き: 強さ }。介入から生まれ、interestHalfLife（時間）で半分になる。
// interests は [{ at, tags: { 向き: 強さ } }]（interventions.js の civEffects）
function interestAt(interests, h) {
  const sum = {};
  for (const { at, tags } of interests) {
    if (at > h) continue;
    const k = 0.5 ** ((h - at) / TECH.interestHalfLife);
    for (const [tag, weight] of Object.entries(tags)) {
      sum[tag] = (sum[tag] ?? 0) + weight * k;
    }
  }
  return sum;
}

// 時代 era で、次に研究する技術（なければ null）。
// 前提の技術をすべて発明したもののうち、関心がいちばん高いもの（同じなら一覧の順）。
// 核の技術は、その時代のほかの技術をすべて発明したあとにだけ研究する
function chooseTech(era, done, interest) {
  const left = TECHS.filter((t) => t.era === era && !done.has(t.id));
  const others = left.filter((t) => !t.core);
  const pool = (others.length > 0 ? others : left).filter((t) =>
    t.needs.every((id) => done.has(id)),
  );
  let best = null;
  let bestScore = -Infinity;
  for (const tech of pool) {
    const score = tech.tags.reduce((s, tag) => s + (interest[tag] ?? 0), 0);
    if (score > bestScore) {
      best = tech;
      bestScore = score;
    }
  }
  return best;
}

// 技術の研究をはじめから終わりまでたどる（今より先は、これ以上介入がないときの見込み）。
// effects は介入の影響（interventions.js の civEffects）のうち changes（発展度の増減）と
// interests（関心）を使う。戻り値は
// { profile（発展度の伸び方）, inventions（[{ tech, at, start }]。発明した順。
//   at は発明した時点、start は研究を始めた時点）, eras（[{ era, start }]）, looks（[{ look, start }]） }
export function researchAt(effects = {}) {
  const profile = developmentProfile(effects.changes ?? []);
  const interests = effects.interests ?? [];
  const done = new Set();
  const inventions = [];
  const eras = [{ era: 0, start: 0 }];
  const looks = [{ look: CONFIG.eras[0].look, start: 0 }];
  const raiseLook = (look, start) => {
    const last = looks[looks.length - 1];
    if (look <= last.look) return;
    if (last.start === start) last.look = look;
    else looks.push({ look, start });
  };
  let era = 0;
  let spent = 0; // これまでに研究した技術の、必要な発展度の合計
  let time = 0; // 次の技術の研究を始める時点
  for (;;) {
    const tech = chooseTech(era, done, interestAt(interests, time));
    if (!tech) break;
    spent += tech.cost;
    const at = Math.max(time, timeOfDevelopment(profile, spent));
    done.add(tech.id);
    inventions.push({ tech, at, start: time });
    time = at;
    if (tech.core && CONFIG.eras[era + 1]) {
      era++;
      eras.push({ era, start: at });
      raiseLook(CONFIG.eras[era].look, at);
    }
    if (tech.look !== undefined) raiseLook(tech.look, at);
  }
  return { profile, inventions, eras, looks };
}

// 移り変わり list（[{ start, … }]。start の順）のうち、時点 h のもの
// （h ちょうどに変わったなら、変わったあと）
export function stageAt(list, h) {
  let found = list[0];
  for (const item of list) {
    if (item.start > h) break;
    found = item;
  }
  return found;
}

// 時代 era の技術の、必要な発展度の合計
export function eraCost(era) {
  return TECHS.filter((t) => t.era === era).reduce((s, t) => s + t.cost, 0);
}

// 時代 era に入るまでに使う発展度（前の時代までの技術の、必要な発展度の合計）
export function costBefore(era) {
  return TECHS.filter((t) => t.era < era).reduce((s, t) => s + t.cost, 0);
}

// ----- 技術の一覧（timeline.js の枠に並べる行） -----

const DIM = 0x5b6478; // まだの技術と、まだ来ていない時代の印の色

// 技術の名前と説明。例: 鉄の犂（核の技術）― 鉄の犂で深く耕し、…
function techLine(tech) {
  const core = tech.core ? "（核の技術）" : "";
  return `${tech.name}${core} ― ${tech.note}`;
}

// まだの技術の前提。例: （前提：火の利用・土器）
function needsLine(tech) {
  if (tech.core) return "（前提：この時代のほかの技術すべて）";
  if (tech.needs.length === 0) return "";
  const names = tech.needs.map((id) => TECHS.find((t) => t.id === id).name);
  return `（前提：${names.join("・")}）`;
}

// 技術の一覧の行: 時代ごとに、見出し（時代と段階）・制度の説明・技術。
// 発明した技術は発明した世界年と現実の日時、研究中の技術は進み具合と現実の残り時間、
// まだの技術は前提の技術を出す。今の時代の見出しには focus を付ける（開いたとき上に見せる）。
// 行は { color, yearText, dateText, text, strong（見出し）, focus }。
// civ は今の文明（civ.js の civilizationAt）、rate は今の倍率、rates は倍率の記録
export function techBook({ civ, nowMs, rate, rates }) {
  const entries = [];
  const realDate = (h) =>
    formatDateTime(new Date(realTimeAt(h, nowMs, rates, civ.research.eras)));
  const invented = new Map(civ.inventions.map((i) => [i.tech.id, i]));
  const spent = civ.inventions.reduce((s, i) => s + i.tech.cost, 0);
  const researching = civ.next?.tech ?? null;
  CONFIG.eras.forEach((era, e) => {
    const period = civ.periods.find((p) => p.era === e);
    const now = e === civ.current.era;
    let color = DIM;
    if (period) color = now ? CONFIG.faith.colors.good : CONFIG.color.text;
    entries.push({
      color,
      strong: true,
      focus: now,
      yearText: period ? formatWorldDate(civ.yearOf(period.start)) : "",
      dateText: period ? realDate(period.start) : "",
      text: `${era.name}（${era.stage}）${now ? "　今の時代" : ""}`,
    });
    for (const { name, text } of era.institutions) {
      entries.push({
        color: period ? CONFIG.color.subText : DIM,
        yearText: "制度",
        dateText: "",
        text: `${name}：${text}`,
      });
    }
    // 発明した順、研究中、まだの技術（一覧の順）に並べる
    const techs = TECHS.filter((t) => t.era === e);
    const ordered = [
      ...civ.inventions.filter((i) => i.tech.era === e).map((i) => i.tech),
      ...(researching && researching.era === e ? [researching] : []),
      ...techs.filter((t) => !invented.has(t.id) && t !== researching),
    ];
    for (const tech of ordered) {
      const done = invented.get(tech.id);
      if (done) {
        entries.push({
          color: CONFIG.techs.color,
          yearText: formatWorldDate(civ.yearOf(done.at)),
          dateText: realDate(done.at),
          text: techLine(tech),
        });
      } else if (tech === researching) {
        const share = (civ.development - spent) / tech.cost;
        const percent = Math.min(99, Math.max(0, Math.floor(share * 100)));
        const years = civ.yearOf(civ.next.at) - civ.yearOf(civ.hours);
        const left = (years * MS_PER_YEAR) / rate;
        entries.push({
          color: CONFIG.power.color,
          yearText: `研究中 ${percent}%`,
          dateText: `あと ${formatDuration(left)}`,
          text: techLine(tech),
        });
      } else {
        entries.push({
          color: DIM,
          yearText: "―",
          dateText: "",
          text: `${techLine(tech)}${needsLine(tech)}`,
        });
      }
    }
  });
  return entries;
}
