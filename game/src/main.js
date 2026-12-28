// main.js — game loop, input, turn flow, rules enforcement, commentary,
// and the deterministic ?shot= staging used for screenshots.
import {
  CFG, G, TEAMS, resetMatch, startEnd, scoreEnd, matchWinner,
  endComplete, counting, distToTee, stonesLeft, wx, wy, makeRng,
} from './state.js';
import { stepStone, collideStones, launch, anyMoving, outOfPlay, stoneSpeed } from './physics.js';
import { planShot, aiWantsSweep } from './ai.js';
import { render } from './render.js';
import { ensureAudio, setMuted, updateLoops, clack, uiClick, releaseWhoosh, cheer } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
G.shotMode = params.get('shot');
if (params.get('seed')) G.seed = parseInt(params.get('seed'), 10) || G.seed;
G.rng = makeRng(G.seed);

function say(msg) { G.commentary = msg; G.commentaryT = 0; }

// ------------------------------------------------------------- match flow
function startMatch() {
  G.rng = makeRng(G.seed + ((Math.random() * 1e6) | 0));
  resetMatch();
  G.hammer = 1; // Ember holds hammer first, so Aurora throws the opener
  startEnd();
  G.paused = false; G.help = false;
  beginTurn();
  say('First end. Aurora to throw — draw one to the button and set the tone.');
}

function beginTurn() {
  G.activeStone = null;
  G.sweeping = false;
  if (G.turn === 1) {
    G.mode = 'aiWait';
    G.aiTimer = 1.15;
    G.aiPlan = null;
  } else {
    G.mode = 'aim';
    G.aimAngle = 0;
  }
}

function deliver(team, angle, power, spin) {
  // Free-guard-zone snapshot: opponent guards may not be removed by
  // either of the first four stones of the end.
  G.fgzSnapshot = null;
  if (G.shotCount < 4) {
    const guards = G.stones.filter((s) => s.active && s.team !== team
      && s.x > CFG.hogX && s.x < CFG.teeX - CFG.houseR && Math.abs(s.y) < CFG.sheetHalf);
    if (guards.length) {
      G.fgzSnapshot = guards.map((s) => ({ stone: s, x: s.x, y: s.y }));
    }
  }
  G.preShot = {
    counting: counting(),
    oppInPlay: G.stones.filter((s) => s.active && s.team !== team).length,
    team,
  };
  const num = G.thrown[team] + 1;
  G.thrown[team]++;
  G.shotCount++;
  G.activeStone = launch(team, num, angle, power, spin);
  G.mode = 'sliding';
  releaseWhoosh();
}

function settleShot() {
  const shooter = G.activeStone;
  const team = shooter ? shooter.team : G.turn;

  // Free-guard rule: a protected guard knocked out of play is restored
  // and the delivered stone is removed.
  let fgzViolation = false;
  if (G.fgzSnapshot && shooter) {
    for (const snap of G.fgzSnapshot) {
      const g = snap.stone;
      const removed = !g.active || outOfPlay(g, false)
        || Math.abs(g.y) > CFG.sheetHalf - CFG.stoneR;
      if (removed && g.hit) {
        g.active = true; g.x = snap.x; g.y = snap.y; g.vx = 0; g.vy = 0;
        shooter.active = false;
        fgzViolation = true;
      }
    }
  }
  G.fgzSnapshot = null;

  let removedOpp = 0;
  for (const s of G.stones) {
    if (!s.active) continue;
    if (outOfPlay(s, s === shooter)) {
      s.active = false;
      if (s.team !== team) removedOpp++;
    }
    s.vx = 0; s.vy = 0; s.hit = false; s.thrown = false;
  }
  G.stones = G.stones.filter((s) => s.active);
  G.activeStone = null;
  G.sweeping = false;

  commentOnShot(team, shooter, removedOpp, fgzViolation);

  if (endComplete()) {
    const result = scoreEnd();
    if (G.end >= G.endsTotal) {
      G.winner = matchWinner();
      G.mode = 'matchOver';
      cheer(G.winner === 0);
      say(G.winner === -1 ? 'Honours even at the final bell.'
        : `${TEAMS[G.winner].name} lifts the Granite & Aurora trophy!`);
    } else {
      G.mode = 'endSummary';
      cheer(result.scorer === 0 && result.points >= 2);
    }
    return;
  }
  G.turn = 1 - G.turn;
  beginTurn();
}

