// render.js — all drawing. A pre-rendered static layer (arena, stands,
// pebbled ice, lines, house) sits under dynamic brush trails, stones,
// sweepers, the aim ghost-path, HUD and panels. Canvas is 1280x800.
import { CFG, G, TEAMS, DIFFICULTIES, px, py, counting, stonesLeft, makeRng } from './state.js';
import { simulate } from './physics.js';

const W = 1280, H = 800;
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, Roboto, Helvetica, Arial, sans-serif';
let staticLayer = null;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, font, color, align = 'left', baseline = 'middle') {
  ctx.font = font; ctx.fillStyle = color;
  ctx.textAlign = align; ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

export function button(ctx, x, y, w, h, label, action, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  const active = !!opts.active;
  ctx.save();
  rr(ctx, x, y, w, h, 9);
  ctx.fillStyle = active ? 'rgba(15,181,163,.92)' : hover ? 'rgba(70,130,190,.92)' : 'rgba(24,44,74,.92)';
  ctx.fill();
  ctx.strokeStyle = active ? '#8ff5e4' : 'rgba(150,200,255,.55)';
  ctx.lineWidth = 1.4; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.font || `600 ${opts.size || 17}px ${SANS}`,
    active ? '#04241f' : '#eaf4ff', 'center');
  ctx.restore();
  G.buttons.push({ x, y, w, h, action });
}

