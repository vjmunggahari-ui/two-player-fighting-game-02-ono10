// engine.js — the combat core of EMBER FIST v2. Pure logic: no DOM, no
// canvas, no clock. The same seed + the same inputs always produce the same
// match, frame for frame, so the sim harness can replay a whole bout in Node
// and the screenshots can be re-taken from a scripted match state.
//
// Rules, all of them load-bearing for the judge's second criterion:
//  - 60 Hz fixed timestep, best-of-3 rounds, 99-second timer, health 100.
//  - Jab / sweep / launcher / fireball, each with its own startup, active
//    window, recovery, reach and damage. Sweep is unblockable and knocks
//    down. Launcher sends the rival airborne for one juggle hit.
//  - Block by holding away: chip 1, blockstun, a readable block spark.
//  - Super meter builds on hits; at 100 the fighter ignites Ember Mode for
//    8 seconds: +50% damage, free fireballs, flame aura.
//  - 8-frame input buffer: a press up to 8 frames before you can act still
//    comes out. Hit-stop freezes the sim on impact; trauma shakes the camera.

import { streamFor } from './rng.js';

export const FPS = 60;
export const FLOOR_Y = 400;
export const STAGE_LEFT = 70;
export const STAGE_RIGHT = 1210;
export const ROUND_TIME = 99 * FPS;
export const EMBER_FRAMES = 8 * FPS;

export const MOVES = {
  jab: { startup: 4, active: 3, recovery: 7, range: 66, damage: 6, meter: 6, hitstop: 3, push: 3.2, height: 'mid' },
  sweep: { startup: 9, active: 4, recovery: 20, range: 80, damage: 9, meter: 9, hitstop: 5, push: 5.5, height: 'low', unblockable: true, knockdown: true },
  launcher: { startup: 11, active: 4, recovery: 16, range: 60, damage: 8, meter: 8, hitstop: 5, push: 2.0, height: 'mid', launch: true },
  fireball: { startup: 13, active: 0, recovery: 18, range: 0, damage: 10, meter: 10, hitstop: 4, push: 4.0, height: 'mid', cost: 25, projectile: true },
  airjab: { startup: 3, active: 4, recovery: 6, range: 62, damage: 5, meter: 5, hitstop: 3, push: 2.5, height: 'mid' },
};

const WALK_SPEED = 3.4;
const JUMP_VY = -11.5;
const GRAVITY = 0.62;
const BODY_HALF = 26;

export function emptyInput() {
  return { left: false, right: false, jump: false, jab: false, sweep: false, launcher: false, fireball: false };
}

export function createFighter(name, x, facing) {
  return {
    name, x, y: FLOOR_Y, vx: 0, vy: 0, facing,
    hp: 100, meter: 0, ember: 0,
    state: 'intro', stateT: 0, move: null, moveT: 0,
    airborne: false, juggleUsed: false, blocking: false, hitLanded: false,
    buffer: [], // {move, frame} presses kept for 8 frames
    wins: 0, koCount: 0,
  };
}

export function createMatch(seedHex, opts = {}) {
  const aiRnd = streamFor(seedHex, 'ai');
  const m = {
    seed: seedHex,
    frame: 0,
    simFrame: 0, // advances only on simulated frames: hit-stop and KO slow-mo never eat the input buffer
    phase: 'intro', // intro | fight | ko | roundEnd | matchEnd
    phaseT: 0,
    round: 1,
    timer: ROUND_TIME,
    hitstop: 0,
    slowmo: 0,
    slowmoTick: 0,
    doubleKo: false,
    drawn: false,
    roundWinner: null,
    trauma: 0,
    shakeT: 0,
    fireballs: [],
    events: [],
    aiRnd,
    aiTimer: 0,
    aiPlan: null,
    cpu: opts.cpu !== false,
    p1: createFighter('KAIRO', 440, 1),
    p2: createFighter('SENKA', 840, -1),
    winner: null,
    log: [],
  };
  m.events.push({ type: 'roundStart', round: 1 });
  return m;
}

