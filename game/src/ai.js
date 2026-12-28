// ai.js — the Ember skip. Reads the house, picks a call (draw, guard,
// takeout, freeze), then searches angle/power/spin with the same physics
// the player gets, and finally adds human error scaled by difficulty.
import { CFG, G, DIFFICULTIES, distToTee, counting, stonesLeft } from './state.js';
import { simulate } from './physics.js';

const AI = 1;

function gauss(rng) {
  // Box-Muller, one sample.
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Decide what shot to attempt. Returns {kind, target:{x,y}, note}.
export function chooseCall() {
  const mine = G.stones.filter((s) => s.active && s.team === AI);
  const theirs = G.stones.filter((s) => s.active && s.team !== AI);
  const c = counting();
  const left = stonesLeft(AI);
  const lastStone = left === 1;
  const hasHammer = G.hammer === AI;
  const oppShot = c.team === 0 ? c.shot : null;
  const myShot = c.team === AI ? c.shot : null;

  // Opponent counting: peel it out when it matters — late in the end,
  // when they sit two, or whenever we lack the hammer and must blank.
  if (oppShot && (lastStone || c.points >= 2 || left <= 3 || !hasHammer)) {
    // A guard parked in front of their shot stone has to go first.
    const guard = theirs.find((s) =>
      s !== oppShot && s.x < CFG.teeX - CFG.houseR && Math.abs(s.y - oppShot.y) < 0.55 && s.x > CFG.hogX);
    if (guard && !lastStone) {
      return { kind: 'takeout', target: { x: guard.x, y: guard.y }, note: 'Ember calls the peel on the guard.' };
    }
    return { kind: 'takeout', target: { x: oppShot.x, y: oppShot.y }, note: 'Ember is going for the takeout!' };
  }

  // We hold shot rock: protect it with a centre guard.
  if (myShot && left > 1) {
    const gy = Math.max(-1.1, Math.min(1.1, myShot.y * 0.75));
    return {
      kind: 'draw',
      target: { x: CFG.teeX - CFG.houseR - 1.15, y: gy },
      note: 'Ember throws a guard to protect shot rock.',
    };
  }

  // Opponent guarding the middle but nothing counting: draw around it.
  const centreGuard = theirs.find((s) =>
    s.x > CFG.hogX && s.x < CFG.teeX - CFG.houseR && Math.abs(s.y) < 0.6);
  if (centreGuard && !oppShot) {
    const side = centreGuard.y >= 0 ? -1 : 1;
    return {
      kind: 'draw',
      target: { x: CFG.teeX - 0.25, y: side * 0.95 },
      note: 'Ember draws around the guard, looking for the wing.',
    };
  }

  // Freeze onto their stone when it sits deep and we have stones to spare.
  if (oppShot && oppShot.x > CFG.teeX + 0.5 && left >= 4) {
    return {
      kind: 'draw',
      target: { x: oppShot.x - CFG.stoneR * 2 - 0.04, y: oppShot.y },
      note: 'Ember tries the freeze, right on top of it.',
    };
  }

  // Default: draw to the button — a touch heavy with hammer on the last
  // stone, a touch light (front of the tee) when playing without it.
  const depth = lastStone && hasHammer ? 0.15 : (hasHammer ? -0.1 : -0.55);
  const wing = (G.rng() - 0.5) * 0.7;
  return {
    kind: 'draw',
    target: { x: CFG.teeX + depth, y: wing },
    note: lastStone ? 'Last stone of the end for Ember…' : 'Ember draws toward the button.',
  };
}

// Search the delivery that best achieves the call, then add error.
export function planShot() {
  const call = chooseCall();
  const resting = G.stones.filter((s) => s.active);
  const diff = DIFFICULTIES[G.difficulty];
  let best = null;

  const score = (sim) => {
    if (call.kind === 'takeout') {
      if (sim.firstHit) {
        const dx = sim.firstHit.stone.x - call.target.x;
        const dy = sim.firstHit.stone.y - call.target.y;
        const onTarget = Math.hypot(dx, dy) < 0.3;
        // Reward hitting the right stone hard and staying in the rings.
        return (onTarget ? -10 : -2) - sim.firstHit.impactSpeed * 1.4
          + Math.hypot(sim.end.x - CFG.teeX, sim.end.y) * 0.15;
      }
      return sim.closest * 3; // missed everything: how close did we pass?
    }
    // Draw: finish near the target without crashing into stones.
    const d = Math.hypot(sim.end.x - call.target.x, sim.end.y - call.target.y);
    return d + (sim.firstHit ? 1.6 : 0);
  };

  const search = (a0, a1, aStep, p0, p1, pStep) => {
    for (const spin of [1, -1]) {
      for (let a = a0; a <= a1; a += aStep) {
        for (let p = p0; p <= p1; p += pStep) {
          const sim = simulate(a, p, spin, resting, { target: call.target });
          const s = score(sim);
          if (!best || s < best.score) best = { angle: a, power: p, spin, score: s };
        }
      }
    }
  };

  const deg = Math.PI / 180;
  search(-6.5 * deg, 6.5 * deg, 0.65 * deg, 34, 96, 3.1);
  if (best) {
    const a = best.angle, p = best.power;
    search(a - 0.7 * deg, a + 0.7 * deg, 0.14 * deg, p - 3.2, p + 3.2, 0.64);
  }

  // Human hands: error grows as difficulty drops.
  const angle = best.angle + gauss(G.rng) * diff.angleErr * deg;
  const power = Math.max(18, Math.min(100, best.power + gauss(G.rng) * diff.powerErr));
  return { angle, power, spin: best.spin, kind: call.kind, note: call.note, target: call.target };
}

// Should the AI sweep its own stone right now? Sweep when the stone is
// tracking short of the call or curling away from the target line.
export function aiWantsSweep(stone, plan) {
  if (!plan || !stone) return false;
  const diff = DIFFICULTIES[G.difficulty];
  if (G.rng() > diff.sweepSkill) return false;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.25) return false;
  if (plan.kind === 'takeout') return stone.x < plan.target.x - 3 && speed < 2.6;
  // Project the resting point with plain friction; sweep if short.
  const stopX = stone.x + (stone.vx * speed) / (2 * CFG.friction);
  return stopX < plan.target.x - 0.25;
}
