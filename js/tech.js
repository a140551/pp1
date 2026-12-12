// 技術: 生産力と発展度の移り変わりと、技術を発明する順番と時期、
// それで決まる時代と大地の見た目の移り変わりを計算する（描かずに計算だけ）。
// 技術の一覧の枠に並べる行（techBook）もここで作る。
// 時点と長さは、すべて世界年。どれも介入の記録から毎回計算し直す（発明したことを別に保存しない）。
// ・生産力: 1世界年に増える発展度。初めは firstProductivity で、技術を発明するたびに gain だけ上がる
// ・発展度: 1世界年に生産力の分だけ増える。介入で増減する（減っても、研究中の技術の研究を
//   始めた時点より下には戻らない）
// ・技術は1つずつ研究し、研究を始めてから発展度が必要な発展度だけ増えると発明する
// ・必要な発展度と、関心が同じときに研究する順は、世界ごとの乱数の種で決める（seedTechs）
import { CONFIG } from "./config.js";
import {
  MS_PER_YEAR,
  formatDateTime,
  formatDuration,
  formatWorldDate,
  realTimeOfYear,
} from "./clock.js";

const TECH = CONFIG.techs;
export const TECHS = TECH.list;

// ----- 乱数の種 -----

// 種 seed と文字列 key から、0 以上 1 未満の数を決める（同じ種と key なら、いつも同じ数）
function seeded(seed, key) {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  }
  // よく混ぜる
  h = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// この世界での、技術ごとの必要な発展度と、関心が同じときに研究する順（大きいほど先）。
// 種を決めるまでは、一覧の値と一覧の順
let costs = new Map(TECHS.map((t) => [t.id, t.cost]));
let priority = new Map(TECHS.map((t, i) => [t.id, -i]));

// 世界の乱数の種 seed（store.js の記録）で、技術ごとの必要な発展度
// （一覧の値の 1/spread〜spread 倍）と、関心が同じときに研究する順を決める。
// ページを開いたときに1回呼ぶ（種は世界ごとに決まっていて、変わらない）
export function seedTechs(seed) {
  const range = Math.log(TECH.spread);
  costs = new Map(
    TECHS.map((t) => {
      const k = Math.exp((seeded(seed, `${t.id}:cost`) * 2 - 1) * range);
      return [t.id, Math.round(t.cost * k)];
    }),
  );
  priority = new Map(TECHS.map((t) => [t.id, seeded(seed, `${t.id}:order`)]));
}

// この世界での、技術 tech の必要な発展度
export function costOf(tech) {
  return costs.get(tech.id);
}

// ----- 研究 -----

// 時点 y の、人々の関心: { 向き: 強さ }。介入から生まれ、interestHalfLife（年）で半分になる。
// interests は [{ at, tags: { 向き: 強さ } }]（interventions.js の civEffects）
function interestAt(interests, y) {
  const sum = {};
  for (const { at, tags } of interests) {
    if (at > y) continue;
    const k = 0.5 ** ((y - at) / TECH.interestHalfLife);
    for (const [tag, weight] of Object.entries(tags)) {
      sum[tag] = (sum[tag] ?? 0) + weight * k;
    }
  }
  return sum;
}

// 時代 era で、次に研究する技術（なければ null）。
// 何番目に研究するかが決まっている技術（slot）は、その番になったら研究する。
// ほかは、前提の技術をすべて発明したもののうち、関心がいちばん高いもの
// （同じなら、乱数の種で決めた順）。
// 核の技術は、その時代のほかの技術をすべて発明したあとに、最後に研究する
function chooseTech(era, done, interest) {
  const techs = TECHS.filter((t) => t.era === era);
  const left = techs.filter((t) => !done.has(t.id));
  if (left.length === 0) return null;
  const position = techs.length - left.length + 1; // この時代の何番目か
  const fixed = left.find((t) => t.slot === position);
  if (fixed) return fixed;
  const others = left.filter((t) => !t.core);
  const pool = (others.length > 0 ? others : left).filter(
    (t) => !(t.slot > position) && t.needs.every((id) => done.has(id)),
  );
  let best = null;
  let bestScore = -Infinity;
  for (const tech of pool) {
    const score = tech.tags.reduce((s, tag) => s + (interest[tag] ?? 0), 0);
    const ahead =
      score > bestScore ||
      (score === bestScore && priority.get(tech.id) > priority.get(best.id));
    if (ahead) {
      best = tech;
      bestScore = score;
    }
  }
  return best;
}