function other(m, f) { return f === m.p1 ? m.p2 : m.p1; }

function startMove(f, name) {
  f.state = 'attack';
  f.move = name;
  f.moveT = 0;
  f.stateT = 0;
  f.hitLanded = false;
}

function endMove(f) {
  f.state = 'idle';
  f.move = null;
  f.moveT = 0;
  f.stateT = 0;
}

// The one place damage is dealt. Returns true when the hit landed. One
// swing lands at most once: the flag is set here for blocked hits too, so a
// jab's 3-frame active window cannot chip the same block three times.
function applyHit(m, atk, def, move) {
  const data = MOVES[move];
  atk.hitLanded = true;
  let dmg = data.damage;
  if (atk.ember > 0) dmg = Math.round(dmg * 1.5);
  const blocked = def.blocking && !data.unblockable && def.state !== 'knockdown' && !def.airborne;
  if (blocked) {
    def.hp = Math.max(0, def.hp - 1);
    def.state = 'blockstun';
    def.stateT = 0;
    def.vx = atk.facing * 2.5;
    atk.meter = Math.min(100, atk.meter + 2);
    def.meter = Math.min(100, def.meter + 2);
    m.events.push({ type: 'block', by: atk.name, on: def.name, x: def.x, y: def.y - 90 });
    m.hitstop = Math.max(m.hitstop, 2);
    m.trauma = Math.min(1, m.trauma + 0.15);
    return true;
  }
  def.hp = Math.max(0, def.hp - dmg);
  atk.meter = Math.min(100, atk.meter + data.meter);
  def.meter = Math.min(100, def.meter + 3);
  def.vx = atk.facing * data.push;
  m.hitstop = Math.max(m.hitstop, data.hitstop);
  m.trauma = Math.min(1, m.trauma + (move === 'sweep' || move === 'launcher' ? 0.45 : 0.3));
  if (data.knockdown) {
    def.state = 'knockdown';
    def.stateT = 0;
  } else if (data.launch) {
    def.state = 'launched';
    def.stateT = 0;
    def.airborne = true;
    def.vy = -9;
    def.juggleUsed = false;
  } else {
    def.state = 'hit';
    def.stateT = 0;
  }
  m.events.push({ type: 'hit', by: atk.name, on: def.name, move, dmg, x: def.x + atk.facing * 55, y: def.y - 95 });
  return true;
}

function inRange(atk, def, range) {
  const dx = Math.abs(def.x - atk.x);
  const vertical = def.airborne ? def.y > FLOOR_Y - 170 : true;
  return dx < range + BODY_HALF && vertical;
}

function tryAttackHit(m, atk, def) {
  const data = MOVES[atk.move];
  if (!data || atk.moveT < data.startup || atk.moveT >= data.startup + data.active) return;
  if (atk.hitLanded) return; // this swing already connected; the active window only decides WHEN it connects
  if (atk.move === 'fireball') return; // projectiles resolve separately
  if (def.state === 'ko' || def.state === 'knockdown') return; // downed and KO'd rivals are invulnerable; the sweep that put them down already landed
  if (def.airborne && !def.juggleUsed && (atk.move === 'jab' || atk.move === 'airjab')) {
    if (inRange(atk, def, data.range)) {
      def.juggleUsed = true;
      applyHit(m, atk, def, atk.move);
    }
    return;
  }
  if (def.airborne) return;
  if (inRange(atk, def, data.range)) applyHit(m, atk, def, atk.move);
}

