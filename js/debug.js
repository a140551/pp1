// 確認用（release の前に、このファイルごと外す）
// URL の最後に ?debug-hours=40 のように付けて開くと、時刻を40時間先にずらす。
// そのときの記録は本当の記録とは別のキーに保存して、本当の記録を汚さない
// （ずらすのは clock.js の getNow、キーを変えるのは store.js）
import { CONFIG } from "./config.js";
import { makeText } from "./draw.js";

const params = new URLSearchParams(location.search);
export const DEBUG = params.has("debug-hours");
export const DEBUG_HOURS = Number(params.get("debug-hours")) || 0;

// 確認モードのときは、左下に札を出す。戻り値は、札の置き場所を決める関数
export function createDebugBadge(app) {
  const badge = new PIXI.Container();
  if (DEBUG) {
    const sign = DEBUG_HOURS > 0 ? "+" : "";
    const label = makeText({ fontSize: 13, fontWeight: "bold" });
    label.text = `確認モード：時刻を ${sign}${DEBUG_HOURS}時間ずらしています（記録は別に保存）`;
    label.position.set(10, 6);
    const bg = new PIXI.Graphics()
      .roundRect(0, 0, label.width + 20, label.height + 12, 8)
      .fill({ color: 0xb3261e, alpha: 0.9 });
    badge.addChild(bg, label);
    app.stage.addChild(badge);
  }
  return function layoutDebugBadge() {
    const { margin } = CONFIG.hud;
    badge.position.set(margin, app.screen.height - margin - badge.height);
  };
}
