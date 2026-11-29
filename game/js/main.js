// main.js — boot, loop, input, title screen, and the screenshot scenarios.
// The loop is the fixed-timestep pattern: the simulation always advances in
// 1/60 s steps, the renderer draws the latest state, and the rAF timestamp
// is only the loop's clock — never game content. Nothing in this file reads
// the wall clock for the game itself, so a scripted match replays exactly.

import {
  createMatch, stepMatch, emptyInput, matchDigest, FLOOR_Y,
} from './engine.js';
import { buildStageLayout, drawStage } from './stage.js';
import { drawFighter } from './fighters.js';
import { renderMatch, renderShot } from './render.js';
import { createFx, handleEvents, updateFx } from './fx.js';
import { ensureAudio, startPad, toggleMute, handleAudioEvents } from './audio.js';
import { fighterFeatures, stageFeatures, SHOT_SEEDS } from './traits.js';
import { shortHash } from './rng.js';
import { buildShot } from './shots.js';

const W = 1280;
const H = 480;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SEED = params.get('seed') || 'emberfist-live-01';
const SHOT = params.get('shot') || '';

const feats = fighterFeatures(SEED);
const stageFeats = stageFeatures(SEED);
const layout = buildStageLayout(SEED);

// ---- input ---------------------------------------------------------------
const keys = new Set();
const KEYMAP = {
  p1: { left: 'KeyA', right: 'KeyD', jump: 'KeyW', jab: 'KeyF', sweep: 'KeyG', launcher: 'KeyR', fireball: 'KeyT' },
  p2: { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', jab: 'KeyK', sweep: 'KeyL', launcher: 'KeyI', fireball: 'KeyO' },
};

function heldInput(which) {
  const map = KEYMAP[which];
  const out = emptyInput();
  for (const [action, code] of Object.entries(map)) out[action] = keys.has(code);
  return out;
}

let twoPlayer = false;
let mutedNote = false;
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  ensureAudio();
  if (e.code === 'KeyM') mutedNote = toggleMute();
  if (Object.values(KEYMAP.p2).includes(e.code)) twoPlayer = true;
  if (e.code === 'Enter' && screen === 'title') startMatch(true);
  if (e.code === 'Digit2' && screen === 'title') startMatch(false);
  if (e.code === 'KeyH' && screen === 'title') showHelp = !showHelp;
  if (e.code === 'Escape' && screen === 'match') paused = !paused;
  if (e.code === 'KeyR' && screen === 'match' && match && match.phase === 'matchEnd') startMatch(!twoPlayer);
});
addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('click', (e) => {
  ensureAudio();
  if (screen !== 'title') return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width);
  const y = (e.clientY - r.top) * (H / r.height);
  if (y >= 300 && y <= 340) {
    if (x >= 340 && x <= 620) startMatch(true);
    else if (x >= 660 && x <= 940) startMatch(false);
  } else if (y >= 356 && y <= 388 && x >= 540 && x <= 740) {
    showHelp = !showHelp;
  }
});

// ---- match lifecycle -----------------------------------------------------
let screen = SHOT ? 'shot' : 'title';
let showHelp = false;
let paused = false;
let match = null;
let fx = createFx();
let rematchCount = 0;

function startMatch(vsCpu) {
  rematchCount += 1;
  const seed = `${SEED}-match-${rematchCount}`;
  match = createMatch(seed, { cpu: vsCpu });
  twoPlayer = !vsCpu;
  fx = createFx();
  screen = 'match';
  paused = false;
  startPad();
}

// ---- title screen --------------------------------------------------------
// The title shows the stage and the two fighters idling — no HUD, no round
// banners — so the title text never collides with match text. The fighters
// bob on a local frame counter; the match itself does not run here.
let titleFrame = 0;
const titleMatch = createMatch(SEED, { cpu: true });
titleMatch.p1.state = 'idle';
titleMatch.p2.state = 'idle';

