'use strict';
const $ = id => document.getElementById(id),
  cv = $('board'),
  ctx = cv.getContext('2d');
const eq = (a, b) => a && b && a[0] === b[0] && a[1] === b[1],
  add = (a, b) => [a[0] + b[0], a[1] + b[1]],
  has = (arr, p) => !!arr?.some(q => eq(q, p)),
  clone = o => JSON.parse(JSON.stringify(o));
const inside = p => p[0] >= 0 && p[0] < 9 && p[1] >= 0 && p[1] < 7;
const BASE_ATTACK_MS = 4500,
  FAST_ATTACK_MS = 3000,
  SUPER_CD = 10000,
  BASE_STEP_MS = 180,
  FAST_STEP_MS = 125;
const BOOST_NAMES = { speed: 'Скорость', reload: 'Перезарядка', heart: 'Сердце' };
const attackCooldown = s => (s.boosts.reload ? FAST_ATTACK_MS : BASE_ATTACK_MS);
const stepDuration = s => (s.boosts.speed ? FAST_STEP_MS : BASE_STEP_MS);
function initState(l, entry = {}) {
  return {
    boosts: { speed: !!entry.speed, reload: !!entry.reload, heart: !!entry.heart },
    maxHp: entry.heart ? 4 : 3,
    collected: [],
    key: false,
    sword: !l.chest,
    stars: [],
    shield: 0,
    bossHP: l.boss ? 4 : 0,
    hero: [...l.start],
    balls: clone(l.balls),
    mice: (l.mice || []).map((r, i) => ({
      i,
      at: 0,
      pos: [...r[0]],
      alive: true,
      hp: l.ratHP || 1,
    })),
    hp: entry.heart ? 4 : 3,
    boss: 0,
    gift: false,
    turn: 0,
    points: 0,
    won: false,
  };
}
function bossAt(l, s) {
  return l.boss?.[s.boss] || (l.boss && s.bossHP > 0 ? l.bossFinal : null) || null;
}
function bossExposed(l, s) {
  return !!l.boss && s.boss === l.boss.length && s.bossHP > 0;
}
function collectBoost(l, s) {
  const item = (l.boostGifts || []).find(g => eq(g.pos, s.hero) && !s.collected.includes(g.id));
  if (!item) return null;
  s.collected.push(item.id);
  if (item.type === 'heart') {
    s.boosts.heart = true;
    s.maxHp = 4;
    s.hp = Math.min(s.maxHp, s.hp + 1);
  } else s.boosts[item.type] = true;
  return item.type;
}
function bossZone(center, radius) {
  const cells = [];
  for (let x = 0; x < 9; x++)
    for (let y = 0; y < 7; y++) if (distance([x, y], center) <= radius) cells.push([x, y]);
  return cells;
}
// любой урон сначала бьёт по щиту
function incomingHit(s, note) {
  if (s.shield > 0) {
    s.shield--;
    return {
      blocked: true,
      note: s.shield
        ? 'Щит поглотил удар! Осталось: ' + s.shield + '/3'
        : 'Щит поглотил третий удар и разрушился!',
      sound: 'shield',
    };
  }
  s.hp = Math.max(0, s.hp - 1);
  return { blocked: false, note, sound: 'hurt' };
}
function bossStrike(l, old, cells) {
  if (old.hp <= 0 || old.won || !bossAt(l, old) || !has(cells, old.hero)) return null;
  const s = clone(old);
  return { s, ...incomingHit(s, 'Ледяная волна короля! −1 сердце') };
}
function mouseAt(l, s, m) {
  return m.pos || l.mice[m.i][m.at];
}
function nearbyRats(l, s) {
  return s.mice.filter(
    m =>
      m.alive &&
      Math.abs(mouseAt(l, s, m)[0] - s.hero[0]) + Math.abs(mouseAt(l, s, m)[1] - s.hero[1]) === 1,
  );
}
function ratAttack(l, old) {
  if (old.hp <= 0 || old.won || !nearbyRats(l, old).length) return null;
  const s = clone(old);
  return { s, ...incomingHit(s, 'Крыса атаковала! −1 сердце') };
}
// крысы ходят по таймеру; рядом с героем ищут путь через BFS
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const distance = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
function chaseStep(l, old) {
  const s = clone(old);
  if (s.hp <= 0 || s.won) return s;
  for (const m of s.mice) {
    if (!m.alive || distance(m.pos, s.hero) === 1) continue;
    const start = m.pos,
      free = p =>
        inside(p) &&
        !has(l.walls, p) &&
        !has(s.balls, p) &&
        !eq(p, bossAt(l, s)) &&
        !eq(p, s.hero) &&
        !s.mice.some(n => n !== m && n.alive && eq(n.pos, p));
    const route = l.mice[m.i];
    let target = null;
    if (distance(start, s.hero) <= (l.ratRange || 5)) {
      const queue = [{ p: start, first: null }],
        seen = new Set([start.join(',')]);
      for (let j = 0; j < queue.length; j++) {
        const { p, first } = queue[j];
        if (distance(p, s.hero) === 1) {
          target = first;
          break;
        }
        for (const d of DIRS) {
          const q = add(p, d),
            key = q.join(',');
          if (free(q) && !seen.has(key)) {
            seen.add(key);
            queue.push({ p: q, first: first || q });
          }
        }
      }
    } else {
      const next = (m.at + 1) % route.length,
        q = route[next];
      // потеряли героя -> возвращаемся к патрулю
      const choices = DIRS.map(d => add(start, d))
        .filter(free)
        .sort((a, b) => distance(a, q) - distance(b, q));
      if (eq(start, q)) {
        m.at = next;
      } else if (choices.length && distance(choices[0], q) < distance(start, q))
        target = choices[0];
      if (target && eq(target, q)) m.at = next;
    }
    if (target) m.pos = [...target];
  }
  return s;
}
function heroAttack(l, old, superHit = false) {
  if (old.hp <= 0 || old.won) return null;
  if (!old.sword || (superHit && !l.boss)) return null;
  const s = clone(old),
    radius = superHit ? 3 : 1,
    damage = superHit ? 2 : 1,
    hits = [];
  const targets = s.mice.filter(m => m.alive && distance(m.pos, s.hero) <= radius);
  for (const m of targets) {
    hits.push({ i: m.i, pos: [...m.pos], damage });
    m.hp -= damage;
    if (m.hp <= 0) {
      m.hp = 0;
      m.alive = false;
      s.points += 80;
    }
  }
  let note = targets.length ? 'Удар по крысам!' : 'Удар мимо: подойди ближе.';
  const king = bossAt(l, s);
  if (king && distance(king, s.hero) <= radius) {
    if (bossExposed(l, s)) {
      s.bossHP = Math.max(0, s.bossHP - damage);
      hits.push({ pos: [...king], damage });
      note = s.bossHP ? 'Король ранен!' : 'Мышиный король побеждён!';
      if (!s.bossHP) s.points += 500;
    } else note = 'Король защищён: сначала разбей щит снегом.';
  }
  return { s, hits, note, sound: hits.length ? 'hit' : 'swing' };
}
function ready(l, s) {
  return (
    (!l.keyRequired || s.key) &&
    (!l.chest || s.sword) &&
    l.plates.every(p => has(s.balls, p)) &&
    (!l.needMice || s.mice.every(m => !m.alive)) &&
    (!l.boss || (s.boss === l.boss.length && s.bossHP === 0))
  );
}
function transition(l, old, d, canTakeDamage = true) {
  if (old.hp <= 0 || old.won) return null;
  const s = clone(old),
    blocked = p => !inside(p) || has(l.walls, p),
    ball = p => s.balls.findIndex(q => eq(q, p));
  const mouse = p => s.mice.find(m => m.alive && eq(mouseAt(l, s, m), p));
  let note = '',
    sound = 'step',
    damaged = false,
    shieldBlocked = false;
  const damage = () => {
    if (damaged || !canTakeDamage) return;
    damaged = true;
    const hit = incomingHit(s, 'Осторожно! Потеряно сердце.');
    note = hit.note;
    sound = hit.sound;
    shieldBlocked = hit.blocked;
  };
  const waiting = d[0] === 0 && d[1] === 0;
  if (!waiting) {
    let p = add(s.hero, d);
    if (blocked(p)) return null;
    let bi = ball(p);
    if (bi >= 0) {
      let q = add(p, d);
      if (blocked(q) || ball(q) >= 0) return null;
      // по льду шар катится до препятствия
      while (has(l.ice, q) && !mouse(q) && !eq(bossAt(l, s), q)) {
        const n = add(q, d);
        if (blocked(n) || ball(n) >= 0) break;
        q = n;
      }
      const m = mouse(q);
      if (m) {
        m.alive = false;
        m.hp = 0;
        s.points += 80;
        if (s.balls.length > l.plates.length + (l.boss ? l.boss.length - s.boss : 0))
          s.balls.splice(bi, 1);
        else s.balls[bi] = q;
        note = 'Крыса побеждена снежным шаром!';
        sound = 'hit';
      } else if (eq(bossAt(l, s), q)) {
        if (bossExposed(l, s)) {
          return null;
        }
        s.balls.splice(bi, 1);
        s.boss++;
        s.points += 150;
        note =
          s.boss === l.boss.length
            ? 'Щит разрушен! Теперь атакуй короля клавишами F или Q.'
            : 'Щит короля треснул!';
        sound = 'hit';
      } else {
        s.balls[bi] = q;
        sound = 'snow';
        if (has(l.plates, q)) note = 'Снежная плита активирована.';
      }
    } else if (mouse(p)) {
      return null;
    } else if (eq(bossAt(l, s), p)) {
      damage();
      p = s.hero;
    }
    s.hero = p;
  }
  s.turn++;
  if (
    l.wind &&
    has(l.wind, s.hero) &&
    (!l.boss || s.boss > 0) &&
    (!l.boss || s.boss > 1 || s.turn % 2 === 0)
  ) {
    const p = add(s.hero, l.gust);
    if (!blocked(p) && ball(p) < 0 && !eq(bossAt(l, s), p) && !mouse(p)) {
      s.hero = p;
      note = note || 'Ледяной ветер сдул тебя!';
      sound = 'wind';
    } else note = note || 'Укрытие остановило ветер.';
  }

  if (l.keyRequired && !s.key && eq(s.hero, l.key)) {
    s.key = true;
    note = 'Старый ключ найден!';
    sound = 'gift';
  }
  if (l.chest && !s.sword && eq(s.hero, l.chest)) {
    s.sword = true;
    note = 'Меч получен! F — атака.';
    sound = 'gift';
  }
  if (!s.gift && eq(s.hero, l.gift)) {
    s.gift = true;
    s.points += 100;
    note =
      [
        'Секретный подарок: казахский орнамент!',
        'Секретный подарок: асық!',
        'Секретный подарок: домбра!',
        'Секретный подарок: привет из Караганды!',
        'Секретный подарок: снежный барс!',
        'Секретный подарок: звезда Казахстана!',
      ][LEVELS.indexOf(l)] || 'Секретный подарок найден!';
    sound = 'gift';
  }
  const boost = collectBoost(l, s);
  if (boost) {
    note = {
      speed: 'Подарок: скорость ходьбы увеличена!',
      reload: 'Подарок: перезарядка атаки теперь 3 секунды!',
      heart: 'Подарок: дополнительное сердце!',
    }[boost];
    sound = 'gift';
  }
  const star = (l.stars || []).findIndex(p => eq(p, s.hero));
  if (s.hp > 0 && star >= 0 && !s.stars.includes(star)) {
    s.stars.push(star);
    if (s.stars.length === l.stars.length) {
      s.shield = 3;
      note = 'Все звёзды собраны! Магический щит: 3 удара.';
      sound = 'shield';
    } else {
      note = 'Звезда собрана: ' + s.stars.length + '/' + l.stars.length;
      sound = 'gift';
    }
  }
  if (s.hp > 0 && ready(l, s) && eq(s.hero, l.exit)) {
    s.won = true;
    note = 'Глава пройдена!';
    sound = 'gift';
  }
  return { s, note, sound, damaged, blocked: shieldBlocked };
}
// ---- всё что выше нужно tests/check.cjs, ниже только браузер ----
let demoMode = false;
let screen = 'menu',
  idx = 0,
  state = null,
  previous = null,
  moveTime = 0,
  storyIndex = 0,
  ending = false,
  score = 0,
  gifts = 0,
  started = 0,
  finished = 0,
  locked = false,
  noticeUntil = 0,
  epoch = 0;
