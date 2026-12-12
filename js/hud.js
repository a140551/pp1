// 上の表示: 左上「この世界の時間」とその下の「神の評判」・真ん中「文明」・右上「現実の時刻」と、
// 時代が変わったときに画面の真ん中に出す知らせ
import { CONFIG } from "./config.js";
import {
  seasonIndex,
  yearProgress,
  realTimeAtWorldYear,
  formatClockCaption,
  formatTime,
  formatRate,
  formatWorldYear,
  formatDayOfYear,
} from "./clock.js";
import { formatCivStats, formatNextEra } from "./civ.js";
import { formatReputation, moodOf } from "./faith.js";
import {
  makeText,
  setText,
  drawPanelBg,
  drawSeasonRing,
  drawBadge,
  drawProgressBar,
  drawMeter,
  fadeInOut,
  hudScale,
} from "./draw.js";

// 上の表示を作って舞台に置く。戻り値は { layout, update, bottom }
export function createHud(app, records) {
  let panelsBottom = 0; // 3つの枠のうち、いちばん下の枠の下の端
  // 左上: この世界の時間（季節の輪・世界年と季節・その年の何日目か）
  const worldPanel = new PIXI.Container();
  const worldBg = new PIXI.Graphics();
  const ring = new PIXI.Graphics();
  const ringLabel = makeText({ fontSize: 22, fontWeight: "bold" });
  const worldCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const yearText = makeText({ fontSize: 28, fontWeight: "bold" });
  const dayText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  ringLabel.anchor.set(0.5);
  worldCaption.text = "この世界の時間";
  worldPanel.addChild(worldBg, ring, ringLabel);
  worldPanel.addChild(worldCaption, yearText, dayText);
  app.stage.addChild(worldPanel);

  // 左上（この世界の時間の下）: 神の評判（評判の値と、悪い神〜善い神のメーター）
  const faithPanel = new PIXI.Container();
  const faithBg = new PIXI.Graphics();
  const faithCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const reputationText = makeText({ fontSize: 16, fontWeight: "bold" });
  const meter = new PIXI.Graphics();
  const badLabel = makeText({ fontSize: 11, fill: CONFIG.color.subText });
  const goodLabel = makeText({ fontSize: 11, fill: CONFIG.color.subText });
  faithCaption.text = "神の評判";
  badLabel.text = "悪い神";
  goodLabel.text = "善い神";
  goodLabel.anchor.set(1, 0);
  faithPanel.addChild(faithBg, faithCaption, reputationText, meter);
  faithPanel.addChild(badLabel, goodLabel);
  app.stage.addChild(faithPanel);
  let meterWidth = 0;
  let meterDrawn = null; // 描いてあるメーターの「評判・幅」
  let reputationColor = null; // 評判の文字の色

  // 右上: 現実の時刻と、今の倍率
  const clockPanel = new PIXI.Container();
  const clockBg = new PIXI.Graphics();
  const dateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const timeText = makeText({
    fontFamily: CONFIG.digitFont,
    fontSize: 36,
    fontWeight: "bold",
  });
  const rateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  dateText.anchor.set(1, 0);
  timeText.anchor.set(1, 0);
  rateText.anchor.set(1, 0);
  clockPanel.addChild(clockBg, dateText, timeText, rateText);
  app.stage.addChild(clockPanel);

  // 上の真ん中: 文明（今の時代と質・発展度・人口・建物・次の時代まで）
  const civPanel = new PIXI.Container();
  const civBg = new PIXI.Graphics();
  const civCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraText = makeText({ fontSize: 24, fontWeight: "bold" });
  const qualityBadge = new PIXI.Graphics();
  const qualityText = makeText({ fontSize: 13, fontWeight: "bold" });
  const statsText = makeText({ fontSize: 14 });
  const nextText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraBar = new PIXI.Graphics();
  civCaption.text = "文明";
  civPanel.addChild(civBg, civCaption, eraText, qualityBadge, qualityText);
  civPanel.addChild(statsText, nextText, eraBar);
  app.stage.addChild(civPanel);
  let qualityColor = null; // 今の時代の質の色
  let eraBarWidth = 0;

  // 画面の真ん中: 時代が変わってから少しのあいだ、知らせを出す
  const banner = new PIXI.Container();
  const bannerBg = new PIXI.Graphics();
  const bannerCaption = makeText({ fontSize: 16, fill: CONFIG.color.subText });
  const bannerTitle = makeText({ fontSize: 40, fontWeight: "bold" });
  const bannerQuality = makeText({ fontSize: 20, fontWeight: "bold" });
  for (const text of [bannerCaption, bannerTitle, bannerQuality]) {
    text.anchor.set(0.5, 0);
  }
  banner.addChild(bannerBg, bannerCaption, bannerTitle, bannerQuality);
  banner.visible = false;
  app.stage.addChild(banner);

  // 枠の大きさを中の文字に合わせる（minWidth より狭くはしない）。戻り値は枠の大きさ
  function layoutWorldPanel(minWidth = 0) {
    const { padding, ringRadius } = CONFIG.hud;
    const ringSize = ringRadius * 2 + ringRadius * 0.3;
    const textX = padding + ringSize + 14;
    worldCaption.position.set(textX, padding);
    yearText.position.set(textX, worldCaption.y + worldCaption.height);
    dayText.position.set(textX, yearText.y + yearText.height);
    const textWidth = Math.max(
      worldCaption.width,
      yearText.width,
      dayText.width,
    );
    const width = Math.max(minWidth, textX + textWidth + padding);
    const height = dayText.y + dayText.height + padding * 0.8;
    ring.position.set(padding + ringSize / 2, height / 2);
    ringLabel.position.copyFrom(ring.position);
    drawPanelBg(worldBg, width, height);
    return { width, height };
  }

  function layoutFaithPanel(minWidth = 0) {
    const { padding, meterWidth: least } = CONFIG.hud;
    faithCaption.position.set(padding, padding);
    // 評判の値は見出しの右に、下の端をそろえて置く
    reputationText.position.set(
      faithCaption.x + faithCaption.width + 10,
      faithCaption.y + faithCaption.height - reputationText.height,
    );
    const width = Math.max(
      minWidth,
      least + padding * 2,
      reputationText.x + reputationText.width + padding,
    );
    meterWidth = width - padding * 2;
    meter.position.set(padding, faithCaption.y + faithCaption.height + 10);
    badLabel.position.set(padding, meter.y + 13);
    goodLabel.position.set(width - padding, meter.y + 13);
    const height = badLabel.y + badLabel.height + padding * 0.8;
    drawPanelBg(faithBg, width, height);
    meterDrawn = null;
    return { width, height };
  }

  function layoutClockPanel() {
    const { padding } = CONFIG.hud;
    const width =
      Math.max(dateText.width, timeText.width, rateText.width) + padding * 2;
    dateText.position.set(width - padding, padding);
    timeText.position.set(width - padding, dateText.y + dateText.height);
    rateText.position.set(width - padding, timeText.y + timeText.height);
    const height = rateText.y + rateText.height + padding * 0.8;
    drawPanelBg(clockBg, width, height);
    return { width, height };
  }

  function layoutCivPanel() {
    const { padding, civMinWidth } = CONFIG.hud;
    civCaption.position.set(padding, padding);
    eraText.position.set(padding, civCaption.y + civCaption.height);
    // 時代の質の札は、時代の名前の右に置く
    const badgeWidth = qualityText.width + 16;
    const badgeHeight = qualityText.height + 4;
    qualityBadge.position.set(
      eraText.x + eraText.width + 10,
      eraText.y + (eraText.height - badgeHeight) / 2,
    );
    qualityText.position.set(qualityBadge.x + 8, qualityBadge.y + 2);
    drawBadge(qualityBadge, badgeWidth, badgeHeight, qualityColor);
    statsText.position.set(padding, eraText.y + eraText.height + 2);
    nextText.position.set(padding, statsText.y + statsText.height);
    eraBar.position.set(padding, nextText.y + nextText.height + 6);
    // 文字が少し変わっただけで枠の幅が揺れないように、幅は40ずつ変える
    const contentWidth = Math.max(
      civMinWidth,
      qualityBadge.x + badgeWidth - padding,
      statsText.width,
      nextText.width,
    );
    eraBarWidth = Math.ceil(contentWidth / 40) * 40;
    const width = eraBarWidth + padding * 2;
    const height = eraBar.y + 6 + padding;
    drawPanelBg(civBg, width, height);
    return { width, height };
  }

  // 4つの枠を画面の上に置く。左の列（この世界の時間と、その下の神の評判）は幅をそろえる。
  // 横に並ばないときは、2段・3段…に重ねる
  function layoutPanels() {
    const { margin } = CONFIG.hud;
    const screenWidth = app.screen.width;
    const scale = hudScale(screenWidth);
    const leftWidth = Math.max(
      layoutWorldPanel().width,
      layoutFaithPanel().width,
    );
    const world = layoutWorldPanel(leftWidth);
    const faith = layoutFaithPanel(leftWidth);
    const civ = layoutCivPanel();
    const clock = layoutClockPanel();
    const panels = [
      [worldPanel, world],
      [faithPanel, faith],
      [civPanel, civ],
      [clockPanel, clock],
    ];
    for (const [panel] of panels) panel.scale.set(scale);
    // 枠 panel（高さ height）のすぐ下
    const below = (panel, height) => panel.y + height * scale + margin / 2;
    const clockX = screenWidth - margin - clock.width * scale;
    const oneRow = (leftWidth + civ.width + clock.width) * scale + margin * 4;
    const twoInRow = (leftWidth + clock.width) * scale + margin * 3;
    worldPanel.position.set(margin, margin);
    if (oneRow <= screenWidth) {
      // 1段: 左（この世界の時間と神の評判）・真ん中（文明）・右（現実の時刻）
      faithPanel.position.set(margin, below(worldPanel, world.height));
      const left = margin + leftWidth * scale;
      civPanel.position.set((left + clockX - civ.width * scale) / 2, margin);
      clockPanel.position.set(clockX, margin);
    } else if (twoInRow <= screenWidth) {
      // 2段: 上に左と右、その下に文明と神の評判（横に並ばなければ、神の評判をさらに下へ）
      clockPanel.position.set(clockX, margin);
      const top = Math.max(world.height, clock.height) * scale;
      civPanel.position.set(margin, margin * 1.5 + top);
      const beside = (civ.width + leftWidth) * scale + margin * 3;
      if (beside <= screenWidth) {
        faithPanel.position.set(margin * 2 + civ.width * scale, civPanel.y);
      } else {
        faithPanel.position.set(margin, below(civPanel, civ.height));
      }
    } else {
      // 縦に重ねる
      clockPanel.position.set(margin, below(worldPanel, world.height));
      civPanel.position.set(margin, below(clockPanel, clock.height));
      faithPanel.position.set(margin, below(civPanel, civ.height));
    }
    panelsBottom = Math.max(
      ...panels.map(([panel, size]) => panel.y + size.height * scale),
    );
  }

  // 真ん中の知らせの中身を並べる
  function layoutBanner() {
    const padding = 28;
    bannerTitle.position.set(0, bannerCaption.height + 4);
    bannerQuality.position.set(0, bannerTitle.y + bannerTitle.height + 2);
    const width =
      Math.max(bannerCaption.width, bannerTitle.width, bannerQuality.width) +
      padding * 2;
    const height = bannerQuality.y + bannerQuality.height;
    bannerBg
      .clear()
      .roundRect(-width / 2, -padding * 0.8, width, height + padding * 1.6, 18)
      .fill({ color: CONFIG.color.panel, alpha: 0.75 });
    const screen = app.screen;
    banner.position.set(screen.width / 2, (screen.height - height) / 2);
  }

  function layout() {
    layoutPanels();
    layoutBanner();
  }

  // 時代の進み具合の棒（今の時代の始まり〜次の時代の始まり）
  function drawEraProgress(civ) {
    const next = CONFIG.eras[civ.current.era + 1];
    eraBar.visible = Boolean(next);
    if (!next) return;
    const from = CONFIG.eras[civ.current.era].from;
    const fraction = (civ.development - from) / (next.from - from);
    drawProgressBar(eraBar, eraBarWidth, fraction, qualityColor);
  }

  // 今の時代に入ってから少しのあいだ（現実の時間で）、真ん中に知らせを出す
  function updateBanner(civ, nowMs) {
    const { periods, current } = civ;
    const { speeds } = records;
    const enteredAt = realTimeAtWorldYear(current.start, nowMs, speeds);
    const shown = nowMs - enteredAt;
    banner.visible =
      periods.length > 1 && shown >= 0 && shown < CONFIG.eraBannerMs;
    if (!banner.visible) return;
    const previous = periods[periods.length - 2];
    const quality = CONFIG.qualities[current.quality];
    const changes = [
      setText(
        bannerCaption,
        previous.era > current.era ? "文明が後退した" : "新しい時代",
      ),
      setText(bannerTitle, CONFIG.eras[current.era].name),
      setText(bannerQuality, quality.name),
    ];
    if (changes.includes(true)) {
      bannerQuality.style.fill = quality.color;
      layoutBanner();
    }
    banner.alpha = fadeInOut(shown, CONFIG.eraBannerMs);
  }

  // 評判の値の色（善い神は金、悪い神は赤紫、どちらでもないときは白）とメーター
  function updateReputation(reputation) {
    const mood = moodOf(reputation);
    const color =
      mood === "calm" ? CONFIG.color.text : CONFIG.faith.colors[mood];
    if (color !== reputationColor) {
      reputationColor = color;
      reputationText.style.fill = color;
    }
    // メーターは、白い丸が少し動いたときだけ描き直す
    const key = `${Math.round(reputation * 4)} ${meterWidth}`;
    if (key === meterDrawn) return;
    meterDrawn = key;
    drawMeter(meter, meterWidth, reputation);
  }

  // 毎フレーム: main.js が計算した「世界の今」を受け取って、表示を更新する。
  // ruined は、まだ建て直されていない建物の数。faith は神の評判（faith.js の faithAt）
  function update({ now, nowMs, worldYear, rate, civ, ruined, faith }) {
    const season = CONFIG.seasons[seasonIndex(worldYear)];
    const quality = CONFIG.qualities[civ.current.quality];
    if (quality.color !== qualityColor) {
      qualityColor = quality.color;
      qualityText.style.fill = quality.color;
    }

    const changes = [
      setText(dateText, formatClockCaption(now)),
      setText(timeText, formatTime(now)),
      setText(rateText, formatRate(rate)),
      setText(yearText, formatWorldYear(worldYear)),
      setText(dayText, formatDayOfYear(worldYear)),
      setText(eraText, CONFIG.eras[civ.current.era].name),
      setText(qualityText, quality.name),
      setText(statsText, formatCivStats(civ, ruined)),
      setText(nextText, formatNextEra(civ, rate)),
      setText(reputationText, formatReputation(faith.reputation)),
    ];
    if (setText(ringLabel, season.name)) ringLabel.style.fill = season.color;
    drawSeasonRing(ring, yearProgress(worldYear));
    if (changes.includes(true)) layoutPanels();
    updateReputation(faith.reputation);
    drawEraProgress(civ);
    updateBanner(civ, nowMs);
  }

  // 上の表示の下の端（世界の地平線は、ここより下に置く）
  function bottom() {
    return panelsBottom;
  }

  return { layout, update, bottom };
}