function commentOnShot(team, shooter, removedOpp, fgzViolation) {
  const name = TEAMS[team].name;
  if (fgzViolation) {
    say('Free-guard zone! That guard was protected — it is restored and the delivered stone comes off.');
    return;
  }
  const c = counting();
  const shooterAlive = shooter && shooter.active;
  if (removedOpp >= 2) { say(`Double takeout! ${name} clears the house in one thunderous hit.`); return; }
  if (removedOpp === 1 && shooterAlive && distToTee(shooter) <= CFG.houseR) {
    say(`Hit and stick! ${name} removes the counter and stays for shot.`); return;
  }
  if (removedOpp === 1) { say(`Takeout! ${name} peels that stone clean out of the rings.`); return; }
  if (shooterAlive && c.shot === shooter && distToTee(shooter) < 0.45) {
    say(team === 0 ? 'Beautiful draw — right on the button! 🎯' : 'Ember buries one on the button. Pressure on.');
    return;
  }
  if (shooterAlive && c.shot === shooter) { say(`${name} sits shot rock in the house.`); return; }
  if (shooterAlive && shooter.x > CFG.hogX && shooter.x < CFG.teeX - CFG.houseR
      && Math.abs(shooter.y) < 0.8) {
    say(`${name} plants a centre guard in front of the house.`); return;
  }
  if (!shooterAlive) { say(`That one slides through — ${name} comes up empty.`); return; }
  if (c.team === team && c.points >= 2) { say(`${name} is counting ${c.points}. The skip is smiling.`); return; }
  say(team === 0 ? 'Stone is in play. Read the house and plan the next one.'
    : 'Ember leaves it there. Your move, skip.');
}

// ----------------------------------------------------------------- update
function playerSweeping() {
  return !!(G.keys['s'] || G.mouse.down || G.mouse.moved > 26);
}

function updateSliding(dt) {
  const scaled = dt * CFG.timeScale;
  const steps = 4;
  const h = scaled / steps;
  const stone = G.activeStone;
  const aiStone = stone && stone.team === 1;
  G.sweeping = !!(stone && stone.active && stoneSpeed(stone) > 0.25
    && (aiStone ? aiWantsSweep(stone, G.aiPlan) : playerSweeping()));
  if (G.sweeping) G.sweepPhase += dt;

  for (let i = 0; i < steps; i++) {
    for (const s of G.stones) {
      if (s.active && stoneSpeed(s) > 0) stepStone(s, h, G.sweeping && s === stone);
    }
    const events = collideStones(G.stones);
    for (const ev of events) {
      if (ev.strength > 0.04) {
        clack(ev.strength);
        G.shake = Math.min(5, ev.strength * 5);
        spawnParticles(ev.x, ev.y, 6 + ev.strength * 14, 0.7);
      }
    }
  }

  if (stone && stone.active) {
    const speed = stoneSpeed(stone);
    if (G.sweeping && speed > 0.3) {
      const ux = stone.vx / speed, uy = stone.vy / speed;
      G.brushTrail.push({ x: stone.x + ux * 0.36, y: stone.y + uy * 0.36, a: 1 });
      if (G.brushTrail.length > 420) G.brushTrail.splice(0, G.brushTrail.length - 420);
      if (Math.random() < 0.75) {
        spawnParticles(stone.x + ux * 0.4, stone.y + uy * 0.4, 2, 0.35);
      }
    }
    if (speed > 1.2 && Math.random() < 0.3) {
      spawnParticles(stone.x - stone.vx / speed * CFG.stoneR, stone.y, 1, 0.2);
    }
  }

  if (!anyMoving(G.stones)) settleShot();
}

function spawnParticles(x, y, n, spread) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * spread * 2,
      vy: (Math.random() - 0.5) * spread * 2,
      life: 0.5 + Math.random() * 0.6,
      size: 1.2 + Math.random() * 2.4,
    });
  }
  if (G.particles.length > 260) G.particles.splice(0, G.particles.length - 260);
}