const STEP_MS = BASE_STEP_MS;
let entryBoosts = {},
  nextSuper = 0,
  bossWarning = null,
  nextBoss = 0,
  bossFx = null,
  invulnerableUntil = 0,
  moveDuration = BASE_STEP_MS;
let attackStart = null,
  attackIds = [],
  attackFx = null,
  nextAttack = 0;
let nextChase = 0,
  ratMotion = new Map(),
  heroSwing = null,
  nextHeroAttack = 0;
const assets = {};
for (const n of ['hero', 'snow', 'mouse', 'king', 'gift', 'door', 'tree', 'wall']) {
  let im = new Image();
  im.src = `assets/${n}.png`;
  assets[n] = im;
}
const scenes = LOCATIONS.map(n => {
  let im = new Image();
  im.src = `assets/rooms/${n}.webp`;
  return im;
});
const obstacles = LOCATIONS.map((_, i) => {
  let im = new Image();
  im.src = `assets/rooms/obstacle-${i + 1}.png`;
  return im;
});
let audio = null,
  soundOn = true,
  melodyTimer = null,
  noteIndex = 0;
const melody = [0, 4, 7, 4, 2, 5, 9, 5, 4, 7, 11, 7, 2, 5, 7, 2];
// Safari requires audio activation from a trusted touch/click gesture.
let audioPrimed = false;
// Mobile media fallback: ordinary HTML audio does not depend on Web Audio activation.
const mobileAudio = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const mediaMusic = mobileAudio ? new Audio("data:audio/mpeg;base64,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VVVVVVVVVVVVVVVVVVVVVVVVVVVV//NixL8T+GnsHnpMQFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zYsRvAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/82DEcAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/82LEbwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NixG8AAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zYsRvAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/82DEcAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=") : null;
const mediaEffects = mobileAudio ? Object.fromEntries(Object.entries({"190": "data:audio/mpeg;base64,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", "290": "data:audio/mpeg;base64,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", "110": "data:audio/mpeg;base64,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", "380": "data:audio/mpeg;base64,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", "85": "data:audio/mpeg;base64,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", "520": "data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjcuMTAzAAAAAAAAAAAAAAD/83DAAAAAAAAAAAAASW5mbwAAAA8AAAAJAAAGOAA2NjY2NjY2NjY2Nk9PT09PT09PT09PaGhoaGhoaGhoaGiCgoKCgoKCgoKCgpubm5ubm5ubm5ubtLS0tLS0tLS0tLTNzc3Nzc3Nzc3Nzebm5ubm5ubm5ubm//////////////8AAAAATGF2YzYxLjE5AAAAAAAAAAAAAAAAJAQ4AAAAAAAABjgoq3F4AAAAAAAAAAAAAAAAAP/zYMQAHzkCEAFceAFh6gZcMAgMwSDTB4RMKiEyGfTYbbOlTg443hqAGe26cpr53/Enf66chZZlUHGkV2a/UpoMvmQxeYfCpg8EmBQGAgGWjAFACwCoDUCaD0EIJwXAnZczTNND0PQ9Rq9QKxWKxkePHjx+/fv37+97xAAAAAAPDw8PDAAAAHfmHoEEJeuW4oJWHuuyIKgAGAYBKf/zYsQSHsDyPBWeyACFyUtDhgSDymAyBoYCQhJtiI1GCUHAenIXJjUA+n3c2mYpoKZcJrb8nUwDjHUABZdFQHVNlbuWHSd6Xfj/xuX28P1TVcv///8MOUuNr8+XaoGq+hFmV1aOrx/9ey32Jt/Yd3q0/RZq6OsQ06y/HZgAoBgYDqBUGBVgTxgUYCYYD6CJGDHhUhiNIw0Y6CSbHHH/82LEJyEoqhQr3ygA8NEZKIBiGF6hJhg0YLsYIyBFGArAUZgSQDCYCUAUkAARJ8ccfys3toEDZ2p9YiQ2l3wm9YkmofWJnoGKvcwQsn92uiRZRqTUhI16LAipH1+lzYwzvsTeLfOlHotwvec/7A0AEgYA+MA+AHzAXQEIwHECkMBqBKzAhQmgwOAixN/O69THihLc5LujIzTMGF4D//NixDIom/YEAP8KiRsASWMZAEBCqKaz/DyTqTM4DCkqGKcqVvdWYxF3oNHSpWqNN2zSG1FDjjHvVDLUyq7OtVZUlEpEQldT5VelHTsPVF6MRFakiLY2uLyvNLRyopHsVXOzKxBrKilIytV3t3lyXV0YrFq1nezZDHGPnHtKgAACsEMLbbmH//xprKgSAUwQcxpg0kkwcRVjF3s6Mv/zYMQfF4haLl7XtGAPCKOsjMqAWa8TDWvQy3oD4V29oSHO+uwswIWo+S30Lc7fjPWr8QK7mIfdZd9S9OtXt0mVEYs6G2Na9YxQ6kpVt1KSrK2qkoIKBwKMM2YBZU+6gwSgG9MjvRvzEqAHMaCSjAegBIwCMALMABADQsAHIdV9AcXIHCEIzncxFQlw6PbREVUR5ab0ktC7JZbV5P/zYsRPIFmCDADXymiqOVEavHKQplDoxiHKUfW54rutMh8vSiG92LqQFxrx3qJm11YsjxcUFGXKiuVtN1oeecqSRabfWWrwe5NwlABIADAEBWYLAAxg/kjmrsMYZkYTZiKxw0JpAQ4GAwtcDdYcj0urzIkoiIzGYprECAsZVcpS0erS0ROuNv1/63q+iIjXrav1X7u3HkktX00awgn/82LEXR1J7hAA9oqIyzXsf3ledpS1zyWz6GZvUwoHGoiJSFal1QC5Ldbbq841bB4BtwAQhTRFzFyDoqlL15P2PIDnArJb/PU/8rqDv/kv+S/r/WdX//qPf4lOqEv7f1JDT+RKKTKQU6gQRChujCHaRogZICDkkJKQolJMipKAu5bDLG46koulIvlQzMETzLUMDdH3nWgoIGEdCOyy//NixHcOaFYwfjaMSMqsFBAwTo4pWBggaOkssuZKyyyo9//2ZWBggaA4AgkLCQP//1ioqwwFRUVFW8DAsLCQHAEEhYWqTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqv/zYMTNHRHM0AB7Buiqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqg==", "150": "data:audio/mpeg;base64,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", "650": "data:audio/mpeg;base64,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", "220": "data:audio/mpeg;base64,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", "523": "data:audio/mpeg;base64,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", "659": "data:audio/mpeg;base64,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", "784": "data:audio/mpeg;base64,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", "130": "data:audio/mpeg;base64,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"}).map(([f,src])=>[f,new Audio(src)])) : {};
let mediaStarted = false, mediaPending = false;
function syncMediaTempo(){
  if(!mediaMusic)return;
  const interval = screen === 'game' ? Math.max(180,510-idx*57) : 540;
  const rate = 540 / interval;
  try { if(Math.abs(mediaMusic.playbackRate-rate)>.005) mediaMusic.playbackRate=rate; } catch(e) {}
}
function startMedia(){
  if(!mediaMusic || !soundOn || document.hidden || mediaPending)return;
  syncMediaTempo();
  if(mediaMusic.ended){try{mediaMusic.currentTime=0;}catch(e){}}
  if(!mediaMusic.paused && !mediaMusic.ended)return;
  mediaPending=true;
  try { Promise.resolve(mediaMusic.play()).then(()=>{mediaStarted=true;if(!soundOn)mediaMusic.pause();}).catch(e=>console.warn('Mobile media playback:',e)).finally(()=>{mediaPending=false;}); }
  catch(e){mediaPending=false;}
}
if(mediaMusic){
  mediaMusic.loop=true;mediaMusic.preload='auto';mediaMusic.volume=.55;
  mediaMusic.preservesPitch=true;
  mediaMusic.addEventListener('ended',()=>{if(soundOn){try{mediaMusic.currentTime=0;}catch(e){}startMedia();}});
  mediaMusic.addEventListener('pause',()=>{if(mediaStarted && soundOn && !document.hidden)setTimeout(startMedia,250);});
  mediaMusic.addEventListener('loadedmetadata',syncMediaTempo);
  setInterval(()=>{if(mediaStarted && soundOn && !document.hidden)startMedia();},1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && mediaStarted)startMedia();});
  window.addEventListener('pageshow',()=>{if(mediaStarted)startMedia();});
}
function mediaTone(freq,delay){const a=mediaEffects[String(freq)];if(!a)return;const play=()=>{if(!soundOn)return;try{a.currentTime=0;a.play().catch(()=>{});}catch(e){}};if(delay)setTimeout(play,delay*1000);else play();}

