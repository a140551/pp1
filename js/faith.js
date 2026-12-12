// 評判と宗教: 介入の記録から、神の評判・宗教の誕生・神殿が建つ時・人々が神を恐れているあいだを、
// 人口と評判から信者の数を計算する（描かずに計算だけ）。
// 評判 ＝ 各介入の評判の値 × 減り方 の合計（−100〜+100 に収める）。
// 減り方: 介入から世界年で50年たつと半分になる（人々は少しずつ忘れる）。
// −100〜+100 には介入のたびに収め、はみ出した分は残さない（端にいても、次の介入で必ず動くように）
import { CONFIG } from "./config.js";
import { SITES, sitesInEra } from "./map.js";

const FAITH = CONFIG.faith;
const TYPES = CONFIG.interventions.types;

// 評判 value が、years 年たって減ったあとの値
function decay(value, years) {
  return value * 0.5 ** (years / FAITH.halfLife);
}

// 介入のたびの評判: [{ t, year, gain（その時の増減）, value（増減のあとの評判） }]。
// 同じ時刻の介入（雨と、その雨で起きた洪水）は1つにまとめる。
// 介入と介入のあいだは、どの介入の分も同じ割合で減るので、評判をそのまま減らせばよい
function reputationSteps(acts) {
  const steps = [];
  for (const act of acts) {
    const type = TYPES[act.type];
    if (!type) continue; // 知らない種類の記録は使わない
    const last = steps[steps.length - 1];
    if (last && last.t === act.t) last.gain += type.reputation;
    else steps.push({ t: act.t, year: act.year, gain: type.reputation });
  }
  let previous = null;
  for (const step of steps) {
    const before = previous
      ? decay(previous.value, step.year - previous.year)
      : 0;
    step.value = Math.max(
      -FAITH.limit,
      Math.min(FAITH.limit, before + step.gain),
    );
    previous = step;
  }
  return steps;
}

// 世界年 y の神のようす: { reputation（評判。−100〜+100）, religion（宗教が生まれた介入の
// 現実の時刻 t と世界年 year。まだなら null） }。
// 宗教は、ある介入で評判が初めて +40 以上になったときに生まれる。
// acts は介入の記録（interventions.js の allActs。起きた順）
export function faithAt(y, acts) {
  const steps = reputationSteps(acts.filter((act) => act.year <= y));
  const last = steps[steps.length - 1];
  const born = steps.find((step) => step.value >= FAITH.good);
  return {
    reputation: last ? decay(last.value, y - last.year) : 0,
    religion: born ? { t: born.t, year: born.year } : null,
  };
}

// 評判が limit を越えているあいだ（limit が正なら limit 以上、負なら limit 以下）:
// [{ start, end }]（世界年）。介入のあと評判は 0 へ近づくので、limit の内側に戻る世界年は
// 計算で求まる（value × 0.5^(年数 ÷ 50) ＝ limit を解く）。次の介入が先なら、そこで区切る
function spansBeyond(acts, limit) {
  const steps = reputationSteps(acts);
  const spans = [];
  steps.forEach((step, i) => {
    if (step.value / limit < 1) return;
    const years = FAITH.halfLife * Math.log2(step.value / limit);
    const next = steps[i + 1];
    const end = Math.min(step.year + years, next ? next.year : Infinity);
    if (end > step.year) spans.push({ start: step.year, end });
  });
  return spans;
}

// 人々が神を恐れているあいだ（評判が −40 以下のあいだ）: [{ start, end }]（世界年）
export function fearSpans(acts) {
  return spansBeyond(acts, FAITH.fear);
}

// 宗教があり、評判が +40 以上のあいだ: [{ start, end }]（世界年）。
// 宗教は評判が初めて +40 以上になった介入で生まれるので、+40 以上のあいだには必ず宗教がある
export function goodSpans(acts) {
  return spansBeyond(acts, FAITH.good);
}