// 技術の研究をはじめから終わりまでたどる（今より先は、これ以上介入がないときの見込み）。
// effects は介入の影響（interventions.js の civEffects）のうち、次の2つを使う:
// ・changes: 発展度の増減 [{ at, share, from?, to? }]。share は、時点 at に研究している技術の
//   必要な発展度に対する割合（負なら減る）。from・to があれば、そのあいだに少しずつ増え、
//   なければ at で一度に増減する（減っても、研究中の技術の研究を始めた時点より下には戻らない）
// ・interests: 技術への関心 [{ at, tags }]
// 戻り値は { profile, inventions, eras, looks }:
// ・profile: 発展度の移り変わり [{ a, dev, slope }]（a は区切りの始まりの世界年、dev はそこでの
//   発展度（a ちょうどの増減のあと）、slope は1年に増える発展度。a の順で、最後の区切りは終わりがない）
// ・inventions: [{ tech, at, start, cost }]（発明した順。at は発明した時点、start は研究を始めた時点、
//   cost はこの世界での必要な発展度）
// ・eras: 時代の移り変わり [{ era, start }]、looks: 大地の見た目の移り変わり [{ look, start }]
export function researchAt(effects = {}) {
  const changes = [...(effects.changes ?? [])].sort((p, q) => p.at - q.at);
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
  const profile = [];
  const flows = []; // 少しずつの増減 { from, to, rate（1年あたり） }
  let year = 0; // 今たどっている時点
  let dev = 0; // その時点の発展度
  let productivity = TECH.firstProductivity;
  let spent = 0; // これまでに発明した技術の、必要な発展度の合計（研究中の技術を始めた時点の発展度）
  let era = 0;
  let tech = chooseTech(era, done, interestAt(interests, 0)); // 研究中の技術
  let start = 0; // 研究中の技術の研究を始めた時点
  let next = 0; // 次に起きる発展度の増減の番号
  for (;;) {
    // この時点からの、1年に増える発展度（同じ時点の区切りは、あとのもので上書きする）
    let slope = productivity;
    for (const f of flows) if (f.from <= year && year < f.to) slope += f.rate;
    const last = profile[profile.length - 1];
    if (last && last.a === year) Object.assign(last, { dev, slope });
    else profile.push({ a: year, dev, slope });
    // 次に何かが起きる時点: 発明・介入による増減・少しずつの増減の始まりと終わり
    const goal = tech ? spent + costOf(tech) : Infinity;
    const invent = dev >= goal ? year : year + (goal - dev) / slope;
    const change =
      next < changes.length ? Math.max(year, changes[next].at) : Infinity;
    let edge = Infinity;
    for (const f of flows) {
      if (f.from > year) edge = Math.min(edge, f.from);
      else if (f.to > year) edge = Math.min(edge, f.to);
    }
    const until = Math.min(invent, change, edge);
    if (until === Infinity) break;
    dev += slope * (until - year);
    year = until;
    if (invent === until) {
      // 発明する: 生産力が上がり、核の技術なら次の時代へ。次に研究する技術を決める
      dev = Math.max(dev, goal);
      const cost = costOf(tech);
      spent += cost;
      productivity += tech.gain;
      done.add(tech.id);
      inventions.push({ tech, at: year, start, cost });
      if (tech.core && CONFIG.eras[era + 1]) {
        era++;
        eras.push({ era, start: year });
        raiseLook(CONFIG.eras[era].look, year);
      }
      if (tech.look !== undefined) raiseLook(tech.look, year);
      tech = chooseTech(era, done, interestAt(interests, year));
      start = year;
    } else if (change === until) {
      // 介入による増減: 研究中の技術（すべて発明したあとは、最後の技術）の必要な発展度に対する割合
      const c = changes[next++];
      const base = tech ? costOf(tech) : inventions[inventions.length - 1].cost;
      const amount = c.share * base;
      if (c.from === undefined) dev = Math.max(spent, dev + amount);
      else
        flows.push({ from: c.from, to: c.to, rate: amount / (c.to - c.from) });
    }
    // 少しずつの増減が始まったり終わったりしたときは、次の区切りで増え方を求め直すだけ
  }
  return { profile, inventions, eras, looks };
}