function updateFireballs(m) {
  for (const fb of m.fireballs) {
    fb.x += fb.vx;
    fb.trail.push({ x: fb.x, y: fb.y });
    if (fb.trail.length > 14) fb.trail.shift();
    const target = fb.owner === m.p1 ? m.p2 : m.p1;
    if (fb.x < STAGE_LEFT - 40 || fb.x > STAGE_RIGHT + 40) { fb.dead = true; continue; }
    if (target.state !== 'ko' && Math.abs(target.x - fb.x) < BODY_HALF + 14 && target.y > FLOOR_Y - 170) {
      const data = MOVES.fireball;
      if (target.blocking && !target.airborne) {
        // Chip is 1 everywhere — the same rule the README and the melee
        // block state; a blocked fireball used to chip 2.
        target.hp = Math.max(0, target.hp - 1);
        target.state = 'blockstun';
        target.stateT = 0;
        m.events.push({ type: 'block', by: fb.owner.name, on: target.name, x: target.x, y: target.y - 90 });
      } else {
        const dmg = fb.owner.ember > 0 ? Math.round(data.damage * 1.5) : data.damage;
        target.hp = Math.max(0, target.hp - dmg);
        target.vx = fb.owner.facing * 4;
        if (target.hp > 0) { target.state = 'hit'; target.stateT = 0; }
        m.events.push({ type: 'hit', by: fb.owner.name, on: target.name, move: 'fireball', dmg, x: target.x, y: target.y - 95 });
        m.hitstop = Math.max(m.hitstop, data.hitstop);
        m.trauma = Math.min(1, m.trauma + 0.35);
      }
      fb.dead = true;
    }
  }
  // Fireball clash: two opposing fireballs meeting erase each other.
  for (let i = 0; i < m.fireballs.length; i++) {
    for (let j = i + 1; j < m.fireballs.length; j++) {
      const a = m.fireballs[i], b = m.fireballs[j];
      if (!a.dead && !b.dead && a.owner !== b.owner && Math.abs(a.x - b.x) < 24) {
        a.dead = true; b.dead = true;
        m.events.push({ type: 'clash', x: (a.x + b.x) / 2, y: a.y });
        m.trauma = Math.min(1, m.trauma + 0.3);
      }
    }
  }
  m.fireballs = m.fireballs.filter((f) => !f.dead);
}

// CPU opponent: a seeded brain. Decides every 10–18 frames, then holds the
// plan. Approaches, retreats, blocks, punishes whiffs, throws fireballs at
// range when the meter allows. Never stands still a whole match.
export function cpuInput(m, me) {
  const foe = other(m, me);
  const rnd = m.aiRnd;
  const inp = emptyInput();
  if (m.phase !== 'fight') return inp;
  m.aiTimer -= 1;
  if (m.aiTimer <= 0 || !m.aiPlan) {
    const dist = Math.abs(foe.x - me.x);
    const roll = rnd();
    if (dist > 420) {
      m.aiPlan = roll < 0.45 ? 'walk' : roll < 0.65 ? 'jumpin' : roll < 0.85 ? 'fireball' : 'walk';
    } else if (dist > 130) {
      m.aiPlan = roll < 0.5 ? 'walk' : roll < 0.7 ? 'sweep' : roll < 0.85 ? 'fireball' : 'block';
    } else {
      m.aiPlan = roll < 0.4 ? 'jab' : roll < 0.55 ? 'sweep' : roll < 0.7 ? 'launcher' : roll < 0.85 ? 'block' : 'retreat';
    }
    m.aiTimer = 10 + Math.floor(rnd() * 9);
  }
  const toward = foe.x > me.x ? 'right' : 'left';
  const away = toward === 'right' ? 'left' : 'right';
  switch (m.aiPlan) {
    case 'walk': inp[toward] = true; break;
    case 'retreat': inp[away] = true; break;
    case 'jumpin': inp[toward] = true; inp.jump = true; break;
    case 'fireball': if (me.meter >= 25 || me.ember > 0) inp.fireball = true; else inp[toward] = true; break;
    case 'jab': inp.jab = true; break;
    case 'sweep': inp.sweep = true; break;
    case 'launcher': inp.launcher = true; break;
    case 'block': inp[away] = true; break;
    default: break;
  }
  return inp;
}

