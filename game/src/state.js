// state.js — sheet geometry, teams, and the whole match state for
// Granite & Aurora. Pure data + small rule helpers; no rendering here.

// World units are metres. x runs down the sheet (hack -> house),
// y is lateral, positive toward the bottom of the screen.
export const CFG = {
  sheetHalf: 3.4,          // half width of the playing surface
  sheetMinX: -0.7,
  sheetMaxX: 20.35,
  hackX: 0.6,              // release point
  hogX: 6.4,               // far hog line
  teeX: 16.8,              // centre of the house
  houseR: 2.3,             // outer (12-foot) ring radius, stylised large
  backX: 19.3,             // back line
  stoneR: 0.24,
  stonesPerEnd: 8,
  friction: 0.75,          // m/s^2 rolling resistance on unswept ice
  sweptFriction: 0.47,     // ... while the sweepers are working
  curlBase: 0.058,         // lateral curl acceleration scale
  restitution: 0.93,       // stone-on-stone bounciness
  timeScale: 1.28,         // gentle fast-forward so an end keeps moving
  // world -> pixels (canvas is 1280x800)
  scale: 54,
  originX: 64,
  originY: 374,
};

export const TEAMS = [
  { name: 'AURORA', short: 'AUR', handle: '#0fb5a3', handleDark: '#067a6d', glow: 'rgba(20,220,195,.55)' },
  { name: 'EMBER',  short: 'EMB', handle: '#f4503c', handleDark: '#b02a1c', glow: 'rgba(255,110,80,.55)' },
];

export const DIFFICULTIES = [
  { id: 'club',  label: 'Club',         angleErr: 0.95, powerErr: 4.2, sweepSkill: 0.45 },
  { id: 'pro',   label: 'Pro',          angleErr: 0.48, powerErr: 2.3, sweepSkill: 0.7 },
  { id: 'champ', label: 'Championship', angleErr: 0.24, powerErr: 1.15, sweepSkill: 0.92 },
];

export function px(x) { return CFG.originX + x * CFG.scale; }
export function py(y) { return CFG.originY + y * CFG.scale; }
export function wx(p) { return (p - CFG.originX) / CFG.scale; }
export function wy(p) { return (p - CFG.originY) / CFG.scale; }

// Deterministic RNG (mulberry32) so ?seed= shots and AI games reproduce.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const G = {
  mode: 'menu',            // menu | aim | charging | sliding | aiWait | endSummary | matchOver
  paused: false,
  help: false,
  difficulty: 1,           // index into DIFFICULTIES (Pro)
  endsTotal: 6,
  end: 1,
  hammer: 0,               // team throwing last this end (player starts with it)
  turn: 1,                 // team to throw next
  stones: [],              // every stone currently in play
  thrown: [0, 0],          // stones thrown this end, per team
  endScores: [],           // [{a: n, e: n}, ...] completed ends
  totals: [0, 0],
  aimAngle: 0,             // radians relative to +x axis
  spin: 1,                 // +1 curls clockwise (down-screen), -1 the other way
  power: 58,               // 0..100
  chargeDir: 1,
  activeStone: null,       // the stone currently sliding
  sweeping: false,
  sweepPhase: 0,           // brush oscillation animation
  brushTrail: [],          // {x, y, a} polished-ice marks left by sweeping
  particles: [],
  commentary: 'Welcome to the arena. The ice is keen and the house is waiting.',
  commentaryT: 0,
  lastShotNote: '',
  shotCount: 0,            // stones thrown this end (for the free-guard rule)
  aiTimer: 0,
  aiPlan: null,
  endResult: null,         // {scorer, points, blank}
  winner: null,
  muted: false,
  time: 0,
  buttons: [],             // clickable rects rebuilt every frame by render
  mouse: { x: 640, y: 374, down: false, moved: 0 },
  keys: {},
  shotMode: null,          // ?shot=cover|play|sweep|result screenshot staging
  seed: 20261229,
  rng: makeRng(20261229),
  shake: 0,
  fgzSnapshot: null,       // free-guard-zone restore data
};

export function resetMatch() {
  G.end = 1;
  G.hammer = 0;
  G.totals = [0, 0];
  G.endScores = [];
  G.winner = null;
  startEnd();
}

export function startEnd() {
  G.stones = [];
  G.thrown = [0, 0];
  G.shotCount = 0;
  G.activeStone = null;
  G.brushTrail = [];
  G.particles = [];
  G.endResult = null;
  G.turn = 1 - G.hammer;   // the team without hammer throws first
  G.aimAngle = 0;
  G.power = 58;
  G.spin = 1;
}

export function stonesLeft(team) {
  return CFG.stonesPerEnd - G.thrown[team];
}

export function endComplete() {
  return G.thrown[0] >= CFG.stonesPerEnd && G.thrown[1] >= CFG.stonesPerEnd;
}

export function distToTee(s) {
  return Math.hypot(s.x - CFG.teeX, s.y);
}

// Stones counting right now: closest team, and how many of theirs beat
// the opponent's best. Only stones touching the house can count.
export function counting() {
  const inHouse = G.stones
    .filter((s) => s.active && distToTee(s) <= CFG.houseR + CFG.stoneR)
    .sort((a, b) => distToTee(a) - distToTee(b));
  if (!inHouse.length) return { team: -1, points: 0, shot: null };
  const team = inHouse[0].team;
  const oppBest = inHouse.find((s) => s.team !== team);
  const limit = oppBest ? distToTee(oppBest) : Infinity;
  const points = inHouse.filter((s) => s.team === team && distToTee(s) < limit).length;
  return { team, points, shot: inHouse[0] };
}

// Score the finished end, update totals, decide next hammer.
// Returns {scorer, points, blank} (scorer -1 on a blank end).
export function scoreEnd() {
  const c = counting();
  const rec = { a: 0, e: 0 };
  if (c.team === 0) rec.a = c.points;
  if (c.team === 1) rec.e = c.points;
  G.endScores.push(rec);
  G.totals[0] += rec.a;
  G.totals[1] += rec.e;
  const result = { scorer: c.team, points: c.points, blank: c.team === -1 };
  if (!result.blank) G.hammer = 1 - c.team; // blank end: hammer stays put
  G.endResult = result;
  return result;
}

export function matchWinner() {
  if (G.totals[0] === G.totals[1]) return -1;
  return G.totals[0] > G.totals[1] ? 0 : 1;
}