function unlock() {
  if (!soundOn) return;
  startMedia();
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audio || audio.state === 'closed') {
      audio = new Audio();
      audioPrimed = false;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (!audioPrimed || audio.state !== 'running') {
      const source = audio.createBufferSource();
      source.buffer = audio.createBuffer(1, 1, audio.sampleRate);
      source.connect(audio.destination);
      source.start(0);
      audioPrimed = true;
    }
    if (!mobileAudio && !melodyTimer) musicLoop();
  } catch (e) { console.warn('Audio activation:', e); }
}
function tone(freq, seconds = 0.13, vol = 0.045, type = 'sine', delay = 0) {
  if (!soundOn) return;
  if (!audio || audio.state !== 'running') {if(mobileAudio)mediaTone(freq,delay);return;}
  try {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime + delay;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    o.connect(g);
    g.connect(audio.destination);
    o.start(t);
    o.stop(t + seconds + 0.02);
  } catch (e) {}
}
function musicLoop() {
  const level = screen === 'game' ? idx : 0;
  const triumphant =
    (screen === 'story' && ending) || (screen === 'result' && $('resultIcon').textContent === '✦');
  const base = triumphant ? 261.63 : 220;
  const phrase = triumphant ? [0, 4, 7, 12, 7, 9, 12, 16, 12, 7, 4, 0] : melody;
  const n = phrase[noteIndex++ % phrase.length];
  tone(base * 2 ** (n / 12), 0.38, 0.025, 'triangle');
  if (noteIndex % 4 === 1) tone(base / 2, 0.65, 0.018, 'sine');
  if (level >= 3 && noteIndex % 2 === 0) tone(base * 2 ** (n / 12 + 1), 0.16, 0.012, 'sine');
  melodyTimer = setTimeout(
    musicLoop,
    screen === 'game' ? Math.max(180, 510 - idx * 57) : triumphant ? 300 : 540,
  );
}
function effect(type) {
  const f =
    { step: 190, snow: 290, hit: 110, swing: 380, hurt: 85, shield: 520, wind: 150, gift: 650 }[
      type
    ] || 220;
  tone(f, 0.12, 0.06, type === 'hurt' ? 'triangle' : 'sine');
  if (type === 'gift' || type === 'shield') tone(f * 1.5, 0.28, 0.055, 'triangle', 0.12);
}
function show(n) {
  screen = n;
  syncMediaTempo();
  clearInput();
  document.body.classList.toggle('playing', n === 'game');
  document.querySelectorAll('.screen').forEach(el => el.classList.toggle('active', el.id === n));
}
function storeGet() {
  try {
    return Number(localStorage.getItem('nutcrackerBest') || 0);
  } catch {
    return 0;
  }
}
function menu() {
  demoMode = false;
  $('demoBar').hidden = true;
  epoch++;
  locked = false;
  show('menu');
  $('best').textContent = `Личный рекорд: ${storeGet()} очков`;
}
function story(isEnding = false) {
  ending = isEnding;
  if (ending) {
    tone(523, 0.45, 0.08, 'triangle');
    tone(659, 0.5, 0.07, 'triangle', 0.16);
    tone(784, 0.8, 0.07, 'triangle', 0.35);
  }
  storyIndex = 0;
  show('story');
  updateStory();
}
const ENDING = [
  [
    'Сердце возвращено',
    'Щелкунчик поднимает Сердце Зимы. Мороз отступает. Он понимает, что волшебство должно принадлежать и игрушкам, и мышам.',
  ],
  [
    'Зима вернулась',
    'В залах вновь зажигаются огни. Ёлка сияет, игрушки просыпаются, а за окнами кружится снег. Замок снова живёт.',
  ],
];
function updateStory() {
  const a = ending ? ENDING : STORY,
    [title, text] = a[storyIndex];
  const im = $('storyImage');
  im.src = `assets/story/${ending ? (storyIndex === 0 ? 6 : 1) : storyIndex + 1}.webp`;
  im.alt = title;
  $('storyLabel').textContent = `${ending ? 'ЭПИЛОГ' : 'ПРОЛОГ'} · ${storyIndex + 1}/${a.length}`;
  $('storyTitle').textContent = title;
  $('storyText').textContent = text;
  for (const id of ['storyImage', 'storyTitle', 'storyText']) {
    const el = $(id);
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }
  $('prev').disabled = storyIndex === 0;
  $('next').textContent =
    storyIndex === a.length - 1 ? (ending ? 'Результаты →' : 'В путь →') : '→';
  $('dots').innerHTML = a
    .map((_, i) => `<span class="dot ${i === storyIndex ? 'on' : ''}"></span>`)
    .join('');
}
function storyNext() {
  unlock();
  if (storyIndex + 1 < (ending ? ENDING : STORY).length) {
    storyIndex++;
    updateStory();
  } else if (ending) result(true);
  else begin();
}
function begin() {
  demoMode = false;
  $('demoBar').hidden = true;
  epoch++;
  entryBoosts = {};
  score = 0;
  gifts = 0;
  started = Date.now();
  finished = 0;
  load(0);
}
function load(i) {
  epoch++;
  idx = i;
  syncMediaTempo();
  W = i === 0 ? 760 : 960;
  H = i === 0 ? 760 : 540;
  cv.width = W;
  cv.height = H;
  cv.closest('.stage').classList.toggle('cozy', i === 0);
  state = initState(LEVELS[i], entryBoosts);
  previous = null;
  moveDuration = stepDuration(state);
  moveTime = -STEP_MS;
  nextSuper = 0;
  bossWarning = null;
  bossFx = null;
  nextBoss = performance.now() + 6500;
  invulnerableUntil = 0;
  $('superAttack').hidden = !LEVELS[i].boss;
  facing = 1;
  attackStart = null;
  attackIds = [];
  attackFx = null;
  nextAttack = 0;
  nextChase = performance.now() + 1000;
  ratMotion.clear();
  heroSwing = null;
  nextHeroAttack = 0;
  $('attack').disabled = false;
  locked = false;
  show('game');
  const l = LEVELS[i];
  $('game').classList.toggle('final-chapter', !!l.stars);
  $('chapter').textContent =
    `ГЛАВА ${i + 1} / 6 · ${l.chapterLabel || (i < 3 ? 'ОБУЧЕНИЕ' : i === 5 ? 'ФИНАЛ' : 'ИСПЫТАНИЕ')}`;
  $('levelName').textContent = l.name;
  $('goal').textContent = l.goal;
  $('hint').textContent = l.hint;
  $('lore').textContent = l.lore;
  $('progress').innerHTML = LEVELS.map(
    (_, n) => `<i class="progressbit ${n < i ? 'done' : n === i ? 'now' : ''}"></i>`,
  ).join('');
  toast(i === 0 ? 'Осмотрись и найди ключ.' : 'Спускайся глубже. Используй снег.');
  $('attack').hidden = i === 0;
  showSplash(i);
  hud();
}
function toast(s) {
  $('toast').textContent = s;
  noticeUntil = performance.now() + 3600;
  $('toast').style.visibility = 'visible';
}
function timeFmt(ms) {
  const n = Math.floor(ms / 1000);
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}
function hud() {
  const l = LEVELS[idx];
  $('attack').hidden = !state.sword;
  $('hearts').textContent =
    '♥'.repeat(Math.max(0, state.hp)) + '♡'.repeat(Math.max(0, state.maxHp - state.hp));
  $('shieldStatus').hidden = !l.stars;
  $('shieldStatus').textContent = state.shield
    ? '🛡 ' + state.shield + '/3'
    : state.stars.length === (l.stars || []).length
      ? '🛡 0/3'
      : '★ ' + state.stars.length + '/' + (l.stars || []).length;
  $('score').textContent = score + state.points;
  $('gifts').textContent = gifts + Number(state.gift);
  const keyLine = l.keyRequired
    ? `<span>${state.key ? '✓' : '○'} Ключ: ${state.key ? 'найден' : 'ищи в комнате'}</span>`
    : `<span>${l.plates.every(p => has(state.balls, p)) ? '✓' : '○'} Плиты: ${l.plates.filter(p => has(state.balls, p)).length}/${l.plates.length}</span>`;
  $('objectives').innerHTML =
    `${keyLine}${l.chest ? `<span>${state.sword ? '✓ Меч получен' : '○ Меч: открой сундук'}</span>` : ''}${state.mice.length ? `<span>${state.mice.every(m => !m.alive) ? '✓' : '○'} Крысы: ${state.mice.filter(m => !m.alive).length}/${state.mice.length}</span>` : ''}${l.boss ? `<span>♛ ${state.boss < l.boss.length ? 'Щит: ' + '◆'.repeat(l.boss.length - state.boss) : 'Король: ' + ('♥'.repeat(state.bossHP) || 'побеждён')}</span>` : ''}${Object.keys(
      state.boosts,
    )
      .filter(k => state.boosts[k])
      .map(k => `<span>✦ ${BOOST_NAMES[k]}</span>`)
      .join('')}<span>${ready(l, state) ? '✓ Проход открыт' : '🔒 Проход закрыт'}</span>`;
}
function showSplash(i) {
  const l = LEVELS[i],
    box = $('chapterSplash');
  if (!box) return;
  $('splashEyebrow').textContent = `ГЛАВА ${i + 1} / 6 · ${l.chapterLabel || ''}`;
  $('splashTitle').textContent = l.splash || l.name;
  $('splashText').textContent = l.splashText || l.hint;
  box.classList.remove('show');
  void box.offsetWidth;
  box.classList.add('show');
  locked = true;
  const stamp = epoch;
  clearTimeout(showSplash.t);
  showSplash.t = setTimeout(() => {
    box.classList.remove('show');
    if (stamp === epoch && screen === 'game') {
      locked = false;
      nextChase = performance.now() + 1000;
      nextBoss = performance.now() + 6500;
    }
  }, 1600);
}
function finishIfNeeded() {
  if (locked || (!state.won && state.hp > 0)) return;
  locked = true;
  clearInput();
  const stamp = epoch;
  setTimeout(() => {
    if (stamp !== epoch || screen !== 'game') return;
    if (state.hp <= 0) result(false);
    else {
      score += state.points + 250 + state.hp * 30;
      gifts += Number(state.gift);
      if (idx < 5) {
        entryBoosts = { ...state.boosts };
        load(idx + 1);
      } else {
        finished = Date.now();
        story(true);
      }
    }
  }, 450);
}
function move(d, now = performance.now()) {
  if (screen !== 'game' || locked || !state || now - moveTime < moveDuration) return false;
  unlock();
  const r = transition(LEVELS[idx], state, d, now >= invulnerableUntil);
  if (!r) return false;
  previous = state;
  state = r.s;
  moveDuration = stepDuration(state);
  if (d[0]) facing = d[0];
  moveTime = now;
  if (r.damaged) {
    invulnerableUntil = now + 2200;
    nextAttack = now + (LEVELS[idx].ratCooldown || 1250);
    attackStart = null;
    attackIds = [];
    attackFx = { at: now, from: [], blocked: r.blocked };
  }
  effect(r.sound);
  if (r.note) toast(r.note);
  hud();
  finishIfNeeded();
  return true;
}
function updateChase(now) {
  if (locked || document.hidden || !document.hasFocus() || $('help').open || $('demoDialog').open) {
    nextChase = now + 300;
    return;
  }
  if (now < nextChase) return;
  const l = LEVELS[idx];
  nextChase = now + (l.ratSpeed || 1100);
  const old = state,
    next = chaseStep(l, old);
  for (const m of next.mice) {
    const before = old.mice[m.i];
    if (m.alive && !eq(before.pos, m.pos))
      ratMotion.set(m.i, { from: [...before.pos], to: [...m.pos], at: now });
  }
  state = next;
}
function swing(now = performance.now(), superHit = false) {
  if (
    screen !== 'game' ||
    locked ||
    !state ||
    $('help').open ||
    $('demoDialog').open ||
    (superHit ? now < nextSuper : now < nextHeroAttack)
  )
    return;
  unlock();
  const r = heroAttack(LEVELS[idx], state, superHit);
  if (!r) return;
  state = r.s;
  if (superHit) nextSuper = now + SUPER_CD;
  else nextHeroAttack = now + attackCooldown(state);
  heroSwing = { at: now, hits: r.hits, superHit };
  attackIds = attackIds.filter(i => state.mice[i]?.alive);
  if (!attackIds.length) attackStart = null;
  effect(r.sound);
  toast(r.note);
  hud();
  refreshAbilities(now);
}
function updateRatAttack(now) {
  if (locked || document.hidden || !document.hasFocus() || $('help').open || $('demoDialog').open) {
    attackStart = null;
    attackIds = [];
    return;
  }
  const l = LEVELS[idx],
    near = nearbyRats(l, state).map(m => m.i);
  if (!near.length || now < nextAttack || now < invulnerableUntil) {
    attackStart = null;
    attackIds = [];
    return;
  }
  if (attackStart === null || !attackIds.some(i => near.includes(i))) {
    attackStart = now;
    attackIds = near;
    return;
  }
  attackIds = attackIds.filter(i => near.includes(i));
  if (now - attackStart < (l.ratWindup || 650)) return;
  const r = ratAttack(l, state);
  if (!r) return;
  state = r.s;
  invulnerableUntil = now + 2200;
  attackFx = { at: now, from: [...attackIds], blocked: r.blocked };
  nextAttack = now + (LEVELS[idx].ratCooldown || 1250);
  attackStart = null;
  attackIds = [];
  effect(r.sound);
  toast(r.note);
  hud();
  finishIfNeeded();
}
function updateBoss(now) {
  const l = LEVELS[idx];
  if (locked || !l.boss || !bossAt(l, state)) {
    bossWarning = null;
    return;
  }
  if (document.hidden || !document.hasFocus() || $('help').open || $('demoDialog').open) {
    bossWarning = null;
    nextBoss = now + 3500;
    return;
  }
  if (!bossWarning) {
    if (now < nextBoss) return;
    const exposed = bossExposed(l, state);
    bossWarning = {
      cells: bossZone(state.hero, exposed ? 2 : 1),
      at: now,
      delay: exposed ? 1500 : 1700,
    };
    toast('Король готовит ледяную волну — выйди из красной зоны!');
    return;
  }
  if (now - bossWarning.at < bossWarning.delay) return;
  const cells = bossWarning.cells;
  bossWarning = null;
  bossFx = { cells, at: now };
  nextBoss = now + (bossExposed(l, state) ? 3800 : 5000);
  if (now < invulnerableUntil) return;
  const r = bossStrike(l, state, cells);
  if (r) {
    state = r.s;
    invulnerableUntil = now + 2200;
    attackFx = { at: now, from: [], blocked: r.blocked };
    effect(r.sound);
    toast(r.note);
    hud();
    finishIfNeeded();
  }
}
function refreshAbilities(now) {
  const a = $('attack'),
    b = $('superAttack');
  const left = Math.max(0, nextHeroAttack - now),
    sup = Math.max(0, nextSuper - now);
  a.disabled = locked || !state.sword || left > 0;
  a.hidden = !state.sword;
  b.disabled = locked || sup > 0;
  const msg = left ? `${(left / 1000).toFixed(1)} s` : 'Готово';
  const sm = sup ? `${(sup / 1000).toFixed(1)} s` : 'Готово';
  if ($('attackTime').textContent !== msg) $('attackTime').textContent = msg;
  if ($('superTime').textContent !== sm) $('superTime').textContent = sm;
}
function result(win) {
  epoch++;
  locked = true;
  finished ||= Date.now();
  show('result');
  const finalScore = score + (win ? 0 : state?.points || 0);
  if (win) {
    try {
      if (!demoMode) localStorage.setItem('nutcrackerBest', Math.max(storeGet(), finalScore));
    } catch {}
    tone(523, 0.45, 0.08, 'triangle');
    tone(659, 0.5, 0.07, 'triangle', 0.16);
    tone(784, 0.8, 0.07, 'triangle', 0.35);
  } else tone(130, 0.65, 0.07, 'triangle');
  $('resultIcon').textContent = win ? '✦' : '❄';
  $('resultTag').textContent = win ? 'ЗИМА ВОЗВРАЩЕНА' : 'ПРИКЛЮЧЕНИЕ ПРЕРВАНО';
  $('resultTitle').textContent = win ? 'Сказка ожила' : 'Не сдавайся!';
  $('resultText').textContent = win
    ? 'Ты вернул свет замку и его обитателям.'
    : 'Силы иссякли. Попробуй ещё раз.';
  $('resultStats').textContent =
    `Очки: ${finalScore}  ·  Подарки: ${gifts + (win ? 0 : Number(state?.gift))}/6  ·  Время: ${timeFmt(finished - started)}`;
  $('again').textContent = win ? 'Играть снова →' : 'Повторить главу →';
  $('again').onclick = win
    ? () => story(false)
    : () => {
        finished = 0;
        load(idx);
      };
}
// отрисовка
let W = 960,
  H = 540;