function update(dt) {
  G.time += dt;
  G.commentaryT += dt;
  G.shake *= Math.pow(0.001, dt);
  G.mouse.moved *= Math.pow(0.02, dt);
  for (const p of G.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.4;
  }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const t of G.brushTrail) t.a -= dt * 0.045;
  G.brushTrail = G.brushTrail.filter((t) => t.a > 0.02);

  if (G.paused || G.help || G.shotMode) { updateLoops(0, false); return; }

  if (G.mode === 'charging') {
    G.power += G.chargeDir * dt * 58;
    if (G.power >= 100) { G.power = 100; G.chargeDir = -1; }
    if (G.power <= 16) { G.power = 16; G.chargeDir = 1; }
  } else if (G.mode === 'aiWait') {
    G.aiTimer -= dt;
    if (G.aiTimer <= 0 && !G.aiPlan) {
      G.aiPlan = planShot();
      say(G.aiPlan.note);
      G.aiTimer = 0.85;
    } else if (G.aiTimer <= 0 && G.aiPlan) {
      const plan = G.aiPlan;
      deliver(1, plan.angle, plan.power, plan.spin);
    }
  } else if (G.mode === 'sliding') {
    updateSliding(dt);
  }

  if (G.mode === 'aim' || G.mode === 'charging') {
    if (G.keys['arrowleft'] || G.keys['a']) G.aimAngle -= dt * 0.055;
    if (G.keys['arrowright'] || G.keys['d']) G.aimAngle += dt * 0.055;
    G.aimAngle = Math.max(-0.17, Math.min(0.17, G.aimAngle));
  }

  const fastest = G.stones.reduce((m, s) => Math.max(m, s.active ? stoneSpeed(s) : 0), 0);
  updateLoops(G.mode === 'sliding' ? fastest : 0, G.sweeping);
}

// ------------------------------------------------------------------ input
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * 1280,
    y: ((e.clientY - r.top) / r.height) * 800,
  };
}

canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  G.mouse.moved += Math.hypot(p.x - G.mouse.x, p.y - G.mouse.y);
  G.mouse.x = p.x; G.mouse.y = p.y;
  if ((G.mode === 'aim' || G.mode === 'charging') && G.turn === 0 && !G.paused && !G.help) {
    const dx = wx(p.x) - CFG.hackX;
    if (dx > 1.2) {
      G.aimAngle = Math.max(-0.17, Math.min(0.17, Math.atan2(wy(p.y), dx)));
    }
  }
});

canvas.addEventListener('mousedown', (e) => {
  ensureAudio();
  const p = canvasPos(e);
  G.mouse.x = p.x; G.mouse.y = p.y; G.mouse.down = true;
  const btn = [...G.buttons].reverse().find((b) =>
    p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (btn) { handleAction(btn.action); return; }
  if (G.mode === 'aim' && G.turn === 0 && !G.paused && !G.help) startCharge();
});

window.addEventListener('mouseup', () => {
  G.mouse.down = false;
  if (G.mode === 'charging') releaseCharge();
});

function startCharge() {
  G.mode = 'charging';
  G.power = 16;
  G.chargeDir = 1;
}

function releaseCharge() {
  if (G.mode !== 'charging') return;
  deliver(0, G.aimAngle, G.power, G.spin);
}

function handleAction(action) {
  uiClick();
  if (action.startsWith('diff:')) G.difficulty = parseInt(action.slice(5), 10);
  else if (action.startsWith('ends:')) G.endsTotal = parseInt(action.slice(5), 10);
  else if (action === 'start') startMatch();
  else if (action === 'menu') { G.mode = 'menu'; G.paused = false; stageBackdrop(); }
  else if (action === 'help') G.help = !G.help;
  else if (action === 'pause') { if (G.mode !== 'menu') G.paused = !G.paused; }
  else if (action === 'mute') { ensureAudio(); setMuted(!G.muted); }
  else if (action === 'restart') startMatch();
  else if (action === 'nextEnd') {
    G.end++;
    startEnd();
    beginTurn();
    say(`End ${G.end}. ${TEAMS[1 - G.hammer].name} throws first; hammer with ${TEAMS[G.hammer].name}.`);
  }
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  ensureAudio();
  G.keys[k] = true;
  if (e.repeat) return;
  if (k === 'q') G.spin = -1;
  else if (k === 'e') G.spin = 1;
  else if (k === 'm') setMuted(!G.muted);
  else if (k === 'p' || k === 'escape') { if (G.help) G.help = false; else if (G.mode !== 'menu') G.paused = !G.paused; }
  else if (k === 'h') G.help = !G.help;
  else if (k === 'r' && G.mode !== 'menu') startMatch();
  else if (k === ' ' && G.mode === 'aim' && G.turn === 0 && !G.paused && !G.help) startCharge();
  else if (k === 'enter') {
    if (G.mode === 'menu' || G.mode === 'matchOver') startMatch();
    else if (G.mode === 'endSummary') handleAction('nextEnd');
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  G.keys[k] = false;
  if (k === ' ' && G.mode === 'charging') releaseCharge();
});

// ------------------------------------------------------ screenshot staging
function addStone(team, num, x, y, rot = 0.5) {
  const s = { x, y, vx: 0, vy: 0, spin: 1, rot, team, num, active: true, hit: false, thrown: false };
  G.stones.push(s);
  return s;
}

function houseScene() {
  // A busy house: counters, wings, a guard and a corner stone.
  addStone(0, 3, CFG.teeX - 0.32, -0.28, 0.7);
  addStone(1, 4, CFG.teeX + 0.55, 0.42, 2.2);
  addStone(0, 5, CFG.teeX + 0.18, -1.05, 1.4);
  addStone(1, 2, CFG.teeX - 1.25, 0.85, 0.2);
  addStone(0, 6, CFG.teeX - 1.7, -0.55, 2.9);
  addStone(1, 6, CFG.teeX + 1.35, -0.95, 1.1);
  addStone(0, 2, CFG.teeX - CFG.houseR - 1.15, -0.85, 0.4); // offset guard
  addStone(1, 7, CFG.teeX + 0.95, 1.45, 2.6);
}

function faintTrail() {
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    G.brushTrail.push({
      x: 9.5 + t * 6.4,
      y: -0.9 + Math.sin(t * 2.4) * 0.55 + t * 0.55,
      a: 0.25 + t * 0.5,
    });
  }
}

