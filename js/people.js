// 人の見た目と歩き方: 人口から人の数を決め、都市のまわりや道を行き来させる。
// 歩く位置は、現実の時刻から計算する（フレーム数は数えない）。
// view は地図の座標を世界の座標に直す関数と、大きさの基準（world.js が作る）
import { CONFIG } from "./config.js";
import { mixColor } from "./draw.js";
import { roadPoint, ROADS } from "./map.js";
import { hash } from "./buildings.js";

const WORLD = CONFIG.world;

// 大地の見た目の番号（config の eras[].look。0 焚き火と小屋・1 村・2 都市・3 工業・4 現代）
const HUNTING = 0; // 焚き火のそばに集まる
const CITY = 2; // 道を行き来する

// 人口から、画面に出す人の数を決める（人口が多いほど増えるが、上限がある）
export function peopleCount(population) {
  const { min, max, perLog, base } = WORLD.people;
  const count = Math.round(perLog * Math.log(population / base));
  return Math.min(max, Math.max(min, count));
}

// 人の形（足もとを原点に描く）
function drawPerson(g, view, cloth, skin) {
  const u = view.unit * WORLD.people.scale;
  const legs = mixColor(cloth, 0x000000, 0.45);
  g.ellipse(0, 0, u * 0.065, u * 0.02).fill({ color: 0x000000, alpha: 0.22 });
  g.rect(-u * 0.04, -u * 0.085, u * 0.03, u * 0.085).fill(legs);
  g.rect(u * 0.01, -u * 0.085, u * 0.03, u * 0.085).fill(legs);
  g.roundRect(-u * 0.052, -u * 0.2, u * 0.104, u * 0.125, u * 0.025).fill(
    cloth,
  );
  g.circle(0, -u * 0.235, u * 0.04).fill(skin);
}

// 大地の見た目 era の人を作って、container に置く。服の色は時代 age（時代の番号）で決める。
// 戻り値は人の一覧。groups は都市ごとの { site（都市）, count（人数）, town（町の並びの番号）, home（はじまりの土地の
// 都市か） }。人は都市のまわりを行き来する。焚き火と小屋のころは焚き火のそばにも集まり、
// 道ができると、はじまりの土地の道を行き来する人も出る（橋のある道は使わない）
export function makePeople(container, view, era, groups, age = era) {
  const people = [];
  const roads =
    era >= CITY ? ROADS.filter((road) => road.bridges.length === 0) : [];
  const { clothes, skin } = WORLD.people;
  const { walkMs } = WORLD.motion;
  const colors = clothes[Math.min(age, clothes.length - 1)];
  let n = 0;
  for (const { site, count, town, home } of groups) {
    for (let k = 0; k < count; k++, n++) {
      const h = (j) => hash(n + 1, j);
      const person = {
        site,
        period: walkMs[0] + (walkMs[1] - walkMs[0]) * h(1),
        phase: h(2),
        angle: 2 * Math.PI * h(3),
        amp: 0.3 + 0.4 * h(4), // 行き来する角度の幅
        r: 1.2 + 0.25 * h(5), // 都市の中心からの距離（城壁の外）
        town, // 町の並びの番号（見えていない都市の人は動かさない）
        g: new PIXI.Graphics(),
      };
      if (era === HUNTING && k < Math.ceil(count * 0.4)) {
        person.r = 0.18 + 0.16 * h(5); // 焚き火のそば
        person.amp = 0.12 + 0.15 * h(4);
      } else if (era === HUNTING) {
        person.r = 0.95 + 0.5 * h(5);
        person.amp = 0.4 + 0.5 * h(4);
      } else if (home && roads.length > 0 && n % 3 === 2) {
        person.road = roads[n % roads.length];
        person.t0 = 0.12 + 0.2 * h(6);
        person.t1 = person.t0 + 0.25 + 0.3 * h(7);
      }
      const cloth = colors[Math.floor(h(8) * colors.length)];
      drawPerson(person.g, view, cloth, skin[Math.floor(h(9) * skin.length)]);
      container.addChild(person.g);
      people.push(person);
    }
  }
  return people;
}

// 人を歩かせる（毎フレーム）: 行って戻る動きを、現実の時刻 nowMs から計算する。
// 足もとの高さを zIndex に入れて、建物や木と正しく重なるようにする
export function movePeople(people, view, nowMs) {
  const { stepMs } = WORLD.motion;
  for (const person of people) {
    const phase = 2 * Math.PI * (nowMs / person.period + person.phase);
    const swing = Math.sin(phase);
    let u;
    let v;
    if (person.road) {
      const t = person.t0 + (person.t1 - person.t0) * (0.5 + 0.5 * swing);
      [u, v] = roadPoint(person.road, t);
    } else {
      const { site } = person;
      const angle = person.angle + person.amp * swing;
      u = site.u + person.r * site.rx * Math.cos(angle);
      v = site.v + person.r * site.ry * Math.sin(angle);
    }
    const { x, y } = view.toWorld(u, v);
    // 歩くたびに少し上下する（行き来の端で向きを変えるときは止まる。
    // 一歩のタイミングは人ごとにずらす）
    const moving = Math.abs(Math.cos(phase));
    const stride = (Math.PI * nowMs) / stepMs + person.phase * 10;
    const bob = Math.abs(Math.sin(stride)) * moving * view.unit * 0.03;
    person.g.position.set(x, y - bob);
    person.g.zIndex = y;
  }
}
