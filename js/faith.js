// 評判と宗教: 介入の記録から、神の評判・宗教の誕生・神殿が建つ時・人々が神を恐れているあいだを、
// 人口と評判から信者の数を計算する（描かずに計算だけ）。
// 評判 ＝ 各介入の評判の値 × 減り方 の合計（−100〜+100 に収める）。
// 減り方: 介入から50時間で半分になる（人々は少しずつ忘れる）。
// −100〜+100 には介入のたびに収め、はみ出した分は残さない（端にいても、次の介入で必ず動くように）。
// 時点と長さは、すべて発展の時間（時間。介入の at は、interventions.js の allActs が付ける）
import { CONFIG } from "./config.js";
import { SITES, sitesInLook } from "./map.js";
import { stageAt } from "./tech.js";

const FAITH = CONFIG.faith;
const TYPES = CONFIG.interventions.types;

// 評判 value が、hours 時間たって減ったあとの値
function decay(value, hours) {
  return value * 0.5 ** (hours / FAITH.halfLife);
}

// 介入のたびの評判: [{ t, at, gain（その時の増減）, value（増減のあとの評判） }]。
// 同じ時刻の介入（雨と、その雨で起きた洪水）は1つにまとめる。
// 介入と介入のあいだは、どの介入の分も同じ割合で減るので、評判をそのまま減らせばよい
function reputationSteps(acts) {
  const steps = [];
  for (const act of acts) {
    const type = TYPES[act.type];
    if (!type) continue; // 知らない種類の記録は使わない
    const last = steps[steps.length - 1];
    if (last && last.t === act.t) last.gain += type.reputation;
    else steps.push({ t: act.t, at: act.at, gain: type.reputation });
  }
  let previous = null;
  for (const step of steps) {
    const before = previous ? decay(previous.value, step.at - previous.at) : 0;
    step.value = Math.max(
      -FAITH.limit,
      Math.min(FAITH.limit, before + step.gain),
    );
    previous = step;
  }
  return steps;
}

// 時点 h の神のようす: { reputation（評判。−100〜+100）, religion（宗教が生まれた介入の
// 現実の時刻 t と時点 at。まだなら null） }。
// 宗教は、ある介入で評判が初めて +40 以上になったときに生まれる。
// acts は介入の記録（interventions.js の allActs。起きた順）
export function faithAt(h, acts) {
  const steps = reputationSteps(acts.filter((act) => act.at <= h));
  const last = steps[steps.length - 1];
  const born = steps.find((step) => step.value >= FAITH.good);
  return {
    reputation: last ? decay(last.value, h - last.at) : 0,
    religion: born ? { t: born.t, at: born.at } : null,
  };
}

// 評判が limit を越えているあいだ（limit が正なら limit 以上、負なら limit 以下）:
// [{ start, end }]。介入のあと評判は 0 へ近づくので、limit の内側に戻る時点は
// 計算で求まる（value × 0.5^(時間 ÷ 50) ＝ limit を解く）。次の介入が先なら、そこで区切る
function spansBeyond(acts, limit) {
  const steps = reputationSteps(acts);
  const spans = [];
  steps.forEach((step, i) => {
    if (step.value / limit < 1) return;
    const hours = FAITH.halfLife * Math.log2(step.value / limit);
    const next = steps[i + 1];
    const end = Math.min(step.at + hours, next ? next.at : Infinity);
    if (end > step.at) spans.push({ start: step.at, end });
  });
  return spans;
}

// 人々が神を恐れているあいだ（評判が −40 以下のあいだ）: [{ start, end }]
export function fearSpans(acts) {
  return spansBeyond(acts, FAITH.fear);
}

// 宗教があり、評判が +40 以上のあいだ: [{ start, end }]。
// 宗教は評判が初めて +40 以上になった介入で生まれるので、+40 以上のあいだには必ず宗教がある
export function goodSpans(acts) {
  return spansBeyond(acts, FAITH.good);
}

// 時点 h の評判（steps は reputationSteps の結果。h ちょうどの介入も数える）
function reputationAt(steps, h) {
  let last = null;
  for (const step of steps) {
    if (step.at > h) break;
    last = step;
  }
  return last ? decay(last.value, h - last.at) : 0;
}

// 都市ごとの、神殿が建った時点（SITES の順。まだなら null）。
// 神殿は、人が住んでいる都市に、宗教があって評判が +40 以上になった最初の時点で建つ。
// 一度建つと、その都市に人が住むあいだ残る。
// 評判が +40 に届くのは介入の時点だけで（介入のあいだは 0 へ近づくだけ）、人が住む都市が
// 増えるのは大地の見た目が変わる時点だけなので、その2つの時点を順に調べればよい。
// acts は介入の記録（allActs。起きた順）、looks は大地の見た目の移り変わり（tech.js の researchAt）
export function templeTimes(acts, looks) {
  const built = SITES.map(() => null);
  const steps = reputationSteps(acts);
  const born = steps.find((step) => step.value >= FAITH.good);
  if (!born) return built;
  const times = [...steps.map((step) => step.at), ...looks.map((l) => l.start)]
    .filter((h) => h >= born.at)
    .sort((a, b) => a - b);
  for (const h of times) {
    if (reputationAt(steps, h) < FAITH.good) continue;
    sitesInLook(stageAt(looks, h).look).forEach((site, k) => {
      if (built[k] === null) built[k] = h;
    });
  }
  return built;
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

// 例: 宗教は 人類誕生から 7,035年に生まれた ／ 宗教はまだない（評判が +40 に届くと生まれる）。
// 人々が神を恐れているあいだ（悪い神）は、恐れていること（宗教があれば、衰えていること）を書く。
// yearOf は時点（発展の時間）を世界年に直す関数（civ.js の civilizationAt の yearOf）
export function formatReligion(religion, reputation = 0, yearOf = (h) => h) {
  const fear = moodOf(reputation) === "bad";
  if (!religion) {
    if (fear) return "人々は神を恐れている（人口の伸びが鈍る）";
    return `宗教はまだない（評判が +${FAITH.good} に届くと生まれる）`;
  }
  if (fear) return "人々は神を恐れ、宗教は衰えている（人口の伸びが鈍る）";
  const year = Math.floor(yearOf(religion.at)).toLocaleString("ja-JP");
  return `宗教は 人類誕生から ${year}年に生まれた`;
}
