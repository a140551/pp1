// 文明: 時代・時代の質・繁栄度・生産力・発展度・人口・建物の数・大地の見た目。
// 時代の移り変わりは、技術の研究（tech.js）で決まる（核の技術を発明すると次の時代へ。後退しない）。
// 時点と長さは、すべて世界年
import { CONFIG } from "./config.js";
import { MS_PER_YEAR, formatDuration, formatYears } from "./clock.js";
import {
  costBefore,
  developmentAt,
  eraCost,
  eraGoal,
  productivityAt,
  researchAt,
  stageAt,
} from "./tech.js";

// 次の時代の質を、前の時代の繁栄度で決める
function nextQuality(previous) {
  const { golden, dark } = CONFIG.prosperity;
  if (previous.score >= golden) {
    // 暗黒時代のあとに黄金時代へ入ったら、英雄の時代
    return previous.quality === "dark" ? "heroic" : "golden";
  }
  if (previous.score <= dark) return "dark";
  return "normal";
}

// その時代のあいだの繁栄度の出来事（時代の変わり目ちょうどの出来事は、終わる側の時代に数える。
// その出来事で時代が変わったときのため）
function eventsIn(period, until, scoreEvents) {
  return scoreEvents
    .filter((e) => e.at > period.start && e.at <= until)
    .sort((a, b) => a.at - b.at);
}

// 時点 y までの時代の移り変わりに、終わり・繁栄度（score）・時代の質を付ける。
// eras は研究でたどった時代の移り変わり（tech.js の researchAt）。
// scoreEvents は繁栄度の出来事 [{ at, score }]
function eraPeriods(y, eras, scoreEvents) {
  const periods = eras
    .filter((p, i) => p.start <= y && eras[i + 1]?.start !== p.start)
    .map((p) => ({ era: p.era, start: p.start }));
  periods.forEach((period, i) => {
    period.end = i + 1 < periods.length ? periods[i + 1].start : null;
    const until = period.end ?? y;
    period.score = eventsIn(period, until, scoreEvents).reduce(
      (sum, e) => sum + e.score,
      0,
    );
    period.quality = i === 0 ? "normal" : nextQuality(periods[i - 1]);
  });
  return periods;
}

// 繁栄度で人口の育ちやすさが変わる期間 { start, end, factor }。
// 繁栄度は時代の中の出来事のたびに変わり、育ちやすさは 1 ＋ perScore × 繁栄度
function prosperityBoosts(periods, scoreEvents) {
  const { perScore, min, max } = CONFIG.prosperity;
  const boosts = [];
  for (const period of periods) {
    const until = period.end ?? Infinity;
    const events = eventsIn(period, until, scoreEvents);
    let score = 0;
    events.forEach((event, i) => {
      score += event.score;
      const end = i + 1 < events.length ? events[i + 1].at : until;
      const factor = Math.min(max, Math.max(min, 1 + perScore * score));
      if (end > event.at && factor !== 1) {
        boosts.push({ start: event.at, end, factor });
      }
    });
  }
  return boosts;
}

// 時代に入ってから人口が育った年数（時代の質による伸びやすさを掛ける）。
// boosts は人口の育ちやすさが変わる期間 { start, end, factor }（繁栄度・神への恐れ）で、
// そのあいだは factor 倍の速さで育ったものとして数える
function growthYears(period, y, boosts) {
  const growth = CONFIG.qualities[period.quality].growth;
  let years = Math.max(0, y - period.start);
  for (const boost of boosts) {
    const from = Math.max(period.start, boost.start);
    const to = Math.min(y, boost.end);
    if (to > from) years += (to - from) * (boost.factor - 1);
  }
  return Math.max(0, years) * growth;
}

// 時代に入ったときの人口 p0 から、時点 y の人口を求める。
// 人口は時代の目安に近づいていく（時代の長さの目安 × eraGrowth の年数で、目安までの約6割が埋まる）。
// 最後の時代は、1年ごとに増え続ける。
// changes（介入で人口がすぐに変わった出来事 { at, factor }。起きた順）の時点で、
// 人口を factor 倍にして、そこからまた育てる
function populationIn(period, p0, y, boosts, changes = []) {
  const era = CONFIG.eras[period.era];
  // 時点 a の人口 p が、b までに育った人口
  const grow = (p, a, b) => {
    const g = growthYears(period, b, boosts) - growthYears(period, a, boosts);
    if (era.populationPerYear) return p + era.populationPerYear * g;
    const rest = Math.exp(-g / (era.length * CONFIG.eraGrowth));
    return era.population + (p - era.population) * rest;
  };
  let population = p0;
  let from = period.start;
  for (const change of changes) {
    if (change.at <= period.start || change.at > y) continue;
    population = grow(population, from, change.at) * change.factor;
    from = change.at;
  }
  return grow(population, from, y);
}