const X = 112,
  Y = 220,
  TX = 92,
  TY = 45;
let facing = 1;
function project(p) {
  return idx === 0 ? [142 + p[0] * 60, 472 + p[1] * 27] : [X + p[0] * TX, Y + p[1] * TY];
}
function drawSword(c, w, h, u, now) {
  const flip = facing < 0,
    px = (h / 122) * 1.45, // пиксель меча (чуть крупнее спрайта, чтобы читался)
    hand = {
      x: c.x + (flip ? -1 : 1) * w * 0.38,
      y: c.y - h + u * 0.12 + h * 0.75,
    };
  let angle = -1.15; // в покое: клинок вверх и чуть наружу
  if (heroSwing && !heroSwing.superHit && now - heroSwing.at < 230) {
    const k = (now - heroSwing.at) / 230,
      e = 1 - Math.pow(1 - k, 3);
    angle = -2.3 + e * 3.1; // замах назад → удар вперёд-вниз
  }
  ctx.save();
  ctx.translate(Math.round(hand.x), Math.round(hand.y));
  if (flip) ctx.scale(-1, 1);
  ctx.rotate(angle);
  const r = (x, y, ww, hh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * px, y * px, ww * px, hh * px);
  };
  // Тёмный контур, чтобы меч был виден на любом фоне.
  r(-8, -2.5, 37, 5, '#1a1020');
  r(-1, -5.5, 4, 11, '#1a1020');
  r(-7, -1.5, 2.5, 3, '#e0b04a'); // навершие
  r(-5, -1, 5, 2, '#5a2e1c'); // рукоять
  r(0, -4.5, 2, 9, '#e0b04a'); // гарда
  r(0, -4.5, 2, 1, '#fff1b8');
  r(2, -1.5, 24, 3, '#c9d6ea'); // клинок
  r(2, -1.5, 24, 1, '#ffffff'); // блик
  r(2, 0.5, 24, 1, '#7f8ea8'); // тень
  r(26, -1, 2, 2, '#e8f0ff'); // острие
  r(28, -0.5, 1, 1, '#ffffff');
  ctx.restore();
}

