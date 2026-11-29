// stage.js — the floating temple bridge at dusk. Everything here is drawn
// from the seed: the ridge lines, the torch places, the ember drift, the
// cloud shapes, the lantern row. Same hash, same stage, every render.
// Layers, back to front: dusk sky, low sun, three mountain ridges, drifting
// clouds, the temple gate, the bridge deck with rails and posts, torches
// with living flame, floating embers, ground mist. Nothing here ever fights
// the fighters: the deck is dark stone, the fighters stand on its lit edge.

import { streamFor, rollInt, rollPick } from './rng.js';

export function buildStageLayout(hash) {
  const r = streamFor(hash, 'stage');
  const ridges = [];
  for (let layer = 0; layer < 3; layer++) {
    const pts = [];
    const peaks = 7 + layer * 2;
    for (let i = 0; i <= peaks; i++) {
      pts.push({ x: (1280 / peaks) * i, h: 40 + rollInt(r, 0, layer === 0 ? 60 : layer === 1 ? 110 : 170) });
    }
    ridges.push({ depth: layer, points: pts });
  }
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({
      x: rollInt(r, 0, 1280), y: rollInt(r, 30, 150),
      w: rollInt(r, 90, 220), h: rollInt(r, 14, 30),
      speed: 0.08 + r() * 0.12, shade: rollPick(r, [0, 1, 2]),
    });
  }
  const embers = [];
  for (let i = 0; i < 80; i++) {
    embers.push({
      x: rollInt(r, 0, 1280), y: rollInt(r, 180, 470),
      s: 1 + r() * 2.4, rise: 0.25 + r() * 0.7, sway: r() * Math.PI * 2,
      hue: rollPick(r, ['#ffb347', '#ff7a3c', '#ffd27a']),
    });
  }
  const torches = [150, 1130];
  const lanterns = [];
  for (let i = 0; i < 5; i++) lanterns.push({ x: 300 + i * 170, y: 96 + (i % 2) * 14, phase: r() * Math.PI * 2 });
  return { ridges, clouds, embers, torches, lanterns, dusk: rollPick(r, ['ember', 'violet', 'blood']) };
}

function skyGradient(ctx, dusk) {
  const g = ctx.createLinearGradient(0, 0, 0, 480);
  if (dusk === 'violet') {
    g.addColorStop(0, '#1b1440'); g.addColorStop(0.45, '#4a2560');
    g.addColorStop(0.75, '#a34a52'); g.addColorStop(1, '#e08a4e');
  } else if (dusk === 'blood') {
    g.addColorStop(0, '#160d1e'); g.addColorStop(0.45, '#571b2e');
    g.addColorStop(0.75, '#b23a2e'); g.addColorStop(1, '#ff8a3c');
  } else {
    g.addColorStop(0, '#141433'); g.addColorStop(0.45, '#3d2358');
    g.addColorStop(0.75, '#8a3a52'); g.addColorStop(1, '#f07a3e');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 480);
}

function drawSun(ctx, frame) {
  // Low sun, half-sunk behind the far ridge, breathing almost imperceptibly.
  const pulse = 1 + Math.sin(frame * 0.008) * 0.015;
  const x = 640, y = 268, r = 46 * pulse;
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 130);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.85)');
  glow.addColorStop(0.4, 'rgba(255, 120, 60, 0.35)');
  glow.addColorStop(1, 'rgba(255, 120, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 140, y - 140, 280, 280);
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9a4d';
  ctx.beginPath();
  ctx.arc(x, y + 6, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
}

function drawRidge(ctx, ridge, baseY, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 480);
  ctx.lineTo(0, baseY - ridge.points[0].h);
  for (const p of ridge.points) ctx.lineTo(p.x, baseY - p.h);
  ctx.lineTo(1280, baseY - ridge.points[ridge.points.length - 1].h);
  ctx.lineTo(1280, 480);
  ctx.closePath();
  ctx.fill();
}

function drawGate(ctx) {
  // The temple gate behind the bridge: two pillars, two lintels, a roofline.
  ctx.save();
  ctx.translate(640, 0);
  ctx.fillStyle = '#241a2e';
  ctx.fillRect(-14, 150, 26, 190);
  ctx.fillRect(-12, 150, 26, 190);
  ctx.fillRect(-180, 132, 360, 18);
  ctx.fillRect(-150, 158, 300, 12);
  ctx.fillRect(-205, 108, 410, 16);
  ctx.beginPath();
  ctx.moveTo(-230, 108); ctx.lineTo(0, 62); ctx.lineTo(230, 108); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2440';
  ctx.fillRect(-205, 100, 410, 8);
  ctx.restore();
}