// 建物の数: 人口が「前の時代の目安」から「この時代の目安」までの、どこにいるかで決める
function buildingsIn(period, population, y, boosts) {
  const era = CONFIG.eras[period.era];
  const [atStart, atFull] = era.buildings;
  if (era.buildingsPerYear) {
    const years = growthYears(period, y, boosts);
    return Math.floor(atStart + era.buildingsPerYear * years);
  }
  const previous = CONFIG.eras[period.era - 1];
  const low = previous ? previous.population : CONFIG.firstPopulation;
  const ratio = (population - low) / (era.population - low);
  const f = Math.min(1, Math.max(0, ratio));
  return Math.round(atStart + (atFull - atStart) * f);
}

// 世界年 y の文明のようす（毎フレーム、記録から計算し直す）。
// effects は介入の影響（interventions.js の civEffects）:
// changes（発展度の増減）・interests（技術への関心）・scoreEvents（繁栄度の出来事）・
// boosts（人口の育ちやすさが変わる期間）・populationChanges（介入で人口がすぐに変わった出来事）・
// research（研究のたどり方。なければここで求める）
export function civilizationAt(y, effects = {}) {
  const { scoreEvents = [], boosts = [] } = effects;
  const changes = [...(effects.populationChanges ?? [])].sort(
    (a, b) => a.at - b.at,
  );
  const research = effects.research ?? researchAt(effects);
  const periods = eraPeriods(y, research.eras, scoreEvents);
  const allBoosts = [...boosts, ...prosperityBoosts(periods, scoreEvents)];
  // 人口は、時代ごとに「入ったときの人口」から順に求める。
  // 建物の数は、介入で人口が変わらなかったときの人口（unharmed）で決める
  // （壊れた建物は、interventions.js の ruinsAt で別に数える）
  let population = CONFIG.firstPopulation;
  let unharmed = population;
  for (const period of periods) {
    period.startPopulation = population;
    const end = period.end ?? y;
    population = populationIn(period, population, end, allBoosts, changes);
    unharmed = populationIn(period, unharmed, end, allBoosts);
  }
  const current = periods[periods.length - 1];
  const development = developmentAt(research.profile, y);
  const startCost = costBefore(current.era);
  const next = research.inventions.find((i) => i.at > y) ?? null;
  return {
    year: y, // 今の世界年
    development,
    productivity: productivityAt(research.inventions, y),
    goal: eraGoal(current.era), // この時代の核の技術を発明したときの生産力
    research,
    periods,
    current,
    era: CONFIG.eras[current.era],
    look: stageAt(research.looks, y).look, // 今の大地の見た目
    prosperity: current.score, // 今の時代の繁栄度
    inventions: research.inventions.filter((i) => i.at <= y),
    next, // 研究中の技術 { tech, at（発明する見込みの時点）, start, cost }。すべて発明したら null
    // 今の時代の進み具合（0〜1）: この時代の技術に使った発展度の割合
    eraProgress: Math.min(
      1,
      Math.max(0, (development - startCost) / eraCost(current.era)),
    ),
    population,
    buildings: buildingsIn(current, unharmed, y, allBoosts),
  };
}

// ----- 文明を文字にする -----

// 繁栄度を「+3」「−2」「0」の形にする
export function formatScore(n) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

// 例: 生産力 12（次の時代 15）　発展度 52,300。
// 最後の時代は「（すべて発明すると 100,000）」、すべて発明したら生産力だけ
export function formatProduction(civ) {
  const number = (n) => Math.floor(n).toLocaleString("ja-JP");
  const goal = number(civ.goal);
  let aim = "";
  if (civ.next) {
    const last = !CONFIG.eras[civ.current.era + 1];
    aim = last ? `（すべて発明すると ${goal}）` : `（次の時代 ${goal}）`;
  }
  return `生産力 ${number(civ.productivity)}${aim}　発展度 ${number(civ.development)}`;
}

// 例: 人口 1,234人　建物 24棟（建て直し中 3）　繁栄度 +3
// ruined は焼けたり壊れたりして、まだ建て直されていない建物の数（建物の数から引く）
export function formatCivStats(civ, ruined = 0) {
  const population = Math.round(civ.population).toLocaleString("ja-JP");
  const buildings = `建物 ${civ.buildings - ruined}棟`;
  const rebuilding = ruined > 0 ? `（建て直し中 ${ruined}）` : "";
  const prosperity = `繁栄度 ${formatScore(civ.prosperity)}`;
  return `人口 ${population}人　${buildings}${rebuilding}　${prosperity}`;
}

// 今の時代の制度。例: 私有財産・農業・社会階級・国家主義・権威主義
export function formatInstitutions(civ) {
  return civ.era.institutions.map((i) => i.name).join("・");
}

// 例: 次の発明「青銅器」まで あと 312年（現実の 3時間7分）
// 現実の残り時間は、今の倍率 rate のまま進んだときのもの
export function formatNextTech(civ, rate) {
  if (!civ.next) return "すべての技術を発明した";
  const left = civ.next.at - civ.year; // あと何年か
  const real = formatDuration((left * MS_PER_YEAR) / rate);
  return `次の発明「${civ.next.tech.name}」まで あと ${formatYears(left)}（現実の ${real}）`;
}