function spriteImage(im, x, y, h, flip = false, maxWidth = 88) {
  if (!im?.complete || !im.naturalWidth) return;
  let w = (h * im.naturalWidth) / im.naturalHeight;
  if (w > maxWidth) {
    h *= maxWidth / w;
    w = maxWidth;
  }
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(im, Math.round(-w / 2), Math.round(-h), Math.round(w), Math.round(h));
  ctx.restore();
}
function sprite(name, x, y, h, flip = false, maxWidth = 88) {
  spriteImage(assets[name], x, y, h, flip, maxWidth);
}
function txt(t, x, y, color = '#ffdf9a', size = 16) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px system-ui`;
  ctx.textAlign = 'center';
  ctx.fillText(typeof translateUI === 'function' ? translateUI(t) : t, x, y);
  ctx.restore();
}
function ellipse(x, y, rx, ry, fill, stroke) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
function floorPatch(x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - TX / 2 + 1, y - TY / 2 + 1, TX - 2, TY - 2);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.strokeRect(x - TX / 2 + 2, y - TY / 2 + 2, TX - 4, TY - 4);
  }
}
function render(now) {
  requestAnimationFrame(render);
  if (screen !== 'game' || !state) return;
  processInput(now);
  updateChase(now);
  updateRatAttack(now);
  updateBoss(now);
  refreshAbilities(now);
  if (screen !== 'game' || !state) return;
  const l = LEVELS[idx];
  const clock = timeFmt(Date.now() - started);
  if ($('clock').textContent !== clock) $('clock').textContent = clock;
  if (now > noticeUntil) $('toast').style.visibility = 'hidden';
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  const im = scenes[idx];
  if (im.complete && im.naturalWidth) {
    ctx.drawImage(im, 0, 0, W, H);
    if (idx > 0) {
      ctx.fillStyle = `rgba(15,25,48,${idx * 0.023})`;
      ctx.fillRect(0, 0, W, H);
    }
  } else {
    ctx.fillStyle = '#313745';
    ctx.fillRect(0, 0, W, H);
  }
  if (bossWarning)
    for (const p of bossWarning.cells) {
      const [x, y] = project(p);
      floorPatch(x, y, '#fa373756', '#ff6b65');
    }
  if (bossFx && now - bossFx.at < 480)
    for (const p of bossFx.cells) {
      const [x, y] = project(p);
      floorPatch(x, y, '#b8eaffab', '#f1fcff');
    }
  for (const p of l.ice || []) {
    const [x, y] = project(p);
    floorPatch(x, y, '#66bff057', '#9ad9f08a');
    ctx.strokeStyle = '#c2eeff7a';
    ctx.beginPath();
    ctx.moveTo(x - 30, y + 13);
    ctx.lineTo(x + 12, y - 14);
    ctx.moveTo(x + 8, y + 15);
    ctx.lineTo(x + 35, y - 3);
    ctx.stroke();
  }
  for (const p of l.wind || []) {
    const [x, y] = project(p);
    if (l.boss && state.boss === 0) continue;
    floorPatch(x, y, '#82ceec21', null);
    const dy = l.gust[1];
    for (let i = 0; i < 4; i++) {
      let yy = y - 16 + ((now * 0.045 + i * 11) % 32);
      ctx.fillStyle = '#c9efff66';
      ctx.fillRect(x - 32 + i * 20, yy, 17, 2);
    }
    txt(dy > 0 ? '↓' : '↑', x, y + 7, '#b9e9ff', 21);
  }
  for (const p of l.plates) {
    const [x, y] = project(p),
      on = has(state.balls, p);
    ellipse(x, y, 31, 17, on ? '#ba9b536e' : '#25506a99', on ? '#ffe6a2' : '#9ed9ef');
    ellipse(x, y, 24, 12, null, on ? '#ffe6a2' : '#73c1e0');
    txt('❄', x, y + 8, on ? '#ffe6a2' : '#d5f4ff', 24);
  }
  if (!state.gift && l.gift) {
    const [x, y] = project(l.gift);
    ctx.save();
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(now / 250);
    ellipse(x, y, 13, 6, '#f9bf552f', null);
    txt('✧', x, y + 3, '#ffdb8e', 21);
    ctx.restore();
  }
  for (const item of l.boostGifts || []) {
    if (state.collected.includes(item.id)) continue;
    const [x, y] = project(item.pos);
    ellipse(x, y, 26, 11, '#ffd16b55', '#ffe5a0');
    sprite('gift', x, y + 4, 36, false, 48);
    txt({ speed: '⚡', reload: '↻', heart: '♥' }[item.type], x, y - 39, '#ffefb4', 20);
    txt(BOOST_NAMES[item.type], x, y + 20, '#fff3cd', 11);
  }
  if (l.keyRequired && !state.key) {
    const [x, y] = project(l.key);
    ellipse(x, y, 18, 9, '#caa44d55', null);
    ctx.save();
    ctx.strokeStyle = '#ffdc78';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x - 9, y - 8, 6, 0, Math.PI * 2);
    ctx.moveTo(x - 3, y - 8);
    ctx.lineTo(x + 12, y - 8);
    ctx.lineTo(x + 12, y - 2);
    ctx.moveTo(x + 6, y - 8);
    ctx.lineTo(x + 6, y - 3);
    ctx.stroke();
    ctx.restore();
  }
  if (l.chest) {
    const [x, y] = project(l.chest);
    ctx.save();
    ctx.translate(x, y);
    ellipse(0, 3, 23, 8, '#160c18aa', null);
    const r = (a, b, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(a, b, w, h);
    };
    r(-20, -19, 40, 22, '#291a20');
    r(-18, -17, 36, 18, '#81502e');
    r(-16, -15, 32, 4, '#ac7342');
    r(-17, -1, 34, 3, '#d7aa58');
    r(-15, -17, 3, 18, '#d7aa58');
    r(12, -17, 3, 18, '#d7aa58');
    if (state.sword) {
      r(-20, -33, 40, 13, '#3a2522');
      r(-18, -31, 36, 9, '#a36a39');
      r(-17, -20, 34, 7, '#24171e');
    } else {
      r(-20, -28, 40, 12, '#3b2523');
      r(-17, -26, 34, 9, '#b67c45');
      r(-18, -18, 36, 3, '#f2ce79');
      r(-5, -19, 10, 9, '#e8ba62');
      r(-1, -16, 2, 4, '#4b3029');
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(now / 220);
      txt('✦', 0, -37, '#ffe7a1', 17);
      txt('СУНДУК', 0, 14, '#ffe7a1', 10);
    }
    ctx.restore();
  }
  // звёзды для щита
  for (const [i, p] of (l.stars || []).entries()) {
    if (state.stars.includes(i)) continue;
    const [x, y] = project(p),
      bob = Math.sin(now / 260 + i) * 3;
    ellipse(x, y + 3, 19, 9, '#ffd34755', '#f9d66d');
    ctx.save();
    ctx.shadowColor = '#ffdc65';
    ctx.shadowBlur = 13;
    txt('★', x, y - 5 + bob, '#ffe37c', 32);
    ctx.restore();
  }
  const [ex, ey] = project(l.exit),
    open = ready(l, state);
  ellipse(ex, ey, 37, 19, open ? '#5fce8f50' : '#362a3780', open ? '#9ee9b8' : '#aa8273');
  ellipse(ex, ey, 30, 13, null, open ? '#bff8ce' : '#82666a');
  txt(open ? '↓' : '×', ex, ey + 7, open ? '#e1ffe9' : '#f0c6ad', 24);
  txt(
    open ? (idx === 0 ? 'В ПОДВАЛ' : 'ВЫХОД') : 'ЗАКРЫТО',
    ex,
    ey + 31,
    open ? '#b8e6c7' : '#bfa69b',
    9,
  );
  if (idx === 0) {
  } else if (idx < 4) {
    sprite('tree', 35, 270, 98, false, 66);
    sprite('tree', 927, 500, 96, false, 63);
  } else {
    spriteImage(obstacles[idx], 33, 278, 102, false, 62);
    spriteImage(obstacles[idx], 928, 501, 100, false, 62);
  }
  let objects = [];
  for (const p of l.walls || []) if (idx !== 0) objects.push({ p, kind: 'wall' });
  for (const p of state.balls) objects.push({ p, kind: 'snow' });
  for (const m of state.mice)
    if (m.alive) objects.push({ p: mouseAt(l, state, m), kind: 'mouse', m });
  const boss = bossAt(l, state);
  if (boss) objects.push({ p: boss, kind: 'king' });
  objects.push({ p: state.hero, kind: 'hero' });
  const raw = Math.min(1, Math.max(0, (now - moveTime) / moveDuration)),
    t = raw * raw * (3 - 2 * raw);
  const walking = previous && !eq(previous.hero, state.hero) && t < 1;
  const hurtAge = attackFx ? now - attackFx.at : Infinity;
  const hit = hurtAge < 440,
    shieldHit = hit && attackFx.blocked,
    hurt = hit && !shieldHit;
  for (const o of objects) {
    let p = o.p;
    if (previous && t < 1) {
      let old = o.kind === 'hero' ? previous.hero : o.kind === 'king' ? bossAt(l, previous) : null;
      if (o.kind === 'snow' && !has(previous.balls, p)) {
        old = previous.balls
          .filter(q => !has(state.balls, q))
          .sort(
            (a, b) =>
              Math.abs(a[0] - p[0]) +
              Math.abs(a[1] - p[1]) -
              Math.abs(b[0] - p[0]) -
              Math.abs(b[1] - p[1]),
          )[0];
      }
      if (old) p = [old[0] + (p[0] - old[0]) * t, old[1] + (p[1] - old[1]) * t];
    }
    if (o.kind === 'mouse') {
      const a = ratMotion.get(o.m.i);
      if (a && eq(a.to, o.p)) {
        const k = Math.min(1, Math.max(0, (now - a.at) / 260)),
          u = k * k * (3 - 2 * k);
        p = [a.from[0] + (a.to[0] - a.from[0]) * u, a.from[1] + (a.to[1] - a.from[1]) * u];
      }
    }
    o.draw = project(p);
  }
  objects.sort(
    (a, b) => a.draw[1] - b.draw[1] || Number(a.kind === 'hero') - Number(b.kind === 'hero'),
  );
  for (const o of objects) {
    let [x, y] = o.draw;
    if (o.kind === 'wall') {
      ellipse(x, y + 4, 28, 11, '#0b0c1599', null);
      spriteImage(obstacles[idx], x, y + 8, idx === 1 ? 56 : idx === 3 ? 69 : 65, false, 78);
      continue;
    }
    const isRat = o.kind === 'mouse',
      heroObj = objects.find(v => v.kind === 'hero');
    const attacking = isRat && hit && attackFx.from.includes(o.m.i);
    const warning = isRat && attackStart !== null && attackIds.includes(o.m.i);
    if (warning) {
      ellipse(x, y + 4, 26, 13, '#ef3f3f45', '#ff6666');
      txt('!', x, y - 50, '#ff6565', 24);
    }
    if (attacking && heroObj) {
      const k = Math.sin(Math.PI * Math.min(1, hurtAge / 440)) * 0.73;
      x += (heroObj.draw[0] - x) * k;
      y += (heroObj.draw[1] - y) * k;
    }
    ellipse(x, y + 5, o.kind === 'king' ? 23 : 17, 7, '#0a0d1a91', null);
    if (o.kind === 'hero') {
      ellipse(x, y + 3, 22, 10, hurt ? '#ff43434a' : '#f8cc741c', hurt ? '#ff7474' : '#f4d491');
      const phase = t * Math.PI * 2,
        bob = walking ? Math.abs(Math.sin(phase)) * 2.5 : 0;
      ctx.save();
      ctx.translate(x, y + 4 - bob);
      if (walking) ctx.rotate(Math.sin(phase) * 0.045);
      if (hurt) {
        ctx.translate(Math.sin(hurtAge * 0.085) * 3, 0);
        ctx.globalAlpha = 0.65 + 0.35 * Math.abs(Math.sin(hurtAge * 0.035));
      }
      sprite('hero', 0, 0, idx === 0 ? 46 : 60, facing < 0, idx === 0 ? 40 : 52);
      if (state.sword) {
        const im = assets.hero;
        let sh = idx === 0 ? 46 : 60,
          sw = im?.naturalHeight ? (sh * im.naturalWidth) / im.naturalHeight : 40;
        const cap = idx === 0 ? 40 : 52;
        if (sw > cap) {
          sh *= cap / sw;
          sw = cap;
        }
        drawSword({ x: 0, y: 0 }, sw, sh, 0, now);
      }
      ctx.restore();
      if (state.shield > 0 || shieldHit) {
        const pulse = shieldHit ? 1 : 0.65 + 0.15 * Math.sin(now / 210);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.shadowColor = '#79e8ff';
        ctx.shadowBlur = shieldHit ? 18 : 7;
        ellipse(x, y - 25, 31 + (shieldHit ? 4 : 0), 39, '#55d7ff20', '#9eefff');
        ctx.restore();
        if (state.shield > 0) txt('◆'.repeat(state.shield), x, y - 70, '#a8f1ff', 14);
      }
    } else if (o.kind === 'king') {
      sprite('king', x, y + 4, 78, false, 83);
      txt(
        bossExposed(l, state) ? '♥'.repeat(state.bossHP) : '◆'.repeat(l.boss.length - state.boss),
        x,
        y - 81,
        '#ff8897',
        18,
      );
    } else {
      const flip =
        isRat &&
        (attacking || warning
          ? heroObj.draw[0] < x
          : previous?.mice[o.m.i]?.alive && mouseAt(l, previous, previous.mice[o.m.i])[0] > o.p[0]);
      sprite(o.kind, x, y + 4, o.kind === 'snow' ? 39 : 43, flip, 52);
      if (isRat && (l.ratHP || 1) > 1)
        txt('♥'.repeat(Math.max(0, o.m.hp)), x, y - 44, '#ff9393', 12);
    }
  }
  if (heroSwing && now - heroSwing.at < 330) {
    const age = now - heroSwing.at,
      k = age / 330,
      [hx, hy] = objects.find(o => o.kind === 'hero').draw;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = heroSwing.superHit ? '#9beaff' : '#fff2a8';
    ctx.lineWidth = 5 * (1 - k) + 1;
    ctx.beginPath();
    ctx.ellipse(
      hx,
      hy - 17,
      heroSwing.superHit ? 75 + 160 * k : 45 + 25 * k,
      heroSwing.superHit ? 35 + 80 * k : 24 + 9 * k,
      0,
      -0.6 * Math.PI,
      heroSwing.superHit ? 1.4 * Math.PI : 1.05 * Math.PI,
    );
    ctx.stroke();
    for (const h of heroSwing.hits) {
      const [x, y] = project(h.pos);
      txt('✦', x, y - 24 - 20 * k, '#ffe6a0', 28);
      txt('−' + h.damage, x, y - 52 - 20 * k, '#ffe6a0', 16);
    }
    ctx.restore();
  }
  if (hit) {
    const [hx, hy] = objects.find(o => o.kind === 'hero').draw;
    ctx.save();
    ctx.globalAlpha = 1 - hurtAge / 500;
    txt(
      shieldHit ? 'ЩИТ −1' : '−1 ♥',
      hx,
      hy - 69 - hurtAge * 0.04,
      shieldHit ? '#a8f1ff' : '#ff7777',
      23,
    );
    ctx.restore();
  }
  // снежинки
  ctx.save();
  ctx.globalAlpha = 0.38;
  for (let i = 0; i < 28; i++) {
    let x = (i * 137.3 + now * 0.007 * ((i % 3) + 1)) % W,
      y = (i * 83.7 + now * 0.012 * ((i % 4) + 1)) % H;
    ctx.fillStyle = idx < 2 ? '#f8dbaa' : '#c8e7ff';
    ctx.fillRect(Math.floor(x), Math.floor(y), 2, 2);
  }
  ctx.restore();
}
const held = new Map();
let queued = null,
  lastAttempt = 0;
function clearInput() {
  held.clear();
  queued = null;
  lastAttempt = -STEP_MS;
}
function processInput(now) {
  if (screen !== 'game' || locked || $('help').open || $('demoDialog').open) return;
  if (now - lastAttempt < stepDuration(state) || now - moveTime < moveDuration) return;
  const d = queued || Array.from(held.values()).at(-1);
  if (!d) return;
  queued = null;
  lastAttempt = now;
  move(d, now);
}
function pressInput(id, d) {
  if (held.has(id)) return;
  held.set(id, d);
  queued = d;
  processInput(performance.now());
}
function releaseInput(id) {
  held.delete(id);
}
$('play').onclick = () => {
  unlock();
  story(false);
};
$('how').onclick = () => {
  $('help').showModal();
};
$('closeHelp').onclick = () => $('help').close();
$('home').onclick = menu;
$('resultHome').onclick = menu;
$('prev').onclick = () => {
  if (storyIndex) {
    storyIndex--;
    updateStory();
  }
};
$('next').onclick = storyNext;
$('skip').onclick = () => (ending ? result(true) : begin());
$('restart').onclick = () => load(idx);
$('wait').onclick = () => {
  queued = [0, 0];
  processInput(performance.now());
};
$('sound').onclick = () => {
  soundOn = !soundOn;
  $('sound').textContent = soundOn ? '♪' : '×♪';
  if (soundOn) unlock();
  else if(mediaMusic) mediaMusic.pause();
};
$('attack').onclick = () => swing();
$('superAttack').onclick = () => swing(performance.now(), true);
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen();
    else toast('Полноэкранный режим недоступен в этом браузере.');
  } catch (e) {
    if (screen === 'game') toast('Полноэкранный режим недоступен.');
  }
};
document.querySelectorAll('[data-move]').forEach(b => {
  const d = b.dataset.move.split(',').map(Number);
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    pressInput('p' + e.pointerId, d);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    b.addEventListener(type, e => releaseInput('p' + e.pointerId));
  b.addEventListener('click', e => {
    if (e.detail === 0) {
      queued = d;
      processInput(performance.now());
    }
  });
});
const keys = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  Space: [0, 0],
};
document.addEventListener('keydown', e => {
  if ($('help').open || $('demoDialog').open) return;
  if (screen === 'story' && ['ArrowRight', 'Enter', 'ArrowLeft'].includes(e.key)) {
    e.preventDefault();
    if (e.repeat) return;
    e.key === 'ArrowLeft' ? $('prev').click() : storyNext();
    return;
  }
  if (screen === 'game' && e.code === 'KeyQ') {
    e.preventDefault();
    if (!e.repeat) swing(performance.now(), true);
    return;
  }
  if (screen === 'game' && e.code === 'KeyF') {
    e.preventDefault();
    if (!e.repeat) swing();
    return;
  }
  const d = keys[e.code] || keys[e.key];
  if (screen === 'game' && d) {
    e.preventDefault();
    if (!e.repeat) pressInput(e.code || e.key, d);
  }
  if (screen === 'game' && e.code === 'KeyR' && !e.repeat) load(idx);
});
document.addEventListener('keyup', e => releaseInput(e.code || e.key));
window.addEventListener('blur', () => {
  clearInput();
  attackStart = null;
  attackIds = [];
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInput();
  else if (soundOn && audio && audio.state !== 'running') unlock();
});
function startDemo(i) {
  $('demoDialog').close();
  unlock();
  demoMode = true;
  $('demoBar').hidden = false;
  entryBoosts = {};
  score = 0;
  gifts = 0;
  started = Date.now();
  finished = 0;
  load(i);
}
function openDemo() {
  clearInput();
  $('demoDialog').showModal();
}
$('home').onclick = () => {
  if (screen === 'game') openDemo();
  else menu();
};
$('chapterRestart').onclick = () => {
  $('demoDialog').close();
  load(idx);
};
$('chapterHome').onclick = () => {
  $('demoDialog').close();
  menu();
};
$('demoSwitch').onclick = openDemo;
$('demoClose').onclick = () => $('demoDialog').close();
LEVELS.forEach((l, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  const num = document.createElement('strong');
  num.textContent = String(i + 1).padStart(2, '0');
  const name = document.createElement('span');
  name.textContent = l.name;
  b.append(num, name);
  b.onclick = () => startDemo(i);
  $('demoLevels').append(b);
});
menu();
requestAnimationFrame(render);

// Retry only when needed, and never override the user's mute choice.
for (const event of ['touchstart', 'touchend', 'pointerup', 'click', 'keydown']) {
  document.addEventListener(event, e => {
    if (!matchMedia('(pointer: coarse)').matches || e.target.closest?.('#sound')) return;
    if (soundOn && (!audio || audio.state !== 'running' || (mediaMusic && mediaMusic.paused))) unlock();
  }, {capture:true, passive:true});
}
window.addEventListener('pageshow', () => { if (soundOn && audio && audio.state !== 'running') unlock(); });

// Reuse the existing buttons on touch devices; desktop DOM is restored unchanged.
const touchLayout = matchMedia('(pointer: coarse)');
const originalPanel = document.querySelector('#game aside');
const arrows = originalPanel.querySelector('.controls');
const attackButton = $('attack'), superButton = $('superAttack');
const anchor = originalPanel.querySelector('small');
const grid = document.querySelector('#game .gamegrid');
const mobileLeft = document.createElement('div'), mobileRight = document.createElement('div');
mobileLeft.className = 'mobile-left'; mobileRight.className = 'mobile-right';
function arrangeTouchControls() {
  if (touchLayout.matches) {
    if (!mobileLeft.isConnected) {
      grid.prepend(mobileLeft); grid.insertBefore(mobileRight, originalPanel);
      mobileLeft.append(arrows); mobileRight.append(attackButton, superButton);
    }
  } else if (mobileLeft.isConnected) {
    originalPanel.insertBefore(arrows, anchor);
    originalPanel.insertBefore(attackButton, anchor);
    originalPanel.insertBefore(superButton, anchor);
    mobileLeft.remove(); mobileRight.remove();
  }
}
arrangeTouchControls();
if (touchLayout.addEventListener) touchLayout.addEventListener('change', arrangeTouchControls);
else touchLayout.addListener(arrangeTouchControls);
