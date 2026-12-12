// 設定: 時代・色・大きさなど、遊びながら調整する数値をまとめる

export const CONFIG = {
  // ゲームの開始（経過時間 0・世界年 0年1月1日0時）: 2026年12月11日 0:00（日本時間）
  worldStart: Date.parse("2026-12-11T00:00:00+09:00"),
  // 記録を保存する localStorage のキー（倍率の記録の形にしたので、前の形の記録とは別のキー）
  storageKey: "god-history-v3",

  // 時代（spec 3）。その時代の核の技術（techs の core）を発明すると、次の時代に入る。
  // 時代は後退しない。
  // years は時代の年数（発展の時間の1時間に進む世界年。時代の長さを世界年で決める）、
  // look は大地の見た目
  // （0 焚き火と小屋・1 村と畑・2 都市・3 工業・4 現代）、
  // population はこの時代のあいだに人口が近づいていく目安、
  // buildings は建物の数 [時代に入ったとき, 人口が目安に届いたとき]、
  // institutions はこの時代の制度（生産関係）と、その説明
  eras: [
    {
      name: "先史時代",
      stage: "第一段階",
      years: 200,
      look: 0,
      population: 150,
      buildings: [2, 8],
      institutions: [
        {
          name: "共有財産",
          text: "個人の所有以上の所有権に関する概念は一切なく、全てのものが部族の間で生存のために共有されている。",
        },
        {
          name: "狩猟採集",
          text: "部族社会は未だ農業を行えるほど大きく発達していないので、生存のために日々もがいている。",
        },
        {
          name: "原始的民主主義",
          text: "依然として「リーダー」という概念はない。戦いの際には部族一番の戦士が、落ち着いて他部族と接触する際には部族一番の交渉人が、というように、部族を導く人物は時と場合に応じて変わる。",
        },
      ],
    },
    {
      name: "古代",
      stage: "第二段階",
      years: 100,
      look: 1,
      population: 1500,
      buildings: [6, 36],
      institutions: [
        {
          name: "私有財産",
          text: "国民は個人的に所持している物より多くのモノを所有するようになる。例えば農業の発達とともに誰がどの土地を使うかが重要となり、土地の所有権という概念が生まれる。",
        },
        {
          name: "農業",
          text: "増加する人口を養うために大規模な農耕・牧畜を行うようになる。",
        },
        {
          name: "社会階級",
          text: "階級という概念が現れる。そこでは必ず、奴隷を所有する支配階級と社会の下層に置かれた奴隷の2つに人々の階級が分かれる。",
        },
        {
          name: "国家主義",
          text: "奴隷所有者が奴隷を集め、使役し、制御するという目的を果たすために、この段階の国家は組織を発展させていくこととなる。",
        },
        {
          name: "権威主義",
          text: "専制的、独裁的な帝国が現れる。",
        },
      ],
    },
    {
      name: "中世",
      stage: "第三段階前期",
      years: 20,
      look: 2,
      population: 8000,
      buildings: [30, 60],
      institutions: [
        {
          name: "私有財産",
          text: "国民は個人的に所持している物より多くのモノを所有するようになる。例えば農業の発達とともに誰がどの土地を使うかが重要となり、土地の所有権という概念が生まれる。",
        },
        {
          name: "農業",
          text: "増加する人口を養うために大規模な農耕・牧畜を行うようになる。生産力の発展により大規模な圃場等が表れる。",
        },
        {
          name: "封建制・貴族制",
          text: "国家は世襲、婚姻、もしくは征服によってその座に就いた君主と貴族が治める。",
        },
        {
          name: "神権政治",
          text: "宗教的支配が強い段階である。その地に一つしか宗教がないのならば、その宗教組織は生活の隅々まで影響を及ぼすことができる。",
        },
        {
          name: "世襲的身分制度",
          text: "身分制度が時折形成される。それにおいて、自身の身分は生まれた時に決まり、その後決して身分が上がることはない。",
        },
      ],
    },
    {
      name: "近世",
      stage: "第三段階",
      years: 7,
      look: 2,
      population: 30000,
      buildings: [48, 84],
      institutions: [
        {
          name: "私有財産",
          text: "国民は個人的に所持している物より多くのモノを所有するようになる。例えば農業の発達とともに誰がどの土地を使うかが重要となり、土地の所有権という概念が生まれる。",
        },
        {
          name: "農業",
          text: "増加する人口を養うために大規模な農耕・牧畜を行うようになる。生産力の発展により大規模な圃場等が表れる。",
        },
        {
          name: "軽工業",
          text: "水車、風車等による家庭内手工業、繊維産業、軽工業が発展する。",
        },
        {
          name: "国民国家",
          text: "崩壊した帝国の残滓から国民国家が形成される。時として国民国家は再び帝国へと戻る。例えばイギリスはかつてローマ帝国の属州であったが、やがて大英帝国へと変貌し植民地を持つようになった。",
        },
      ],
    },
    {
      name: "近代",
      stage: "第四段階",
      years: 3,
      look: 3,
      population: 150000,
      buildings: [24, 64],
      institutions: [
        {
          name: "私的所有権",
          text: "生産手段は君主や貴族ではなく資本家によって握られることとなる。資本家は生産手段を企業を通じて掌握し、企業は利潤の最大化を図る。",
        },
        {
          name: "重工業",
          text: "産業革命によって重厚長大の産業が興る。",
        },
        {
          name: "議院内閣制",
          text: "資本家は独裁国家よりも、選挙による中央集権的な議会や会議で政治を行う国を支配する傾向がある。資本主義的な議会制民主主義（ブルジョワ民主主義）は多くの人々に開かれてはいるものの、必ずしも普通選挙へと結びつくわけではない。歴史的には権力や差別、法律などといった手段で女性や奴隷、解放奴隷、非白人、低収入者が選挙権の枠から外されてきた。政府の行動はあらゆる面で資本家の利益のためのものとなり、資本家はあらゆる手段を講じて政府を統制しようとする。",
        },
      ],
    },
    {
      name: "現代",
      stage: "第四段階（情報）",
      years: 1.5,
      look: 4,
      population: 600000,
      buildings: [30, 60],
      institutions: [
        {
          name: "私的所有権",
          text: "生産手段は君主や貴族ではなく資本家によって握られることとなる。資本家は生産手段を企業を通じて掌握し、企業は利潤の最大化を図る。",
        },
        {
          name: "情報産業",
          text: "重工業に代わって第三次産業が主流となる。",
        },
        {
          name: "金融機関",
          text: "銀行や証券取引所などは未使用の資本を必要なところへと流す。それらはあらゆる市場への障壁を減らし、特に貧しい人々が階級を向上させるのを大きく容易にする。銀行はこのような手段で階級を流動化させていく。",
        },
        {
          name: "議院内閣制",
          text: "資本家は独裁国家よりも、選挙による中央集権的な議会や会議で政治を行う国を支配する傾向がある。資本主義的な議会制民主主義（ブルジョワ民主主義）は多くの人々に開かれてはいるものの、必ずしも普通選挙へと結びつくわけではない。歴史的には権力や差別、法律などといった手段で女性や奴隷、解放奴隷、非白人、低収入者が選挙権の枠から外されてきた。政府の行動はあらゆる面で資本家の利益のためのものとなり、資本家はあらゆる手段を講じて政府を統制しようとする。",
        },
      ],
    },
    {
      // 最後の時代は、都市が育ち続ける（1時間ごとに人口と建物が増える）。
      // 時代の年数は仮（グラフィックの改善で、太陽系〜宇宙の広がりに合わせて決める）
      name: "未来",
      stage: "第五段階",
      years: 2,
      look: 4,
      populationPerHour: 20000,
      buildings: [60],
      buildingsPerHour: 0.3,
      institutions: [
        {
          name: "共有財産",
          text: "生産手段は少数の資本家の手を離れ労働者の手へと移る。これはつまり、民主主義的共同体が生産手段を管理するということである。",
        },
        {
          name: "評議会民主主義",
          text: "マルクスはパリ・コミューンに関する自身の研究を元として、労働者は共同体制度を通じて労働者自身を管理すると考えた。彼はこれをプロレタリア独裁と呼び、資本主義の独裁を放棄し、生産と資源利用を徹底的に計画するものであるとした。",
        },
      ],
    },
  ],
  firstPopulation: 30, // 人類誕生のときの人口
  // 時間で書く長さは、発展の時間（世界年では、時代の年数を掛けた長さ。現実の長さは倍率で決まる）
  eraGrowthHours: 12, // 人口が目安に近づく速さ（この時間で、目安までの約6割が埋まる）
  // 繁栄度（その時代のあいだの恵み・ひらめき・神殿の建設で上がり、災いで下がる）。
  // 時代が変わるとき、golden 以上なら次の時代は黄金時代、dark 以下なら暗黒時代。
  // その時代の人口の伸びやすさは 1 ＋ perScore × 繁栄度（min〜max に収める）
  prosperity: { golden: 4, dark: -4, perScore: 0.1, min: 0.6, max: 1.6 },
  // 1つの季節が現実のこのミリ秒より短く過ぎるときは、季節の色を止める（めぐりが速すぎて見えない）
  seasonMinMs: 10000,

  // 技術（spec 3）。時代ごとに6つ。cost は必要な発展度、needs は前提の技術、
  // tags は人々の関心の向き（food 食べ物・water 水・build 建築・craft 火と道具・mind 知恵）、
  // core はその時代の核の技術（発明すると次の時代へ。ほかの5つをすべて発明したあとに研究する）、
  // look は発明すると変わる大地の見た目
  techs: {
    minRate: 0.2, // 災いで鈍っても、発展度は1時間でこれより遅くは伸びない
    interestHalfLife: 48, // 介入から生まれた関心が半分になる時間
    // 介入ごとの、関心の向きと強さ
    interest: {
      rain: { water: 1, food: 1 },
      inspiration: { mind: 2 },
      fire: { build: 1, craft: 1 },
      flood: { water: 1, build: 1 },
    },
    color: 0x8fd6c2, // 年表と技術の一覧の印の色
    list: [
      // 先史時代
      {
        id: "fire",
        name: "火の利用",
        era: 0,
        cost: 6,
        needs: [],
        tags: ["craft"],
        note: "火で暖をとり、獣を遠ざけ、肉を焼く",
      },
      {
        id: "stone",
        name: "石器",
        era: 0,
        cost: 6,
        needs: [],
        tags: ["craft", "build"],
        note: "石を打ち欠いて、鋭い刃を作る",
      },
      {
        id: "words",
        name: "言葉と物語",
        era: 0,
        cost: 8,
        needs: ["fire"],
        tags: ["mind"],
        note: "火を囲み、言葉で経験を語り伝える",
      },
      {
        id: "bow",
        name: "弓矢",
        era: 0,
        cost: 8,
        needs: ["stone"],
        tags: ["food"],
        note: "離れた所から獲物をしとめる",
      },
      {
        id: "pottery",
        name: "土器",
        era: 0,
        cost: 8,
        needs: ["fire"],
        tags: ["food", "water"],
        note: "土を焼いた器に、水や食べ物をたくわえる",
      },
      {
        id: "agriculture",
        name: "農耕",
        era: 0,
        cost: 12,
        needs: [],
        tags: ["food"],
        core: true,
        note: "種をまいて育て、一つの土地に住みつく",
      },
      // 古代
      {
        id: "herding",
        name: "牧畜",
        era: 1,
        cost: 6,
        needs: [],
        tags: ["food"],
        note: "家畜を飼い、乳や毛や力を得る",
      },
      {
        id: "irrigation",
        name: "灌漑",
        era: 1,
        cost: 8,
        needs: [],
        tags: ["water", "food"],
        note: "川から水路を引き、畑をうるおす",
      },
      {
        id: "bronze",
        name: "青銅器",
        era: 1,
        cost: 8,
        needs: [],
        tags: ["craft"],
        note: "銅と錫をとかし、道具と武器を作る",
      },
      {
        id: "writing",
        name: "文字",
        era: 1,
        cost: 8,
        needs: [],
        tags: ["mind"],
        look: 2,
        note: "記録と命令を文字で残す。村が城壁の都市になる",
      },
      {
        id: "law",
        name: "法典",
        era: 1,
        cost: 8,
        needs: ["writing"],
        tags: ["mind", "build"],
        note: "国の決まりを石に刻み、人々を治める",
      },
      {
        id: "ironPlow",
        name: "鉄の犂",
        era: 1,
        cost: 10,
        needs: [],
        tags: ["food", "craft"],
        core: true,
        note: "鉄の犂で深く耕し、少ない人手で広い畑を作る",
      },
      // 中世
      {
        id: "threeField",
        name: "三圃制",
        era: 2,
        cost: 8,
        needs: [],
        tags: ["food"],
        note: "畑を3つに分けて回し、土地を休ませる",
      },
      {
        id: "castle",
        name: "石造りの城",
        era: 2,
        cost: 8,
        needs: [],
        tags: ["build"],
        note: "領主が石の城を築き、土地と人を守り治める",
      },
      {
        id: "mill",
        name: "水車と風車",
        era: 2,
        cost: 8,
        needs: [],
        tags: ["water", "craft"],
        note: "水と風の力で、粉をひき、布を打つ",
      },
      {
        id: "scripture",
        name: "写本と大学",
        era: 2,
        cost: 8,
        needs: [],
        tags: ["mind"],
        note: "修道院が本を写し、大学で学ぶ",
      },
      {
        id: "compass",
        name: "羅針盤",
        era: 2,
        cost: 6,
        needs: [],
        tags: ["water"],
        note: "海の上でも、向きを知る",
      },
      {
        id: "manufacture",
        name: "マニュファクチュア",
        era: 2,
        cost: 10,
        needs: [],
        tags: ["craft", "build"],
        core: true,
        note: "職人を工房に集め、手作業を分けて多く作る",
      },
      // 近世
      {
        id: "printing",
        name: "活版印刷",
        era: 3,
        cost: 8,
        needs: [],
        tags: ["mind"],
        note: "本が安くなり、知識が広がる",
      },
      {
        id: "navigation",
        name: "遠洋航海",
        era: 3,
        cost: 8,
        needs: [],
        tags: ["water"],
        note: "大洋を渡り、遠い土地と交易する",
      },
      {
        id: "cotton",
        name: "綿織物",
        era: 3,
        cost: 6,
        needs: [],
        tags: ["craft"],
        note: "糸をつむぎ、布を織る家内工業が広がる",
      },
      {
        id: "science",
        name: "科学革命",
        era: 3,
        cost: 8,
        needs: ["printing"],
        tags: ["mind"],
        note: "実験と観測で、自然の決まりを確かめる",
      },
      {
        id: "company",
        name: "株式会社",
        era: 3,
        cost: 8,
        needs: ["navigation"],
        tags: ["build"],
        note: "多くの人から元手を集め、大きな事業を行う",
      },
      {
        id: "steam",
        name: "蒸気機関",
        era: 3,
        cost: 10,
        needs: [],
        tags: ["craft"],
        core: true,
        note: "石炭を燃やした力で、機械を動かす",
      },
      // 近代
      {
        id: "railway",
        name: "鉄道",
        era: 4,
        cost: 8,
        needs: [],
        tags: ["build", "craft"],
        note: "蒸気機関車が、人と物を遠くへ運ぶ",
      },
      {
        id: "steel",
        name: "製鋼",
        era: 4,
        cost: 8,
        needs: [],
        tags: ["craft", "build"],
        note: "鋼を大量に作り、橋や高い建物を建てる",
      },
      {
        id: "telegraph",
        name: "電信",
        era: 4,
        cost: 6,
        needs: [],
        tags: ["mind"],
        note: "電線で、遠くへ一瞬で知らせを送る",
      },
      {
        id: "electricity",
        name: "電気",
        era: 4,
        cost: 8,
        needs: [],
        tags: ["craft", "mind"],
        note: "発電所から、町じゅうに電気を送る",
      },
      {
        id: "oil",
        name: "石油と自動車",
        era: 4,
        cost: 8,
        needs: ["electricity"],
        tags: ["craft"],
        note: "石油を燃やして、車を走らせる",
      },
      {
        id: "computer",
        name: "コンピュータ",
        era: 4,
        cost: 10,
        needs: [],
        tags: ["mind"],
        core: true,
        note: "計算する機械が、情報を処理する",
      },
      // 現代
      {
        id: "internet",
        name: "インターネット",
        era: 5,
        cost: 8,
        needs: [],
        tags: ["mind"],
        note: "世界中の計算機がつながる",
      },
      {
        id: "satellite",
        name: "人工衛星",
        era: 5,
        cost: 8,
        needs: [],
        tags: ["mind", "build"],
        note: "宇宙から地球を見下ろし、電波を中継する",
      },
      {
        id: "genetics",
        name: "遺伝子工学",
        era: 5,
        cost: 8,
        needs: [],
        tags: ["food"],
        note: "遺伝子を読み、病を治し、作物を変える",
      },
      {
        id: "renewable",
        name: "再生可能エネルギー",
        era: 5,
        cost: 8,
        needs: [],
        tags: ["water", "craft"],
        note: "太陽と風と水から、電気を作る",
      },
      {
        id: "ai",
        name: "人工知能",
        era: 5,
        cost: 6,
        needs: ["internet"],
        tags: ["mind"],
        note: "機械が学び、考える",
      },
      {
        id: "automation",
        name: "完全自動化",
        era: 5,
        cost: 10,
        needs: [],
        tags: ["craft", "mind"],
        core: true,
        note: "機械がほとんどの仕事をし、生産手段が皆のものになる",
      },
      // 未来
      {
        id: "fusion",
        name: "核融合",
        era: 6,
        cost: 8,
        needs: [],
        tags: ["craft"],
        note: "太陽と同じしくみで、尽きない力を得る",
      },
      {
        id: "elevator",
        name: "宇宙エレベーター",
        era: 6,
        cost: 8,
        needs: [],
        tags: ["build"],
        note: "地上から宇宙へ、昇降機で人と物を運ぶ",
      },
      {
        id: "mars",
        name: "火星の都市",
        era: 6,
        cost: 8,
        needs: ["elevator"],
        tags: ["build", "food"],
        note: "太陽系のほかの惑星に、人が住む",
      },
      {
        id: "interstellar",
        name: "恒星間航行",
        era: 6,
        cost: 10,
        needs: ["fusion"],
        tags: ["mind"],
        note: "光に近い速さで、ほかの星へ向かう",
      },
      {
        id: "galaxy",
        name: "銀河への広がり",
        era: 6,
        cost: 6,
        needs: ["interstellar"],
        tags: ["build"],
        note: "銀河じゅうの星々に、人が住む",
      },
      {
        id: "universe",
        name: "宇宙全体への広がり",
        era: 6,
        cost: 8,
        needs: [],
        tags: ["mind", "build"],
        core: true,
        note: "人類が、宇宙全体で暮らすようになる",
      },
    ],
  },
  // 時代の質。growth は人口の伸びやすさ（通常の時代を1とする）
  qualities: {
    normal: { name: "通常の時代", growth: 1, color: 0xa9b6cf },
    golden: { name: "黄金時代", growth: 1.5, color: 0xf2c84b },
    dark: { name: "暗黒時代", growth: 0.6, color: 0xa08fe0 },
    heroic: { name: "英雄の時代", growth: 1.8, color: 0xff8a5c },
  },
  // 時代が変わったときに、画面の真ん中に出す知らせの長さ（現実のミリ秒）
  eraBannerMs: 6000,

  // 神の介入（spec の表）。並べた順にボタンを置く。hours・after はすべて、発展の時間の時間。
  // development は発展度の上乗せ（減らす介入はない）、slow は発展度の伸びが鈍るあいだ
  // （hours のあいだ、伸びが factor 倍）、score は繁栄度、reputation は神の評判の増減。
  // color はボタンと目印の色（恵みは青と金、災いは赤）。target は起こせる場所（land: 大地のどこでも、
  // town: 人が住む所。押した所にいちばん近い所で起きる。river: 川の近く）。
  // ruin は建物が焼けたり壊れたりする介入（hours かけて1棟ずつ建て直す）。look は演出の色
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
        boost: { hours: 5, factor: 1.5 }, // 5時間のあいだ、人口が1.5倍の速さで育つ
        // 洪水のあとから数えて、20時間以内に3回目を降らせると、川があふれて洪水になる
        flood: { count: 3, hours: 20, done: "雨が降り続き、川があふれた" },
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
        slow: { hours: 3, factor: 0.5 },
        score: -2,
        reputation: -15,
        done: "火事が起き、建物が焼けた",
        // 町の建物の share の割合（most 棟まで）が焼け、3時間かけて1棟ずつ建て直す
        ruin: { share: 0.35, most: 12, hours: 3 },
        look: { glow: 0xff7a3d, smoke: 0x3d3836 },
      },
      // 災い
      flood: {
        name: "洪水",
        color: 0xf08377,
        target: "river",
        slow: { hours: 5, factor: 0.5 },
        score: -2,
        reputation: -15,
        done: "川があふれ、川沿いの建物が壊れた",
        // 水があふれる広さ: 川岸から外へ、いちばん広い所の幅（u）と、川に沿った長さの半分（v）。
        // 川岸からこの幅の中を押すと選べる
        area: { u: 0.14, v: 0.12 },
        loss: 0.15, // 人口がすぐに減る割合
        ruin: { hours: 5 }, // 水の来た所の建物が壊れ、5時間かけて1棟ずつ建て直す
        // 5時間後から10時間のあいだ、水の来た所の畑の実りが増え、そのあいだに発展度が少しずつ2上がる
        harvest: { after: 5, hours: 10, development: 2 },
        look: { water: 0x6f9cc8, foam: 0xe4eef7 },
      },
    },
  },
  // 神の評判と信仰（spec 5）。評判は −limit〜+limit に収める
  faith: {
    halfLife: 50, // 評判が半分になるまでの時間（人々は少しずつ忘れる）
    limit: 100,
    good: 40, // 評判がこの値以上なら善い神
    fear: -40, // 評判がこの値以下なら悪い神（人々は神を恐れる）
    // 評判のメーターと文字の色（悪い神・どちらでもない・善い神）
    colors: { bad: 0xc8649a, calm: 0x8d97ab, good: 0xf2c84b },
    // 空にのせる色と、評判が ±100 のときの濃さ（評判の大きさに合わせて薄くする）。
    // 善い神なら地平線から暖かい光、悪い神なら上から暗くする
    sky: { good: 0xffd98a, goodAlpha: 0.55, bad: 0x16050f, badAlpha: 0.6 },
    // 神殿（宗教があり、評判が +40 以上のとき、人が住む都市ごとに1つ建つ）。
    // score は建つたびに上がる繁栄度、lot は村や都市で神殿を建てる区画（中心に近い順の番号。
    // 4 は中心の左）。工業の見た目からの大聖堂は、高い建物に隠れないよう町の手前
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
  // 時の速さのスライダー。倍率（世界年が現実の何倍で進むか）を、1倍（現実と同じ）から
  // max 倍まで変える。どの時代でも同じ範囲で、初めは1倍。
  // 位置 p（0〜1）と倍率は、倍率 ＝ max の p 乗で対応させる。倍率は整数のきざみにする
  speed: {
    max: 876000, // いちばん大きい倍率（現実の1時間 ＝ 100年）
    // 目盛り（倍率と、その名前）
    ticks: [
      { rate: 1, name: "現実と同じ" },
      { rate: 8760, name: "1時間＝1年" },
      { rate: 876000, name: "1時間＝100年" },
    ],
    snap: 0.01, // 目盛りからこの距離まで（溝の長さを 1 とする）は、目盛りの倍率に合わせる
    saveEveryMs: 500, // 動かしているあいだ、倍率の記録に足す間隔（現実のミリ秒。これより短くしない）
    color: 0xa9d0f5, // 溝のうち、つまみより左の色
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
  // 画面の下の枠（上の段に時の速さのスライダー、中の段に神の力、下の段に介入のボタン）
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
  // 数字の幅がそろい、日本語も書ける書体（世界年の月・日・時と経過時間のように、数字が
  // 次々に変わる行に使う。日本語の字は、うしろの書体で書く）
  numberFont:
    'Consolas, "SF Mono", Menlo, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, monospace',
  color: {
    skyTop: 0x16223d,
    skyBottom: 0x46699c,
    panel: 0x0a1020,
    text: 0xf4f6fb,
    subText: 0xa9b6cf,
  },
  // 季節の名前と色（世界年の暦の月で決める: 3〜5月 春、6〜8月 夏、9〜11月 秋、12〜2月 冬）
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
    seasonSteps: 96, // 1年（季節のめぐり）を何段階に分けて色を変えるか（多いほどなめらか）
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
    // 大地の見た目が焚き火と小屋のころは1つ目だけ、村のころは2つ目まで、都市から3つとも使う
    sites: [
      { u: 0.4, v: 0.5, rx: 0.1, ry: 0.09, lots: 36, weight: 0.45 },
      { u: 0.76, v: 0.34, rx: 0.09, ry: 0.08, lots: 32, weight: 0.32 },
      { u: 0.24, v: 0.22, rx: 0.08, ry: 0.07, lots: 28, weight: 0.23 },
    ],
    buildingScale: 1.25, // 建物の大きさ（木の大きさを 1 とする）
    campRadius: 0.55, // 焚き火と小屋のころの、小屋の輪の大きさ（都市の広がりを 1 とする）
    campHuts: 8, // 野営地の小屋の数（先史時代の建物の数の上限）
    // 季節が速すぎて見えないときに止める季節（季節のめぐりの進み具合。0 が春の初め、0.375 は夏のまんなか）
    fastSeason: 0.375,
    wall: { radius: 1.12, height: 0.3 }, // 城壁の輪の大きさと、壁の高さ（建物の大きさが基準）
    // 道（都市の見た目から）: [始まり, 終わり] の2点 [u, v] を結ぶ。川と交わる所に橋を架ける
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
