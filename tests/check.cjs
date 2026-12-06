const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert'),
  path = require('path');
const root = path.resolve(__dirname, '..'),
  read = f => fs.readFileSync(path.join(root, f), 'utf8'),
  context = {};
vm.createContext(context);
vm.runInContext(
  read('levels.js') +
    '\n' +
    read('game.js')
      .split('// ---- всё что выше')[0]
      .replace(/const \$\s*=[\s\S]*?getContext\(["']2d["']\);/, '') +
    '\nthis.api={LEVELS,initState,transition,ready,ratAttack,heroAttack,chaseStep,nearbyRats,DIRS,eq,add,has,distance,attackCooldown,stepDuration,BASE_ATTACK_MS,FAST_ATTACK_MS,SUPER_CD,bossAt,bossZone,bossStrike};',
  context,
);
const {
  LEVELS,
  initState,
  transition,
  ready,
  ratAttack,
  heroAttack,
  chaseStep,
  nearbyRats,
  DIRS,
  eq,
  add,
  has,
  distance,
  attackCooldown,
  stepDuration,
  BASE_ATTACK_MS,
  FAST_ATTACK_MS,
  SUPER_CD,
  bossAt,
  bossZone,
  bossStrike,
} = context.api;
const sols = JSON.parse(read('tests/solutions.json'));
function pathTo(l, s, goal) {
  const queue = [{ s, path: [] }],
    seen = new Set([s.hero.join(',')]);
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i];
    if (goal(a.s)) return a.path;
    for (const d of DIRS) {
      if (has(a.s.balls, add(a.s.hero, d))) continue;
      const r = transition(l, a.s, d);
      if (!r || r.s.hp < a.s.hp) continue;
      const key = r.s.hero.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ s: r.s, path: [...a.path, d] });
    }
  }
  return null;
}
for (let i = 0; i < LEVELS.length; i++) {
  const l = LEVELS[i];
  let s = initState(l),
    turns = 0;
  if (i === 0) {
    assert(!ready(l, s));
    for (const d of pathTo(l, s, a => a.key)) s = transition(l, s, d).s;
    assert(s.key && !ready(l, s));
    assert(!s.sword);
    assert.equal(heroAttack(l, s), null);
    for (const d of pathTo(l, s, a => a.sword)) s = transition(l, s, d).s;
    assert(s.sword && ready(l, s));
    for (const d of pathTo(l, s, a => a.won)) s = transition(l, s, d).s;
    assert(s.won);
    console.log('PASS 1: key, sword chest and locked exit');
    continue;
  }
  assert(!ready(l, s));
  while (s.mice.some(m => m.alive) && turns++ < 300) {
    if (nearbyRats(l, s).length) {
      const r = heroAttack(l, s);
      assert(r.hits.length);
      s = r.s;
      continue;
    }
    const route = pathTo(l, s, a => nearbyRats(l, a).length > 0);
    if (route?.length) {
      s = transition(l, s, route[0]).s;
    }
    s = chaseStep(l, s);
  }
  assert(
    s.mice.every(m => !m.alive),
    'Combat not cleared: ' + l.name,
  );
  const back = pathTo(l, s, a => eq(a.hero, l.start));
  assert(back, 'Cannot return to start: ' + l.name);
  for (const d of back) s = transition(l, s, d).s;
  if (s.turn % 2) s = transition(l, s, [0, 0]).s;
  for (const d of sols[i]) {
    const r = transition(l, s, d);
    assert(r, 'Invalid puzzle move in ' + l.name);
    s = r.s;
  }
  if (l.boss) {
    assert(
      s.boss === l.boss.length && s.bossHP === 4 && !s.won,
      'Shield must be broken before final duel',
    );
    const approach = pathTo(l, s, a => distance(a.hero, bossAt(l, a)) === 1);
    assert(approach, 'Boss unreachable');
    for (const d of approach) s = transition(l, s, d).s;
    s = heroAttack(l, s, true).s;
    assert.equal(s.bossHP, 2);
    s = heroAttack(l, s).s;
    assert.equal(s.bossHP, 1);
    s = heroAttack(l, s).s;
    assert.equal(s.bossHP, 0);
    const exit = pathTo(l, s, a => eq(a.hero, l.exit));
    assert(exit);
    for (const d of exit) s = transition(l, s, d).s;
  }
  assert(s.won && s.hp > 0 && ready(l, s), l.name);
  console.log(`PASS ${i + 1}: ${l.name} (${l.mice.length} rats, combat + puzzle)`);
}
let s = initState(LEVELS[1]);
s.hp = 1;
s.hero = [5, 1];
s = ratAttack(LEVELS[1], s).s;
assert.equal(s.hp, 0);
assert.equal(transition(LEVELS[1], s, [0, 0]), null);
let g = initState(LEVELS[0]);
g.hero = [2, 3];
g = transition(LEVELS[0], g, [0, 1]).s;
assert(g.gift);
assert.equal(g.points, 100);
let w = initState(LEVELS[3]);
w.hero = [4, 1];
w = transition(LEVELS[3], w, [0, 1]).s;
assert.equal(JSON.stringify(w.hero), '[4,3]');
let rat = initState(LEVELS[1]);
assert.equal(ratAttack(LEVELS[1], rat), null);
rat.hero = [5, 1];
let hit = ratAttack(LEVELS[1], rat);
assert.equal(hit.s.hp, 2);
assert.equal(hit.s.turn, rat.turn);
assert.equal(rat.hp, 3);
let attack = heroAttack(LEVELS[1], rat);
assert.equal(attack.s.mice[0].alive, false);
assert.equal(attack.s.points, 80);
assert.equal(ratAttack(LEVELS[1], attack.s), null);
let hard = initState(LEVELS[4]);
hard.hero = [6, 6];
let m = hard.mice[0];
assert(m.alive && m.hp === 2);
hard = heroAttack(LEVELS[4], hard).s;
assert(hard.mice[0].alive && hard.mice[0].hp === 1);
hard = heroAttack(LEVELS[4], hard).s;
assert(!hard.mice[0].alive);
for (let i = 1; i < 6; i++) {
  assert(LEVELS[i].mice.length > LEVELS[i - 1].mice.length);
  assert(LEVELS[i].ratSpeed < LEVELS[i - 1].ratSpeed);
}
console.log('PASS damage, gift, wind, hero attack, enemy health, increasing difficulty');

