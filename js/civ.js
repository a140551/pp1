// 文明: 発展度・時代・時代の質・人口・建物の数
import { CONFIG } from "./config.js";
import { MS_PER_YEAR, formatDuration } from "./clock.js";

// 発展度 ＝ 世界年 ＋ 介入による増減の合計。
// 介入による増減は { start, end, amount }（start と end は世界年）で表す。
// start と end が同じなら、その時点で一度に増減する。
// 違うなら、そのあいだに少しずつ増減する

// 増減1件の、世界年 y の時点での量
function changeAt(change, y) {
  if (y < change.start) return 0;
  if (y >= change.end) return change.amount;
  return (change.amount * (y - change.start)) / (change.end - change.start);
}

function developmentAt(y, changes) {
  return changes.reduce((dev, change) => dev + changeAt(change, y), y);
}

// 区切り a〜b のあいだに、発展度が世界年1年あたりどれだけ増えるか
function developmentSlope(a, b, changes) {
  let slope = 1;
  for (const c of changes) {
    if (c.start < c.end && c.start <= a && b <= c.end) {
      slope += c.amount / (c.end - c.start);
    }
  }
  return slope;
}

// 増減の区切りになる世界年のうち、a より後で b 以下のものを小さい順に
function changeMarks(changes, a, b) {
  const marks = new Set();
  for (const c of changes) {
    if (c.start > a && c.start <= b) marks.add(c.start);
    if (c.end > a && c.end <= b) marks.add(c.end);
  }
  return [...marks].sort((p, q) => p - q);
}

// 発展度から時代の番号を決める
function eraIndexOf(development) {
  let index = 0;
  CONFIG.eras.forEach((era, i) => {
    if (development >= era.from) index = i;
  });
  return index;
}

// 世界年 0 から y までの時代の移り変わり: [{ era, start }]
// 区切りのあいだでは発展度がなめらかに増えるので、境目を越える世界年を計算で求める。
// 区切りの時点では、介入で発展度が一度に動き、時代が進んだり戻ったりする。
// y が Infinity なら、これ以上介入がないときの、この先の移り変わりまで求める
export function eraTimeline(y, changes) {
  const periods = [];
  const enter = (era, start) => {
    let last = periods[periods.length - 1];
    if (last && last.start === start) {
      periods.pop(); // 同じ時点で2回変わったときは、あとのほうだけ残す
      last = periods[periods.length - 1];
    }
    if (!last || last.era !== era) periods.push({ era, start });
  };
  const points = [0, ...changeMarks(changes, 0, y)];
  points.forEach((a, i) => {
    const b = i + 1 < points.length ? points[i + 1] : y;
    const devA = developmentAt(a, changes);
    enter(eraIndexOf(devA), a);
    if (b <= a) return;
    const slope = developmentSlope(a, b, changes);
    const now = periods[periods.length - 1].era;
    for (let e = now + 1; e < CONFIG.eras.length; e++) {
      const reach = a + (CONFIG.eras[e].from - devA) / slope;
      if (reach > b) break;
      enter(e, reach);
    }
  });
  return periods;
}

// 次の時代の質を、前の時代の時代スコアで決める
function nextQuality(previous) {
  const { golden, dark } = CONFIG.eraScore;
  if (previous.score >= golden) {
    // 暗黒時代のあとに黄金時代へ入ったら、英雄の時代
    return previous.quality === "dark" ? "heroic" : "golden";
  }
  if (previous.score <= dark) return "dark";
  return "normal";
}

// 時代の移り変わりに、終わり・時代スコア・時代の質を付ける。
// scoreEvents は [{ worldYear, score }]。時代の変わり目ちょうどの出来事は、
// 終わる側の時代に数える（その出来事で時代が変わったときのため）
function eraPeriods(y, changes, scoreEvents) {
  const periods = eraTimeline(y, changes);
  periods.forEach((period, i) => {
    period.end = i + 1 < periods.length ? periods[i + 1].start : null;
    const until = period.end ?? y;
    period.score = 0;
    for (const event of scoreEvents) {
      if (event.worldYear > period.start && event.worldYear <= until) {
        period.score += event.score;
      }
    }
    period.quality = i === 0 ? "normal" : nextQuality(periods[i - 1]);
  });
  return periods;
}

