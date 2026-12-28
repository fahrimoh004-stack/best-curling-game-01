// physics.js — stone motion: friction, curl, sweeping, collisions.
// The same integrator drives live play, the aim ghost-path and the AI's
// shot search, so what the player previews is what the ice delivers.
import { CFG, G } from './state.js';

export function powerToSpeed(power) {
  return 2.1 + (power / 100) * 4.9; // 2.1 .. 7.0 m/s
}

// Advance one stone by dt. `sweeping` only matters for the thrown stone
// while it is still the "live" one; struck stones just roll out.
export function stepStone(s, dt, sweeping) {
  const speed = Math.hypot(s.vx, s.vy);
  if (speed <= 0) return 0;
  const ux = s.vx / speed, uy = s.vy / speed;

  // Curl: lateral acceleration, stronger as the stone slows (the classic
  // late break). Sweeping straightens the line as well as extending it.
  const curlK = CFG.curlBase * Math.min(1.7, Math.max(0.45, 2.3 / (speed + 0.7)));
  const curl = s.spin * curlK * (sweeping ? 0.32 : 1);
  // Perpendicular to travel, rotated toward +y (down-screen) for spin +1.
  s.vx += -uy * curl * dt;
  s.vy += ux * curl * dt;

  const friction = sweeping ? CFG.sweptFriction : CFG.friction;
  const newSpeed = Math.max(0, speed - friction * dt);
  if (newSpeed === 0) { s.vx = 0; s.vy = 0; return 0; }
  const k = newSpeed / speed;
  s.vx *= k; s.vy *= k;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.rot += s.spin * dt * (0.55 + speed * 0.12);
  return newSpeed;
}

// Resolve overlaps between every pair of active stones. Equal masses,
// near-elastic: a square hit transfers almost all the pace (takeout),
// a glancing hit rolls both stones aside (raise / tick / freeze play).
// Returns a list of impact events {x, y, strength, a, b} for sound/particles.
export function collideStones(stones) {
  const events = [];
  const minD = CFG.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= minD || d === 0) continue;
      dx /= d; dy /= d;
      const overlap = (minD - d) / 2;
      a.x -= dx * overlap; a.y -= dy * overlap;
      b.x += dx * overlap; b.y += dy * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * dx + rvy * dy;
      if (along < 0) {
        const impulse = (-(1 + CFG.restitution) * along) / 2;
        a.vx -= impulse * dx; a.vy -= impulse * dy;
        b.vx += impulse * dx; b.vy += impulse * dy;
        // A whisper of spin transfer so struck stones curl as they roll.
        a.spin = a.spin * 0.7 + b.spin * 0.3;
        b.spin = b.spin * 0.7 + a.spin * 0.3;
        a.hit = true; b.hit = true;
        events.push({
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          strength: Math.min(1, -along / 3.2), a, b,
        });
      }
    }
  }
  return events;
}

export function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }

export function anyMoving(stones) {
  return stones.some((s) => s.active && stoneSpeed(s) > 0.012);
}

// Is a stone out of play once everything stops? Past the back line,
// off the side boards, or (for a stone that never touched anything)
// short of the hog line.
export function outOfPlay(s, wasThrown) {
  if (Math.abs(s.y) > CFG.sheetHalf - CFG.stoneR * 0.4) return true;
  if (s.x - CFG.stoneR > CFG.backX) return true;
  if (s.x < CFG.sheetMinX) return true;
  if (wasThrown && !s.hit && s.x + CFG.stoneR < CFG.hogX) return true;
  return false;
}

// Dry-run a delivery against a snapshot of the stones in play.
// Used for the player's ghost path and the AI's search. The thrown
// stone is simulated fully (friction + curl); contact with a resting
// stone is reported (firstHit) and the run stops there for takeouts,
// or continues with a simple momentum exchange when `full` is set.
export function simulate(angle, power, spin, resting, opts = {}) {
  const speed = powerToSpeed(power);
  const s = {
    x: CFG.hackX, y: 0,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    spin, rot: 0, active: true, hit: false,
  };
  const clones = resting.map((r) => ({ ...r, vx: 0, vy: 0, hit: false }));
  const path = [];
  let firstHit = null;
  let closest = Infinity;
  const dt = 1 / 90;
  const swept = !!opts.swept;
  for (let t = 0; t < 14; t += dt) {
    stepStone(s, dt, swept && stoneSpeed(s) > 0.4);
    if (opts.path && (path.length === 0 || t - path[path.length - 1].t > 0.09)) {
      path.push({ x: s.x, y: s.y, t });
    }
    if (opts.target) {
      const d = Math.hypot(s.x - opts.target.x, s.y - opts.target.y);
      if (d < closest) closest = d;
    }
    let touched = false;
    for (const c of clones) {
      if (!c.active) continue;
      const d = Math.hypot(c.x - s.x, c.y - s.y);
      if (d < CFG.stoneR * 2) {
        if (!firstHit) {
          firstHit = { stone: c, impactSpeed: stoneSpeed(s), x: s.x, y: s.y };
        }
        touched = true;
        if (!opts.full) return { end: { x: s.x, y: s.y }, path, firstHit, closest };
      }
    }
    if (touched && opts.full) collideStones([s, ...clones]);
    if (stoneSpeed(s) <= 0.01) break;
    if (s.x > CFG.sheetMaxX || Math.abs(s.y) > CFG.sheetHalf + 0.4) break;
  }
  return { end: { x: s.x, y: s.y }, path, firstHit, closest };
}

// Spawn a thrown stone into the live game.
export function launch(team, num, angle, power, spin) {
  const speed = powerToSpeed(power);
  const s = {
    x: CFG.hackX, y: 0,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    spin, rot: 0, team, num, active: true, hit: false, thrown: true,
    trail: [],
  };
  G.stones.push(s);
  return s;
}
