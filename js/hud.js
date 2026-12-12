// 上の表示: 左上「この世界の時間」とその下の「神の評判」・真ん中「文明」・右上「現実の時刻」と、
// 時代が変わったときと宗教が生まれたときに、画面の真ん中に出す知らせ
import { CONFIG } from "./config.js";
import {
  seasonIndex,
  seasonPhase,
  seasonShown,
  realTimeOfYear,
  formatClockCaption,
  formatElapsed,
  formatMonthDay,
  formatMultiplier,
  formatPace,
  formatTime,
  formatWorldYear,
} from "./clock.js";
import {
  formatCivStats,
  formatInstitutions,
  formatNextTech,
  formatProduction,
} from "./civ.js";
import {
  believersOf,
  formatBelievers,
  formatReligion,
  formatReputation,
  moodOf,
} from "./faith.js";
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
  let panelsBottom = 0; // 4つの枠のうち、いちばん下の枠の下の端
  // 左上: この世界の時間（季節の輪・世界年・その年の月と日と時と季節）
  const worldPanel = new PIXI.Container();
  const worldBg = new PIXI.Graphics();
  const ring = new PIXI.Graphics();
  const ringLabel = makeText({ fontSize: 22, fontWeight: "bold" });
  const worldCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const yearText = makeText({ fontSize: 28, fontWeight: "bold" });
  // 月・日・時は毎フレーム変わるので、数字の幅がそろう書体で書く（枠の幅が揺れないように）
  const dayText = makeText({
    fontFamily: CONFIG.numberFont,
    fontSize: 14,
    fill: CONFIG.color.subText,
  });
  ringLabel.anchor.set(0.5);
  worldCaption.text = "この世界の時間";
  worldPanel.addChild(worldBg, ring, ringLabel);
  worldPanel.addChild(worldCaption, yearText, dayText);
  app.stage.addChild(worldPanel);

  // 左上（この世界の時間の下）: 神の評判（評判の値・悪い神〜善い神のメーター・宗教・信者の数）
  const faithPanel = new PIXI.Container();
  const faithBg = new PIXI.Graphics();
  const faithCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const reputationText = makeText({ fontSize: 16, fontWeight: "bold" });
  const meter = new PIXI.Graphics();
  const badLabel = makeText({ fontSize: 11, fill: CONFIG.color.subText });
  const goodLabel = makeText({ fontSize: 11, fill: CONFIG.color.subText });
  const religionText = makeText({ fontSize: 13 });
  const believersText = makeText({ fontSize: 13 });
  faithCaption.text = "神の評判";
  badLabel.text = "悪い神";
  goodLabel.text = "善い神";
  goodLabel.anchor.set(1, 0);
  faithPanel.addChild(faithBg, faithCaption, reputationText, meter);
  faithPanel.addChild(badLabel, goodLabel, religionText, believersText);
  app.stage.addChild(faithPanel);
  let meterWidth = 0;
  let meterDrawn = null; // 描いてあるメーターの「評判・幅」
  let reputationColor = null; // 評判の文字の色

  // 右上: 現実の時刻と、ゲームの開始からの経過時間と、今の倍率と進み方
  const clockPanel = new PIXI.Container();
  const clockBg = new PIXI.Graphics();
  const dateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const timeText = makeText({
    fontFamily: CONFIG.digitFont,
    fontSize: 36,
    fontWeight: "bold",
  });
  const elapsedText = makeText({ fontFamily: CONFIG.numberFont, fontSize: 15 });
  const multiplierText = makeText({ fontSize: 14 });
  const rateText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const clockLines = [
    dateText,
    timeText,
    elapsedText,
    multiplierText,
    rateText,
  ];
  for (const text of clockLines) text.anchor.set(1, 0);
  clockPanel.addChild(clockBg, ...clockLines);
  app.stage.addChild(clockPanel);

  // 上の真ん中: 文明（今の時代と段階と質・制度・生産力と発展度・人口・建物・繁栄度・次の発明まで・
  // 時代の進み具合）
  const civPanel = new PIXI.Container();
  const civBg = new PIXI.Graphics();
  const civCaption = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraText = makeText({ fontSize: 24, fontWeight: "bold" });
  const qualityBadge = new PIXI.Graphics();
  const qualityText = makeText({ fontSize: 13, fontWeight: "bold" });
  const institutionsText = makeText({
    fontSize: 13,
    fill: CONFIG.color.subText,
  });
  const productionText = makeText({ fontSize: 14 });
  const statsText = makeText({ fontSize: 14 });
  const nextText = makeText({ fontSize: 14, fill: CONFIG.color.subText });
  const eraBar = new PIXI.Graphics();
  civPanel.addChild(civBg, civCaption, eraText, qualityBadge, qualityText);
  civPanel.addChild(institutionsText, productionText, statsText, nextText);
  civPanel.addChild(eraBar);
  app.stage.addChild(civPanel);
  let qualityColor = null; // 今の時代の質の色
  let eraBarWidth = 0;

  // 画面の真ん中: 時代が変わってから・宗教が生まれてから少しのあいだ、知らせを出す
  // （上から 見出し・大きな名前・ひとこと）
  const banner = new PIXI.Container();
  const bannerBg = new PIXI.Graphics();
  const bannerCaption = makeText({ fontSize: 16, fill: CONFIG.color.subText });
  const bannerTitle = makeText({ fontSize: 40, fontWeight: "bold" });
  const bannerNote = makeText({ fontSize: 20, fontWeight: "bold" });
  for (const text of [bannerCaption, bannerTitle, bannerNote]) {
    text.anchor.set(0.5, 0);
  }
  banner.addChild(bannerBg, bannerCaption, bannerTitle, bannerNote);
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
      religionText.width + padding * 2,
      believersText.width + padding * 2,
    );
    meterWidth = width - padding * 2;
    meter.position.set(padding, faithCaption.y + faithCaption.height + 10);
    badLabel.position.set(padding, meter.y + 13);
    goodLabel.position.set(width - padding, meter.y + 13);
    religionText.position.set(padding, badLabel.y + badLabel.height + 4);
    believersText.position.set(
      padding,
      religionText.y + religionText.height + 2,
    );
    const height = believersText.y + believersText.height + padding * 0.8;
    drawPanelBg(faithBg, width, height);
    meterDrawn = null;
    return { width, height };
  }

  function layoutClockPanel() {
    const { padding } = CONFIG.hud;
    const width =
      Math.max(...clockLines.map((text) => text.width)) + padding * 2;
    // 上から順に、右の端をそろえて並べる
    let y = padding;
    for (const text of clockLines) {
      text.position.set(width - padding, y);
      y += text.height;
    }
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
    institutionsText.position.set(padding, eraText.y + eraText.height);
    productionText.position.set(
      padding,
      institutionsText.y + institutionsText.height + 2,
    );
    statsText.position.set(padding, productionText.y + productionText.height);
    nextText.position.set(padding, statsText.y + statsText.height);
    eraBar.position.set(padding, nextText.y + nextText.height + 6);
    // 文字が少し変わっただけで枠の幅が揺れないように、幅は40ずつ変える
    const contentWidth = Math.max(
      civMinWidth,
      qualityBadge.x + badgeWidth - padding,
      institutionsText.width,
      productionText.width,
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
    bannerNote.position.set(0, bannerTitle.y + bannerTitle.height + 2);
    const width =
      Math.max(bannerCaption.width, bannerTitle.width, bannerNote.width) +
      padding * 2;
    const height = bannerNote.y + bannerNote.height;
    bannerBg
      .clear()
      .roundRect(-width / 2, -padding * 0.8, width, height + padding * 1.6, 18)
      .fill({ color: CONFIG.color.panel, alpha: 0.75 });
    // 狭い画面では、画面の幅に収まるように小さくする
    const screen = app.screen;
    const scale = Math.min(1, (screen.width - CONFIG.hud.margin * 2) / width);
    banner.scale.set(scale);
    banner.position.set(screen.width / 2, (screen.height - height * scale) / 2);
  }

  function layout() {
    layoutPanels();
    layoutBanner();
  }

  // 時代の進み具合の棒（この時代の技術に使った発展度の割合。すべて発明したら消す）
  function drawEraProgress(civ) {
    eraBar.visible = Boolean(civ.next);
    if (!civ.next) return;
    drawProgressBar(eraBar, eraBarWidth, civ.eraProgress, qualityColor);
  }

  // 真ん中の知らせにする出来事: 今の時代に入ったときと、宗教が生まれたとき。
  // at は出し始める現実の時刻。2つが重なるときは、先の知らせが終わってから、あとの知らせを出す
  function bannerEvents(civ, faith, nowMs) {
    const events = [];
    const { periods, current } = civ;
    if (periods.length > 1) {
      const quality = CONFIG.qualities[current.quality];
      events.push({
        at: realTimeOfYear(current.start, nowMs, records.rates),
        caption: "新しい時代",
        title: civ.era.name,
        note: `${civ.era.stage}・${quality.name}`,
        color: quality.color,
      });
    }
    if (faith.religion) {
      events.push({
        at: faith.religion.t,
        caption: "人々が神を信じはじめた",
        title: "宗教の誕生",
        note: "善い神として祈られるようになった",
        color: CONFIG.faith.colors.good,
      });
    }
    events.sort((a, b) => a.at - b.at);
    for (let i = 1; i < events.length; i++) {
      const end = events[i - 1].at + CONFIG.eraBannerMs;
      events[i].at = Math.max(events[i].at, end);
    }
    return events;
  }

  // 出来事から少しのあいだ（現実の時間で）、真ん中に知らせを出す
  function updateBanner(civ, faith, nowMs) {
    const event = bannerEvents(civ, faith, nowMs).find(
      ({ at }) => nowMs >= at && nowMs - at < CONFIG.eraBannerMs,
    );
    banner.visible = Boolean(event);
    if (!event) return;
    const changes = [
      setText(bannerCaption, event.caption),
      setText(bannerTitle, event.title),
      setText(bannerNote, event.note),
    ];
    if (changes.includes(true)) {
      bannerNote.style.fill = event.color;
      layoutBanner();
    }
    banner.alpha = fadeInOut(nowMs - event.at, CONFIG.eraBannerMs);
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
  // rate は今の倍率、worldYear は今の世界年（倍率の記録から求めたもの）、
  // civ は今の文明（civ.js）、ruined は、まだ建て直されていない建物の数。
  // faith は神の評判（faith.js の faithAt）。
  // 季節は、めぐりが速すぎて見えないときは書かない
  function update({ now, nowMs, rate, worldYear, civ, ruined, faith }) {
    const showSeason = seasonShown(rate);
    const season = CONFIG.seasons[seasonIndex(worldYear)];
    const quality = CONFIG.qualities[civ.current.quality];
    if (quality.color !== qualityColor) {
      qualityColor = quality.color;
      qualityText.style.fill = quality.color;
    }

    // 月・日・時の行は毎フレーム変わるので、文字の幅が変わったときだけ並べ直す
    const dayWidth = dayText.width;
    setText(dayText, formatMonthDay(worldYear, showSeason));
    const changes = [
      dayText.width !== dayWidth,
      setText(dateText, formatClockCaption(now)),
      setText(timeText, formatTime(now)),
      setText(elapsedText, formatElapsed(nowMs, records.firstOpened)),
      setText(multiplierText, formatMultiplier(rate)),
      setText(rateText, formatPace(rate)),
      setText(yearText, formatWorldYear(worldYear)),
      setText(civCaption, `文明　${civ.era.stage}`),
      setText(eraText, civ.era.name),
      setText(qualityText, quality.name),
      setText(institutionsText, formatInstitutions(civ)),
      setText(productionText, formatProduction(civ)),
      setText(statsText, formatCivStats(civ, ruined)),
      setText(nextText, formatNextTech(civ, rate)),
      setText(reputationText, formatReputation(faith.reputation)),
    ];
    // 宗教の行（まだ宗教がないときは、うすい色で書く。人々が神を恐れているあいだは赤紫）
    const religionLine = formatReligion(faith.religion, faith.reputation);
    if (setText(religionText, religionLine)) {
      const { text, subText } = CONFIG.color;
      let fill = faith.religion ? text : subText;
      if (moodOf(faith.reputation) === "bad") fill = CONFIG.faith.colors.bad;
      religionText.style.fill = fill;
      changes.push(true);
    }
    // 信者の数の行（信者がいないときは、うすい色で書く）
    const believers = believersOf(civ.population, faith);
    if (setText(believersText, formatBelievers(believers, civ.population))) {
      const { text, subText } = CONFIG.color;
      believersText.style.fill = believers > 0 ? text : subText;
      changes.push(true);
    }
    // 季節の輪（季節が見えないときは、4つの季節をぼかして描き、真ん中は「―」）
    const label = showSeason
      ? season
      : { name: "―", color: CONFIG.color.subText };
    if (setText(ringLabel, label.name)) ringLabel.style.fill = label.color;
    drawSeasonRing(ring, showSeason ? seasonPhase(worldYear) : null);
    if (changes.includes(true)) layoutPanels();
    updateReputation(faith.reputation);
    drawEraProgress(civ);
    updateBanner(civ, faith, nowMs);
  }

  // 上の表示の下の端（カメラの「全体」では、世界をここより下に見せる）
  function bottom() {
    return panelsBottom;
  }

  return { layout, update, bottom };
}