function drawTitle() {
  titleFrame += 1;
  ctx.clearRect(0, 0, W, H);
  drawStage(ctx, layout, titleFrame);
  drawFighter(ctx, titleMatch.p1, titleFrame);
  drawFighter(ctx, titleMatch.p2, titleFrame);
  // Dim the stage behind the title.
  ctx.fillStyle = 'rgba(10, 6, 18, 0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(12, 6, 18, 0.9)';
  ctx.strokeText('EMBER FIST', 640, 130);
  ctx.fillText('EMBER FIST', 640, 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('— Ashes of the Twin Dojos —', 640, 168);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText('KAIRO, the crimson flame striker  •  SENKA, the teal storm grappler', 640, 200);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('Best of 3  •  99 seconds  •  Meter fills to Ember Mode: +50% damage, free fireballs', 640, 228);
  // Buttons.
  const button = (x, label, sub) => {
    ctx.fillStyle = 'rgba(20, 10, 28, 0.9)';
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, 300, 280, 40, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(label, x + 140, 320);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(sub, x + 140, 338);
  };
  button(340, 'FIGHT vs CPU', 'Enter — KAIRO, you are player 1');
  button(660, 'TWO PLAYERS', 'Key 2 — share one keyboard');
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('H — how to play', 640, 378);
  if (showHelp) drawHelp();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('P1: A/D move · W jump · F jab · G sweep · R launcher · T fireball · hold A to block', 640, 420);
  ctx.fillText('P2: ←/→ move · ↑ jump · K jab · L sweep · I launcher · O fireball · hold ← to block   •   M mute · Esc pause', 640, 442);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(10, 6, 18, 0.92)';
  ctx.fillRect(240, 250, 800, 170);
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 2;
  ctx.strokeRect(240, 250, 800, 170);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('HOW TO PLAY', 260, 278);
  ctx.font = '15px system-ui, sans-serif';
  const lines = [
    'Jab is fast and safe. Sweep is unblockable and knocks down — but slow.',
    'Launcher sends the rival airborne: follow with a jab while they fly.',
    'Fireball costs 25 meter. Block by holding away from your rival (chip 1).',
    'Meter hits 100 and you ignite Ember Mode for 8 seconds: +50% damage, free fireballs.',
    'First to take 2 rounds wins the match. 99 seconds a round; higher health wins on time.',
  ];
  lines.forEach((l, i) => ctx.fillText('•  ' + l, 260, 304 + i * 20));
  ctx.textAlign = 'center';
}

// ---- scripted screenshot scenarios ---------------------------------------
// The scenarios live in shots.js (shared with the sim, which proves each
// one reaches its moment). Rendering one is a single call here.
function renderShotOnce() {
  const note = document.getElementById('note');
  if (note) note.style.display = 'none'; // the frame is exactly the 1280x480 canvas
  const seed = `emberfist-${SHOT}-${shortHash(SHOT_SEEDS[SHOT] || SHOT)}`;
  // Shots are scripted demonstrations: both fighters are driven by the
  // shot's script, never by the CPU, so the moment is the one the shot
  // promises and the hero is the one who wins it.
  const { m, fx: fxShot } = buildShot(seed, SHOT);
  renderShot(ctx, m, buildStageLayout(seed), fxShot);
  window.__rendered = true;
  document.title = `EMBER FIST — shot ${SHOT}`;
}

// ---- live loop -----------------------------------------------------------
let last = 0;
let acc = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (screen === 'title') {
    drawTitle();
    return;
  }
  if (screen === 'shot') return; // rendered once, below
  if (!match) return;
  if (last === 0) last = t;
  const dt = Math.min(t - last, 250);
  last = t;
  if (!paused) {
    acc += dt;
    while (acc >= 1000 / 60) {
      const evs = stepMatch(match, { p1: heldInput('p1'), p2: heldInput('p2') });
      handleEvents(fx, evs);
      handleAudioEvents(evs);
      if (match.hitstop <= 0) updateFx(fx);
      else updateFx(fx);
      acc -= 1000 / 60;
    }
  }
  renderMatch(ctx, match, layout, fx);
  if (mutedNote) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('muted — M to unmute', 1270, 470);
  }
}

if (SHOT) {
  renderShotOnce();
} else {
  match = createMatch(SEED, { cpu: true });
  requestAnimationFrame(loop);
}
