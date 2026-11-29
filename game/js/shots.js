// shots.js — the four scripted screenshot scenarios, shared by the game
// (main.js renders them) and the sim (which proves each one reaches its
// moment). Every shot plays a real match from the shot's fixed seed with a
// fixed input script until a predicate on the match state holds, then
// freezes. Both fighters are driven by the script, never by the CPU, so
// the moment is the one the shot promises and the hero is the one who wins
// it. A builder returns { fx, failed }: the sim fails the build if any shot
// needed its fallback, so a silent fallback can never ship.

import { createMatch, stepMatch, emptyInput, FLOOR_Y } from './engine.js';
import { createFx, handleEvents, updateFx } from './fx.js';

export function runScripted(m, script, predicate, maxFrames) {
  const fxLocal = createFx();
  for (let i = 0; i < maxFrames; i++) {
    const inputs = script(m.frame, m);
    const evs = stepMatch(m, inputs);
    handleEvents(fxLocal, evs);
    updateFx(fxLocal);
    if (predicate(m)) return { fx: fxLocal, frames: i, failed: false };
  }
  return { fx: fxLocal, frames: maxFrames, failed: true };
}

// Settle a match into a clean first-round fight before a script runs:
// both fighters near the middle of the bridge, full health, fresh timer.
export function shotSetup(m) {
  m.phase = 'fight'; m.phaseT = 0;
  m.p1.state = 'idle'; m.p1.stateT = 0;
  m.p2.state = 'idle'; m.p2.stateT = 0;
  m.p1.x = 400; m.p2.x = 660;
  m.p1.facing = 1; m.p2.facing = -1;
  m.p1.hp = 100; m.p2.hp = 100;
  m.timer = 99 * 60;
  m.round = 1;
  m.p1.wins = 0; m.p2.wins = 0;
}

export function p1ApproachJab(frame, m) {
  const p1 = emptyInput();
  const p2 = emptyInput();
  const dist = Math.abs(m.p2.x - m.p1.x);
  if (m.phase !== 'fight') return { p1, p2 };
  if (dist > 72) { p1.right = true; return { p1, p2 }; }
  if (frame % 16 === 0) p1.jab = true;
  return { p1, p2 };
}

export function p1ApproachSweep(frame, m) {
  const p1 = emptyInput();
  const p2 = emptyInput();
  if (m.phase !== 'fight') return { p1, p2 };
  const dist = Math.abs(m.p2.x - m.p1.x);
  if (dist > 84) { p1.right = true; return { p1, p2 }; }
  if (frame % 34 === 0) p1.sweep = true;
  return { p1, p2 };
}

// Clash: P1 jabs the moment it is free and in range (dx <= 115 — the fist
// is out even when the jab whiffs at long range, so the chain has no idle
// gap); P2 throws a fireball the moment P1 closes to 120. The fireball
// spawns ~60 px from P1 and is visible for 3 frames while P1's fist is out
// — the timing is set by the approach speeds, not by luck.
function clashP1(frame, m) {
  const p1 = emptyInput();
  const dist = Math.abs(m.p2.x - m.p1.x);
  if (m.phase !== 'fight') return p1;
  if (dist > 115) { p1.right = true; return p1; }
  if (m.p1.state === 'idle' || m.p1.state === 'walk') p1.jab = true;
  return p1;
}

function clashScript(frame, m) {
  const p1 = clashP1(frame, m);
  const p2 = emptyInput();
  const dist = Math.abs(m.p2.x - m.p1.x);
  if (m.phase === 'fight' && dist <= 120 && m.p2.meter >= 25 && m.fireballs.length === 0) {
    p2.fireball = true;
  }
  return { p1, p2 };
}

function settle(m, fx, frames) {
  for (let i = 0; i < frames; i++) {
    const evs = stepMatch(m, { p1: emptyInput(), p2: emptyInput() });
    handleEvents(fx, evs);
    updateFx(fx);
  }
}

// Ember + block: P1 jabs like p1ApproachJab; once KAIRO ignites Ember,
// SENKA holds away, so the next Ember jab lands on her guard. The frozen
// frame then shows the flame aura AND a readable block (ice-blue sparks,
// chip "1", braced blockstun pose) — the two things a still screenshot
// otherwise never proves. Holding away never walks her out of range: a
// blocking fighter stands still (engine stepFighter).
function emberScript(frame, m) {
  const p1 = emptyInput();
  const p2 = emptyInput();
  if (m.phase !== 'fight') return { p1, p2 };
  const dist = Math.abs(m.p2.x - m.p1.x);
  if (dist > 72) { p1.right = true; return { p1, p2 }; }
  if (frame % 16 === 0) p1.jab = true;
  if (m.p1.ember > 0) p2.right = true; // SENKA is on the right: away is right
  return { p1, p2 };
}