function stageBackdrop() {
  G.stones = []; G.brushTrail = [];
  G.end = 1; G.hammer = 1; G.turn = 0;
  G.thrown = [0, 0]; G.totals = [0, 0]; G.endScores = [];
  houseScene();
  faintTrail();
}

function stageShot(kind) {
  G.endsTotal = 6;
  G.difficulty = 2;
  if (kind === 'cover') {
    G.mode = 'menu';
    G.end = 4; G.hammer = 0; G.turn = 0;
    G.totals = [5, 3];
    G.endScores = [{ a: 2, e: 0 }, { a: 0, e: 3 }, { a: 3, e: 0 }];
    G.thrown = [5, 5];
    houseScene(); faintTrail();
    say('Championship final — Aurora leads Ember five-three in the fourth.');
  } else if (kind === 'play') {
    G.mode = 'aim';
    G.end = 4; G.hammer = 0; G.turn = 0;
    G.totals = [5, 3];
    G.endScores = [{ a: 2, e: 0 }, { a: 0, e: 3 }, { a: 3, e: 0 }];
    G.thrown = [5, 6];
    G.aimAngle = 0; G.power = 58; G.spin = 1;
    houseScene(); faintTrail();
    say('Aurora counting one, hammer in hand — the ghost line curls to the button for two.');
  } else if (kind === 'sweep') {
    G.mode = 'sliding';
    G.end = 5; G.hammer = 1; G.turn = 0;
    G.totals = [5, 5];
    G.endScores = [{ a: 2, e: 0 }, { a: 0, e: 1 }, { a: 3, e: 0 }, { a: 0, e: 4 }];
    G.thrown = [6, 6];
    houseScene();
    const stone = addStone(0, 7, 12.35, -0.42, 1.2);
    stone.vx = 2.1; stone.vy = 0.12; stone.spin = 1;
    G.activeStone = stone;
    G.sweeping = true;
    G.sweepPhase = 0.32;
    // Long polished brush trail curving in behind the stone.
    for (let i = 0; i < 90; i++) {
      const t = i / 89;
      G.brushTrail.push({
        x: 6.9 + t * 5.6,
        y: 0.85 - t * 1.05 + Math.sin(t * 5.2) * 0.16,
        a: 0.35 + t * 0.65,
      });
    }
    spawnParticles(12.8, -0.35, 26, 0.5);
    say('Sweep! Sweep! The sweepers are carrying it all the way to the house…');
  } else if (kind === 'result') {
    G.mode = 'endSummary';
    G.end = 4; G.hammer = 1; G.turn = 0;
    G.totals = [7, 3];
    G.endScores = [{ a: 2, e: 0 }, { a: 0, e: 3 }, { a: 3, e: 0 }, { a: 2, e: 0 }];
    G.thrown = [8, 8];
    G.endResult = { scorer: 0, points: 2, blank: false };
    houseScene(); faintTrail();
    say('Aurora scores two in the fourth — the arena is on its feet!');
  }
}

// -------------------------------------------------------------------- boot
if (G.shotMode) stageShot(G.shotMode);
else { G.mode = 'menu'; stageBackdrop(); }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
