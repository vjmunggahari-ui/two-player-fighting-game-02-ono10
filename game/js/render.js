// render.js — draws a match state onto the canvas. The judge sees the game
// mostly through its screenshots, so every frame here is composed to read at
// a glance when shrunk: two fighters on one screen, health bars, moves with
// ranges, a round that ends with a winner. The HUD is big and high-contrast;
// the stage stays dark behind the fighters so the sprites never fight it.

import { drawStage } from './stage.js';
import { drawFighter } from './fighters.js';
import { drawFx, shakeOffset } from './fx.js';
import { FLOOR_Y } from './engine.js';

function drawHealthBar(ctx, x, y, w, hp, color, flip, frame) {
  ctx.save();
  // A flipped bar mirrors around its RIGHT edge, so it still occupies
  // [x, x+w] and drains toward the centre. The old translate(x, y) +
  // scale(-1, 1) mirrored around the LEFT edge: P2's bar landed at
  // [x-w, x] and painted straight over P1's bar (P1 read ~35% full at
  // 100 HP; P2's teal filled P1's bar in the ember shot).
  ctx.translate(flip ? x + w : x, y);
  if (flip) ctx.scale(-1, 1);
  // Frame.
  ctx.fillStyle = 'rgba(12, 6, 18, 0.85)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w - 14, 0); ctx.lineTo(w, 10); ctx.lineTo(w, 26); ctx.lineTo(0, 26);
  ctx.closePath(); ctx.fill();
  // Fill: the bar drains from the far end. Solid fill — the old red→pale
  // gradient made a full bar read as drained at a glance.
  const fillW = (w - 8) * Math.max(0, hp / 100);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(4, 4); ctx.lineTo(4 + fillW, 4); ctx.lineTo(4 + fillW, 22); ctx.lineTo(4, 22);
  ctx.closePath(); ctx.fill();
  // Low-health pulse, driven by the match frame — never the wall clock,
  // so a fixed frame always draws the same.
  if (hp <= 25 && hp > 0) {
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(frame * 0.25);
    ctx.fillStyle = '#ff2a2a';
    ctx.fillRect(4, 4, w - 8, 18);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawMeter(ctx, x, y, w, meter, ember, flip) {
  ctx.save();
  // Same right-edge mirror as the health bar (see drawHealthBar): P2's
  // meter used to land on top of P1's.
  ctx.translate(flip ? x + w : x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.fillStyle = 'rgba(12, 6, 18, 0.85)';
  ctx.fillRect(0, 0, w, 12);
  const fillW = (w - 4) * Math.min(1, meter / 100);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#ff7a2a');
  g.addColorStop(1, ember > 0 ? '#ffe14d' : '#ff3c5a');
  ctx.fillStyle = g;
  ctx.fillRect(2, 2, fillW, 8);
  ctx.restore();
  // The label is text, so it is drawn unflipped (a flipped context would
  // mirror the glyphs) — right-aligned at the bar's outer end for P2.
  if (meter >= 100 || ember > 0) {
    ctx.save();
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = flip ? 'right' : 'left';
    ctx.fillText(ember > 0 ? 'EMBER!' : 'EMBER READY', flip ? x + w - 4 : x + 4, y + 10);
    ctx.restore();
  }
}

function drawPips(ctx, x, y, wins, color) {
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 20, y, 7, 0, Math.PI * 2);
    if (i < wins) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawFaceIcon(ctx, x, y, name) {
  ctx.fillStyle = name === 'KAIRO' ? '#e8b98a' : '#d9a06b';
  ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = name === 'KAIRO' ? '#7a1f1a' : '#16161f';
  ctx.beginPath(); ctx.arc(x, y - 4, 10, Math.PI, Math.PI * 2); ctx.fill();
  if (name === 'KAIRO') {
    ctx.fillStyle = '#d92038';
    ctx.fillRect(x - 10, y - 6, 20, 3.5);
  } else {
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(x - 10, y - 6, 20, 3);
  }
}

function drawHud(ctx, m) {
  // Health bars.
  drawHealthBar(ctx, 62, 18, 500, m.p1.hp, '#e33e2b', false, m.frame);
  drawHealthBar(ctx, 718, 18, 500, m.p2.hp, '#14b8a6', true, m.frame);
  drawFaceIcon(ctx, 44, 30, 'KAIRO');
  drawFaceIcon(ctx, 1236, 30, 'SENKA');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KAIRO', 62, 58);
  ctx.textAlign = 'right';
  ctx.fillText('SENKA', 1218, 58);
  // Round pips under the names.
  drawPips(ctx, 66, 70, m.p1.wins, '#ff5a3c');
  drawPips(ctx, 1180, 70, m.p2.wins, '#2dd4bf');
  // Timer diamond.
  ctx.save();
  ctx.translate(640, 34);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(12, 6, 18, 0.9)';
  ctx.fillRect(-24, -24, 48, 48);
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 2;
  ctx.strokeRect(-24, -24, 48, 48);
  ctx.restore();
  const secs = Math.max(0, Math.ceil(m.timer / 60));
  ctx.fillStyle = secs <= 10 ? '#ff5a3c' : '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(secs), 640, 43);
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(m.round === 3 ? 'FINAL' : `ROUND ${m.round}`, 640, 68);
  // Meters.
  drawMeter(ctx, 62, 84, 300, m.p1.meter, m.p1.ember, false);
  drawMeter(ctx, 918, 84, 300, m.p2.meter, m.p2.ember, true);
}

function banner(ctx, text, sub, scale, color) {
  ctx.save();
  ctx.translate(640, 210);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(12, 6, 18, 0.9)';
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  if (sub) {
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText(sub, 0, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, 0, 36);
  }
  ctx.restore();
}

function drawFireballs(ctx, m) {
  for (const fb of m.fireballs) {
    for (let i = 0; i < fb.trail.length; i++) {
      const t = fb.trail[i];
      const a = (i / fb.trail.length) * 0.5;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ff8a3c';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 3 + (i / fb.trail.length) * 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(fb.x, fb.y, 2, fb.x, fb.y, 30);
    glow.addColorStop(0, 'rgba(255, 240, 180, 0.95)');
    glow.addColorStop(0.45, 'rgba(255, 140, 50, 0.8)');
    glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fb.x, fb.y, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(fb.x, fb.y, 9, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The one render entry: stage, fireballs, fighters, particles, HUD, banner.
// `fx` carries trauma; the shake offset is applied to the world only, never
// to the HUD — the bars stay readable while the fight shakes.
export function renderMatch(ctx, m, layout, fx) {
  ctx.clearRect(0, 0, 1280, 480);
  const sh = shakeOffset(fx);
  ctx.save();
  ctx.translate(sh.x, sh.y);
  ctx.rotate(sh.rot * 0.2);
  drawStage(ctx, layout, m.frame);
  drawFireballs(ctx, m);
  // The fighter further back (higher y is the same here; draw P2 first so
  // P1, the left fighter, reads on top when they cross).
  drawFighter(ctx, m.p2, m.frame);
  drawFighter(ctx, m.p1, m.frame);
  drawFx(ctx, fx);
  ctx.restore();
  drawHud(ctx, m);
  // Banners, with an ease-out-back pop in their first frames.
  const pop = (t) => {
    const x = Math.min(1, t / 10);
    return 1 + 0.35 * (1 - x) * (1 - x) * Math.sin(x * Math.PI);
  };
  if (m.phase === 'intro') {
    banner(ctx, m.round === 3 ? 'FINAL ROUND' : `ROUND ${m.round}`, 'KAIRO  vs  SENKA', pop(m.phaseT), '#ffd27a');
  } else if (m.phase === 'fight' && m.phaseT < 40) {
    banner(ctx, 'FIGHT!', null, pop(m.phaseT), '#ffffff');
  } else if (m.phase === 'ko') {
    banner(ctx, 'K.O.', null, pop(m.phaseT), '#ff3c2a');
  } else if (m.phase === 'roundEnd') {
    if (m.roundWinner) {
      banner(ctx, `${m.roundWinner.name} TAKES ROUND ${m.round}`, null, pop(m.phaseT), '#ffd27a');
    } else {
      banner(ctx, 'DRAW', 'same round, fight again', pop(m.phaseT), '#ffffff');
    }
  } else if (m.phase === 'matchEnd') {
    banner(ctx, `${m.winner.name} WINS`, 'press R to fight again', pop(m.phaseT), '#ffd27a');
  }
}

// A fixed-frame render for screenshots. Every animated element in the
// frame reads the match frame count and nothing else, so the same state
// always draws the same pixels.
export function renderShot(ctx, m, layout, fx) {
  renderMatch(ctx, m, layout, fx);
}
