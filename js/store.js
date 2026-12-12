// 保存: 記録を localStorage に読み書きする
import { CONFIG } from "./config.js";

// 記録の形: { version, firstOpened, seed, rates: [{ t, rate }, …], interventions: [{ type, u, v, t }, …] }
// ・firstOpened: このブラウザで最初に開いた現実の時刻（ミリ秒）。ゲームの開始（世界年 0年）
// ・seed: 乱数の種（最初に開いたときに決める整数）。技術の必要な発展度のぶれと、
//   研究する順番を決める（tech.js）
// ・rates: 「現実の時刻 t から、倍率 rate（世界年が現実の何倍で進むか）で進んだ」という記録。
//   時刻の順に並ぶ。最初の1件は、ゲームの開始から倍率1倍
// ・interventions: 神の介入。種類 type、場所 u・v、現実の時刻 t。起きた順に並ぶ
// ・religion: 宗教の誕生 { t }（生まれた介入の現実の時刻。生まれるまでは、ない）
// ・lastSeen: 最後に見ていた現実の時刻（ミリ秒。「留守の間に起きたこと」に使う）
// 時間で決まるもの（世界年・発展度など）は記録せず、現実の時刻と倍率の記録から毎回求める

// 今の記録の形の番号
const VERSION = 4;

// 確認用（release の前に外す）: アドレスに ?debug を付けて開いたか
export const debugMode =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).has("debug");

// 記録を保存するキー（前の形の記録は別のキーにあり、読まない。消さずにそのまま残る）。
// 確認用のときは別のキーにして、本当の記録に触れない
const STORAGE_KEY = debugMode
  ? `${CONFIG.storageKey}-debug`
  : CONFIG.storageKey;

function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.warn("記録を読めませんでした", error);
    return null;
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.warn("記録を保存できませんでした", error);
  }
}

// 乱数の種を1つ決める（0〜2^32 − 1 の整数）
function newSeed() {
  return Math.floor(Math.random() * 2 ** 32);
}

// ページを開いたとき: 記録を読む。記録がなければ、今の時刻 nowMs をゲームの開始とし、
// 「ゲームの開始から倍率1倍（現実と同じ）で進む」という記録を1件と、乱数の種を作って保存する
export function openRecords(nowMs) {
  const saved = loadRecords();
  if (
    saved &&
    saved.version === VERSION &&
    Array.isArray(saved.rates) &&
    saved.rates.length > 0 &&
    Number.isInteger(saved.seed)
  ) {
    if (!Array.isArray(saved.interventions)) saved.interventions = [];
    if (!Number.isFinite(saved.firstOpened))
      saved.firstOpened = saved.rates[0].t;
    return saved;
  }
  const records = {
    version: VERSION,
    firstOpened: nowMs,
    seed: newSeed(),
    rates: [{ t: nowMs, rate: 1 }],
    interventions: [],
  };
  saveRecords(records);
  return records;
}

// 倍率を1件（「現実の時刻 t から、倍率 rate で進む」）、記録に足して保存する
export function addRate(records, rate) {
  records.rates.push(rate);
  saveRecords(records);
}

// 宗教の誕生（現実の時刻 t）を記録して保存する
export function setReligion(records, religion) {
  records.religion = religion;
  saveRecords(records);
}

// 最後に見ていた現実の時刻 t を記録して保存する。
// 保存してある記録を読み直して、この時刻だけを書き換える（ときどき保存するので、
// ほかのタブで足した介入などを、このページが持っている古い記録で上書きしないように）
export function setLastSeen(records, t) {
  records.lastSeen = t;
  const saved = loadRecords() ?? records;
  saved.lastSeen = t;
  saveRecords(saved);
}

// 介入を1件、記録に足して保存する
export function addIntervention(records, intervention) {
  records.interventions.push(intervention);
  saveRecords(records);
}

// 確認用（release の前に外す。debug.js が使う）: 記録の中身を changes で書き換えて保存する
export function rewriteRecords(records, changes) {
  Object.assign(records, changes);
  saveRecords(records);
}

// 確認用（release の前に外す。debug.js が使う）: 確認用の記録を消す
export function clearDebugRecords() {
  if (debugMode) localStorage.removeItem(STORAGE_KEY);
}
