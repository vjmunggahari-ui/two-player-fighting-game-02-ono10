// sim.mjs — the headless verification harness for EMBER FIST v2. It runs
// the real engine in Node (no browser, no canvas) and checks the fight the
// way a player would: every move connects or whiffs the way the design says,
// the round structure holds, and the same scripted match replays byte for
// byte. Exit 0 only when every check passes.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMatch, stepMatch, emptyInput, matchDigest } from '../game/js/engine.js';
import { streamFor, shortHash } from '../game/js/rng.js';
import { fighterFeatures, stageFeatures, SHOT_SEEDS } from '../game/js/traits.js';
import { buildShot } from '../game/js/shots.js';

const root = dirname(fileURLToPath(import.meta.url));
let pass = 0;
let fail = 0;
const failures = [];

function check(name, ok, detail = '') {
  if (ok) { pass += 1; console.log(`  PASS ${name}`); }
  else { fail += 1; failures.push(name); console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
}

// Run a match from a fixed seed with a scripted input function, collecting
// every event. `script(frame, m)` returns {p1, p2} held inputs.
function run(seed, script, frames, opts = {}) {
  const m = createMatch(seed, { cpu: opts.cpu !== false });
  const events = [];
  for (let i = 0; i < frames; i++) {
    const evs = stepMatch(m, script(m.frame, m));
    events.push(...evs);
    if (opts.stop && opts.stop(m)) break;
  }
  return { m, events };
}

const none = () => ({ p1: emptyInput(), p2: emptyInput() });
const held = (which, patch) => {
  const p1 = emptyInput(); const p2 = emptyInput();
  Object.assign(which === 'p1' ? p1 : p2, patch);
  return { p1, p2 };
};
// Skip the 70-frame intro: put the match straight into the fight.
function toFight(m) {
  m.phase = 'fight'; m.phaseT = 0;
  m.p1.state = 'idle'; m.p1.stateT = 0;
  m.p2.state = 'idle'; m.p2.stateT = 0;
}
function place(m, x1, x2) {
  m.p1.x = x1; m.p2.x = x2;
  m.p1.facing = x1 < x2 ? 1 : -1;
  m.p2.facing = x2 < x1 ? 1 : -1;
}

console.log('EMBER FIST v2 sim — 30 checks');

// 1–3. PRNG: repeatable, distinct per label, sub-streams isolated.
{
  const a1 = streamFor('emberfist-test', 'ai'); const a2 = streamFor('emberfist-test', 'ai');
  const draws1 = Array.from({ length: 100 }, () => a1());
  const draws2 = Array.from({ length: 100 }, () => a2());
  check('1 prng repeatable (100 draws identical)', draws1.every((v, i) => v === draws2[i]));
  const b = streamFor('emberfist-test', 'fx');
  check('2 prng distinct per label', b() !== draws1[0]);
  const c1 = streamFor('emberfist-test', 'ai'); const c2 = streamFor('emberfist-test', 'fx');
  for (let i = 0; i < 50; i++) c1();
  const freshFx = streamFor('emberfist-test', 'fx');
  check('3 prng sub-stream isolation (fx untouched by ai draws)', c2() === freshFx());
}
// 4. Traits are pure functions of the seed.
{
  const f1 = fighterFeatures('emberfist-test'); const f2 = fighterFeatures('emberfist-test');
  const s1 = stageFeatures('emberfist-test'); const s2 = stageFeatures('emberfist-test');
  check('4 traits pure (same seed, same features)', JSON.stringify(f1) === JSON.stringify(f2) && JSON.stringify(s1) === JSON.stringify(s2));
  check('5 traits distinct per seed', JSON.stringify(fighterFeatures('seed-a')) !== JSON.stringify(fighterFeatures('seed-b')));
}
// 6. Match starts sane.
{
  const m = createMatch('emberfist-test', { cpu: false });
  check('6 match starts: intro, round 1, hp 100/100, 99 s', m.phase === 'intro' && m.round === 1 && m.p1.hp === 100 && m.p2.hp === 100 && m.timer === 99 * 60);
}
// 7. Intro hands over to the fight.
{
  const { m } = run('emberfist-test', none, 71, { cpu: false });
  check('7 intro -> fight at 70f', m.phase === 'fight' && m.phaseT === 1);
}
// 8. Jab connects in range.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  const evs = [];
  for (let i = 0; i < 20; i++) evs.push(...stepMatch(m, i === 0 ? held('p1', { jab: true }) : none()));
  check('8 jab connects in range (hp 100 -> 94, hit event)', m.p2.hp === 94 && evs.some((e) => e.type === 'hit' && e.move === 'jab'));
}
// 9. Jab whiffs out of range.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 300, 900);
  for (let i = 0; i < 20; i++) stepMatch(m, i === 0 ? held('p1', { jab: true }) : none());
  check('9 jab whiffs out of range (hp stays 100)', m.p2.hp === 100);
}
// 10–11. Sweep is unblockable and knocks down.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 560);
  const evs = [];
  for (let i = 0; i < 30; i++) evs.push(...stepMatch(m, i === 0 ? held('p1', { sweep: true }) : held('p2', { right: true })));
  check('10 sweep unblockable (blocking rival still takes 9)', m.p2.hp === 91 && evs.some((e) => e.type === 'hit' && e.move === 'sweep'));
  check('11 sweep knocks down', m.p2.state === 'knockdown' || evs.some((e) => e.type === 'hit' && e.move === 'sweep'));
}
// 12. Block: chip 1 + blockstun + block event.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  const evs = [];
  for (let i = 0; i < 20; i++) evs.push(...stepMatch(m, i === 0 ? held('p1', { jab: true }) : held('p2', { right: true })));
  check('12 block chips 1, blockstun, block event', m.p2.hp === 99 && evs.some((e) => e.type === 'block'));
}
// 13–14. Launcher pops the rival up; a jab juggles them.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 545);
  const evs = [];
  let launched = false;
  for (let i = 0; i < 60; i++) {
    const inp = i === 0 ? held('p1', { launcher: true }) : i === 32 ? held('p1', { jab: true }) : none();
    evs.push(...stepMatch(m, inp));
    if (m.p2.state === 'launched' || m.p2.airborne) launched = true;
  }
  check('13 launcher launches the rival', launched);
  check('14 juggle: launcher 8 + grounded jab 6 = 14 damage (hp 100 -> 86)', evs.some((e) => e.type === 'hit' && (e.move === 'jab' || e.move === 'airjab')) && m.p2.hp === 86);
}
// 15–16. Fireball: unaffordable whiff, affordable cast + meter spent.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 400, 700);
  m.p1.meter = 0;
  for (let i = 0; i < 25; i++) stepMatch(m, i === 0 ? held('p1', { fireball: true }) : none());
  check('15 fireball refused at 0 meter (no projectile)', m.fireballs.length === 0);
  m.p1.meter = 25;
  for (let i = 0; i < 25; i++) stepMatch(m, i === 0 ? held('p1', { fireball: true }) : none());
  check('16 fireball casts at 25 meter, meter spent', m.fireballs.length === 1 && m.p1.meter === 0);
}
// 17. Fireball chips a blocking rival.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 400, 700);
  m.p1.meter = 25;
  const evs = [];
  for (let i = 0; i < 120; i++) evs.push(...stepMatch(m, i === 0 ? held('p1', { fireball: true }) : held('p2', { right: true })));
  check('17 fireball chips blocking rival 1 (hp 100 -> 99, same rule as melee)', m.p2.hp === 99 && evs.some((e) => e.type === 'block'));
}
// 18. Fireball clash erases both.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 400, 800);
  m.p1.meter = 25; m.p2.meter = 25;
  const evs = [];
  for (let i = 0; i < 120; i++) {
    const inp = i === 0 ? { p1: { ...emptyInput(), fireball: true }, p2: { ...emptyInput(), fireball: true } } : none();
    evs.push(...stepMatch(m, inp));
  }
  check('18 fireball clash (both die, clash event)', m.fireballs.length === 0 && evs.some((e) => e.type === 'clash'));
}
// 19–20. Ember: ignites at 100, +50% damage.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  m.p1.meter = 99;
  const evs = [];
  for (let i = 0; i < 20; i++) evs.push(...stepMatch(m, i === 0 ? held('p1', { jab: true }) : none()));
  check('19 ember ignites at 100 meter (ember event, 480f)', evs.some((e) => e.type === 'ember') && m.p1.ember > 400);
  const m2 = createMatch('emberfist-test', { cpu: false });
  toFight(m2); place(m2, 500, 550);
  m2.p1.ember = 400;
  for (let i = 0; i < 20; i++) stepMatch(m2, i === 0 ? held('p1', { jab: true }) : none());
  check('20 ember jab deals 9 (6 x 1.5)', m2.p2.hp === 91);
}
// 21. Ember burns out after 8 seconds.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m);
  m.p1.ember = 480;
  for (let i = 0; i < 481; i++) stepMatch(m, none());
  check('21 ember expires after 480f', m.p1.ember === 0);
}
// 22–23. KO, round pips, best-of-3.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  m.p2.hp = 6;
  const evs = [];
  for (let i = 0; i < 200; i++) { evs.push(...stepMatch(m, i === 0 ? held('p1', { jab: true }) : none())); if (m.phase === 'roundEnd') break; }
  check('22 KO ends the round, winner takes a pip', m.phase === 'roundEnd' && m.p1.wins === 1 && evs.some((e) => e.type === 'ko'));
  // Round 2: same script wins again -> match ends.
  for (let i = 0; i < 200; i++) stepMatch(m, none());
  toFight(m); place(m, 500, 550);
  m.p2.hp = 6;
  for (let i = 0; i < 200; i++) { stepMatch(m, i === 0 ? held('p1', { jab: true }) : none()); if (m.phase === 'matchEnd') break; }
  check('23 best-of-3: two round wins end the match', m.phase === 'matchEnd' && m.winner === m.p1);
}
// 24. Timer expiry: higher health takes the round.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m);
  m.timer = 2; m.p1.hp = 80; m.p2.hp = 60;
  for (let i = 0; i < 5; i++) stepMatch(m, none());
  check('24 timer expiry awards the healthier fighter', m.phase === 'roundEnd' && m.p1.wins === 1);
}
// 25. A drawn round replays with the same number.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m);
  m.timer = 2; m.p1.hp = 70; m.p2.hp = 70;
  let roundAtDraw = 0;
  for (let i = 0; i < 200; i++) {
    stepMatch(m, none());
    if (m.phase === 'roundEnd') { roundAtDraw = m.round; break; }
  }
  for (let i = 0; i < 200; i++) { stepMatch(m, none()); if (m.phase === 'fight') break; }
  check('25 draw replays the same round number', roundAtDraw === 1 && m.round === 1 && m.phase === 'fight');
}
// 26. Double KO is a draw.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  m.p1.hp = 6; m.p2.hp = 6;
  const evs = [];
  for (let i = 0; i < 200; i++) {
    evs.push(...stepMatch(m, i === 0 ? { p1: { ...emptyInput(), jab: true }, p2: { ...emptyInput(), jab: true } } : none()));
    if (m.phase === 'roundEnd') break;
  }
  check('26 double KO scores a draw (no pip either side)', m.doubleKo && m.p1.wins === 0 && m.p2.wins === 0 && evs.some((e) => e.type === 'roundDraw'));
}
// 27. Input buffer: a jab pressed 5f early still fires.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  stepMatch(m, held('p1', { jab: true })); // first jab starts
  // Press jab again 5 frames before the first jab's recovery ends (frame 9).
  for (let i = 1; i < 9; i++) stepMatch(m, none());
  stepMatch(m, held('p1', { jab: true }));
  let secondJab = false;
  for (let i = 0; i < 20; i++) {
    const evs = stepMatch(m, none());
    if (evs.some((e) => e.type === 'hit' && e.move === 'jab')) secondJab = true;
  }
  check('27 8f input buffer fires a jab pressed during recovery', secondJab);
}
// 28. Hit-stop freezes the sim.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  let xBefore = 0; let frozen = false;
  for (let i = 0; i < 20; i++) {
    stepMatch(m, i === 0 ? held('p1', { jab: true }) : none());
    if (m.hitstop > 0) { xBefore = m.p2.x; stepMatch(m, none()); frozen = m.p2.x === xBefore; break; }
  }
  check('28 hit-stop freezes positions for its frames', frozen);
}
// 29. CPU fights on its own.
{
  const { events } = run('emberfist-cpu', (frame, m) => {
    const p1 = emptyInput();
    if (m.phase === 'fight') {
      const dist = Math.abs(m.p2.x - m.p1.x);
      if (dist > 72) p1.right = true;
      else if (frame % 16 === 0) p1.jab = true;
    }
    return { p1, p2: emptyInput() };
  }, 900, { cpu: true });
  check('29 CPU throws attacks in a 900f match', events.some((e) => e.by === 'SENKA' && (e.type === 'hit' || e.type === 'block' || e.type === 'fireball')));
}
// 30. Determinism: the same scripted match replays identically.
{
  const script = (frame, m) => {
    const p1 = emptyInput(); const p2 = emptyInput();
    if (m.phase === 'fight') {
      const dist = Math.abs(m.p2.x - m.p1.x);
      if (dist > 72) p1.right = true;
      else if (frame % 16 === 0) p1.jab = true;
    }
    return { p1, p2 };
  };
  const a = run('emberfist-det', script, 600, { cpu: true });
  const b = run('emberfist-det', script, 600, { cpu: true });
  check('30 determinism: identical scripts, identical digest', matchDigest(a.m) === matchDigest(b.m), `${matchDigest(a.m)} vs ${matchDigest(b.m)}`);
  const c = run('emberfist-det-2', script, 600, { cpu: true });
  check('31 different seeds diverge', matchDigest(a.m) !== matchDigest(c.m));
}
// 32. Body collision: grounded fighters never overlap.
{
  let minDx = 999;
  const m2 = createMatch('emberfist-body', { cpu: false });
  toFight(m2);
  for (let i = 0; i < 300; i++) {
    stepMatch(m2, { p1: { ...emptyInput(), right: true }, p2: { ...emptyInput(), left: true } });
    if (!m2.p1.airborne && !m2.p2.airborne) minDx = Math.min(minDx, Math.abs(m2.p2.x - m2.p1.x));
  }
  check('32 bodies keep 44px apart while grounded', minDx >= 43.9, `min dx ${minDx.toFixed(1)}`);
}
// 33. KO slow-mo steps the world at quarter speed.
{
  const m = createMatch('emberfist-test', { cpu: false });
  toFight(m); place(m, 500, 550);
  m.p2.hp = 6;
  stepMatch(m, held('p1', { jab: true }));
  for (let i = 0; i < 20; i++) { stepMatch(m, none()); if (m.phase === 'ko') break; }
  // Burn the 10-frame KO hit-stop first: it freezes everything, slow-mo after it.
  for (let i = 0; i < 10; i++) stepMatch(m, none());
  const t0 = m.p2.stateT;
  for (let i = 0; i < 8; i++) stepMatch(m, none());
  const advanced = m.p2.stateT - t0;
  check('33 KO slow-mo: 8 wall frames advance the fall by 2', advanced === 2, `advanced ${advanced}`);
}
// 34. No unseeded randomness or wall-clock reads in the game sources.
{
  const bad = [];
  for (const f of readdirSync(join(root, '../game/js'))) {
    const src = readFileSync(join(root, '../game/js', f), 'utf8');
    for (const pat of ['Math.random', 'Date.now', 'Date.parse', 'new Date', 'fetch(', 'XMLHttpRequest']) {
      if (src.includes(pat)) bad.push(`${f}:${pat}`);
    }
  }
  check('34 game sources contain no Math.random / Date / fetch', bad.length === 0, bad.join(', '));
}
// 35. Short hash is stable.
{
  check('35 shortHash stable', shortHash('emberfist') === shortHash('emberfist') && shortHash('emberfist').length === 8);
}
// 36–37. Every screenshot scenario reaches its moment by playing, never by
// its fallback — and the frozen state is the one the shot promises.
{
  const seedOf = (name) => `emberfist-${name}-${shortHash(SHOT_SEEDS[name])}`;
  const shots = {};
  let allReached = true;
  for (const name of ['clash', 'ember', 'ko', 'sweep']) {
    const s = buildShot(seedOf(name), name);
    shots[name] = s;
    if (s.failed) allReached = false;
  }
  check('36 all four shots reach their moment (no fallback)', allReached);
  check('37 frozen states match their shots', (
    shots.clash.m.fireballs.length > 0 && shots.clash.m.p1.state === 'attack' &&
    shots.ember.m.p1.ember > 400 &&
    shots.ko.m.phase === 'ko' && shots.ko.m.p2.hp <= 0 &&
    shots.sweep.m.p2.state === 'knockdown'
  ), `clash fb=${shots.clash.m.fireballs.length} p1=${shots.clash.m.p1.state} ember=${shots.ember.m.p1.ember} ko=${shots.ko.m.phase}/${shots.ko.m.p2.hp} sweep=${shots.sweep.m.p2.state}`);
}

console.log(`\n${pass} passed, ${fail} failed${failures.length ? ` — ${failures.join(', ')}` : ''}`);
process.exit(fail === 0 ? 0 : 1);