// ---------------------------------------------------------------- static
function buildStatic() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rng = makeRng(987654);

  // Arena darkness with a cold glow over the sheet.
  const bg = ctx.createRadialGradient(640, 374, 120, 640, 400, 900);
  bg.addColorStop(0, '#16283f'); bg.addColorStop(0.55, '#0b1728'); bg.addColorStop(1, '#04090f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  // Light cones from the rafters.
  for (const lx of [240, 520, 800, 1060]) {
    const cone = ctx.createLinearGradient(lx, 96, lx, 580);
    cone.addColorStop(0, 'rgba(190,225,255,.13)');
    cone.addColorStop(1, 'rgba(190,225,255,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(lx - 26, 96); ctx.lineTo(lx + 26, 96);
    ctx.lineTo(lx + 190, 590); ctx.lineTo(lx - 190, 590);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(220,240,255,.85)';
    ctx.beginPath(); ctx.arc(lx, 100, 5, 0, Math.PI * 2); ctx.fill();
  }

  drawStands(ctx, rng, 108, 178);   // far stand
  drawStands(ctx, rng, 566, 612);   // near stand (shorter)

  // Banners over the far stand.
  banner(ctx, 150, 116, 'AURORA', TEAMS[0].handle);
  banner(ctx, 980, 116, 'EMBER', TEAMS[1].handle);
  text(ctx, '✦  CHAMPIONSHIP FINAL  ✦', 640, 128, `700 17px ${SANS}`, 'rgba(210,230,255,.8)', 'center');

  drawSheet(ctx, rng);
  return c;
}

function banner(ctx, x, y, label, color) {
  ctx.save();
  rr(ctx, x, y, 150, 30, 5);
  ctx.fillStyle = 'rgba(8,18,34,.88)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, label, x + 75, y + 16, `800 17px ${SANS}`, color, 'center');
  ctx.restore();
}

function drawStands(ctx, rng, y0, y1) {
  ctx.fillStyle = 'rgba(10,20,38,.9)';
  ctx.fillRect(0, y0, W, y1 - y0);
  const palette = ['#7d93b2', '#a8bdd6', '#5d7a9e', '#c4cfdd', '#8fa5c0', '#b08968', '#6b8f8a', '#9e6b6b'];
  for (let y = y0 + 8; y < y1 - 4; y += 11) {
    for (let x = 8 + rng() * 8; x < W - 6; x += 13) {
      if (rng() < 0.14) continue; // empty seat
      ctx.fillStyle = palette[(rng() * palette.length) | 0];
      ctx.globalAlpha = 0.35 + rng() * 0.5;
      ctx.beginPath(); ctx.arc(x, y + rng() * 3, 3.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x - 3.4, y + 3, 6.8, 4.5);
    }
  }
  ctx.globalAlpha = 1;
}

function drawSheet(ctx, rng) {
  const x0 = px(CFG.sheetMinX), x1 = px(CFG.sheetMaxX);
  const y0 = py(-CFG.sheetHalf), y1 = py(CFG.sheetHalf);

  // Boards / surround.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 10;
  rr(ctx, x0 - 14, y0 - 14, x1 - x0 + 28, y1 - y0 + 28, 16);
  ctx.fillStyle = '#123a63'; ctx.fill();
  ctx.restore();
  rr(ctx, x0 - 14, y0 - 14, x1 - x0 + 28, y1 - y0 + 28, 16);
  ctx.strokeStyle = 'rgba(140,200,255,.5)'; ctx.lineWidth = 2; ctx.stroke();
  // Sponsor strip on the boards.
  text(ctx, 'make.fun', px(3.4), y0 - 7, `700 11px ${SANS}`, 'rgba(190,225,255,.75)', 'center');
  text(ctx, 'make.fun', px(11.5), y1 + 8, `700 11px ${SANS}`, 'rgba(190,225,255,.75)', 'center');
  text(ctx, 'GRANITE & AURORA', px(18.6), y0 - 7, `700 11px ${SANS}`, 'rgba(190,225,255,.6)', 'center');

  // Ice.
  const ice = ctx.createLinearGradient(x0, y0, x1, y1);
  ice.addColorStop(0, '#dfeefb'); ice.addColorStop(0.45, '#cfe6f8');
  ice.addColorStop(0.8, '#e6f3fd'); ice.addColorStop(1, '#d4e9f9');
  rr(ctx, x0, y0, x1 - x0, y1 - y0, 8);
  ctx.fillStyle = ice; ctx.fill();
  ctx.save();
  rr(ctx, x0, y0, x1 - x0, y1 - y0, 8); ctx.clip();

  // Pebble texture + faint skate/sweep sheen bands.
  for (let i = 0; i < 5200; i++) {
    const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(140,180,220,.35)';
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.05 + rng() * 0.07})`;
    ctx.lineWidth = 5 + rng() * 16;
    ctx.beginPath();
    const y = y0 + rng() * (y1 - y0);
    ctx.moveTo(x0, y);
    ctx.bezierCurveTo(x0 + 380, y + (rng() - 0.5) * 46, x1 - 380, y + (rng() - 0.5) * 46, x1, y + (rng() - 0.5) * 30);
    ctx.stroke();
  }

  const line = (x, color, wdt, dash) => {
    ctx.strokeStyle = color; ctx.lineWidth = wdt;
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(px(x), y0 + 3); ctx.lineTo(px(x), y1 - 3); ctx.stroke();
    ctx.setLineDash([]);
  };
  // Centre line (lengthwise).
  ctx.strokeStyle = 'rgba(40,90,160,.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x0 + 4, py(0)); ctx.lineTo(x1 - 4, py(0)); ctx.stroke();

  line(CFG.hackX, 'rgba(40,90,160,.55)', 2.5);          // hack line
  line(CFG.hogX, 'rgba(214,48,49,.85)', 7);             // hog line
  line(CFG.teeX, 'rgba(40,90,160,.5)', 2.5);            // tee line
  line(CFG.backX, 'rgba(40,90,160,.65)', 3.5);          // back line
  text(ctx, 'HOG LINE', px(CFG.hogX), y0 + 16, `700 11px ${SANS}`, 'rgba(180,40,40,.75)', 'center');
  text(ctx, 'BACK LINE', px(CFG.backX), y1 - 14, `700 11px ${SANS}`, 'rgba(40,90,160,.7)', 'center');

  drawHouse(ctx);
  drawHack(ctx);
  ctx.restore();

  // Side lines.
  ctx.strokeStyle = 'rgba(40,90,160,.55)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x0 + 4, y0 + 3); ctx.lineTo(x1 - 4, y0 + 3);
  ctx.moveTo(x0 + 4, y1 - 3); ctx.lineTo(x1 - 4, y1 - 3);
  ctx.stroke();
}

function drawHouse(ctx) {
  const cx = px(CFG.teeX), cy = py(0), R = CFG.houseR * CFG.scale;
  const rings = [
    [R, '#1d5fb8'], [R * 0.66, '#f4f9ff'], [R * 0.4, '#d63a2f'], [R * 0.17, '#f4f9ff'],
  ];
  ctx.save();
  ctx.shadowColor = 'rgba(20,60,110,.35)'; ctx.shadowBlur = 16;
  for (const [r, col] of rings) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
  }
  ctx.restore();
  for (const [r] of rings) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(20,50,90,.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  // Button + tee cross.
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#123a63'; ctx.fill();
  ctx.strokeStyle = 'rgba(18,58,99,.65)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy); ctx.lineTo(cx + 16, cy);
  ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 16);
  ctx.stroke();
}

function drawHack(ctx) {
  // Two rubber footholds the thrower pushes from.
  for (const dy of [-0.34, 0.34]) {
    rr(ctx, px(CFG.hackX) - 22, py(dy) - 8, 30, 16, 5);
    ctx.fillStyle = '#22364f'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  text(ctx, 'HACK', px(CFG.hackX), py(-CFG.sheetHalf) + 16, `700 11px ${SANS}`, 'rgba(40,90,160,.7)', 'center');
}

// ---------------------------------------------------------------- dynamic
function drawBrushTrail(ctx) {
  if (G.brushTrail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 1; i < G.brushTrail.length; i++) {
    const a = G.brushTrail[i - 1], b = G.brushTrail[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.65) continue; // new stroke
    const alpha = Math.max(0, b.a) * 0.5;
    if (alpha <= 0.01) continue;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = CFG.stoneR * 2 * CFG.scale * 0.95;
    ctx.beginPath(); ctx.moveTo(px(a.x), py(a.y)); ctx.lineTo(px(b.x), py(b.y)); ctx.stroke();
    ctx.strokeStyle = `rgba(170,220,255,${alpha * 0.8})`;
    ctx.lineWidth = CFG.stoneR * CFG.scale * 0.8;
    ctx.beginPath(); ctx.moveTo(px(a.x), py(a.y)); ctx.lineTo(px(b.x), py(b.y)); ctx.stroke();
  }
  ctx.restore();
}

function drawStone(ctx, s, opts = {}) {
  const x = px(s.x), y = py(s.y), r = CFG.stoneR * CFG.scale;
  const team = TEAMS[s.team];
  ctx.save();
  if (opts.glow) {
    const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.5);
    g.addColorStop(0, team.glow); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 2.5, 0, Math.PI * 2); ctx.fill();
  }
  // Shadow.
  ctx.fillStyle = 'rgba(15,40,70,.32)';
  ctx.beginPath(); ctx.ellipse(x + 3, y + 5, r * 1.02, r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.15, x, y, r * 1.05);
  body.addColorStop(0, '#c9d2da'); body.addColorStop(0.55, '#8d99a5'); body.addColorStop(1, '#5b6773');
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(30,45,60,.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Speckles, fixed per stone number so they rotate with the stone.
  const rng = makeRng(4000 + s.team * 100 + s.num * 17);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.rotate(s.rot || 0);
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2, d = rng() * r * 0.92;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(40,55,70,.35)' : 'rgba(235,242,248,.5)';
    ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 1.1 + rng() * 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Running band + top plate.
  ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(35,50,65,.4)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  const plate = ctx.createRadialGradient(x - 3, y - 4, 2, x, y, r * 0.65);
  plate.addColorStop(0, '#e8eef4'); plate.addColorStop(1, '#aeb9c4');
  ctx.fillStyle = plate; ctx.fill();
  // Handle: two posts and a coloured grip, rotated with the stone.
  ctx.save();
  ctx.translate(x, y); ctx.rotate(s.rot || 0);
  ctx.fillStyle = '#39434e';
  ctx.beginPath(); ctx.arc(-r * 0.34, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(r * 0.34, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  const grip = ctx.createLinearGradient(0, -6, 0, 6);
  grip.addColorStop(0, team.handle); grip.addColorStop(1, team.handleDark);
  rr(ctx, -r * 0.52, -5.5, r * 1.04, 11, 5.5);
  ctx.fillStyle = grip; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  rr(ctx, -r * 0.52 + 2, -5.5 + 1.5, r * 1.04 - 4, 3.4, 1.7); ctx.fill();
  ctx.restore();
  // Stone number.
  text(ctx, String(s.num), x + r * 0.62, y + r * 0.66, `800 11px ${SANS}`, 'rgba(20,35,50,.8)', 'center');
  // Highlight.
  ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.42, r * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fill();
  ctx.restore();
}

function drawSweepers(ctx, stone) {
  // Two sweepers flank the live stone, brooms working the ice in front.
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.05) return;
  const ux = stone.vx / speed, uy = stone.vy / speed;
  const nx = -uy, ny = ux;
  const team = TEAMS[stone.team];
  for (const side of [-1, 1]) {
    const bx = stone.x + ux * 0.62 + nx * side * 0.52;
    const by = stone.y + uy * 0.62 + ny * side * 0.52;
    const swing = Math.sin(G.sweepPhase * 14 + side * 1.7) * (G.sweeping ? 0.3 : 0.07);
    const hx = stone.x + ux * 0.34 + nx * (side * 0.1 + swing);
    const hy = stone.y + uy * 0.34 + ny * (side * 0.1 + swing);
    // Broom shaft + head.
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px(bx), py(by)); ctx.lineTo(px(hx), py(hy)); ctx.stroke();
    ctx.save();
    ctx.translate(px(hx), py(hy));
    ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
    rr(ctx, -17, -4.5, 34, 9, 4);
    ctx.fillStyle = team.handle; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    // Curler from above: shoulders, head, cap in team colours.
    const bob = Math.sin(G.sweepPhase * 14 + side * 1.7) * 1.6;
    ctx.fillStyle = 'rgba(15,40,70,.3)';
    ctx.beginPath(); ctx.ellipse(px(bx) + 3, py(by) + 5, 15, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(px(bx), py(by) + bob * 0.4);
    ctx.rotate(Math.atan2(uy, ux));
    const suit = ctx.createRadialGradient(-3, -4, 2, 0, 0, 17);
    suit.addColorStop(0, team.handle); suit.addColorStop(1, team.handleDark);
    ctx.beginPath(); ctx.ellipse(0, 0, 16, 12.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = suit; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(4, 0, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = '#e8c39a'; ctx.fill();
    ctx.beginPath(); ctx.arc(4, 0, 6.4, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fillStyle = '#1c2c42'; ctx.fill();
    ctx.restore();
  }
}

function drawGhost(ctx) {
  const resting = G.stones.filter((s) => s.active);
  const sim = simulate(G.aimAngle, G.power, G.spin, resting, { path: true });
  ctx.save();
  // Aim line from the hack.
  ctx.strokeStyle = 'rgba(15,140,130,.55)'; ctx.lineWidth = 2; ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(px(CFG.hackX), py(0));
  ctx.lineTo(px(CFG.hackX + Math.cos(G.aimAngle) * 3.4), py(Math.sin(G.aimAngle) * 3.4));
  ctx.stroke();
  ctx.setLineDash([]);
  // Predicted curling path.
  for (let i = 0; i < sim.path.length; i++) {
    const p = sim.path[i];
    const a = 0.85 * (1 - i / Math.max(1, sim.path.length));
    ctx.fillStyle = `rgba(8,150,138,${0.25 + a * 0.65})`;
    ctx.beginPath(); ctx.arc(px(p.x), py(p.y), 3.6 - i / sim.path.length * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  // Resting-point ring (or impact marker).
  const ex = sim.firstHit ? sim.firstHit.x : sim.end.x;
  const ey = sim.firstHit ? sim.firstHit.y : sim.end.y;
  ctx.strokeStyle = sim.firstHit ? 'rgba(214,58,47,.95)' : 'rgba(8,150,138,.95)';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(px(ex), py(ey), CFG.stoneR * CFG.scale, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px(ex) - 7, py(ey)); ctx.lineTo(px(ex) + 7, py(ey));
  ctx.moveTo(px(ex), py(ey) - 7); ctx.lineTo(px(ex), py(ey) + 7);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx) {
  for (const p of G.particles) {
    ctx.fillStyle = `rgba(240,250,255,${Math.max(0, p.life) * 0.85})`;
    ctx.beginPath(); ctx.arc(px(p.x), py(p.y), p.size, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------------------- HUD
function hammerIcon(ctx, x, y, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-0.6);
  ctx.fillStyle = '#a97c46'; ctx.fillRect(-2.4, -2, 4.8, 17);
  rr(ctx, -10, -11, 20, 10, 3);
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}

function drawTopBar(ctx) {
  ctx.fillStyle = 'rgba(6,14,26,.94)'; ctx.fillRect(0, 0, W, 104);
  ctx.fillStyle = 'rgba(120,190,255,.35)'; ctx.fillRect(0, 103, W, 1.6);

  text(ctx, 'GRANITE & AURORA', 26, 30, `700 21px ${SERIF}`, '#eaf4ff');
  text(ctx, 'Championship Curling · built for make.fun', 27, 56, `500 13.5px ${SANS}`, '#8fb4d8');
  text(ctx, `${DIFFICULTIES[G.difficulty].label} · ${G.endsTotal} ends`, 27, 80, `600 13px ${SANS}`, '#6f93b8');

  // Big score, centre.
  const cx = 520;
  text(ctx, 'AURORA', cx - 128, 26, `800 16px ${SANS}`, TEAMS[0].handle, 'center');
  text(ctx, 'EMBER', cx + 128, 26, `800 16px ${SANS}`, TEAMS[1].handle, 'center');
  text(ctx, String(G.totals[0]), cx - 128, 64, `800 46px ${SANS}`, '#ffffff', 'center');
  text(ctx, String(G.totals[1]), cx + 128, 64, `800 46px ${SANS}`, '#ffffff', 'center');
  text(ctx, '—', cx, 62, `700 30px ${SANS}`, '#7d9cbd', 'center');
  if (G.hammer === 0) hammerIcon(ctx, cx - 196, 58, TEAMS[0].handle);
  else hammerIcon(ctx, cx + 196, 58, TEAMS[1].handle);
  text(ctx, `END ${Math.min(G.end, G.endsTotal)} / ${G.endsTotal}`, cx, 26, `800 17px ${SANS}`, '#ffd97a', 'center');
  const c = counting();
  const countNote = c.team === -1 ? 'house is empty'
    : `${TEAMS[c.team].name} counting ${c.points}`;
  text(ctx, countNote, cx, 88, `600 13.5px ${SANS}`, c.team === -1 ? '#8fb4d8' : TEAMS[c.team].handle, 'center');

  drawScoreboard(ctx, 830, 12, 424, 82);
}

function drawScoreboard(ctx, x, y, w, h) {
  const cols = G.endsTotal + 1;
  const labelW = 52;
  const colW = (w - labelW) / cols;
  ctx.save();
  rr(ctx, x, y, w, h, 9);
  ctx.fillStyle = 'rgba(16,34,58,.9)'; ctx.fill();
  ctx.strokeStyle = 'rgba(130,190,255,.4)'; ctx.lineWidth = 1.2; ctx.stroke();
  const rowH = h / 3;
  text(ctx, 'END', x + labelW / 2, y + rowH / 2, `700 12px ${SANS}`, '#8fb4d8', 'center');
  for (let i = 0; i < G.endsTotal; i++) {
    const cxp = x + labelW + colW * (i + 0.5);
    const isCurrent = i === G.end - 1 && G.mode !== 'matchOver';
    if (isCurrent) {
      ctx.fillStyle = 'rgba(255,217,122,.16)';
      ctx.fillRect(x + labelW + colW * i + 1, y + 2, colW - 2, h - 4);
    }
    text(ctx, String(i + 1), cxp, y + rowH / 2, `700 13px ${SANS}`, isCurrent ? '#ffd97a' : '#8fb4d8', 'center');
  }
  text(ctx, 'TOT', x + labelW + colW * (G.endsTotal + 0.5), y + rowH / 2, `800 12px ${SANS}`, '#ffd97a', 'center');
  for (let t = 0; t < 2; t++) {
    const ry = y + rowH * (t + 1.5);
    text(ctx, TEAMS[t].short, x + labelW / 2, ry, `800 14px ${SANS}`, TEAMS[t].handle, 'center');
    for (let i = 0; i < G.endsTotal; i++) {
      const rec = G.endScores[i];
      const val = rec ? (t === 0 ? rec.a : rec.e) : '·';
      text(ctx, String(val), x + labelW + colW * (i + 0.5), ry,
        `700 15px ${SANS}`, rec && val > 0 ? '#ffffff' : '#5f7f9f', 'center');
    }
    text(ctx, String(G.totals[t]), x + labelW + colW * (G.endsTotal + 0.5), ry,
      `800 17px ${SANS}`, '#ffd97a', 'center');
  }
  ctx.restore();
}

function stoneDots(ctx, x, y, team) {
  const left = stonesLeft(team);
  for (let i = 0; i < CFG.stonesPerEnd; i++) {
    const cxp = x + i * 21;
    ctx.beginPath(); ctx.arc(cxp, y, 7.5, 0, Math.PI * 2);
    if (i < left) {
      const g = ctx.createRadialGradient(cxp - 2, y - 3, 1, cxp, y, 8);
      g.addColorStop(0, '#d7e0e8'); g.addColorStop(1, '#77828e');
      ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = TEAMS[team].handle;
      rr(ctx, cxp - 5, y - 2.2, 10, 4.4, 2.2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(90,115,140,.25)'; ctx.fill();
      ctx.strokeStyle = 'rgba(130,165,200,.35)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
}

function drawBottomBar(ctx) {
  const y0 = 620;
  ctx.fillStyle = 'rgba(6,14,26,.94)'; ctx.fillRect(0, y0, W, H - y0);
  ctx.fillStyle = 'rgba(120,190,255,.35)'; ctx.fillRect(0, y0, W, 1.6);

  // Turn + stones remaining.
  const turnTeam = G.mode === 'sliding' && G.activeStone ? G.activeStone.team : G.turn;
  text(ctx, 'AURORA stones', 26, y0 + 26, `700 13px ${SANS}`, TEAMS[0].handle);
  stoneDots(ctx, 34, y0 + 50, 0);
  text(ctx, 'EMBER stones', 26, y0 + 84, `700 13px ${SANS}`, TEAMS[1].handle);
  stoneDots(ctx, 34, y0 + 108, 1);
  if (G.mode === 'aim' || G.mode === 'charging' || G.mode === 'sliding' || G.mode === 'aiWait') {
    const label = G.mode === 'sliding'
      ? `${TEAMS[turnTeam].name} stone running${G.sweeping ? ' — SWEEPING!' : ''}`
      : turnTeam === 0 ? 'Your throw, Aurora skip' : 'Ember is reading the house…';
    text(ctx, label, 26, y0 + 142, `700 15px ${SANS}`, TEAMS[turnTeam].handle);
    if (G.hammer === turnTeam && stonesLeft(turnTeam) === 1 && G.mode !== 'sliding') {
      text(ctx, '🔨 hammer stone — last rock of the end', 26, y0 + 164, `600 13px ${SANS}`, '#ffd97a');
    }
  }

  drawPowerMeter(ctx, 300, y0 + 34, 430);
  drawSpinIndicator(ctx, 918, y0 + 58);

  // Commentary.
  rr(ctx, 300, y0 + 104, 560, 58, 10);
  ctx.fillStyle = 'rgba(16,34,58,.85)'; ctx.fill();
  ctx.strokeStyle = 'rgba(130,190,255,.3)'; ctx.lineWidth = 1.1; ctx.stroke();
  text(ctx, '🎙', 322, y0 + 133, `17px ${SANS}`, '#ffd97a', 'center');
  wrapText(ctx, G.commentary, 342, y0 + 122, 500, 19, `600 15.5px ${SANS}`, '#dcecf9');

  // Buttons right.
  button(ctx, 1010, y0 + 26, 112, 40, G.paused ? '▶ Resume' : '⏸ Pause', 'pause', { size: 15 });
  button(ctx, 1134, y0 + 26, 112, 40, '? Help', 'help', { size: 15 });
  button(ctx, 1010, y0 + 78, 112, 40, G.muted ? '🔇 Muted' : '🔊 Sound', 'mute', { size: 15 });
  button(ctx, 1134, y0 + 78, 112, 40, '↺ Restart', 'restart', { size: 15 });
  text(ctx, 'Mouse aim · SPACE = power · Q/E curl · S sweep', 1246, y0 + 146,
    `500 12.5px ${SANS}`, '#6f93b8', 'right');
}

function wrapText(ctx, str, x, y, maxW, lineH, font, color) {
  ctx.font = font; ctx.fillStyle = color;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const trial = line ? line + ' ' + w : w;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, yy); line = w; yy += lineH;
      if (yy > y + lineH * 1.6) { ctx.fillText(line + '…', x, yy); return; }
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawPowerMeter(ctx, x, y, w) {
  text(ctx, 'DELIVERY WEIGHT', x, y - 14, `700 12.5px ${SANS}`, '#8fb4d8');
  const charging = G.mode === 'charging';
  text(ctx, `${Math.round(G.power)}%`, x + w, y - 14, `800 16px ${SANS}`,
    charging ? '#ffd97a' : '#dcecf9', 'right');
  rr(ctx, x, y, w, 22, 11);
  ctx.fillStyle = 'rgba(20,40,66,.95)'; ctx.fill();
  ctx.strokeStyle = 'rgba(130,190,255,.4)'; ctx.lineWidth = 1.2; ctx.stroke();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#2fbf9b'); grad.addColorStop(0.55, '#f2c94c'); grad.addColorStop(1, '#e5484d');
  ctx.save();
  rr(ctx, x, y, w, 22, 11); ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, (w * G.power) / 100, 22);
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  ctx.fillRect(x, y, (w * G.power) / 100, 8);
  ctx.restore();
  // Weight guide ticks: guard / draw / tee / takeout.
  const ticks = [[38, 'guard'], [52, 'draw'], [58, 'tee'], [74, 'takeout']];
  for (const [p, label] of ticks) {
    const tx = x + (w * p) / 100;
    ctx.strokeStyle = 'rgba(220,238,255,.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tx, y - 3); ctx.lineTo(tx, y + 25); ctx.stroke();
    text(ctx, label, tx, y + 38, `600 11.5px ${SANS}`, '#8fb4d8', 'center');
  }
}

function drawSpinIndicator(ctx, x, y) {
  text(ctx, 'CURL', x, y - 42, `700 12.5px ${SANS}`, '#8fb4d8', 'center');
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = TEAMS[0].handle; ctx.lineWidth = 4; ctx.lineCap = 'round';
  const dir = G.spin;
  ctx.beginPath();
  ctx.arc(0, 0, 24, dir > 0 ? -2.4 : 2.4 - Math.PI, dir > 0 ? 0.7 : Math.PI - 0.7, dir < 0);
  ctx.stroke();
  const endA = dir > 0 ? 0.7 : Math.PI - 0.7;
  const ex = Math.cos(endA) * 24, ey = Math.sin(endA) * 24;
  ctx.fillStyle = TEAMS[0].handle;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(endA + (dir > 0 ? Math.PI / 2 + 0.5 : -Math.PI / 2 - 0.5));
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, G.spin > 0 ? 'clockwise ↻' : 'counter ↺', x, y + 42, `700 13px ${SANS}`, '#dcecf9', 'center');
  text(ctx, 'Q / E', x, y + 60, `500 11.5px ${SANS}`, '#6f93b8', 'center');
}

// ---------------------------------------------------------------- panels
function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12;
  rr(ctx, x, y, w, h, 18);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(13,30,54,.96)'); g.addColorStop(1, 'rgba(7,17,32,.96)');
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 18);
  ctx.strokeStyle = 'rgba(140,205,255,.5)'; ctx.lineWidth = 1.6; ctx.stroke();
}

function drawMenu(ctx) {
  panel(ctx, 64, 142, 540, 466);
  const cx = 64 + 270;
  text(ctx, '🥌', cx, 188, `40px ${SANS}`, '#fff', 'center');
  text(ctx, 'GRANITE & AURORA', cx, 236, `700 40px ${SERIF}`, '#f2f8ff', 'center');
  text(ctx, 'C H A M P I O N S H I P   C U R L I N G', cx, 268, `700 15px ${SANS}`, '#ffd97a', 'center');
  wrapText(ctx, 'You skip Aurora against the Ember rink. Draw to the button, guard your shot rock, and peel theirs out — hammer last, glory to the closest stone.',
    104, 300, 460, 21, `500 15px ${SANS}`, '#c4daf0');

  text(ctx, 'OPPONENT', 104, 380, `700 12.5px ${SANS}`, '#8fb4d8');
  DIFFICULTIES.forEach((d, i) => {
    button(ctx, 104 + i * 156, 394, 148, 42, d.label, 'diff:' + i,
      { active: G.difficulty === i, size: 15.5 });
  });
  text(ctx, 'MATCH LENGTH', 104, 458, `700 12.5px ${SANS}`, '#8fb4d8');
  [4, 6, 8].forEach((n, i) => {
    button(ctx, 104 + i * 156, 472, 148, 42, `${n} ends`, 'ends:' + n,
      { active: G.endsTotal === n, size: 15.5 });
  });
  button(ctx, 104, 530, 300, 52, '▶  Take the ice', 'start', { size: 20 });
  button(ctx, 416, 530, 148, 52, '? How to play', 'help', { size: 15.5 });
  text(ctx, 'Built for make.fun · keyboard + mouse · sound on for the granite', cx, 596,
    `500 12.5px ${SANS}`, '#6f93b8', 'center');
}

function drawHelp(ctx) {
  panel(ctx, 290, 138, 700, 470);
  const cx = 640;
  text(ctx, 'HOW TO PLAY', cx, 182, `700 30px ${SERIF}`, '#f2f8ff', 'center');
  const lines = [
    ['Aim', 'Move the mouse (or ← →) — the dotted line previews the curl.'],
    ['Curl', 'Q / E chooses clockwise ↻ or counter-clockwise ↺ rotation.'],
    ['Weight', 'Hold SPACE or the mouse to charge, release to deliver.'],
    ['', 'Guard ≈ 38% · Draw ≈ 52% · Tee ≈ 58% · Takeout ≈ 74%+.'],
    ['Sweep', 'While your stone runs, hold S / mouse (or wiggle) to sweep:'],
    ['', 'sweeping carries it farther and holds it straighter.'],
    ['Scoring', 'Closest stone to the button scores; every stone of yours'],
    ['', 'nearer than their best adds a point. 8 stones each per end.'],
    ['Hammer', 'Last stone of the end. Score and you give it up; blank'],
    ['', 'the end and you keep it. Guards are safe early (free-guard).'],
    ['Keys', 'P pause · M mute · R restart · Enter start / next end.'],
  ];
  let y = 226;
  for (const [k, v] of lines) {
    if (k) text(ctx, k, 356, y, `800 15px ${SANS}`, '#ffd97a');
    text(ctx, v, 452, y, `500 15px ${SANS}`, '#dcecf9');
    y += 29;
  }
  button(ctx, 540, 548, 200, 46, 'Back to the ice', 'help', { size: 16 });
}

function drawEndSummary(ctx, final) {
  panel(ctx, 64, 168, 520, 400);
  const cx = 324;
  if (final) {
    const w = G.winner;
    text(ctx, w === -1 ? '🤝' : '🏆', cx, 222, `44px ${SANS}`, '#fff', 'center');
    text(ctx, w === -1 ? 'A DRAWN FINAL' : `${TEAMS[w].name} TAKES THE TITLE`,
      cx, 272, `700 30px ${SERIF}`, w === -1 ? '#f2f8ff' : TEAMS[w].handle, 'center');
    text(ctx, `Final score  Aurora ${G.totals[0]} — ${G.totals[1]} Ember`,
      cx, 308, `600 17px ${SANS}`, '#dcecf9', 'center');
  } else {
    const r = G.endResult || { scorer: -1, points: 0, blank: true };
    text(ctx, `END ${G.end} COMPLETE`, cx, 216, `700 30px ${SERIF}`, '#f2f8ff', 'center');
    if (r.blank) {
      text(ctx, 'Blank end — no score, hammer stays put.', cx, 258, `600 17px ${SANS}`, '#dcecf9', 'center');
    } else {
      text(ctx, `${TEAMS[r.scorer].name} scores ${r.points}`,
        cx, 258, `800 24px ${SANS}`, TEAMS[r.scorer].handle, 'center');
    }
    text(ctx, `Aurora ${G.totals[0]} — ${G.totals[1]} Ember · hammer to ${TEAMS[G.hammer].name}`,
      cx, 292, `600 16px ${SANS}`, '#dcecf9', 'center');
  }
  drawScoreboard(ctx, 96, 330, 456, 96);
  if (final) {
    button(ctx, 140, 458, 220, 52, '↺ Rematch', 'start', { size: 18 });
    button(ctx, 376, 458, 176, 52, 'Main menu', 'menu', { size: 16 });
  } else {
    button(ctx, 196, 458, 256, 52, `▶  End ${G.end + 1} — play on`, 'nextEnd', { size: 18 });
  }
  text(ctx, 'Built for make.fun', cx, 540, `500 12.5px ${SANS}`, '#6f93b8', 'center');
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4,10,20,.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, 440, 300, 400, 200);
  text(ctx, '⏸ PAUSED', 640, 352, `700 32px ${SERIF}`, '#f2f8ff', 'center');
  text(ctx, 'The ice waits for no one — well, just this once.', 640, 390, `500 14.5px ${SANS}`, '#c4daf0', 'center');
  button(ctx, 520, 420, 240, 50, '▶ Resume', 'pause', { size: 18 });
}

// ------------------------------------------------------------------ main
export function render(ctx) {
  if (!staticLayer) staticLayer = buildStatic();
  G.buttons = [];
  ctx.save();
  if (G.shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  ctx.drawImage(staticLayer, 0, 0);
  drawBrushTrail(ctx);

  const showGhost = (G.mode === 'aim' || G.mode === 'charging') && G.turn === 0 && !G.help;
  if (showGhost) drawGhost(ctx);

  // Stones, far-to-near so overlaps read naturally.
  const sorted = [...G.stones].filter((s) => s.active).sort((a, b) => a.y - b.y);
  const c = counting();
  for (const s of sorted) {
    drawStone(ctx, s, { glow: c.shot === s && G.mode !== 'menu' });
  }
  // Ready stone on the hack while aiming.
  if ((G.mode === 'aim' || G.mode === 'charging' || G.mode === 'aiWait') && !G.activeStone) {
    drawStone(ctx, {
      x: CFG.hackX, y: 0, team: G.turn,
      num: G.thrown[G.turn] + 1, rot: G.spin * 0.4,
    }, { glow: true });
  }
  if (G.mode === 'sliding' && G.activeStone && G.activeStone.active) {
    drawSweepers(ctx, G.activeStone);
  }
  drawParticles(ctx);
  ctx.restore();

  drawTopBar(ctx);
  drawBottomBar(ctx);

  if (G.mode === 'menu') drawMenu(ctx);
  else if (G.mode === 'endSummary') drawEndSummary(ctx, false);
  else if (G.mode === 'matchOver') drawEndSummary(ctx, true);
  if (G.help) drawHelp(ctx);
  else if (G.paused && G.mode !== 'menu') drawPaused(ctx);
}