export const SHOT_BUILDERS = {
  // Both fighters mid-exchange: P1 jabbing, a fireball crossing the bridge.
  clash(m) {
    shotSetup(m);
    m.p2.meter = 25;
    const r = runScripted(m, clashScript, (s) =>
      s.fireballs.length > 0 && s.p1.state === 'attack' && s.p1.move === 'jab', 900);
    if (r.failed) {
      shotSetup(m);
      m.p1.state = 'attack'; m.p1.move = 'jab'; m.p1.moveT = 4; m.p1.stateT = 4;
      m.p2.state = 'attack'; m.p2.move = 'fireball'; m.p2.moveT = 14; m.p2.stateT = 14;
      m.fireballs.push({ x: 700, y: FLOOR_Y - 96, vx: 7, owner: m.p2, trail: Array.from({ length: 10 }, (_, i) => ({ x: 700 - i * 8, y: FLOOR_Y - 96 })), dead: false });
      handleEvents(r.fx, [{ type: 'hit', by: 'KAIRO', on: 'SENKA', move: 'jab', dmg: 6, x: m.p2.x - 20, y: m.p2.y - 95 }]);
    } else {
      settle(m, r.fx, 1); // one frame of flight: the fireball gains a trail dot and the fist reaches full extension
    }
    return r;
  },
  // KAIRO ignites Ember Mode — and SENKA blocks the first Ember jab: flame
  // aura, full meter, block sparks + chip "1" in one frame.
  ember(m) {
    shotSetup(m);
    m.p1.meter = 99;
    const r = runScripted(m, emberScript, (s) => s.p1.ember > 430 && s.p2.state === 'blockstun', 900);
    if (r.failed) {
      shotSetup(m);
      m.p1.meter = 100; m.p1.ember = 470;
      handleEvents(r.fx, [{ type: 'ember', by: 'KAIRO', x: m.p1.x, y: m.p1.y - 100 }]);
    } else {
      // Short settle: blockstun lasts 8f and the sparks 10–17f, so a long
      // settle would erase the very block this shot exists to show.
      settle(m, r.fx, 6);
    }
    return r;
  },
  // A real KO: scripted P1 takes the round, frozen on the K.O. banner.
  ko(m) {
    shotSetup(m);
    // Start far left: 17 jabs push the pair ~200 px right, so the KO lands
    // near the middle of the bridge instead of off the right edge.
    m.p1.x = 250; m.p2.x = 450;
    // Round 2, KAIRO already holding one pip: the frozen frame shows the
    // best-of-3 progressing (not a Round 1 with empty pips) and the KO that
    // takes the match.
    m.round = 2;
    m.p1.wins = 1;
    const r = runScripted(m, p1ApproachJab, (s) => s.phase === 'ko' && s.p2.hp <= 0, 1200);
    if (!r.failed) {
      settle(m, r.fx, 14);
    } else {
      shotSetup(m);
      m.p1.x = 250; m.p2.x = 450;
      m.round = 2;
      m.p1.wins = 1;
      m.p2.hp = 0; m.p2.state = 'ko'; m.p2.stateT = 0;
      m.phase = 'ko'; m.phaseT = 14;
      m.trauma = 1;
      handleEvents(r.fx, [{ type: 'ko', by: 'KAIRO', on: 'SENKA', x: m.p2.x, y: m.p2.y - 100 }]);
    }
    return r;
  },
  // Sweep knockdown: SENKA on the deck, dizzy stars, KAIRO standing over.
  sweep(m) {
    shotSetup(m);
    const r = runScripted(m, p1ApproachSweep, (s) => s.p2.state === 'knockdown', 900);
    if (!r.failed) {
      settle(m, r.fx, 8);
    } else {
      shotSetup(m);
      m.p2.state = 'knockdown'; m.p2.stateT = 8;
      m.p1.x = m.p2.x - 90; m.p1.facing = 1;
      handleEvents(r.fx, [{ type: 'hit', by: 'KAIRO', on: 'SENKA', move: 'sweep', dmg: 9, x: m.p2.x, y: m.p2.y - 60 }]);
    }
    return r;
  },
};

// Build one shot's frozen state from its fixed seed. Returns the match, the
// FX layer, and whether the scripted moment was actually reached.
export function buildShot(seed, name) {
  const m = createMatch(seed, { cpu: false });
  const build = SHOT_BUILDERS[name];
  if (!build) return { m, fx: createFx(), failed: true };
  const r = build(m);
  return { m, fx: r.fx, failed: r.failed };
}