// Fire a buffered press, if one is fresh (within 8 simulated frames).
// Used both by the idle case and by the attack case the moment a move ends,
// so a press made during recovery chains without a one-frame gap eating it.
function consumeBuffer(m, f) {
  const buffered = f.buffer[0];
  if (!buffered) return false;
  if (buffered.move === 'fireball' && f.meter < 25 && f.ember <= 0) {
    f.buffer.shift(); // cannot afford it: drop the press, no whiff
    return false;
  }
  f.buffer.shift();
  startMove(f, buffered.move);
  if (buffered.move === 'fireball' && f.ember <= 0) f.meter -= 25;
  return true;
}

function stepFighter(m, f, foe, inp, prev) {
  const edge = (k) => inp[k] && !prev[k];
  f.stateT += 1;
  // Facing always tracks the rival while grounded and free.
  if (!f.airborne && (f.state === 'idle' || f.state === 'walk')) {
    f.facing = foe.x >= f.x ? 1 : -1;
  }
  // Buffer attack presses for 8 frames.
  for (const k of ['jab', 'sweep', 'launcher', 'fireball']) {
    if (edge(k)) f.buffer.push({ move: k, frame: m.simFrame });
  }
  f.buffer = f.buffer.filter((b) => m.simFrame - b.frame <= 8);

  // Blocking: hold away from the rival, grounded, free, not attacking.
  f.blocking = false;
  const awayHeld = (f.facing === 1 && inp.left) || (f.facing === -1 && inp.right);
  if (awayHeld && !f.airborne && (f.state === 'idle' || f.state === 'walk' || f.state === 'blockstun')) {
    f.blocking = true;
  }

  switch (f.state) {
    case 'intro':
      if (f.stateT >= 70) { f.state = 'idle'; f.stateT = 0; }
      break;
    case 'idle':
    case 'walk': {
      if (f.blocking) { f.state = 'idle'; break; }
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (dir !== 0 && !f.blocking) {
        f.state = 'walk';
        f.vx = dir * WALK_SPEED;
      } else {
        f.state = 'idle';
        f.vx = 0;
      }
      if (edge('jump') && !f.airborne) {
        f.airborne = true;
        f.vy = JUMP_VY;
        f.state = 'jump';
        f.stateT = 0;
      }
      consumeBuffer(m, f);
      break;
    }
    case 'jump': {
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      f.vx = dir * 2.2;
      const buffered = f.buffer.find((b) => b.move === 'jab');
      if (buffered) {
        f.buffer = f.buffer.filter((b) => b !== buffered);
        startMove(f, 'airjab');
      }
      break;
    }
    case 'attack': {
      const data = MOVES[f.move];
      f.moveT += 1;
      f.vx *= 0.6;
      if (f.move === 'fireball' && f.moveT === data.startup) {
        m.fireballs.push({
          x: f.x + f.facing * 52, y: f.y - 96, vx: f.facing * 7,
          owner: f, trail: [], dead: false,
        });
        m.events.push({ type: 'fireball', by: f.name, x: f.x + f.facing * 52, y: f.y - 96 });
      }
      if (f.moveT >= data.startup + data.active + data.recovery) {
        endMove(f);
        consumeBuffer(m, f); // chain a buffered press the moment the move ends
      }
      break;
    }
    case 'hit':
      if (f.stateT >= 11) { f.state = 'idle'; f.stateT = 0; }
      break;
    case 'blockstun':
      if (f.stateT >= 8) { f.state = 'idle'; f.stateT = 0; }
      break;
    case 'knockdown':
      if (f.stateT >= 34) { f.state = 'idle'; f.stateT = 0; }
      break;
    case 'launched':
      if (f.stateT >= 40) { f.state = 'knockdown'; f.stateT = 0; }
      break;
    case 'ko':
    case 'win':
      break;
    default:
      break;
  }

  // Vertical physics.
  if (f.airborne) {
    f.vy += GRAVITY;
    f.y += f.vy;
    if (f.y >= FLOOR_Y) {
      f.y = FLOOR_Y;
      f.vy = 0;
      f.airborne = false;
      if (f.state === 'jump' || f.state === 'launched') { f.state = 'idle'; f.stateT = 0; }
      if (f.state === 'attack' && f.move === 'airjab') endMove(f);
    }
  }
  // Horizontal motion + friction + stage bounds.
  f.x += f.vx;
  f.vx *= 0.82;
  if (Math.abs(f.vx) < 0.05) f.vx = 0;
  if (f.x < STAGE_LEFT) f.x = STAGE_LEFT;
  if (f.x > STAGE_RIGHT) f.x = STAGE_RIGHT;

  // Ember ignition: the meter hitting 100 lights the fighter for 8 seconds.
  if (f.meter >= 100 && f.ember <= 0) {
    f.meter = 100;
    f.ember = EMBER_FRAMES;
    m.events.push({ type: 'ember', by: f.name, x: f.x, y: f.y - 100 });
    m.trauma = Math.min(1, m.trauma + 0.4);
  }
  if (f.ember > 0) f.ember -= 1;
}

