// fx.js — the juice layer. Feedback sells a hit: several small, brief,
// exaggerated responses fired together on one event. Hit-stop and shake are
// the strongest and most abused, so they are kept for impacts only. The
// tiers follow the game-feel skill: medium hits get trauma 0.3–0.5 with a
// 0.04–0.06 s stop and 6–12 sparks; KO gets trauma 1.0, a 0.10–0.15 s stop
// and 20–40 particles. Shake is trauma squared, decaying in real frames, so
// light hits barely move and heavy hits punch. Nothing here moves bodies —
// shake moves the camera only, hit-stop freezes the sim, never the pose.

const POOL = 260;

export function createFx() {
  return {
    parts: Array.from({ length: POOL }, () => ({
      on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1,
      size: 2, color: '#fff', grav: 0, kind: 'spark',
    })),
    cursor: 0,
    texts: [],
    trauma: 0,
    shakeT: 0,
  };
}

function spawn(fx, x, y, vx, vy, life, size, color, grav, kind) {
  const p = fx.parts[fx.cursor];
  fx.cursor = (fx.cursor + 1) % POOL;
  p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
  p.life = life; p.max = life; p.size = size; p.color = color; p.grav = grav; p.kind = kind;
}

// Deterministic spray: angles from the golden angle, speeds from a fixed
// table — the same burst always looks the same.
export function burst(fx, x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963; // golden angle
    const s = speed * (0.35 + ((i * 37) % 10) / 14);
    spawn(fx, x, y, Math.cos(a) * s, Math.sin(a) * s - 1.2, 14 + ((i * 13) % 12), 2 + ((i * 7) % 3), color, 0.28, 'spark');
  }
}

export function blockSparks(fx, x, y) {
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.32;
    spawn(fx, x, y, Math.cos(a) * (2 + i * 0.3), Math.sin(a) * (2 + i * 0.3), 10 + i, 2, i % 2 ? '#bfe9ff' : '#ffffff', 0.12, 'spark');
  }
}

export function koBurst(fx, x, y) {
  burst(fx, x, y, '#ffd27a', 26, 7);
  burst(fx, x, y, '#ff7a2a', 16, 5);
  for (let i = 0; i < 5; i++) {
    spawn(fx, x + (i - 2) * 16, y - 30 - i * 4, 0, -0.6, 40, 3, '#fff3c4', -0.02, 'star');
  }
}

export function emberBurst(fx, x, y) {
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    spawn(fx, x + Math.cos(a) * 20, y + Math.sin(a) * 30, Math.cos(a) * 1.4, -1.6 - ((i * 7) % 10) / 12, 26 + ((i * 11) % 14), 2.5, i % 2 ? '#ffb347' : '#ff5a2a', -0.05, 'ember');
  }
}

export function clashBurst(fx, x, y) {
  burst(fx, x, y, '#cfe8ff', 18, 5);
  burst(fx, x, y, '#ff8a3c', 10, 3.5);
}

export function dust(fx, x, y) {
  for (let i = 0; i < 4; i++) {
    spawn(fx, x + (i - 2) * 8, y - 2, (i - 2) * 0.7, -0.5 - i * 0.12, 12 + i * 2, 3 + i, '#8a7a9a', 0.05, 'dust');
  }
}

export function damageText(fx, x, y, text, color) {
  fx.texts.push({ x, y, vy: -1.4, life: 42, max: 42, text, color });
  if (fx.texts.length > 12) fx.texts.shift();
}

// Consume the engine's events for this frame: spawn the feedback each one
// owns. Called once per simulated frame, with the events stepMatch returned.
export function handleEvents(fx, events) {
  for (const e of events) {
    if (e.type === 'hit') {
      burst(fx, e.x, e.y, e.move === 'fireball' ? '#ff9a4d' : '#ffe9a8', e.move === 'sweep' || e.move === 'launcher' ? 16 : 10, e.move === 'sweep' ? 6 : 4.5);
      damageText(fx, e.x, e.y - 26, String(e.dmg), e.move === 'fireball' ? '#ffb347' : '#ffffff');
    } else if (e.type === 'block') {
      blockSparks(fx, e.x, e.y);
      // The chip is 1 HP — show it, so a blocked hit reads in a still.
      damageText(fx, e.x, e.y - 26, '1', '#bfe9ff');
    } else if (e.type === 'ko') {
      koBurst(fx, e.x, e.y);
    } else if (e.type === 'ember') {
      emberBurst(fx, e.x, e.y);
    } else if (e.type === 'clash') {
      clashBurst(fx, e.x, e.y);
    } else if (e.type === 'fireball') {
      burst(fx, e.x, e.y, '#ff8a3c', 4, 2);
    }
  }
}

export function updateFx(fx) {
  for (const p of fx.parts) {
    if (!p.on) continue;
    p.life -= 1;
    if (p.life <= 0) { p.on = false; continue; }
    p.vy += p.grav;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.985;
  }
  for (const t of fx.texts) {
    t.life -= 1;
    t.y += t.vy;
    t.vy *= 0.94;
  }
  fx.texts = fx.texts.filter((t) => t.life > 0);
  fx.trauma = Math.max(0, fx.trauma - 0.02);
  fx.shakeT += 1;
}

export function addTrauma(fx, amount) {
  fx.trauma = Math.min(1, fx.trauma + amount);
}

// Trauma-squared shake on summed sines: smooth, never a per-frame random
// buzz. Driven by the FX frame count, so a fixed frame always shakes the
// same way — the screenshots stay reproducible.
export function shakeOffset(fx) {
  const s = fx.trauma * fx.trauma;
  const t = fx.shakeT;
  return {
    x: 12 * s * Math.sin(t * 1.7) + 5 * s * Math.sin(t * 2.9),
    y: 8 * s * Math.sin(t * 2.3) + 4 * s * Math.sin(t * 3.7),
    rot: 0.012 * s * Math.sin(t * 1.1),
  };
}

export function drawFx(ctx, fx) {
  for (const p of fx.parts) {
    if (!p.on) continue;
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    if (p.kind === 'star') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p.x - p.size * 2.2, p.y);
      ctx.lineTo(p.x + p.size * 2.2, p.y);
      ctx.moveTo(p.x, p.y - p.size * 2.2);
      ctx.lineTo(p.x, p.y + p.size * 2.2);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
  ctx.globalAlpha = 1;
  for (const t of fx.texts) {
    const a = Math.min(1, (t.life / t.max) * 2);
    const pop = 1 + (1 - t.life / t.max) * 0.1;
    ctx.globalAlpha = a;
    ctx.font = `bold ${Math.round(20 * pop)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20, 8, 20, 0.85)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}
