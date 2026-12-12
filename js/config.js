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

  // 神の介入（spec の表）。並べた順にボタンを置く。
  // development は発展度、score は時代スコア、reputation は神の評判の増減。color はボタンと目印の色
  // （恵みは青と金、災いは赤）。target は起こせる場所（land: 大地のどこでも、
  // town: 人が住む所。押した所にいちばん近い所で起きる。river: 川の近く）。
  // ruin は建物が焼けたり壊れたりする介入（years 年かけて1棟ずつ建て直す）。look は演出の色
  interventions: {
    shownMs: 6000, // すぐ起きる演出を見せる長さ（現実のミリ秒）
    townArea: 1.3, // 人が住む所で起きる介入の範囲（都市の広がりを 1 とする。この中を押すと選べる）
    types: {
      // 恵み
      rain: {
        name: "雨",
        color: 0x7cc0f2,
        target: "land",
        development: 1,
        score: 1,
        reputation: 10,
        done: "雨が降り、畑が潤った", // 起こしたときの知らせ
        area: { u: 0.12, v: 0.08 }, // 雨の降る広さ（半径）
        boost: { years: 5, factor: 1.5 }, // 5年間、人口が1.5倍の速さで育つ
        // 洪水のあとから数えて、20年以内に3回目を降らせると、川があふれて洪水になる
        flood: { count: 3, years: 20, done: "雨が降り続き、川があふれた" },
        look: { ground: 0x1d3350, streak: 0x9fbde0, cloud: 0x8794a6 },
      },
      // 恵み
      inspiration: {
        name: "ひらめき",
        color: 0xf2c85b,
        target: "town",
        development: 5,
        score: 2,
        reputation: 10,
        done: "人々にひらめきが訪れ、次の発明が早まった",
        look: { light: 0xfff1c2, sparkle: 0xfff7dc },
      },
      // 災い
      fire: {
        name: "火事",
        color: 0xf08377,
        target: "town",
        development: -3,
        score: -2,
        reputation: -15,
        done: "火事が起き、建物が焼けた",
        // 町の建物の share の割合（most 棟まで）が焼け、3年かけて1棟ずつ建て直す
        ruin: { share: 0.35, most: 12, years: 3 },
        look: { glow: 0xff7a3d, smoke: 0x3d3836 },
      },
      // 災い
      flood: {
        name: "洪水",
        color: 0xf08377,
        target: "river",
        development: -5,
        score: -2,
        reputation: -15,
        done: "川があふれ、川沿いの建物が壊れた",
        // 水があふれる広さ: 川岸から外へ、いちばん広い所の幅（u）と、川に沿った長さの半分（v）。
        // 川岸からこの幅の中を押すと選べる
        area: { u: 0.14, v: 0.12 },
        loss: 0.15, // 人口がすぐに減る割合
        ruin: { years: 5 }, // 水の来た所の建物が壊れ、5年かけて1棟ずつ建て直す
        // 5年後から10年間、水の来た所の畑の実りが増え、そのあいだに発展度が少しずつ2上がる
        harvest: { after: 5, years: 10, development: 2 },
        look: { water: 0x6f9cc8, foam: 0xe4eef7 },
      },
    },
  },
  // 神の評判と信仰（spec 5）。評判は −limit〜+limit に収める
  faith: {
    halfLife: 50, // 評判が半分になるまでの世界年（人々は少しずつ忘れる）
    limit: 100,
    good: 40, // 評判がこの値以上なら善い神
    fear: -40, // 評判がこの値以下なら悪い神（人々は神を恐れる）
    // 評判のメーターと文字の色（悪い神・どちらでもない・善い神）
    colors: { bad: 0xc8649a, calm: 0x8d97ab, good: 0xf2c84b },
    // 空にのせる色と、評判が ±100 のときの濃さ（評判の大きさに合わせて薄くする）。
    // 善い神なら地平線から暖かい光、悪い神なら上から暗くする
    sky: { good: 0xffd98a, goodAlpha: 0.55, bad: 0x16050f, badAlpha: 0.6 },
    // 神殿（宗教があり、評判が +40 以上のとき、人が住む都市ごとに1つ建つ）。
    // score は建つたびに上がる時代スコア、lot は村や都市で神殿を建てる区画（中心に近い順の番号。
    // 4 は中心の左）。工業の時代からの大聖堂は、高い建物に隠れないよう町の手前
    // （中心から、奥行きの広がりの front 倍だけ手前）に建てる。
    // glowMs は善い神のあいだの光が1回明滅する長さ（現実のミリ秒）、
    // glow はまわりの光、light は戸口や窓からもれる光の色
    temple: {
      score: 1,
      lot: 4,
      front: 1.1,
      glowMs: 4000,
      glow: 0xffd98a,
      light: 0xfff1c2,
      abandoned: 0x857d8c, // 人々が神を恐れているあいだ、神殿に掛け合わせて暗くする色
    },
    // 人々が神を恐れているあいだ（評判が −40 以下）の、人口の伸び（通常を1とする）
    fearGrowth: 0.5,
    // 恐れの祭壇を建てる所（町の右手前。都市の中心から、広がりを 1 とした左右 u・奥行き v。
    // 左手前は、手前の木に隠れる町があるため）
    altar: { u: 0.75, v: 0.95 },
  },
  // 速さのスライダー。位置 p（0〜1）と倍率は、倍率 ＝ maxRate の p 乗で対応させる
  speed: {
    maxRate: 525600, // いちばん速い倍率: 1分＝1年
    // 目盛り（倍率と名前）。標準の倍率（standardRate）の目盛りには印を付ける
    ticks: [
      { rate: 1, name: "等速" },
      { rate: 365, name: "1日＝1年" },
      { rate: 8760, name: "1時間＝1年" },
      { rate: 52560, name: "10分＝1年" },
      { rate: 525600, name: "1分＝1年" },
    ],
    snap: 0.01, // 目盛りからこの距離まで（溝の長さを 1 とする）は、目盛りの倍率に合わせる
    saveEveryMs: 500, // 動かしているあいだ、速さの記録に足す間隔（現実のミリ秒。これより短くしない）
    color: 0xa9d0f5, // 溝のうち、つまみより左の色
    mark: 0xf2c84b, // 標準の印の色
    limit: "時間は止めることも、戻すこともできない", // 左端よりさらに左へ動かしたときの知らせ
  },
  // 神の力（介入に使う力）。現実の時間でたまり、倍率を変えてもたまり方は変わらない
  power: {
    max: 3, // たまる数の上限（このブラウザで最初に開いたときは満タン）
    minutes: 10, // 1つたまるのにかかる現実の分
    faithMinutes: 8, // 宗教があり評判が +40 以上のあいだ（信仰の恵み）は、この分で1つたまる
    orb: { radius: 8, gap: 9 }, // 力の玉の大きさと間隔
    color: 0xffd98a, // 力の玉の色
    pulseMs: 3000, // たまった玉の光が明滅する周期（現実のミリ秒）
  },
  // 年表の枠（画面の真ん中に開く）
  timeline: {
    width: 640, // 枠の幅の上限
    height: 540, // 枠の高さの上限
    panelAlpha: 0.94, // 枠の濃さ
    backdropAlpha: 0.35, // 枠のうしろを暗くする濃さ
    rowGap: 8, // 行と行のあいだ
    columnGap: 12, // 世界年・現実の日時・出来事のあいだ
    lastSeenEveryMs: 10000, // 開いているあいだ、最後に見ていた時刻を保存する間隔（現実のミリ秒）
  },
  // 画面の下の枠（上の段に速さのスライダー、中の段に神の力、下の段に介入のボタン）
  ui: {
    buttonWidth: 128, // ボタンの幅（いちばん長い名前が入らなければ広げる。スライダーの幅もこれで決まる）
    buttonHeight: 44,
    gap: 8, // ボタンのあいだ
    rowGap: 10, // 段と段のあいだ
    panelAlpha: 0.8, // 下の枠の濃さ（目盛りの字が、後ろの木や川に紛れないように）
    messageMs: 3600, // 知らせの文を出しておく長さ（現実のミリ秒）
    error: 0xffb4a8, // 起こせなかったときの知らせの色
    emptyAlpha: 0.5, // 神の力が1つもないあいだの、介入のボタンの濃さ
  },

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
    meterWidth: 240, // 神の評判のメーターの最小の幅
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
      field: [0x8a6a45, 0x5f9440, 0xd6ae4c, 0xdce3eb], // 畑（春は耕した土、秋は実り、冬は雪）
      crop: [0x9ccc65, 0x3f7a30, 0xb58b2e, 0xbfc8d2], // 畑のうね（春は芽、夏は葉、秋は穂）
      snow: [0, 0, 0, 1], // 雪の量（0〜1）
      blossom: [1, 0, 0, 0], // 花の量（0〜1。春に咲き、少しずつ散る）
    },
    blossom: 0xf5b6cf, // 花の色
    wetField: 0x2f6a34, // 雨で潤った畑に混ぜる色
    richCrop: 0xe6c94d, // 実りが増えた畑の作物に混ぜる色（黄金色）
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
    // 都市を建てる場所（中心の u・v と、広がりの半径 rx・ry）。木はここを避ける。
    // lots は建物を建てる区画の数、weight は建物の数を都市に分ける割合。
    // 狩りの時代は1つ目だけ、農耕の時代は2つ目まで、都市と文字の時代から3つとも使う
    sites: [
      { u: 0.4, v: 0.5, rx: 0.1, ry: 0.09, lots: 36, weight: 0.45 },
      { u: 0.76, v: 0.34, rx: 0.09, ry: 0.08, lots: 32, weight: 0.32 },
      { u: 0.24, v: 0.22, rx: 0.08, ry: 0.07, lots: 28, weight: 0.23 },
    ],
    buildingScale: 1.25, // 建物の大きさ（木の大きさを 1 とする）
    campRadius: 0.55, // 狩りの時代の小屋の輪の大きさ（都市の広がりを 1 とする）
    wall: { radius: 1.12, height: 0.3 }, // 城壁の輪の大きさと、壁の高さ（建物の大きさが基準）
    // 道（都市と文字の時代から）: [始まり, 終わり] の2点 [u, v] を結ぶ。川と交わる所に橋を架ける
    roads: [
      [
        [0.4, 0.5],
        [0.76, 0.34],
      ],
      [
        [0.4, 0.5],
        [0.24, 0.22],
      ],
      [
        [0.4, 0.5],
        [0.27, 1.02],
      ],
      [
        [0.76, 0.34],
        [1.02, 0.3],
      ],
      [
        [0.24, 0.22],
        [0.14, 0],
      ],
    ],
    roadWidth: 0.17, // 道の幅の半分（建物の大きさが基準）
    // 畑（農耕の時代から）: 川の両岸に、川に沿って並べる
    fields: {
      from: 0.12, // 畑を並べる奥行きの範囲（v）
      to: 0.68,
      length: 0.06, // 1枚の奥行き（v）
      width: 0.045, // 1枚の幅（u）
      gap: 0.012, // 川岸や隣の畑とのすき間
      rows: 2, // 川から外へ何列並べるか
      reach: 4, // 都市からこれより遠い畑は使わない（都市の広がりを 1 とする）
      perBuildings: 2.5, // 建物この数ごとに、畑を1枚使う
    },
    trees: 44, // 木の数
    patches: 36, // 大地のまだらの数
    // 建物の色
    palette: {
      hide: 0xc9a46c, // 小屋の皮
      pole: 0x5b4332, // 小屋の柱・薪
      thatch: 0xa8864e, // わらの屋根
      wood: 0xc8a074, // 木の壁
      stone: 0xdcd1b9, // 石の壁
      tile: 0xa65a3c, // 瓦の屋根
      door: 0x3b2a1c, // 戸口
      wall: 0xbcae8f, // 城壁・橋
      road: [0xc2a878, 0x9b958b, 0x5c5f66], // 道（都市と文字・工業・現代）
      brick: 0x9c4f3a, // れんが
      roof: 0x4b4f57, // 平らな屋根・工場の屋根
      glass: 0x9fc0d8, // 工場の天窓
      tower: [0x6f8aa6, 0x8c939c, 0x5d8f95], // ビルの壁（青いガラス・コンクリート・緑のガラス）
      window: 0x2d3d52, // 明かりの消えた窓
      light: 0xffd98a, // 窓の明かり
      beacon: 0xff4a3d, // ビルの上の赤い灯
      smoke: 0x8e8f94, // 煙
      fire: [0xff8a2a, 0xffd25a], // 炎（外側・内側）
      ash: 0x3b342e, // 焼け跡の灰
      charred: 0x1c1714, // 焼け残った柱
      mud: 0x5a4a38, // 水に流された跡の泥
      wreck: 0x7a6650, // 壊れて残った壁や柱
      snow: 0xf4f7fb, // 屋根に積もる雪
      // 神殿
      shrine: 0xc4533a, // 祠の壁と鳥居（朱色）
      shrineRoof: 0x4a3b33, // 祠の屋根
      shrineBase: 0x9a958b, // 祠の石の台
      sandstone: 0xd8c49c, // 石の神殿
      cathedral: 0xd0c8b6, // 大聖堂の石
      slate: 0x4a525e, // 大聖堂の屋根
      spire: 0x5f8c80, // 尖塔（青銅）
      altar: 0x3a3340, // 恐れの祭壇の黒い石
      fearFire: [0xd8343c, 0xff7d55], // 恐れの祭壇の炎（外側・内側）
    },
    // 人: 数 ＝ perLog × ln(人口 ÷ base) を min〜max に収める（人口が多いほど増える）
    people: {
      min: 3,
      max: 36,
      perLog: 2.6,
      base: 12,
      scale: 1.5, // 人の大きさ（見やすいように、建物に比べて大きめに描く）
      // 服の色（時代ごと）
      clothes: [
        [0xa0723f, 0x8a5a33, 0xc2955c],
        [0xb89b6a, 0x7d8f5a, 0xa8673f, 0xd8cfb0],
        [0xe6dfcc, 0xb04a3a, 0x3f6aa0, 0xc9a645],
        [0x4a4f5a, 0x6b4a3a, 0x3d5468, 0x8a8f99],
        [0xe0523f, 0x3f8fd9, 0xf2c14b, 0x5fbf7a, 0xeeeeee],
      ],
      skin: [0xf1c9a5, 0xd9a273, 0xa86f45, 0x7a4b2d], // 肌の色
    },
    // 動き（現実のミリ秒）
    motion: {
      walkMs: [16000, 32000], // 人が行って戻るまでの時間（人ごとに、この範囲で違う）
      stepMs: 420, // 歩く一歩の時間
      smokeMs: 5200, // 煙が昇って消えるまでの時間
      beaconMs: 1800, // ビルの上の灯が1回点滅する時間
    },
  },
};
