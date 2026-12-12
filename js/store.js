// 保存: 記録を localStorage に読み書きする
import { CONFIG } from "./config.js";
import { DEBUG } from "./debug.js";

// 記録の形: { version, firstOpened, speeds: [{ t, rate }, …], interventions: [{ type, u, v, t, year }, …] }
// ・firstOpened: このブラウザで最初に開いた現実の時刻（ミリ秒）
// ・speeds: 「現実の時刻 t から、倍率 rate で進んだ」という記録。時刻の順に並ぶ
// ・interventions: 神の介入。種類 type、場所 u・v、現実の時刻 t、その時の世界年 year。起きた順に並ぶ
// ・religion: 宗教の誕生 { t, year }（生まれた介入の現実の時刻と世界年。生まれるまでは、ない）
// ・lastSeen: 最後に見ていた現実の時刻（ミリ秒。「留守の間に起きたこと」に使う）

// 記録を保存するキー（確認用: 確認モードのときは別のキーにする。release の前に外す）
const STORAGE_KEY = DEBUG ? `${CONFIG.storageKey}-debug` : CONFIG.storageKey;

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

// ページを開いたとき: 記録を読む。記録がなければ「世界の始まりから今まで
// 標準の倍率で進んでいた」という記録を1件作って保存する
export function openRecords(nowMs) {
  const saved = loadRecords();
  if (saved && Array.isArray(saved.speeds) && saved.speeds.length > 0) {
    // 介入を作る前の記録には、介入の一覧がない
    if (!Array.isArray(saved.interventions)) saved.interventions = [];
    return saved;
  }
  const records = {
    version: 1,
    firstOpened: nowMs,
    speeds: [{ t: CONFIG.worldStart, rate: CONFIG.standardRate }],
    interventions: [],
  };
  saveRecords(records);
  return records;
}

// 速さを1件（「現実の時刻 t から、倍率 rate で進む」）、記録に足して保存する
export function addSpeed(records, speed) {
  records.speeds.push(speed);
  saveRecords(records);
}

// 宗教の誕生（現実の時刻 t と世界年 year）を記録して保存する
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