// подарки, перезарядка, босс
const late = LEVELS[4];
let b = initState(late);
assert.equal(attackCooldown(b), 4500);
assert.equal(stepDuration(b), 180);
b = transition(late, b, [0, -1]).s;
assert(b.boosts.speed);
assert.equal(stepDuration(b), 125);
b = transition(late, b, [0, 1]).s;
b = transition(late, b, [0, 1]).s;
assert(b.boosts.reload);
assert.equal(attackCooldown(b), 3000);
b = transition(late, b, [0, -1]).s;
b = transition(late, b, [-1, 0]).s;
assert.equal(b.hp, 4);
assert.equal(b.maxHp, 4);
b = transition(late, b, [1, 0]).s;
b = transition(late, b, [-1, 0]).s;
assert.equal(b.hp, 4);
assert.equal(b.collected.length, 3);
let f = initState(LEVELS[5], b.boosts);
assert.equal(f.hp, 4);
assert.equal(attackCooldown(f), 3000);
assert.equal(SUPER_CD, 10000);
assert.equal(heroAttack(late, b, true), null);
const zone = bossZone(f.hero, 1);
assert.equal(bossStrike(LEVELS[5], f, zone).s.hp, 3);
f.hero = [0, 0];
assert.equal(bossStrike(LEVELS[5], f, zone), null);
assert.equal(heroAttack(LEVELS[5], f, true).s.bossHP, 4);
console.log('PASS late gifts, persistent boosts, cooldown constants, boss shield and dodging');

// звёзды и щит
const final = LEVELS[5];
assert(LEVELS.slice(0, 5).every(l => !l.stars));
let shield = initState(final);
assert.equal(shield.shield, 0);
for (const d of [
  [0, -1],
  [0, -1],
  [-1, 0],
  [0, 1],
  [0, 1],
  [0, 1],
]) {
  const r = transition(final, shield, d);
  assert(r);
  shield = r.s;
}
assert.equal(shield.stars.length, 3);
assert.equal(shield.shield, 3);
assert.equal(shield.hp, 4);
const hp = shield.hp;
shield = transition(final, shield, [0, -1]).s;
shield = transition(final, shield, [0, 1]).s;
assert.equal(shield.stars.length, 3);
assert.equal(shield.shield, 3);
shield.hero = [0, 5];
let r = ratAttack(final, shield);
assert(r.blocked);
shield = r.s;
assert.equal(shield.hp, hp);
assert.equal(shield.shield, 2);
r = bossStrike(final, shield, bossZone(shield.hero, 1));
assert(r.blocked);
shield = r.s;
assert.equal(shield.hp, hp);
assert.equal(shield.shield, 1);
shield.hero = [5, 2];
r = transition(final, shield, [1, 0], false);
assert.equal(r.s.shield, 1);
assert.equal(r.s.hp, hp);
r = transition(final, shield, [1, 0]);
assert(r.blocked && r.damaged);
shield = r.s;
assert.equal(shield.hp, hp);
assert.equal(shield.shield, 0);
shield.hero = [0, 5];
r = ratAttack(final, shield);
assert(!r.blocked);
shield = r.s;
assert.equal(shield.hp, hp - 1);
shield.hero = [0, 3];
shield = transition(final, shield, [0, 1]).s;
assert.equal(shield.shield, 0);
assert.equal(shield.stars.length, 3);
assert.equal(initState(final).shield, 0);
assert.equal(initState(final).stars.length, 0);
console.log(
  'PASS three final stars, rat/boss/contact shield hits, immunity, fourth-hit damage, no recharge, restart',
);
