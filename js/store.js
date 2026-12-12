// 保存: 記録を localStorage に読み書きする
import { CONFIG } from "./config.js";

// 記録の形: { version, firstOpened, rates: [{ t, rate }, …], interventions: [{ type, u, v, t }, …] }
// ・firstOpened: このブラウザで最初に開いた現実の時刻（ミリ秒）
// ・rates: 「現実の時刻 t から、倍率 rate（世界年が現実の何倍で進むか）で進んだ」という記録。
//   時刻の順に並ぶ
// ・interventions: 神の介入。種類 type、場所 u・v、現実の時刻 t。起きた順に並ぶ
// ・religion: 宗教の誕生 { t }（生まれた介入の現実の時刻。生まれるまでは、ない）
// ・lastSeen: 最後に見ていた現実の時刻（ミリ秒。「留守の間に起きたこと」に使う）
// 時間で決まるもの（世界年・発展度など）は記録せず、現実の時刻と倍率の記録から毎回求める

// 今の記録の形の番号
const VERSION = 3;

// 記録を保存するキー（前の形の記録は別のキーにあり、読まない。消さずにそのまま残る）
const STORAGE_KEY = CONFIG.storageKey;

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

// ページを開いたとき: 記録を読む。記録がなければ「ゲームの開始から今まで
// 倍率1倍（現実と同じ）で進んでいた」という記録を1件作って保存する
export function openRecords(nowMs) {
  const saved = loadRecords();
  if (
    saved &&
    saved.version === VERSION &&
    Array.isArray(saved.rates) &&
    saved.rates.length > 0
  ) {
    if (!Array.isArray(saved.interventions)) saved.interventions = [];
    return saved;
  }
  const records = {
    version: VERSION,
    firstOpened: nowMs,
    rates: [{ t: CONFIG.worldStart, rate: 1 }],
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
