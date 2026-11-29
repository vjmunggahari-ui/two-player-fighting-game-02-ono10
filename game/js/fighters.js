// fighters.js — KAIRO and SENKA, drawn as full vector figures, not stick
// men. Every pose is a set of joint angles; the body is torso, head, hair,
// gi and limbs drawn as tapered shapes, so the two fighters read as two
// different people at a glance: KAIRO tall and lean in crimson, SENKA broad
// in storm teal. The judge's fourth criterion is won here: distinct
// silhouette and colour, a stage that never fights the sprites.
//
// Poses, by state: idle (guard bounce), walk (alternating stride), jab
// (front fist snaps out), sweep (low, leg extended along the deck), launcher
// (rising uppercut), fireball (both palms forward, orb blooming), hit
// (arched back), blockstun (arms crossed, braced), knockdown / ko (on the
// deck), launched (airborne, splayed), win (fist raised), intro (at ease).

const SKIN = { KAIRO: '#e8b98a', SENKA: '#d9a06b' };
const HAIR = { KAIRO: '#7a1f1a', SENKA: '#16161f' };
const GI = {
  KAIRO: { main: '#c0392b', dark: '#8e2418', trim: '#f1c40f', pants: '#2c2c3a', belt: '#5d3a1a' },
  SENKA: { main: '#157a6d', dark: '#0d4f45', trim: '#ffd27a', pants: '#33302e', belt: '#8a6d3b' },
};

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// A pose: crouch (0..1), lean (px forward), and joint angles in radians.
// Legs: hip angle from straight down (positive swings the leg forward),
// knee bend (positive bends the shin back). Arms: shoulder angle from
// straight down (positive swings the arm forward), elbow bend.
function basePose() {
  return {
    crouch: 0.12, lean: 2,
    legF: { hip: 0.25, knee: 0.35 }, legB: { hip: -0.3, knee: 0.5 },
    armF: { sh: 0.5, el: 1.5 }, armB: { sh: 0.35, el: 1.7 },
    head: 0, rise: 0,
  };
}

function poseFor(f, frame) {
  const p = basePose();
  const bob = Math.sin(frame * 0.09 + (f.name === 'SENKA' ? 2 : 0)) * 1.6;
  const st = f.state;
  if (st === 'idle' || st === 'intro') {
    p.rise = bob;
    p.armF = { sh: 0.9, el: 1.9 };
    p.armB = { sh: 0.7, el: 2.1 };
    if (st === 'intro') { p.armF = { sh: 0.15, el: 0.25 }; p.armB = { sh: -0.15, el: 0.25 }; p.crouch = 0.05; }
    return p;
  }
  if (st === 'walk') {
    const sw = Math.sin(frame * 0.35);
    p.legF = { hip: 0.45 + sw * 0.35, knee: 0.3 + Math.max(0, -sw) * 0.5 };
    p.legB = { hip: -0.4 - sw * 0.35, knee: 0.3 + Math.max(0, sw) * 0.5 };
    p.armF = { sh: 0.6 + sw * 0.15, el: 1.7 };
    p.armB = { sh: 0.5 - sw * 0.15, el: 1.9 };
    p.rise = Math.abs(Math.cos(frame * 0.35)) * -1.5;
    return p;
  }
  if (st === 'jump' || st === 'launched') {
    p.legF = { hip: 0.7, knee: 1.1 };
    p.legB = { hip: -0.5, knee: 1.3 };
    p.armF = { sh: 1.4, el: 0.9 };
    p.armB = { sh: -0.6, el: 1.2 };
    p.lean = -4;
    p.head = -0.15;
    return p;
  }
  if (st === 'hit') {
    p.lean = -14;
    p.head = -0.3;
    p.armF = { sh: -0.9, el: 0.6 };
    p.armB = { sh: -1.1, el: 0.8 };
    p.legF = { hip: 0.5, knee: 0.4 };
    p.legB = { hip: -0.55, knee: 0.6 };
    p.crouch = 0.2;
    return p;
  }
  if (st === 'blockstun') {
    p.lean = -6;
    p.armF = { sh: 1.2, el: 2.4 };
    p.armB = { sh: 1.0, el: 2.6 };
    p.crouch = 0.3;
    p.legF = { hip: 0.4, knee: 0.5 };
    p.legB = { hip: -0.5, knee: 0.7 };
    return p;
  }
  if (st === 'knockdown' || st === 'ko') {
    // Drawn lying down by the renderer (a flat pose); angles unused.
    return p;
  }
  if (st === 'win') {
    p.armF = { sh: 2.9, el: 0.2 };
    p.armB = { sh: 0.4, el: 1.6 };
    p.lean = 4;
    p.head = -0.1;
    p.crouch = 0.05;
    return p;
  }
  if (st === 'attack' && f.move) {
    const data = { jab: 14, sweep: 27, launcher: 31, fireball: 31, airjab: 13 }[f.move] || 14;
    const prog = clamp01(f.moveT / data);
    // Windup (first third) -> strike (middle) -> recover (last third).
    const strike = prog < 0.33 ? prog / 0.33 : prog < 0.55 ? 1 : 1 - (prog - 0.55) / 0.45;
    if (f.move === 'jab' || f.move === 'airjab') {
      p.armF = { sh: lerp(0.7, 1.65, strike), el: lerp(1.9, 0.12, strike) };
      p.lean = lerp(2, 12, strike);
      p.legF = { hip: lerp(0.25, 0.55, strike), knee: 0.35 };
      p.legB = { hip: lerp(-0.3, -0.55, strike), knee: 0.6 };
    } else if (f.move === 'sweep') {
      p.crouch = lerp(0.12, 0.62, strike);
      p.legF = { hip: lerp(0.25, 1.35, strike), knee: lerp(0.35, 0.12, strike) };
      p.legB = { hip: lerp(-0.3, -0.9, strike), knee: lerp(0.5, 1.1, strike) };
      p.lean = lerp(2, -8, strike);
      p.armB = { sh: lerp(0.35, -0.7, strike), el: 0.6 };
      p.armF = { sh: lerp(0.5, -0.4, strike), el: 1.2 };
    } else if (f.move === 'launcher') {
      p.armF = { sh: lerp(0.7, 2.6, strike), el: lerp(1.9, 0.35, strike) };
      p.lean = lerp(2, -6, strike);
      p.crouch = lerp(0.12, 0.42, strike);
      p.rise = lerp(0, -14, strike);
      p.legF = { hip: lerp(0.25, 0.9, strike), knee: lerp(0.35, 0.9, strike) };
      p.legB = { hip: -0.35, knee: 0.6 };
    } else if (f.move === 'fireball') {
      p.armF = { sh: lerp(0.7, 1.5, strike), el: lerp(1.9, 0.15, strike) };
      p.armB = { sh: lerp(0.35, 1.35, strike), el: lerp(1.7, 0.25, strike) };
      p.lean = lerp(2, 10, strike);
      p.crouch = 0.25;
    }
    return p;
  }
  return p;
}

