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
function unlock() {
  if (!soundOn) return;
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
    if (!melodyTimer) musicLoop();
  } catch (e) { console.warn('Audio activation:', e); }
}
function tone(freq, seconds = 0.13, vol = 0.045, type = 'sine', delay = 0) {
  if (!soundOn || !audio || audio.state !== 'running') return;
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
for (const event of ['touchend', 'pointerup', 'click', 'keydown']) {
  document.addEventListener(event, e => {
    if (!matchMedia('(pointer: coarse)').matches || e.target.closest?.('#sound')) return;
    if (soundOn && (!audio || audio.state !== 'running')) unlock();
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