// 時代に入ってから人口が育った年数（時代の質による伸びやすさを掛ける）。
// boosts は人口が育ちやすい期間 { start, end, factor }（雨のあとなど）で、
// そのあいだは factor 倍の速さで育ったものとして数える
function growthYears(period, y, boosts) {
  const growth = CONFIG.qualities[period.quality].growth;
  let years = Math.max(0, y - period.start);
  for (const boost of boosts) {
    const from = Math.max(period.start, boost.start);
    const to = Math.min(y, boost.end);
    if (to > from) years += (to - from) * (boost.factor - 1);
  }
  return years * growth;
}

// 時代に入ったときの人口 p0 から、世界年 y の人口を求める。
// 人口は時代の目安に近づいていく。最後の時代は、1年ごとに増え続ける。
// losses（災いで人が減った出来事 { worldYear, factor }。起きた順）の時点で、
// 人口を factor 倍にして、そこからまた育てる
function populationIn(period, p0, y, boosts, losses = []) {
  const era = CONFIG.eras[period.era];
  // 世界年 a の人口 p が、b までに育った人口
  const grow = (p, a, b) => {
    const g = growthYears(period, b, boosts) - growthYears(period, a, boosts);
    if (era.populationPerYear) return p + era.populationPerYear * g;
    const rest = Math.exp(-g / CONFIG.eraGrowthYears);
    return era.population + (p - era.population) * rest;
  };
  let population = p0;
  let from = period.start;
  for (const loss of losses) {
    if (loss.worldYear <= period.start || loss.worldYear > y) continue;
    population = grow(population, from, loss.worldYear) * loss.factor;
    from = loss.worldYear;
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

// これ以上介入がなければ、次の時代に入る世界年（最後の時代なら null）
function nextEraYear(y, changes, eraIndex) {
  const next = CONFIG.eras[eraIndex + 1];
  if (!next) return null;
  let a = y;
  for (const b of [...changeMarks(changes, y, Infinity), Infinity]) {
    const devA = developmentAt(a, changes);
    if (devA >= next.from) return a;
    const reach = a + (next.from - devA) / developmentSlope(a, b, changes);
    if (reach <= b) return reach;
    a = b;
  }
  return null;
}

// 世界年 y の文明のようす（毎フレーム、記録から計算し直す）。
// effects は介入の影響（interventions.js の civEffects）:
// changes（発展度の増減）・scoreEvents（時代スコアの出来事）・boosts（人口が育ちやすい期間）・
// losses（災いで人が減った出来事）
export function civilizationAt(y, effects = {}) {
  const { changes = [], scoreEvents = [], boosts = [] } = effects;
  const losses = [...(effects.losses ?? [])].sort(
    (a, b) => a.worldYear - b.worldYear,
  );
  const periods = eraPeriods(y, changes, scoreEvents);
  // 人口は、時代ごとに「入ったときの人口」から順に求める。
  // 建物の数は、災いで人が減らなかったときの人口（unharmed）で決める
  // （壊れた建物は、interventions.js の ruinsAt で別に数える）
  let population = CONFIG.firstPopulation;
  let unharmed = population;
  for (const period of periods) {
    period.startPopulation = population;
    const end = period.end ?? y;
    population = populationIn(period, population, end, boosts, losses);
    unharmed = populationIn(period, unharmed, end, boosts);
  }
  const current = periods[periods.length - 1];
  return {
    worldYear: y,
    development: developmentAt(y, changes),
    periods,
    current,
    population,
    buildings: buildingsIn(current, unharmed, y, boosts),
    nextEraYear: nextEraYear(y, changes, current.era),
  };
}

// ----- 文明を文字にする -----
// 例: 発展度 52.3　人口 1,234人　建物 24棟（建て直し中 3）
// ruined は焼けたり壊れたりして、まだ建て直されていない建物の数（建物の数から引く）
export function formatCivStats(civ, ruined = 0) {
  const development = civ.development.toFixed(1);
  const population = Math.round(civ.population).toLocaleString("ja-JP");
  const buildings = `建物 ${civ.buildings - ruined}棟`;
  const rebuilding = ruined > 0 ? `（建て直し中 ${ruined}）` : "";
  return `発展度 ${development}　人口 ${population}人　${buildings}${rebuilding}`;
}

// 例: 次の「都市と文字の時代」まで あと 43.6年（現実の 43時間36分）
// 現実の残り時間は、今の倍率のまま進んだときのもの
export function formatNextEra(civ, rate) {
  const next = CONFIG.eras[civ.current.era + 1];
  if (!next) return "最後の時代。都市はこれからも育ち続ける";
  const years = civ.nextEraYear - civ.worldYear;
  const real = formatDuration((years * MS_PER_YEAR) / rate);
  return `次の「${next.name}」まで あと ${years.toFixed(1)}年（現実の ${real}）`;
}