// 時点 y の発展度（profile は researchAt の profile）
export function developmentAt(profile, y) {
  let segment = profile[0];
  for (const s of profile) {
    if (s.a > y) break;
    segment = s;
  }
  return segment.dev + segment.slope * (y - segment.a);
}

// 時点 y の生産力（inventions は researchAt の inventions。y ちょうどの発明も数える）
export function productivityAt(inventions, y) {
  return inventions.reduce(
    (p, i) => (i.at <= y ? p + i.tech.gain : p),
    TECH.firstProductivity,
  );
}

// 移り変わり list（[{ start, … }]。start の順）のうち、時点 y のもの
// （y ちょうどに変わったなら、変わったあと）
export function stageAt(list, y) {
  let found = list[0];
  for (const item of list) {
    if (item.start > y) break;
    found = item;
  }
  return found;
}

// 時代 era の核の技術を発明したときの生産力（次の時代に進むときの生産力）
export function eraGoal(era) {
  return TECHS.filter((t) => t.era <= era).reduce(
    (p, t) => p + t.gain,
    TECH.firstProductivity,
  );
}

// 時代 era の技術の、この世界での必要な発展度の合計
export function eraCost(era) {
  return TECHS.filter((t) => t.era === era).reduce((s, t) => s + costOf(t), 0);
}

// 時代 era に入るまでに使う発展度（前の時代までの技術の、この世界での必要な発展度の合計）
export function costBefore(era) {
  return TECHS.filter((t) => t.era < era).reduce((s, t) => s + costOf(t), 0);
}

// ----- 技術の一覧（timeline.js の枠に並べる行） -----

const DIM = 0x5b6478; // まだの技術と、まだ来ていない時代の印の色

// 技術の名前・説明・この世界での必要な発展度・生産力の上がり幅。
// 例: 鉄器（核の技術）― 鉄をきたえ、…（必要な発展度 37,000・生産力 +39）
function techLine(tech) {
  const core = tech.core ? "（核の技術）" : "";
  const cost = costOf(tech).toLocaleString("ja-JP");
  const gain = tech.gain.toLocaleString("ja-JP");
  return `${tech.name}${core} ― ${tech.note}（必要な発展度 ${cost}・生産力 +${gain}）`;
}

// まだの技術の前提。例: （前提：三圃制・水車と風車）
function needsLine(tech) {
  if (tech.core) return "（前提：この時代のほかの技術すべて）";
  const order = tech.slot ? `（この時代の${tech.slot}番目に研究する）` : "";
  if (tech.needs.length === 0) return order;
  const names = tech.needs.map((id) => TECHS.find((t) => t.id === id).name);
  return `${order}（前提：${names.join("・")}）`;
}

// 技術の一覧の行: 時代ごとに、見出し（時代と段階）・制度の説明・技術。
// 発明した技術は発明した世界年と現実の日時、研究中の技術は進み具合と現実の残り時間、
// まだの技術は前提の技術を出す。今の時代の見出しには focus を付ける（開いたとき上に見せる）。
// 行は { color, yearText, dateText, text, strong（見出し）, focus }。
// civ は今の文明（civ.js の civilizationAt）、rate は今の倍率、rates は倍率の記録
export function techBook({ civ, nowMs, rate, rates }) {
  const entries = [];
  const realDate = (y) =>
    formatDateTime(new Date(realTimeOfYear(y, nowMs, rates)));
  const invented = new Map(civ.inventions.map((i) => [i.tech.id, i]));
  const spent = civ.inventions.reduce((s, i) => s + i.cost, 0);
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
      yearText: period ? formatWorldDate(period.start) : "",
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
          yearText: formatWorldDate(done.at),
          dateText: realDate(done.at),
          text: techLine(tech),
        });
      } else if (tech === researching) {
        const share = (civ.development - spent) / costOf(tech);
        const percent = Math.min(99, Math.max(0, Math.floor(share * 100)));
        const left = ((civ.next.at - civ.year) * MS_PER_YEAR) / rate;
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