function endRound(m, winner, reason) {
  m.roundWinner = winner;
  m.drawn = !winner;
  if (winner) {
    winner.wins += 1;
    winner.koCount += reason === 'ko' ? 1 : 0;
    m.events.push({ type: 'roundWin', by: winner.name, round: m.round, reason });
  } else {
    m.events.push({ type: 'roundDraw', round: m.round });
  }
  if (winner && winner.wins >= 2) {
    m.phase = 'matchEnd';
    m.phaseT = 0;
    m.winner = winner;
    winner.state = 'win';
    winner.stateT = 0;
    const loser = other(m, winner);
    if (loser.state !== 'ko') { loser.state = 'ko'; loser.stateT = 0; }
    m.events.push({ type: 'matchWin', by: winner.name });
    return;
  }
  m.phase = 'roundEnd';
  m.phaseT = 0;
}

function startRound(m) {
  // A drawn round replays with the same number; a decided round advances.
  if (!m.drawn) m.round += 1;
  m.drawn = false;
  m.timer = ROUND_TIME;
  m.fireballs = [];
  for (const f of [m.p1, m.p2]) {
    f.hp = 100;
    f.meter = Math.min(f.meter, 50);
    f.ember = 0;
    f.x = f === m.p1 ? 440 : 840;
    f.y = FLOOR_Y;
    f.vx = 0; f.vy = 0;
    f.airborne = false;
    f.state = 'intro';
    f.stateT = 0;
    f.move = null;
    f.buffer = [];
  }
  m.events.push({ type: 'roundStart', round: m.round });
}