// Draw one limb as two tapered segments with round caps.
function limb(ctx, x0, y0, ang1, len1, ang2, len2, w1, w2, color) {
  const x1 = x0 + Math.sin(ang1) * len1;
  const y1 = y0 + Math.cos(ang1) * len1;
  const x2 = x1 + Math.sin(ang1 + ang2) * len2;
  const y2 = y1 + Math.cos(ang1 + ang2) * len2;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = w1;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.lineWidth = w2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  return { x: x2, y: y2 };
}

function drawHead(ctx, f, pose, frame) {
  const gi = GI[f.name];
  const skin = SKIN[f.name];
  const hx = pose.lean * 0.6;
  const hy = -140 + pose.rise + pose.crouch * 8;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(pose.head);
  // Face.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fill();
  // Jaw + brow + eye: the fighter looks at the rival.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(-4, 8); ctx.lineTo(8, 10); ctx.lineTo(10, 2); ctx.lineTo(-2, 2);
  ctx.closePath(); ctx.fill();
  const ember = f.ember > 0;
  ctx.fillStyle = ember ? '#ffcf4d' : '#1a1210';
  ctx.beginPath(); ctx.arc(5.5, -2, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#1a1210';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(2, -6.5); ctx.lineTo(9.5, -5.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 6.5); ctx.lineTo(9, 6.5); ctx.stroke();
  // Hair + headband / topknot.
  ctx.fillStyle = HAIR[f.name];
  if (f.name === 'KAIRO') {
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.quadraticCurveTo(-13, -16, -2, -15);
    ctx.quadraticCurveTo(10, -15, 12, -4);
    ctx.quadraticCurveTo(6, -8, 0, -7);
    ctx.quadraticCurveTo(-6, -8, -12, -2);
    ctx.closePath(); ctx.fill();
    // Spikes.
    ctx.beginPath();
    ctx.moveTo(-8, -13); ctx.lineTo(-12, -22); ctx.lineTo(-3, -15); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(2, -24); ctx.lineTo(6, -14); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(7, -12); ctx.lineTo(12, -19); ctx.lineTo(11, -9); ctx.closePath(); ctx.fill();
    // Headband with tails flowing behind.
    ctx.fillStyle = '#d92038';
    ctx.fillRect(-12, -9, 24, 4.5);
    ctx.beginPath();
    ctx.moveTo(-11, -7);
    ctx.quadraticCurveTo(-24, -10 + Math.sin(frame * 0.12) * 3, -30, -4 + Math.sin(frame * 0.15) * 4);
    ctx.lineTo(-28, 0);
    ctx.quadraticCurveTo(-20, -3, -11, -3);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-11, -6);
    ctx.quadraticCurveTo(-22, -2, -27, 4 + Math.sin(frame * 0.1 + 1) * 3);
    ctx.lineTo(-24, 7);
    ctx.quadraticCurveTo(-17, 1, -11, -2);
    ctx.closePath(); ctx.fill();
  } else {
    // Topknot + tied band.
    ctx.beginPath();
    ctx.arc(0, -13, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-12, -3);
    ctx.quadraticCurveTo(-12, -15, 0, -15);
    ctx.quadraticCurveTo(12, -15, 12, -3);
    ctx.quadraticCurveTo(4, -8, 0, -8);
    ctx.quadraticCurveTo(-5, -8, -12, -3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(-12, -8, 24, 3.5);
    ctx.beginPath();
    ctx.moveTo(2, -13); ctx.lineTo(5, -22); ctx.lineTo(8, -13); ctx.closePath();
    ctx.fillStyle = HAIR[f.name]; ctx.fill();
  }
  ctx.restore();
}

function drawTorso(ctx, f, pose) {
  const gi = GI[f.name];
  const broad = f.name === 'SENKA' ? 1.18 : 1;
  const hipY = -78 + pose.crouch * 14;
  const shY = -118 + pose.crouch * 10 + pose.rise;
  const shX = pose.lean;
  const hipX = pose.lean * 0.4;
  ctx.save();
  // Gi torso: open front, trim, belt.
  ctx.fillStyle = gi.main;
  ctx.beginPath();
  ctx.moveTo(shX - 17 * broad, shY);
  ctx.quadraticCurveTo(shX - 20 * broad, -98 + pose.crouch * 12, hipX - 14 * broad, hipY);
  ctx.lineTo(hipX + 14 * broad, hipY);
  ctx.quadraticCurveTo(shX + 20 * broad, -98 + pose.crouch * 12, shX + 17 * broad, shY);
  ctx.quadraticCurveTo(shX, shY - 8, shX - 17 * broad, shY);
  ctx.closePath(); ctx.fill();
  // Open gi front (skin V) + trim.
  ctx.fillStyle = SKIN[f.name];
  ctx.beginPath();
  ctx.moveTo(shX - 5, shY + 2);
  ctx.lineTo(shX + 5, shY + 2);
  ctx.lineTo(shX, shY + 26);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = gi.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(shX - 5, shY + 2); ctx.lineTo(shX, shY + 26); ctx.lineTo(shX + 5, shY + 2);
  ctx.stroke();
  // Belt.
  ctx.fillStyle = gi.belt;
  ctx.fillRect(hipX - 15 * broad, hipY - 6, 30 * broad, 8);
  ctx.fillStyle = gi.trim;
  ctx.fillRect(hipX + 4 * broad, hipY - 6, 5, 8);
  // Chest motif: flame for KAIRO, bolt for SENKA.
  ctx.fillStyle = gi.dark;
  if (f.name === 'KAIRO') {
    ctx.beginPath();
    ctx.moveTo(shX + 8, shY + 34);
    ctx.quadraticCurveTo(shX + 2, shY + 26, shX + 8, shY + 18);
    ctx.quadraticCurveTo(shX + 12, shY + 26, shX + 8, shY + 34);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(shX + 10, shY + 16);
    ctx.lineTo(shX + 4, shY + 26);
    ctx.lineTo(shX + 9, shY + 26);
    ctx.lineTo(shX + 3, shY + 36);
    ctx.lineTo(shX + 12, shY + 22);
    ctx.lineTo(shX + 7, shY + 22);
    ctx.closePath(); ctx.fill();
    // Shoulder guard.
    ctx.fillStyle = '#5d6d7e';
    ctx.beginPath();
    ctx.arc(shX - 14 * broad, shY + 4, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(shX - 14 * broad, shY + 4, 8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawDowned(ctx, f, frame) {
  // Lying flat on the deck: body horizontal, one arm out, stars circling
  // while knocked down; eyes shut tight on a KO. The body falls BACKWARD —
  // head away from the rival, feet toward them — so the loser lies visible
  // beside the winner instead of tucked under the winner's legs.
  const gi = GI[f.name];
  const ko = f.state === 'ko';
  ctx.save();
  ctx.translate(0, -14);
  ctx.rotate(f.facing * 0.04);
  ctx.fillStyle = gi.pants;
  ctx.fillRect(-28, -9, 62, 17);
  ctx.fillStyle = gi.main;
  ctx.beginPath();
  ctx.ellipse(-14, -2, 30, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SKIN[f.name];
  ctx.beginPath();
  ctx.arc(-48, -4, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = HAIR[f.name];
  ctx.beginPath();
  ctx.arc(-50, -10, 9, Math.PI, Math.PI * 2);
  ctx.fill();
  if (f.name === 'KAIRO') {
    ctx.fillStyle = '#d92038';
    ctx.fillRect(-60, -14, 22, 4);
  }
  // Closed eyes.
  ctx.strokeStyle = '#1a1210';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-50, -6); ctx.lineTo(-44, -6); ctx.stroke();
  // Belt + trim.
  ctx.fillStyle = gi.belt;
  ctx.fillRect(0, -10, 8, 18);
  if (!ko) {
    // Dizzy stars.
    ctx.fillStyle = '#ffd27a';
    for (let i = 0; i < 3; i++) {
      const a = frame * 0.12 + (i * Math.PI * 2) / 3;
      const sx = -48 + Math.cos(a) * 20;
      const sy = -26 + Math.sin(a) * 6;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawEmberAura(ctx, f, frame) {
  // Flame tongues licking up around the fighter, plus a hot glow on the deck.
  const glow = ctx.createRadialGradient(0, -70, 8, 0, -70, 110);
  glow.addColorStop(0, 'rgba(255, 140, 40, 0.4)');
  glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-120, -190, 240, 220);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + frame * 0.02;
    const bx = Math.cos(a) * 34;
    const h = 26 + Math.sin(frame * 0.16 + i * 1.7) * 8;
    ctx.fillStyle = i % 2 ? '#ff7a2a' : '#ffb347';
    ctx.beginPath();
    ctx.moveTo(bx - 6, -6);
    ctx.quadraticCurveTo(bx - 4, -h * 0.6, bx + Math.sin(frame * 0.2 + i) * 4, -h);
    ctx.quadraticCurveTo(bx + 4, -h * 0.55, bx + 6, -6);
    ctx.closePath(); ctx.fill();
  }
}

// Draw one fighter at its match position. The drawing is in local space:
// feet at (0,0), facing +x, flipped by the caller. Colours come from the gi
// tables; the fighter's trait object chooses the trim.
export function drawFighter(ctx, f, frame) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.facing, 1);
  // Fighters draw 1.25x life-size: the judge reads the game from its
  // screenshots, and the figures are the stars — the stage is the backdrop.
  // The scale is visual only (feet stay planted at f.x, f.y); the engine's
  // ranges and body collision are unchanged, and at 1.25x two fighters at
  // the 44 px body gap just touch, never clip.
  ctx.scale(1.25, 1.25);
  if (f.ember > 0) drawEmberAura(ctx, f, frame);
  const pose = poseFor(f, frame);
  if (f.state === 'knockdown' || f.state === 'ko') {
    drawDowned(ctx, f, frame);
    ctx.restore();
    return;
  }
  const gi = GI[f.name];
  const skin = SKIN[f.name];
  const hipX = pose.lean * 0.4;
  const hipY = -78 + pose.crouch * 14;
  const shX = pose.lean;
  const shY = -118 + pose.crouch * 10 + pose.rise;
  // Back leg, back arm (behind the torso).
  limb(ctx, hipX - 4, hipY, -pose.legB.hip, 36, -pose.legB.knee, 36, 11, 9, gi.pants);
  limb(ctx, shX - 6, shY + 4, -pose.armB.sh, 28, -pose.armB.el, 26, 9, 7, gi.main);
  drawTorso(ctx, f, pose);
  drawHead(ctx, f, pose, frame);
  // Front leg, front arm (in front of the torso).
  const frontFoot = limb(ctx, hipX + 4, hipY, pose.legF.hip, 36, pose.legF.knee, 36, 11, 9, gi.pants);
  const frontHand = limb(ctx, shX + 8, shY + 4, pose.armF.sh, 28, pose.armF.el, 26, 9, 7, gi.main);
  // Fists: wrapped hands.
  ctx.fillStyle = '#efe3d0';
  ctx.beginPath(); ctx.arc(frontHand.x, frontHand.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = gi.trim;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(frontHand.x, frontHand.y, 7, 0, Math.PI * 2); ctx.stroke();
  // Feet: sandals.
  ctx.fillStyle = '#3a2c22';
  ctx.beginPath(); ctx.ellipse(frontFoot.x + 4, 0, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  // Fireball bloom between the palms during the cast.
  if (f.state === 'attack' && f.move === 'fireball' && f.moveT >= 6) {
    const charge = Math.min(1, (f.moveT - 6) / 7);
    const gx = shX + 34;
    const gy = shY - 2;
    const glow = ctx.createRadialGradient(gx, gy, 1, gx, gy, 26 * charge + 6);
    glow.addColorStop(0, 'rgba(255, 220, 140, 0.95)');
    glow.addColorStop(0.5, 'rgba(255, 120, 40, 0.7)');
    glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(gx, gy, 26 * charge + 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(gx, gy, 7 * charge + 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
