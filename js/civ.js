// 文明: 時代・時代の質・繁栄度・人口・建物の数・大地の見た目。
// 時代の移り変わりは、技術の研究（tech.js）で決まる（核の技術を発明すると次の時代へ。後退しない）。
// 時点と長さは、すべて発展の時間（時間）。画面に出す世界年は、
// 時代ごとに、その時代の年数を掛けて求める（clock.js の worldYearOf）
import { CONFIG } from "./config.js";
import {
  MS_PER_YEAR,
  formatDuration,
  formatYears,
  worldYearOf,
} from "./clock.js";
import {
  costBefore,
  developmentAt,
  eraCost,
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

// 時点 h までの時代の移り変わりに、終わり・繁栄度（score）・時代の質を付ける。
// eras は研究でたどった時代の移り変わり（tech.js の researchAt）。
// scoreEvents は繁栄度の出来事 [{ at, score }]
function eraPeriods(h, eras, scoreEvents) {
  const periods = eras
    .filter((p, i) => p.start <= h && eras[i + 1]?.start !== p.start)
    .map((p) => ({ era: p.era, start: p.start }));
  periods.forEach((period, i) => {
    period.end = i + 1 < periods.length ? periods[i + 1].start : null;
    const until = period.end ?? h;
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

// 時代に入ってから人口が育った時間（時代の質による伸びやすさを掛ける）。
// boosts は人口の育ちやすさが変わる期間 { start, end, factor }（雨のあと・繁栄度など）で、
// そのあいだは factor 倍の速さで育ったものとして数える
function growthHours(period, h, boosts) {
  const growth = CONFIG.qualities[period.quality].growth;
  let hours = Math.max(0, h - period.start);
  for (const boost of boosts) {
    const from = Math.max(period.start, boost.start);
    const to = Math.min(h, boost.end);
    if (to > from) hours += (to - from) * (boost.factor - 1);
  }
  return Math.max(0, hours) * growth;
}

// 時代に入ったときの人口 p0 から、時点 h の人口を求める。
// 人口は時代の目安に近づいていく。最後の時代は、1時間ごとに増え続ける。
// losses（災いで人が減った出来事 { at, factor }。起きた順）の時点で、
// 人口を factor 倍にして、そこからまた育てる
function populationIn(period, p0, h, boosts, losses = []) {
  const era = CONFIG.eras[period.era];
  // 時点 a の人口 p が、b までに育った人口
  const grow = (p, a, b) => {
    const g = growthHours(period, b, boosts) - growthHours(period, a, boosts);
    if (era.populationPerHour) return p + era.populationPerHour * g;
    const rest = Math.exp(-g / CONFIG.eraGrowthHours);
    return era.population + (p - era.population) * rest;
  };
  let population = p0;
  let from = period.start;
  for (const loss of losses) {
    if (loss.at <= period.start || loss.at > h) continue;
    population = grow(population, from, loss.at) * loss.factor;
    from = loss.at;
  }
  return grow(population, from, h);
}

// 建物の数: 人口が「前の時代の目安」から「この時代の目安」までの、どこにいるかで決める
function buildingsIn(period, population, h, boosts) {
  const era = CONFIG.eras[period.era];
  const [atStart, atFull] = era.buildings;
  if (era.buildingsPerHour) {
    const hours = growthHours(period, h, boosts);
    return Math.floor(atStart + era.buildingsPerHour * hours);
  }
  const previous = CONFIG.eras[period.era - 1];
  const low = previous ? previous.population : CONFIG.firstPopulation;
  const ratio = (population - low) / (era.population - low);
  const f = Math.min(1, Math.max(0, ratio));
  return Math.round(atStart + (atFull - atStart) * f);
}

// 時点 h（発展の時間）の文明のようす（毎フレーム、記録から計算し直す）。
// effects は介入の影響（interventions.js の civEffects）:
// changes（発展度の増減）・interests（技術への関心）・scoreEvents（繁栄度の出来事）・
// boosts（人口が育ちやすい期間）・losses（災いで人が減った出来事）・
// research（研究のたどり方。なければここで求める）
export function civilizationAt(h, effects = {}) {
  const { scoreEvents = [], boosts = [] } = effects;
  const losses = [...(effects.losses ?? [])].sort((a, b) => a.at - b.at);
  const research = effects.research ?? researchAt(effects);
  const periods = eraPeriods(h, research.eras, scoreEvents);
  const allBoosts = [...boosts, ...prosperityBoosts(periods, scoreEvents)];
  // 人口は、時代ごとに「入ったときの人口」から順に求める。
  // 建物の数は、災いで人が減らなかったときの人口（unharmed）で決める
  // （壊れた建物は、interventions.js の ruinsAt で別に数える）
  let population = CONFIG.firstPopulation;
  let unharmed = population;
  for (const period of periods) {
    period.startPopulation = population;
    const end = period.end ?? h;
    population = populationIn(period, population, end, allBoosts, losses);
    unharmed = populationIn(period, unharmed, end, allBoosts);
  }
  const current = periods[periods.length - 1];
  const development = developmentAt(research.profile, h);
  const startCost = costBefore(current.era);
  const next = research.inventions.find((i) => i.at > h) ?? null;
  return {
    hours: h, // 今の時点（発展の時間）
    // 時点（発展の時間）を、この世界の世界年（人類誕生から何年）に直す
    yearOf: (at) => worldYearOf(at, research.eras),
    development,
    research,
    periods,
    current,
    era: CONFIG.eras[current.era],
    look: stageAt(research.looks, h).look, // 今の大地の見た目
    prosperity: current.score, // 今の時代の繁栄度
    inventions: research.inventions.filter((i) => i.at <= h),
    next, // 研究中の技術 { tech, at（発明する見込みの時点）, start }。すべて発明したら null
    // 今の時代の進み具合（0〜1）: この時代の技術に使った発展度の割合
    eraProgress: Math.min(
      1,
      Math.max(0, (development - startCost) / eraCost(current.era)),
    ),
    population,
    buildings: buildingsIn(current, unharmed, h, allBoosts),
  };
}

// ----- 文明を文字にする -----

// 繁栄度を「+3」「−2」「0」の形にする
export function formatScore(n) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

// 例: 発展度 52.3　人口 1,234人　建物 24棟（建て直し中 3）　繁栄度 +3
// ruined は焼けたり壊れたりして、まだ建て直されていない建物の数（建物の数から引く）
export function formatCivStats(civ, ruined = 0) {
  const development = civ.development.toFixed(1);
  const population = Math.round(civ.population).toLocaleString("ja-JP");
  const buildings = `建物 ${civ.buildings - ruined}棟`;
  const rebuilding = ruined > 0 ? `（建て直し中 ${ruined}）` : "";
  const prosperity = `繁栄度 ${formatScore(civ.prosperity)}`;
  return `発展度 ${development}　人口 ${population}人　${buildings}${rebuilding}　${prosperity}`;
}

// 今の時代の制度。例: 私有財産・農業・社会階級・国家主義・権威主義
export function formatInstitutions(civ) {
  return civ.era.institutions.map((i) => i.name).join("・");
}

// 例: 次の発明「青銅器」まで あと 312年（現実の 3時間7分）
// 現実の残り時間は、今の倍率 rate のまま進んだときのもの
export function formatNextTech(civ, rate) {
  if (!civ.next) return "すべての技術を発明した";
  const left = civ.yearOf(civ.next.at) - civ.yearOf(civ.hours); // あと何年か
  const real = formatDuration((left * MS_PER_YEAR) / rate);
  return `次の発明「${civ.next.tech.name}」まで あと ${formatYears(left)}（現実の ${real}）`;
}