function drawCloud(ctx, c, frame) {
  const x = ((c.x + frame * c.speed) % 1420) - 70;
  const shades = ['rgba(255, 170, 120, 0.20)', 'rgba(200, 130, 180, 0.18)', 'rgba(120, 100, 160, 0.22)'];
  ctx.fillStyle = shades[c.shade];
  ctx.beginPath();
  ctx.ellipse(x, c.y, c.w / 2, c.h / 2, 0, 0, Math.PI * 2);
  ctx.ellipse(x - c.w * 0.28, c.y + 4, c.w / 3, c.h / 2.4, 0, 0, Math.PI * 2);
  ctx.ellipse(x + c.w * 0.28, c.y + 5, c.w / 3.2, c.h / 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBridge(ctx) {
  // Stone deck with a lit front edge, rope rails on posts.
  ctx.fillStyle = '#2c2438';
  ctx.fillRect(0, 400, 1280, 80);
  ctx.fillStyle = '#3a3049';
  ctx.fillRect(0, 400, 1280, 10);
  ctx.fillStyle = '#241d31';
  for (let x = 0; x < 1280; x += 86) ctx.fillRect(x + 40, 400, 3, 80);
  // Warm light pooling on the deck from the torches.
  const pool = ctx.createRadialGradient(150, 400, 10, 150, 400, 260);
  pool.addColorStop(0, 'rgba(255, 150, 60, 0.20)');
  pool.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 380, 420, 100);
  const pool2 = ctx.createRadialGradient(1130, 400, 10, 1130, 400, 260);
  pool2.addColorStop(0, 'rgba(255, 150, 60, 0.20)');
  pool2.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = pool2;
  ctx.fillRect(860, 380, 420, 100);
  // Rail posts + sagging rope.
  ctx.strokeStyle = '#4a3a58';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(40, 372);
  for (let x = 40; x <= 1240; x += 150) {
    ctx.quadraticCurveTo(x + 75, 392, x + 150, 372);
  }
  ctx.stroke();
  ctx.fillStyle = '#31263f';
  for (let x = 40; x <= 1240; x += 150) ctx.fillRect(x - 4, 330, 8, 72);
}

function drawTorch(ctx, x, frame, seedPhase) {
  // Post, brazier, and a flame drawn as three layered tongues that flicker
  // on summed sines — smooth, never a per-frame random buzz.
  const t = frame * 0.09 + seedPhase;
  ctx.fillStyle = '#31263f';
  ctx.fillRect(x - 5, 330, 10, 72);
  ctx.fillStyle = '#4a3423';
  ctx.beginPath();
  ctx.moveTo(x - 16, 330); ctx.lineTo(x + 16, 330); ctx.lineTo(x + 9, 316); ctx.lineTo(x - 9, 316);
  ctx.closePath();
  ctx.fill();
  const flick = (amp, rate, ph) => Math.sin(t * rate + ph) * amp;
  const glow = ctx.createRadialGradient(x, 300, 2, x, 300, 64);
  glow.addColorStop(0, 'rgba(255, 180, 80, 0.55)');
  glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 70, 230, 140, 140);
  const flame = (color, h, w, dx) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w + dx, 318);
    ctx.quadraticCurveTo(x - w * 0.7 + dx + flick(3, 1.7, 0), 318 - h * 0.6, x + dx + flick(4, 2.3, 1), 318 - h);
    ctx.quadraticCurveTo(x + w * 0.7 + dx + flick(3, 1.3, 2), 318 - h * 0.55, x + w + dx, 318);
    ctx.closePath();
    ctx.fill();
  };
  flame('#ff7a2a', 34 + flick(4, 1.7, 0), 11, 0);
  flame('#ffb347', 24 + flick(3, 2.3, 1), 7, 1);
  flame('#ffe9a8', 13 + flick(2, 3.1, 2), 4, 0);
}

function drawLantern(ctx, l, frame) {
  const sway = Math.sin(frame * 0.02 + l.phase) * 3;
  ctx.strokeStyle = '#241d31';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(l.x, 0);
  ctx.lineTo(l.x + sway, l.y - 12);
  ctx.stroke();
  const glow = ctx.createRadialGradient(l.x + sway, l.y, 2, l.x + sway, l.y, 34);
  glow.addColorStop(0, 'rgba(255, 190, 110, 0.5)');
  glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(l.x + sway - 36, l.y - 36, 72, 72);
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath();
  ctx.ellipse(l.x + sway, l.y, 11, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(l.x + sway - 6, l.y - 8, 12, 16);
  ctx.fillStyle = '#7a2a1a';
  ctx.fillRect(l.x + sway - 7, l.y - 16, 14, 3);
  ctx.fillRect(l.x + sway - 7, l.y + 13, 14, 3);
}

function drawEmbers(ctx, layout, frame) {
  for (const e of layout.embers) {
    const rise = (frame * e.rise + e.y) % 300;
    const y = 470 - rise;
    const x = e.x + Math.sin(frame * 0.03 + e.sway) * 12 + (frame * 0.05) % 40;
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(frame * 0.05 + e.sway));
    ctx.globalAlpha = tw * 0.9;
    ctx.fillStyle = e.hue;
    ctx.beginPath();
    ctx.arc(x % 1280, y, e.s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMist(ctx, frame) {
  const g = ctx.createLinearGradient(0, 380, 0, 470);
  g.addColorStop(0, 'rgba(200, 150, 190, 0)');
  g.addColorStop(0.6, 'rgba(200, 150, 190, 0.10)');
  g.addColorStop(1, 'rgba(200, 150, 190, 0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 380, 1280, 90);
  ctx.fillStyle = 'rgba(220, 170, 200, 0.07)';
  for (let i = 0; i < 4; i++) {
    const x = ((i * 340 + frame * 0.22) % 1500) - 110;
    ctx.beginPath();
    ctx.ellipse(x, 440 + (i % 2) * 12, 150, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Draw the whole stage for a frame. `frame` is the match frame count — the
// only clock the stage ever reads, so a fixed frame always draws the same.
export function drawStage(ctx, layout, frame) {
  skyGradient(ctx, layout.dusk);
  drawSun(ctx, frame);
  drawRidge(ctx, layout.ridges[0], 300, '#2a1d3d');
  drawRidge(ctx, layout.ridges[1], 330, '#221631');
  for (const c of layout.clouds) drawCloud(ctx, c, frame);
  drawRidge(ctx, layout.ridges[2], 372, '#1a1126');
  drawGate(ctx);
  for (const l of layout.lanterns) drawLantern(ctx, l, frame);
  drawBridge(ctx);
  drawTorch(ctx, layout.torches[0], frame, 0);
  drawTorch(ctx, layout.torches[1], frame, 2.4);
  drawEmbers(ctx, layout, frame);
  drawMist(ctx, frame);
}
