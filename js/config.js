// 設定: 時代・色・大きさなど、遊びながら調整する数値をまとめる

export const CONFIG = {
  // 世界の始まり（世界年 0）: 2026年12月11日 0:00（日本時間）
  worldStart: Date.parse("2026-12-11T00:00:00+09:00"),
  // 標準の倍率: 8,760倍（現実の1時間 ＝ この世界の1年）
  standardRate: 8760,
  // 記録を保存する localStorage のキー
  storageKey: "god-history-v1",

  // 時代。発展度が from 以上になると、その時代に入る
  eras: [
    {
      name: "狩りと採集の時代",
      from: 0,
      population: 150, // この時代のあいだに、人口が近づいていく目安
      buildings: [2, 8], // 建物の数 [時代に入ったとき, 人口が目安に届いたとき]
    },
    {
      name: "農耕と村の時代",
      from: 48,
      population: 1500,
      buildings: [6, 24],
    },
    {
      name: "都市と文字の時代",
      from: 96,
      population: 15000,
      buildings: [16, 48],
    },
    {
      name: "工業の時代",
      from: 144,
      population: 150000,
      buildings: [24, 64],
    },
    {
      // 最後の時代は、都市が育ち続ける（1年ごとに人口と建物が増える）
      name: "現代",
      from: 180,
      populationPerYear: 5000,
      buildings: [30],
      buildingsPerYear: 0.3,
    },
  ],
  firstPopulation: 30, // 人類誕生のときの人口
  eraGrowthYears: 12, // 人口が目安に近づく速さ（この年数で、目安までの約6割が埋まる）
  // 時代スコアがこの値以上なら次の時代は黄金時代、この値以下なら暗黒時代
  eraScore: { golden: 4, dark: -4 },
  // 時代の質。growth は人口の伸びやすさ（通常の時代を1とする）
  qualities: {
    normal: { name: "通常の時代", growth: 1, color: 0xa9b6cf },
    golden: { name: "黄金時代", growth: 1.5, color: 0xf2c84b },
    dark: { name: "暗黒時代", growth: 0.6, color: 0xa08fe0 },
    heroic: { name: "英雄の時代", growth: 1.8, color: 0xff8a5c },
  },
  // 時代が変わったときに、画面の真ん中に出す知らせの長さ（現実のミリ秒）
  eraBannerMs: 6000,

  // 文字の書体（OS に入っているものを前から順に使う）
  font: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, sans-serif',
  // 数字の幅がそろう書体（時刻の数字が左右にぶれないように）
  digitFont: 'Consolas, "SF Mono", Menlo, "Courier New", monospace',
  color: {
    skyTop: 0x16223d,
    skyBottom: 0x46699c,
    panel: 0x0a1020,
    text: 0xf4f6fb,
    subText: 0xa9b6cf,
  },
  // 季節の名前と色（世界年の小数部分が 0〜0.25 春、〜0.5 夏、〜0.75 秋、〜1 冬）
  seasons: [
    { name: "春", color: 0xf4a6c8 },
    { name: "夏", color: 0x5ccf7f },
    { name: "秋", color: 0xf29b45 },
    { name: "冬", color: 0xa9d0f5 },
  ],
  hud: {
    margin: 16, // 画面の端から枠までの間隔
    padding: 14, // 枠の内側の余白
    radius: 14, // 枠の角の丸み
    panelAlpha: 0.55, // 枠の濃さ
    ringRadius: 30, // 季節の輪の半径
    civMinWidth: 420, // 文明の枠の中身の最小の幅（文字が変わっても枠が揺れないように）
  },

  // 世界の見た目（地平線から下の大地・丘・川・木と、都市）。
  // 場所は u（左右: 左端 0〜右端 1）と v（奥行き: 地平線 0〜画面の下 1）で表す
  world: {
    seed: 20261211, // 木の場所を決める乱数の種（同じ種なら、いつも同じ景色）
    horizonGap: 36, // 上の表示の下から地平線までの間隔
    horizonMin: 0.34, // 地平線の高さの下限（画面の高さに対する割合）
    seasonSteps: 96, // 1年を何段階に分けて色を変えるか（多いほどなめらか）
    // 季節の色: [春, 夏, 秋, 冬] のそれぞれのまんなかの色。そのあいだはなめらかにつなぐ
    seasonColors: {
      ground: [0x6fa35c, 0x4f8f45, 0xa58c4a, 0xcfd8e2], // 大地（冬は雪）
      foliage: [0x86c06a, 0x3f8d48, 0xe07b34, 0xe8eef5], // 木の葉（冬は雪）
      water: [0x5390c8, 0x4b89c2, 0x4d80b0, 0xb3cee2], // 川（冬は凍る）
      snow: [0, 0, 0, 1], // 雪の量（0〜1）
      blossom: [1, 0, 0, 0], // 花の量（0〜1。春に咲き、少しずつ散る）
    },
    blossom: 0xf5b6cf, // 花の色
    farHills: 0x3a5683, // 遠くの山（季節で色を変えない）
    bank: 0x9a8763, // 川岸の土
    trunk: 0x5b4332, // 木の幹
    evergreen: 0x2f5f47, // 針葉樹の葉（季節で色を変えない）
    // 川の形: 地平線から画面の下へ、くねりながら太くなる
    river: {
      center: 0.53, // まんなかの位置（u）
      swing: [0.03, 0.1], // くねりの幅（地平線, 画面の下）
      waves: 4.2, // くねりの細かさ
      phase: 0.3, // くねりの始まりの位置
      width: [0.004, 0.045], // 川幅の半分（地平線, 画面の下）
    },
    // 都市を建てる場所（中心の u・v と、広がりの半径 rx・ry）。木はここを避ける
    sites: [
      { u: 0.4, v: 0.5, rx: 0.1, ry: 0.09 },
      { u: 0.76, v: 0.34, rx: 0.09, ry: 0.08 },
      { u: 0.24, v: 0.22, rx: 0.08, ry: 0.07 },
    ],
    trees: 44, // 木の数
    patches: 36, // 大地のまだらの数
  },
};