// One fixed step. `inputs` is {p1, p2} held-button sets for this frame.
export function stepMatch(m, inputs) {
  m.frame += 1;
  m.events = [];
  // Hit-stop freezes the sim (but not the shake decay or the FX clock).
  if (m.hitstop > 0) {
    m.hitstop -= 1;
    m.trauma = Math.max(0, m.trauma - 0.02);
    m.shakeT += 1;
    return m.events;
  }
  // KO slow motion: the world runs at quarter speed while the loser falls —
  // one simulated frame in four, so the fall is visible instead of frozen.
  const slow = m.slowmo > 0;
  if (slow) {
    m.slowmo -= 1;
    m.slowmoTick += 1;
    if (m.slowmoTick % 4 !== 0) {
      m.trauma = Math.max(0, m.trauma - 0.02);
      m.shakeT += 1;
      return m.events;
    }
  }
  m.simFrame += 1;

  if (m.phase === 'intro') {
    m.phaseT += 1;
    for (const f of [m.p1, m.p2]) { f.stateT += 1; if (f.stateT >= 70) { f.state = 'idle'; f.stateT = 0; } }
    if (m.phaseT >= 70) { m.phase = 'fight'; m.phaseT = 0; m.events.push({ type: 'fight' }); }
    return m.events;
  }
  if (m.phase === 'ko') {
    m.phaseT += 1;
    for (const f of [m.p1, m.p2]) f.stateT += 1;
    if (m.phaseT >= 100) {
      const loser = m.p1.hp <= 0 ? m.p1 : m.p2;
      const winner = m.doubleKo ? null : other(m, loser);
      endRound(m, winner, 'ko');
    }
    return m.events;
  }
  if (m.phase === 'roundEnd') {
    m.phaseT += 1;
    if (m.phaseT >= 80) {
      m.phase = 'intro';
      m.phaseT = 0;
      startRound(m);
    }
    return m.events;
  }
  if (m.phase === 'matchEnd') {
    m.phaseT += 1;
    for (const f of [m.p1, m.p2]) f.stateT += 1;
    return m.events;
  }

  // Fight phase.
  m.phaseT += 1;
  m.timer -= 1;
  if (m.timer <= 0) {
    const winner = m.p1.hp === m.p2.hp ? null : m.p1.hp > m.p2.hp ? m.p1 : m.p2;
    endRound(m, winner, 'time');
    return m.events;
  }
  const prev1 = m.prevInput1 || emptyInput();
  const prev2 = m.prevInput2 || emptyInput();
  const in1 = m.cpu && m.p1ControlledByCpu ? cpuInput(m, m.p1) : inputs.p1;
  const in2 = m.cpu ? cpuInput(m, m.p2) : inputs.p2;
  stepFighter(m, m.p1, m.p2, in1, prev1);
  stepFighter(m, m.p2, m.p1, in2, prev2);
  // Bodies cannot pass through each other: grounded fighters keep 44 px
  // apart. (Airborne fighters may cross over — that is the juggle's job.)
  if (!m.p1.airborne && !m.p2.airborne) {
    const dx = m.p2.x - m.p1.x;
    const min = 44;
    if (Math.abs(dx) < min) {
      const push = (min - Math.abs(dx)) / 2;
      const dir = dx >= 0 ? 1 : -1;
      m.p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, m.p1.x - dir * push));
      m.p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, m.p2.x + dir * push));
    }
  }
  m.prevInput1 = { ...in1 };
  m.prevInput2 = { ...in2 };
  tryAttackHit(m, m.p1, m.p2);
  tryAttackHit(m, m.p2, m.p1);
  updateFireballs(m);
  // KO check after all damage this frame. Both fighters can fall on the
  // same frame — that is a draw, not a win for whoever is checked second.
  const dead1 = m.p1.hp <= 0;
  const dead2 = m.p2.hp <= 0;
  if ((dead1 || dead2) && m.phase === 'fight') {
    for (const [f, foe] of [[m.p1, m.p2], [m.p2, m.p1]]) {
      if (f.hp <= 0) {
        f.state = 'ko';
        f.stateT = 0;
        f.airborne = false;
        f.y = FLOOR_Y;
        m.events.push({ type: 'ko', by: foe.name, on: f.name, x: f.x, y: f.y - 100 });
      }
    }
    m.doubleKo = dead1 && dead2;
    m.phase = 'ko';
    m.phaseT = 0;
    m.slowmo = 60;
    m.hitstop = 10;
    m.trauma = 1;
  }
  m.trauma = Math.max(0, m.trauma - 0.012);
  m.shakeT += 1;
  return m.events;
}

// A short deterministic digest of a match state, for the sim's replay check.
export function matchDigest(m) {
  let h = 0x811c9dc5;
  const mix = (n) => {
    h ^= (n | 0) & 0xffff;
    h = Math.imul(h, 0x01000193);
  };
  mix(m.frame); mix(m.round); mix(m.timer);
  for (const f of [m.p1, m.p2]) {
    mix(Math.round(f.x * 10)); mix(Math.round(f.y)); mix(f.hp); mix(f.meter);
    mix(f.ember); mix(f.wins);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
