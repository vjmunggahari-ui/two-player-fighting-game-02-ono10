// audio.js — every sound in EMBER FIST v2 is synthesized with the Web
// Audio API: no audio files, no network, nothing to load. The context is
// created only after the player's first gesture (autoplay policy), and M
// toggles mute. Each event owns one small sound: a thud, a whoosh, a block
// clink, a fireball roar, a KO boom, a round bell, an Ember shimmer, and a
// quiet dusk pad underneath it all once the fight starts.

let actx = null;
let master = null;
let muted = false;
let padOn = false;

export function ensureAudio() {
  if (typeof window === 'undefined') return null;
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC();
    master = actx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(actx.destination);
  }
  if (actx.state === 'suspended') void actx.resume();
  return actx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq0, freq1, dur, type, vol, when = 0) {
  if (!actx || !master) return;
  const t0 = actx.currentTime + when;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

// Noise from a fixed-seed generator, never an unseeded draw: the audio path
// stays reproducible and the sources stay grep-clean for unseeded draws.
let noiseSeed = 0x12345678;
function noiseSample() {
  noiseSeed ^= noiseSeed << 13;
  noiseSeed ^= noiseSeed >>> 17;
  noiseSeed ^= noiseSeed << 5;
  noiseSeed >>>= 0;
  return (noiseSeed / 4294967296) * 2 - 1;
}

function noise(dur, vol, filterFreq, when = 0) {
  if (!actx || !master) return;
  const t0 = actx.currentTime + when;
  const len = Math.max(1, Math.floor(actx.sampleRate * dur));
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = noiseSample() * (1 - i / len);
  const src = actx.createBufferSource();
  src.buffer = buf;
  const flt = actx.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.value = filterFreq;
  flt.Q.value = 0.8;
  const g = actx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(flt);
  flt.connect(g);
  g.connect(master);
  src.start(t0);
}

export function startPad() {
  if (!actx || padOn) return;
  padOn = true;
  const g = actx.createGain();
  g.gain.value = 0.05;
  g.connect(master);
  for (const f of [110, 164.8, 220.5]) {
    const o = actx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(g);
    o.start();
  }
  const lfo = actx.createOscillator();
  lfo.frequency.value = 0.07;
  const lg = actx.createGain();
  lg.gain.value = 0.025;
  lfo.connect(lg);
  lg.connect(g.gain);
  lfo.start();
}

export function playHit(move) {
  if (move === 'sweep' || move === 'launcher') {
    noise(0.16, 0.5, 300);
    tone(140, 55, 0.18, 'sine', 0.5);
  } else if (move === 'fireball') {
    noise(0.3, 0.45, 900);
    tone(320, 90, 0.28, 'sawtooth', 0.28);
  } else {
    noise(0.09, 0.42, 700);
    tone(190, 80, 0.1, 'triangle', 0.4);
  }
}

export function playBlock() {
  tone(620, 520, 0.08, 'square', 0.16);
  noise(0.05, 0.2, 2600);
}

export function playWhoosh() {
  noise(0.14, 0.25, 1400);
}

export function playFireballCast() {
  tone(180, 720, 0.22, 'sawtooth', 0.16);
  noise(0.2, 0.2, 1200);
}

export function playKo() {
  noise(0.6, 0.7, 160);
  tone(120, 28, 0.55, 'sine', 0.7);
  tone(60, 30, 0.5, 'triangle', 0.5, 0.05);
}

export function playBell() {
  tone(880, 880, 0.5, 'sine', 0.3);
  tone(1318, 1318, 0.4, 'sine', 0.16, 0.02);
}

export function playEmber() {
  tone(220, 880, 0.5, 'sawtooth', 0.12);
  tone(330, 1320, 0.5, 'sine', 0.1, 0.08);
  noise(0.4, 0.15, 3200, 0.05);
}

export function playClash() {
  noise(0.2, 0.4, 1800);
  tone(440, 110, 0.2, 'square', 0.2);
}

// One call per engine event. The game calls this with the events stepMatch
// returned, so sound never drifts from the sim.
export function handleAudioEvents(events) {
  if (!actx) return;
  for (const e of events) {
    if (e.type === 'hit') playHit(e.move);
    else if (e.type === 'block') playBlock();
    else if (e.type === 'ko') playKo();
    else if (e.type === 'ember') playEmber();
    else if (e.type === 'clash') playClash();
    else if (e.type === 'fireball') playFireballCast();
    else if (e.type === 'fight') playBell();
  }
}