// 世界年 y の評判（steps は reputationSteps の結果。y ちょうどの介入も数える）
function reputationAt(steps, y) {
  let last = null;
  for (const step of steps) {
    if (step.year > y) break;
    last = step;
  }
  return last ? decay(last.value, y - last.year) : 0;
}

// 世界年 y の時代の番号（periods は時代の移り変わり。y ちょうどに変わったなら、変わったあと）
function eraAt(periods, y) {
  let era = 0;
  for (const period of periods) {
    if (period.start > y) break;
    era = period.era;
  }
  return era;
}

// 都市ごとの、神殿が建った世界年（SITES の順。まだなら null）。
// 神殿は、人が住んでいる都市に、宗教があって評判が +40 以上になった最初の時点で建つ。
// 一度建つと、その都市に人が住むあいだ残る。
// 評判が +40 に届くのは介入の時点だけで（介入のあいだは 0 へ近づくだけ）、人が住む都市が
// 増えるのは時代の変わり目だけなので、その2つの時点を順に調べればよい。
// acts は介入の記録（allActs。起きた順）、periods は時代の移り変わり（civ.js の eraTimeline）
export function templeYears(acts, periods) {
  const years = SITES.map(() => null);
  const steps = reputationSteps(acts);
  const born = steps.find((step) => step.value >= FAITH.good);
  if (!born) return years;
  const times = [
    ...steps.map((step) => step.year),
    ...periods.map((period) => period.start),
  ]
    .filter((y) => y >= born.year)
    .sort((a, b) => a - b);
  for (const y of times) {
    if (reputationAt(steps, y) < FAITH.good) continue;
    sitesInEra(eraAt(periods, y)).forEach((site, k) => {
      if (years[k] === null) years[k] = y;
    });
  }
  return years;
}

// 信者の数 ＝ 人口 × 評判 ÷ 100（宗教があるときだけ。評判が 0 以下なら 0人）。
// population は今の人口、faith は faithAt の結果。人口と評判から毎回計算する
export function believersOf(population, faith) {
  if (!faith.religion) return 0;
  const share = Math.min(1, Math.max(0, faith.reputation / FAITH.limit));
  return Math.round(population * share);
}

// 評判の段階: "good"（善い神。+40 以上）・"bad"（悪い神。−40 以下）・"calm"（どちらでもない）
export function moodOf(reputation) {
  if (reputation >= FAITH.good) return "good";
  if (reputation <= FAITH.fear) return "bad";
  return "calm";
}

// ----- 評判を文字にする -----
const MOOD_NAMES = { good: "善い神", bad: "悪い神", calm: "どちらでもない" };

// 例: +52　善い神、−48　悪い神、+12　どちらでもない。
// 数は 0 の側へ切り捨てる（+39.6 を +40 と書いて、善い神でないのに境を越えて見えないように）
export function formatReputation(reputation) {
  const n = Math.trunc(reputation);
  const number = n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
  return `${number}　${MOOD_NAMES[moodOf(reputation)]}`;
}

// 例: 信者 1,234人（人口の 45%） ／ 信者 0人
export function formatBelievers(believers, population) {
  const count = `信者 ${believers.toLocaleString("ja-JP")}人`;
  if (believers === 0 || population <= 0) return count;
  return `${count}（人口の ${Math.round((believers / population) * 100)}%）`;
}

// 例: 宗教は 人類誕生から 35年に生まれた ／ 宗教はまだない（評判が +40 に届くと生まれる）。
// 人々が神を恐れているあいだ（悪い神）は、恐れていること（宗教があれば、衰えていること）を書く
export function formatReligion(religion, reputation = 0) {
  const fear = moodOf(reputation) === "bad";
  if (!religion) {
    if (fear) return "人々は神を恐れている（人口の伸びが鈍る）";
    return `宗教はまだない（評判が +${FAITH.good} に届くと生まれる）`;
  }
  if (fear) return "人々は神を恐れ、宗教は衰えている（人口の伸びが鈍る）";
  return `宗教は 人類誕生から ${Math.floor(religion.year)}年に生まれた`;
}
