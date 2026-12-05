// Starfighter 3: "Paradox".
//
// Starfighter 1 is a behind-the-ship arcade dogfight. Starfighter 2 turns a
// side-scroller and trench run into a living giant. Starfighter 3 is a
// time-loop thriller across three visual modes: exterior orbital space around
// a spinning black hole, first-person cockpit POV, and a true 3D projected
// vector-wireframe singularity.
//
// A lone Starfighter on patrol is ambushed and crippled by three Hunter-Killers.
// Before they can finish it off, a spacetime rift tears open and a glowing
// Ghost Starfighter bursts through, destroys the Hunters, waggles its wings in
// salute, and streaks away. Crippled, our fighter is seized by the black hole's
// gravity. Cutting inside the cockpit, we dive straight into the blazing
// Einstein ring and break through into a 3D wireframe tunnel where time spins
// backward and the hull heals with temporal energy. Punching out of the vortex,
// we tear open that same spacetime rift — and realize we were the Ghost Wing
// all along. We save our smoking past self, trade a wing-waggle salute, watch
// our past self drift toward the horizon, and rocket free into the stars.
//
// Every frame is a pure function of loop time. All drawing uses integer pixel
// fillRect calls so it satisfies the runtime Canvas 2D contract cleanly.

const W = 160;
const H = 64;
const TAU = Math.PI * 2;

const BG = '#03140a';
const DEEP = '#052713';
const SHADE = '#073817';
const LOW = '#0a5c22';
const SOFT = '#0d8a28';
const MID = '#00b52a';
const HOT = '#00ff00';
const GLINT = '#b4ffb4';

export const SF3_DURATION_MS = 32000;
const D = SF3_DURATION_MS;

export const SF3_BEATS = Object.freeze({
  patrol: 0,
  ambush: 2200,
  clipped: 3700,
  trap: 4400,
  rift1: 5400,
  ghostIn: 5650,
  kill1: 6150,
  kill2: 6650,
  kill3: 7150,
  salute1: 7600,
  pull: 8600,
  cockpit: 11200,
  tunnel: 15400,
  window: 19800,
  paradox: 21600,
  pKill1: 22700,
  pKill2: 23500,
  pKill3: 24300,
  salute2: 25200,
  escape: 27000,
  reset: 29500,
});
const B = SF3_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const ease = (t, a, b) => easeIO(span(t, a, b));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeIn = (p) => p * p * p;
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function track(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return v0 + (v1 - v0) * easeIO((t - t0) / (t1 - t0));
    }
  }
  return points[points.length - 1][1];
}

// ---- pixel toolkit -----------------------------------------------------

function rect(ctx, x, y, w, h, ink) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  if (rw <= 0 || rh <= 0) return;
  if (rx + rw <= 0 || rx >= W || ry + rh <= 0 || ry >= H) return;
  const x0 = Math.max(0, rx);
  const y0 = Math.max(0, ry);
  const x1 = Math.min(W, rx + rw);
  const y1 = Math.min(H, ry + rh);
  if (x1 <= x0 || y1 <= y0) return;
  ctx.fillStyle = ink;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

const dot = (ctx, x, y, ink) => rect(ctx, x, y, 1, 1, ink);

function line(ctx, x0, y0, x1, y1, ink, step = 1) {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  let n = 0;
  for (let guard = 0; guard < 360; guard++) {
    if (n % step === 0 && ax >= 0 && ax < W && ay >= 0 && ay < H) {
      ctx.fillStyle = ink;
      ctx.fillRect(ax, ay, 1, 1);
    }
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; ax += sx; }
    if (e2 <= dx) { err += dx; ay += sy; }
    n++;
  }
}

function ellipse(ctx, cx, cy, rx, ry, ink) {
  if (rx < 0.5 || ry < 0.5) { dot(ctx, cx, cy, ink); return; }
  const r = Math.floor(ry);
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  for (let dy = -r; dy <= r; dy++) {
    const yy = iy + dy;
    if (yy < 0 || yy >= H) continue;
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.7))));
    rect(ctx, ix - half, yy, half * 2 + 1, 1, ink);
  }
}

function ring(ctx, cx, cy, r, ink, ry = r) {
  if (r < 0.8 || ry < 0.8) { dot(ctx, cx, cy, ink); return; }
  const n = Math.min(220, Math.max(12, Math.round(Math.max(r, ry) * 6.5)));
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n;
    dot(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * ry, ink);
  }
}

function haloed(ctx, paint, edge = BG) {
  const parts = [];
  let ink = edge;
  paint({
    set fillStyle(v) { ink = v; },
    get fillStyle() { return ink; },
    fillRect(x, y, w, h) { parts.push([ink, x, y, w, h]); },
  });
  ctx.fillStyle = edge;
  for (const [, x, y, w, h] of parts) {
    rect(ctx, x - 1, y, w + 2, h, edge);
    rect(ctx, x, y - 1, w, h + 2, edge);
  }
  for (const [colour, x, y, w, h] of parts) {
    rect(ctx, x, y, w, h, colour);
  }
}

const INK = { 0: SHADE, 1: LOW, 2: SOFT, 3: MID, 4: HOT, 5: GLINT };
const GHOST_INK = { 0: SOFT, 1: MID, 2: HOT, 3: HOT, 4: GLINT, 5: GLINT };
const HUNTER_INK = { 0: SHADE, 1: LOW, 2: SOFT, 3: MID, 4: HOT, 5: GLINT };

function sprite(ctx, rows, cx, cy, { flip = false, ys = 1, map = INK } = {}) {
  const h = rows.length;
  const w = rows[0].length;
  const n = Math.max(1, Math.round(h * ys));
  for (let j = 0; j < n; j++) {
    const row = rows[Math.min(h - 1, Math.floor((j * h) / n))];
    let c = 0;
    while (c < w) {
      const ch = row[flip ? w - 1 - c : c];
      if (ch === '.') { c++; continue; }
      let e = c + 1;
      while (e < w && row[flip ? w - 1 - e : e] === ch) e++;
      rect(ctx, cx - w / 2 + c, cy - n / 2 + j, e - c, 1, map[ch]);
      c = e;
    }
  }
}

// ---- sprites & digits --------------------------------------------------

// Starfighter in three-quarter profile (24x11), facing right: raked tail fin,
// bubble canopy, long needle nose and a swept near wing with its cannon.
const FIGHTER = [
  '.44.....................',
  '.2344...................',
  '..2334.......444........',
  '..22333.....45554.......',
  '.1123333444443334444....',
  '12333333333333333333444.',
  '123333333333333333333355',
  '.1111122222222222221111.',
  '.....12333333321........',
  '...12333332.............',
  '.4444444455.............',
];

// Hunter-Killer interceptor (15x11), facing left: two forward mandibles
// around a single burning eye.
const HUNTER = [
  '4333333........',
  '.1222233321....',
  '.......23321...',
  '.........2332..',
  '....111..233321',
  '...15541333333.',
  '....111..233321',
  '.........2332..',
  '.......23321...',
  '.1222233321....',
  '4333333........',
];

const DIGITS = [
  '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111',
];

function drawDigits(ctx, str, x, y, ink) {
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '-') { rect(ctx, x + i * 4, y + 2, 3, 1, ink); continue; }
    if (ch === ':') { dot(ctx, x + i * 4 + 1, y + 1, ink); dot(ctx, x + i * 4 + 1, y + 3, ink); continue; }
    const g = DIGITS[+ch];
    if (!g) continue;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) if (g[r * 3 + c] === '1') dot(ctx, x + i * 4 + c, y + r, ink);
    }
  }
}

// ---- starfield & black hole --------------------------------------------

// Exact integer cycles over D = 32000 so t=0 and t=D match pixel-for-pixel.
const STARS = Array.from({ length: 58 }, (_, i) => ({
  x: noise(i, 1) * W,
  y: noise(i, 2) * H,
  d: i % 3,
  tw: noise(i, 3) * TAU,
}));

// A faint dust lane drifting once per loop gives the void some depth.
const DUST = Array.from({ length: 230 }, (_, i) => {
  const x = noise(i, 51) * W;
  const spread = (noise(i, 52) + noise(i, 53) + noise(i, 54) - 1.5) * 15;
  return { x, spread, bright: noise(i, 55) > 0.9 };
});

function drawDust(ctx, t) {
  for (const d of DUST) {
    const x = (((d.x - (t / D) * W) % W) + W) % W;
    const y = 46 - Math.sin((d.x / W) * TAU) * 13 + d.spread;
    dot(ctx, x, y, d.bright ? SHADE : DEEP);
  }
}

// Bright stars flare into four-point glints now and then.
function drawGlints(ctx, t) {
  for (let i = 0; i < 4; i++) {
    const x = (((noise(i, 57) * W - (t / D) * W) % W) + W) % W;
    const y = 5 + noise(i, 58) * 50;
    const tw = Math.sin((t / D) * TAU * (9 + i * 2) + i * 1.9);
    dot(ctx, x, y, tw > 0.5 ? GLINT : MID);
    if (tw > 0.8) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(ctx, x + dx, y + dy, SOFT);
  }
}

function drawSpaceStars(ctx, t, pull = 0, bhx = 128, bhy = 32) {
  drawDust(ctx, t);
  drawGlints(ctx, t);
  const wraps = [1, 2, 3];
  for (const s of STARS) {
    const sx = (((s.x - (t / D) * W * wraps[s.d]) % W) + W) % W;
    const sy = s.y;
    const ink = s.d === 2 ? MID : s.d === 1 ? SOFT : LOW;
    if (pull > 0.05) {
      const dx = bhx - sx;
      const dy = bhy - sy;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const len = pull * Math.min(8, 120 / dist);
        const nx = dx / dist;
        const ny = dy / dist;
        line(ctx, sx, sy, sx + nx * len, sy + ny * len, dist < 44 ? SOFT : ink);
      }
    } else {
      dot(ctx, sx, sy, ink);
    }
  }
}

// Physically-inspired Gargantua-style black hole:
// back accretion disk -> Einstein gravitational lensing arches -> pure BG void -> front accretion disk.
function drawBlackHole(ctx, cx, cy, R, t, tilt = -0.22) {
  const phase = (t / D) * 16 * TAU; // exact 16 revolutions per loop
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const diskHalf = (front) => {
    const outerRx = R * 2.55;
    const innerRx = R * 1.1;
    const bands = R > 20 ? 9 : 6;
    const steps = Math.min(200, Math.max(48, Math.round(R * 5)));
    for (let band = bands - 1; band >= 0; band--) {
      const f = band / (bands - 1);
      const rx = lerp(innerRx, outerRx, f);
      const ry = rx * 0.24;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * TAU;
        const sa = Math.sin(a);
        if ((sa >= 0) !== front) continue;
        const ca = Math.cos(a);
        const lx = ca * rx;
        const ly = sa * ry;
        const px = cx + lx * cosT - ly * sinT;
        const py = cy + lx * sinT + ly * cosT;
        const swirl = Math.sin(a * 4 - phase + f * 4.5);
        const doppler = ca < 0 ? 0.35 : -0.15; // approaching left side brighter
        const v = (1 - f) * 0.78 + swirl * 0.2 + doppler;
        if (band === bands - 1 && swirl < -0.05) continue;
        const ink = v > 0.84 ? GLINT : v > 0.56 ? HOT : v > 0.34 ? MID : v > 0.14 ? SOFT : LOW;
        const w = front && f < 0.45 ? 2 : 1;
        const h = front && R > 22 && f < 0.35 ? 2 : 1;
        rect(ctx, px, py, w, h, ink);
      }
    }
  };

  // Faint outer corona glow.
  if (R >= 10) {
    ring(ctx, cx, cy, R + Math.max(3, R * 0.24), DEEP, R + Math.max(3, R * 0.22));
  }

  // 1. Back accretion disk.
  diskHalf(false);

  // 2. Einstein ring (gravitationally lensed upper and lower arches).
  for (let layer = 3; layer >= 0; layer--) {
    const rr = R + 0.6 + layer * (R > 22 ? 1.5 : 0.9);
    const ink = layer === 0 ? GLINT : layer === 1 ? HOT : layer === 2 ? MID : SHADE;
    const n = Math.min(200, Math.max(32, Math.round(rr * 6)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const shimmer = Math.sin(a * 3 + phase * 0.5);
      if (layer === 3 && shimmer < -0.2) continue;
      // Slightly thicker at top & bottom (where the back of the disk bends over the poles).
      const pole = Math.abs(Math.sin(a));
      if (layer >= 2 && pole < 0.25) continue;
      dot(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, ink);
    }
  }

  // 3. Pure Event Horizon void.
  ellipse(ctx, cx, cy, R, R, BG);
  // Razor photon-sphere inner crescent highlight.
  const rimN = Math.max(24, Math.round(R * 5));
  for (let i = 0; i < rimN; i++) {
    const a = (i / rimN) * TAU;
    if (Math.cos(a) < 0.15) {
      dot(ctx, cx + Math.cos(a) * (R + 0.2), cy + Math.sin(a) * (R + 0.2), Math.sin(a * 2 + phase) > 0 ? GLINT : HOT);
    }
  }

  // The far side of the disk, bent up and over the poles by gravity.
  for (const [pole, reach, weight] of [[-1, 0.34, 1], [1, 0.2, 0.6]]) {
    const n = Math.min(170, Math.max(40, Math.round(R * 6)));
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      const lift = Math.sin(a);
      for (let layer = 0; layer < 3; layer++) {
        const rr = R + 2 + layer * Math.max(1, R * 0.09) + lift * R * reach * (layer / 2);
        const swirl = Math.sin(a * 7 - phase + layer * 2.1 + pole);
        const v = lift * weight + swirl * 0.3 - layer * 0.18;
        if (v < 0.2) continue;
        dot(ctx, cx - Math.cos(a) * rr, cy + pole * lift * rr, v > 0.85 ? HOT : v > 0.6 ? MID : v > 0.4 ? SOFT : LOW);
      }
    }
  }

  // 4. Front accretion disk crossing over the black sphere.
  diskHalf(true);

  // Orbiting plasma motes.
  for (let i = 0; i < 10; i++) {
    const a = phase * 0.5 + (i * TAU) / 10;
    const rx = R * (1.3 + (i % 3) * 0.42);
    const ry = rx * 0.26;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    const px = cx + lx * cosT - ly * sinT;
    const py = cy + lx * sinT + ly * cosT;
    if (Math.sin(a) >= 0 || Math.hypot(px - cx, py - cy) > R + 1) {
      dot(ctx, px, py, i % 2 === 0 ? GLINT : HOT);
    }
  }
}

// ---- VFX: explosions, plumes, smoke, rifts -----------------------------

function burst(ctx, x, y, age, big = false) {
  const life = big ? 760 : 560;
  if (age < 0 || age > life) return;
  const p = age / life;
  const r = (big ? 16 : 11) * easeOut(p);
  if (p < 0.22) ellipse(ctx, x, y, r * 0.55, r * 0.55, GLINT);
  ring(ctx, x, y, r, p < 0.35 ? GLINT : p < 0.65 ? HOT : p < 0.85 ? MID : SOFT);
  if (p < 0.55) ring(ctx, x, y, r * 0.55, p < 0.25 ? HOT : MID);
  const n = big ? 16 : 10;
  for (let i = 0; i < n; i++) {
    const a = noise(i, 7) * TAU;
    const d = (0.45 + noise(i, 8) * 0.85) * r * 1.25;
    dot(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, p < 0.5 ? GLINT : p < 0.8 ? HOT : SOFT);
  }
}

function drawPlume(ctx, x, y, len, t, ghost = false, sputter = false) {
  if (sputter && Math.sin(t / 55) < -0.25) return;
  const l = Math.max(2, Math.round(len + Math.sin(t / 40) * 1.4));
  const tail = x - 11;
  rect(ctx, tail - Math.round(l * 0.55), y - 1, Math.round(l * 0.55), 3, ghost ? MID : SOFT);
  rect(ctx, tail - l, y, l, 1, ghost ? HOT : MID);
  rect(ctx, tail - Math.max(1, Math.round(l * 0.3)), y, Math.max(1, Math.round(l * 0.3)), 1, GLINT);
  // Embers shaken loose from the tip of the flame.
  for (let i = 0; i < 3; i++) {
    const ph = frac(t / 170 + i / 3);
    dot(ctx, tail - l - ph * l * 0.8, y + Math.round(Math.sin(i * 2.4 + ph * 5)), ph < 0.5 ? SOFT : LOW);
  }
}

function drawSmoke(ctx, x, y, t, driftX = 1) {
  // Arcing short-circuit on the clipped wing.
  if (Math.floor(t / 70) % 4 === 0) {
    const k = Math.floor(t / 70);
    dot(ctx, x - 7 + noise(k, 61) * 6, y + 3 + noise(k, 62) * 3, GLINT);
    dot(ctx, x - 7 + noise(k, 63) * 6, y + 3 + noise(k, 64) * 3, HOT);
  }
  for (let i = 0; i < 5; i++) {
    const ph = frac(t / 650 + i / 5);
    const sx = x - 6 - ph * 16 * driftX;
    const sy = y + 2 + Math.sin(ph * 5 + i * 2) * 2.5 - ph * 2;
    const ink = ph < 0.25 ? HOT : ph < 0.55 ? LOW : SHADE;
    rect(ctx, sx, sy, ph < 0.3 ? 2 : 1, 1, ink);
  }
}

function drawRift(ctx, x, cy, open, t) {
  if (open <= 0.02) return;
  const h = open * 28;
  const w = Math.max(1, open * 4.5);
  // Outer spacetime distortion arcs.
  for (let dy = -Math.round(h); dy <= Math.round(h); dy++) {
    const f = 1 - Math.abs(dy) / (h + 0.5);
    const jitter = Math.sin(dy * 0.45 + t / 45) * open * 1.4;
    const hw = Math.max(0.5, f * f * w);
    rect(ctx, x + jitter - hw - 1, cy + dy, hw * 2 + 2, 1, SOFT);
    rect(ctx, x + jitter - hw * 0.6, cy + dy, Math.max(1, hw * 1.2), 1, HOT);
    dot(ctx, x + jitter, cy + dy, GLINT);
  }
  // Sparks snapping off the tear.
  for (let i = 0; i < 6; i++) {
    const ph = frac(t / 280 + i / 6);
    const ang = (i % 2 ? 0 : Math.PI) + (noise(i, 14) - 0.5) * 1.1;
    const dist = 2 + ph * open * 12;
    dot(ctx, x + Math.cos(ang) * dist, cy + (noise(i, 15) - 0.5) * h * 1.4, ph < 0.5 ? GLINT : MID);
  }
}

function drawStarfighter(ctx, x, y, t, { ghost = false, ys = 1, plumeLen = 4, sputter = false, trail = null } = {}) {
  if (ghost && trail) {
    // Phosphor ribbon afterimage behind the Ghost Wing.
    for (let i = trail.length - 1; i >= 0; i--) {
      const p = trail[i];
      const ink = i === 0 ? MID : i === 1 ? SOFT : LOW;
      sprite(ctx, FIGHTER, p.x, p.y, {
        ys: p.ys ?? 1,
        map: { 0: DEEP, 1: SHADE, 2: ink, 3: ink, 4: i === 0 ? HOT : ink, 5: i === 0 ? HOT : ink },
      });
    }
  }
  haloed(ctx, (c) => {
    drawPlume(c, x, y, plumeLen, t, ghost, sputter);
    sprite(c, FIGHTER, x, y, { ys, map: ghost ? GHOST_INK : INK });
  });
}

// ---- kinematics (exported for tests) -----------------------------------

// Act 1 hero (victim) trajectory.
export function victimAt(t) {
  if (t >= B.cockpit) return null;
  if (t < B.pull) {
    const x = track([[0, -18], [2000, 38], [3700, 50], [4400, 58], [8600, 60]], t);
    const y = track([[0, 32], [2000, 32], [3200, 27], [3700, 35], [4400, 33], [7600, 34], [8600, 34]], t)
      + Math.sin(t / 280) * (t >= B.clipped ? 1.4 : 0.7);
    const ys = t >= B.clipped && t < B.clipped + 420 ? 0.55 + 0.45 * Math.abs(Math.cos(span(t, B.clipped, B.clipped + 420) * Math.PI)) : 1;
    return { x, y, ys, damaged: t >= B.clipped };
  }
  // Seized by the black hole's gravity well!
  const p = span(t, B.pull, B.cockpit);
  const e = p * p;
  return {
    x: lerp(60, 122, e),
    y: lerp(34, 32, e) + Math.sin(p * Math.PI * 2.5) * 7 * (1 - p),
    ys: Math.max(0.35, 1 - p * 0.55),
    damaged: true,
    pull: p,
  };
}

// Ghost Wing trajectory in Act 1 (5650..9400).
export function ghost1At(t) {
  if (t < B.ghostIn || t > 9450) return null;
  const x = track([
    [B.ghostIn, 20], [B.kill1, 40], [B.kill2, 48], [B.kill3, 54],
    [B.salute1, 58], [8550, 60], [9450, 186],
  ], t);
  const y = track([
    [B.ghostIn, 32], [B.kill1, 16], [B.kill2, 48], [B.kill3, 24],
    [B.salute1, 20], [8550, 20], [9450, 10],
  ], t);
  let ys = 1;
  if (t >= B.salute1 + 150 && t < 8450) {
    ys = 0.42 + 0.58 * Math.abs(Math.cos(span(t, B.salute1 + 150, 8450) * TAU));
  } else if (t >= B.kill1 - 150 && t < B.kill2 + 150) {
    ys = 0.55 + 0.45 * Math.abs(Math.cos(span(t, B.kill1 - 150, B.kill2 + 150) * Math.PI));
  }
  return { x, y, ys };
}

// Hunter positions for Act 1 (killed at kill1/2/3) and Act 4 (killed at pKill1/2/3).
function hunterPos(idx, t, enterT, killT) {
  if (t < enterT || t > killT) return null;
  const p = ease(t, enterT, enterT + 1400);
  const bases = [
    { x0: 168, y0: 8, x1: 93, y1: 13 },
    { x0: 170, y0: 56, x1: 95, y1: 51 },
    { x0: 174, y0: 32, x1: 101, y1: 32 },
  ];
  const b = bases[idx];
  const hover = p >= 1 ? Math.sin(t / 240 + idx * 2.1) * 1.8 : 0;
  return { x: lerp(b.x0, b.x1, p), y: lerp(b.y0, b.y1, p) + hover };
}

// Act 4 hero (now WE are the Ghost Wing!) trajectory (21650..29400).
export function hero4At(t) {
  if (t < B.paradox + 100 || t > B.reset) return null;
  const x = track([
    [B.paradox + 100, 20], [B.pKill1 - 150, 44], [B.pKill2 - 150, 50],
    [B.pKill3 - 150, 56], [B.salute2, 58], [B.escape, 60], [B.reset, 188],
  ], t);
  const y = track([
    [B.paradox + 100, 32], [B.pKill1 - 150, 14], [B.pKill2 - 150, 50],
    [B.pKill3 - 150, 26], [B.salute2, 20], [B.escape, 20], [B.reset, 11],
  ], t);
  let ys = 1;
  if (t >= B.salute2 + 300 && t < B.escape - 200) {
    ys = 0.4 + 0.6 * Math.abs(Math.cos(span(t, B.salute2 + 300, B.escape - 200) * TAU));
  } else if (t >= B.pKill1 && t < B.pKill2 + 120) {
    ys = 0.45 + 0.55 * Math.abs(Math.cos(span(t, B.pKill1, B.pKill2 + 120) * Math.PI));
  }
  const glow = 1 - ease(t, B.escape + 400, B.reset - 400);
  return { x, y, ys, glow };
}

// Act 4 past-self trajectory (the ship we just saved!).
export function pastSelfAt(t) {
  if (t < B.paradox || t > B.reset - 200) return null;
  if (t < B.escape) {
    return {
      x: lerp(58, 62, span(t, B.paradox, B.escape)),
      y: 35 + Math.sin(t / 280) * 1.2,
      ys: 1,
    };
  }
  // Drifts right into the black hole's rim to close the causal loop!
  const p = span(t, B.escape, B.reset - 200);
  const e = p * p;
  return {
    x: lerp(62, 126, e),
    y: lerp(35, 32, e) + Math.sin(p * Math.PI * 2) * 5 * (1 - p),
    ys: Math.max(0.35, 1 - p * 0.55),
    vanish: p > 0.92,
  };
}

// ---- Act 1: Patrol, Ambush, Ghost Rescue, Gravity Pull -----------------

function drawHunter(ctx, h, t, idx) {
  haloed(ctx, (c) => sprite(c, HUNTER, h.x, h.y, { map: HUNTER_INK }));
  const beat = Math.floor(t / 120 + idx) % 3;
  if (beat === 0) { dot(ctx, h.x - 3, h.y, GLINT); dot(ctx, h.x - 5, h.y, HOT); }
  const glow = 2 + Math.round(Math.abs(Math.sin(t / 65 + idx)) * 2);
  rect(ctx, h.x + 8, h.y - 1, glow, 1, SOFT);
  rect(ctx, h.x + 8, h.y + 1, glow, 1, SOFT);
}

function drawLaserLance(ctx, x0, y0, x1, y1, p, ink = GLINT) {
  const bx = lerp(x0, x1, p);
  const by = lerp(y0, y1, p);
  const tx = lerp(x0, x1, Math.max(0, p - 0.35));
  const ty = lerp(y0, y1, Math.max(0, p - 0.35));
  line(ctx, tx, ty, bx, by, HOT);
  line(ctx, lerp(tx, bx, 0.45), lerp(ty, by, 0.45), bx, by, ink);
}

function drawAct1(ctx, t) {
  const pull = t >= B.pull ? span(t, B.pull, B.cockpit) : 0;
  const bhx = 128 - ease(t, B.pull, B.cockpit) * 10;
  const bhR = 13 + ease(t, B.pull, B.cockpit) * 6;

  drawSpaceStars(ctx, t, pull, bhx, 32);
  drawBlackHole(ctx, bhx, 32, bhR, t);

  const v = victimAt(t);

  // Hunters (enter at B.ambush, killed at kill1/2/3).
  const kills = [B.kill1, B.kill2, B.kill3];
  const hunters = [0, 1, 2].map((i) => hunterPos(i, t, B.ambush + i * 160, kills[i]));

  // Clipping shot from Hunter 0 at t = 3350..3700.
  if (t >= 3350 && t < B.clipped) {
    const h0 = hunters[0];
    if (h0 && v) drawLaserLance(ctx, h0.x - 6, h0.y, v.x + 2, v.y + 2, span(t, 3350, B.clipped), GLINT);
  }
  if (t >= B.clipped && t < B.clipped + 480 && v) {
    burst(ctx, v.x + 1, v.y + 3, t - B.clipped, false);
  }

  // Converging targeting lock beams from surviving Hunters onto victim (4400..5800).
  if (v && t >= B.trap && t < B.kill3) {
    const charge = span(t, B.trap, B.rift1);
    const pulse = Math.floor(t / 90) % 2 === 0;
    hunters.forEach((h) => {
      if (!h) return;
      line(ctx, h.x - 6, h.y, v.x + 2, v.y, charge > 0.65 && pulse ? HOT : LOW, charge > 0.65 ? 2 : 3);
    });
    // Corner lock brackets around our trapped ship.
    if (t < B.kill1) {
      const br = Math.round(lerp(16, 10, easeIO(charge)));
      const ink = charge > 0.7 && pulse ? GLINT : MID;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          rect(ctx, v.x + sx * br - (sx > 0 ? 2 : 0), v.y + sy * Math.round(br * 0.65), 3, 1, ink);
          rect(ctx, v.x + sx * br, v.y + sy * Math.round(br * 0.65) - (sy > 0 ? 2 : 0), 1, 3, ink);
        }
      }
    }
  }

  // Draw surviving Hunters + their kill bursts.
  hunters.forEach((h, i) => {
    if (h) drawHunter(ctx, h, t, i);
    const kb = hunterPos(i, kills[i] - 1, B.ambush + i * 160, kills[i]);
    if (kb && t >= kills[i]) burst(ctx, kb.x, kb.y, t - kills[i], i === 2);
  });

  // Spacetime rift opening on the left (5400..6500).
  if (t >= B.rift1 && t < 6600) {
    const open = t < 5900 ? ease(t, B.rift1, 5900) : 1 - ease(t, 6000, 6600);
    drawRift(ctx, 20, 32, open, t);
  }

  // Ghost Wing firing bolts at the three Hunters.
  const g = ghost1At(t);
  kills.forEach((kt, i) => {
    if (t >= kt - 260 && t < kt) {
      const gp = ghost1At(kt - 260);
      const hp = hunterPos(i, kt - 1, B.ambush + i * 160, kt);
      if (gp && hp) drawLaserLance(ctx, gp.x + 12, gp.y, hp.x - 4, hp.y, span(t, kt - 260, kt), GLINT);
    }
  });

  // Radio salute pulse between Ghost and Victim.
  if (t >= B.salute1 + 250 && t < B.salute1 + 850 && v && g) {
    ring(ctx, g.x, g.y + 4, (t - B.salute1 - 250) / 36, MID, (t - B.salute1 - 250) / 50);
  }

  // Draw Victim starfighter.
  if (v) {
    if (v.damaged) drawSmoke(ctx, v.x, v.y, t);
    drawStarfighter(ctx, v.x, v.y, t, {
      ys: v.ys,
      plumeLen: v.damaged ? 2 : 4,
      sputter: v.damaged,
    });
  }

  // Draw Ghost Wing with phosphor afterimage trail.
  if (g) {
    const trail = [75, 150, 230].map((dt) => ghost1At(t - dt)).filter(Boolean);
    drawStarfighter(ctx, g.x, g.y, t, {
      ghost: true,
      ys: g.ys,
      plumeLen: t > 8550 ? 9 : 6,
      trail,
    });
  }

  // Pull debris flying into the black hole right before the cockpit cut.
  if (pull > 0.1) {
    for (let i = 0; i < 8; i++) {
      const ph = frac(pull * 2.2 + i / 8);
      const a = noise(i, 31) * TAU;
      const d = lerp(42, bhR, easeIn(ph));
      dot(ctx, bhx + Math.cos(a) * d, 32 + Math.sin(a) * d * 0.65, ph > 0.6 ? HOT : SOFT);
    }
  }
}

// ---- Act 2: First-Person Cockpit Dive into the Event Horizon -----------

function drawCockpit(ctx, t) {
  const p = span(t, B.cockpit, B.tunnel);
  const shake = p > 0.25 ? (p - 0.25) * 1.8 : 0;
  const sx = Math.round(Math.sin(t / 37) * shake);
  const sy = Math.round(Math.cos(t / 43) * shake);
  const roll = Math.sin(p * Math.PI * 2.2) * 0.22 * (1 - p * 0.5);

  // 1. Deep void & radial rushing stars through the windscreen.
  rect(ctx, 0, 0, W, H, BG);
  for (let i = 0; i < 36; i++) {
    const ang = noise(i, 41) * TAU + roll;
    const z = frac(noise(i, 42) - p * 2.6);
    const d0 = 10 + (1 - z) * 85;
    const d1 = d0 + (1 - z) * (4 + p * 12);
    const ink = z < 0.35 ? HOT : z < 0.68 ? MID : LOW;
    line(ctx, 80 + sx + Math.cos(ang) * d0, 29 + sy + Math.sin(ang) * d0 * 0.72,
      80 + sx + Math.cos(ang) * d1, 29 + sy + Math.sin(ang) * d1 * 0.72, ink);
  }

  // 2. The Colossal Black Hole filling the windscreen!
  const bhR = lerp(13, 54, easeIn(p) * 0.75 + p * 0.25);
  drawBlackHole(ctx, 80 + sx, 29 + sy, bhR, t, -0.15 + roll);

  // 3. Holographic HUD projected onto the canopy glass.
  const hudOn = p < 0.9 || Math.floor(t / 55) % 2 === 0;
  if (hudOn) {
    // Artificial pitch horizon bars rotating with roll.
    const hc = Math.cos(roll);
    const hs = Math.sin(roll);
    for (const side of [-1, 1]) {
      const x1 = 80 + side * 14 * hc;
      const y1 = 29 + side * 14 * hs;
      const x2 = 80 + side * 26 * hc;
      const y2 = 29 + side * 26 * hs;
      line(ctx, x1, y1, x2, y2, SOFT);
      dot(ctx, x1, y1 + 2, SOFT);
    }
    // Central target diamond.
    ring(ctx, 80, 29, 4, p > 0.6 ? HOT : MID, 4);
    dot(ctx, 80, 29, GLINT);

    // Left bar: Velocity / Thrust ladder.
    for (let y = 14; y <= 42; y += 4) rect(ctx, 18, y, 4, 1, LOW);
    const velH = Math.round(lerp(8, 28, p));
    rect(ctx, 16, 42 - velH, 1, velH, p > 0.7 ? HOT : MID);

    // Right bar: Gravity-well danger meter.
    for (let y = 14; y <= 42; y += 4) rect(ctx, 138, y, 4, 1, LOW);
    const gH = Math.round(lerp(10, 28, easeOut(p)));
    rect(ctx, 143, 42 - gH, 1, gH, p > 0.55 ? GLINT : HOT);

    // Top-center countdown to event horizon (`999` -> `000`) with dark halo for crisp contrast.
    const distNum = String(Math.max(0, Math.round((1 - p) * 999))).padStart(3, '0');
    rect(ctx, 69, 3, 21, 9, BG);
    rect(ctx, 69, 11, 21, 1, SOFT);
    dot(ctx, 69, 3, SOFT); dot(ctx, 89, 3, SOFT);
    drawDigits(ctx, distNum, 74, 4, p > 0.72 ? GLINT : HOT);
  }

  // 4. Foreground Canopy Struts (heavy crisp framing with inner bevel).
  for (let i = 0; i < 24; i++) {
    // Upper-left & upper-right angled pillars.
    rect(ctx, 0, 22 - i, Math.max(1, i + 1), 1, BG);
    rect(ctx, i + 1, 22 - i, 3, 1, DEEP);
    dot(ctx, i + 4, 22 - i, LOW);
    rect(ctx, W - Math.max(1, i + 1), 22 - i, Math.max(1, i + 1), 1, BG);
    rect(ctx, W - 4 - i, 22 - i, 3, 1, DEEP);
    dot(ctx, W - 5 - i, 22 - i, LOW);
  }
  // Rivets and a stress fracture creeping across the glass.
  for (let i = 3; i < 22; i += 6) { dot(ctx, i, 22 - i, MID); dot(ctx, W - 1 - i, 22 - i, MID); }
  const crack = Math.min(1, 0.35 + p);
  const CRACK = [[137, 12], [129, 15], [126, 21], [118, 22], [113, 28]];
  const BRANCH = [[129, 15], [122, 10], [114, 11]];
  for (const path of [CRACK, BRANCH]) {
    const n = (path.length - 1) * crack;
    for (let i = 0; i < Math.ceil(n); i++) {
      const f = Math.min(1, n - i);
      line(ctx, path[i][0], path[i][1], lerp(path[i][0], path[i + 1][0], f), lerp(path[i][1], path[i + 1][1], f), SOFT);
    }
  }
  dot(ctx, 129, 15, GLINT);
  // Top visor brow.
  rect(ctx, 20, 0, 120, 2, BG);
  rect(ctx, 22, 2, 116, 1, LOW);

  // Lower instrument console sloping gently down toward center.
  for (let x = 0; x < W; x++) {
    const edge = Math.abs(x - 80) / 80;
    const topY = Math.round(52 - edge * edge * 10);
    rect(ctx, x, topY, 1, H - topY, BG);
    dot(ctx, x, topY, LOW);
    if (topY + 1 < H) dot(ctx, x, topY + 1, DEEP);
  }

  // Panel seams give the console some body.
  for (const x of [43, 117]) line(ctx, x, 53, x + (x < 80 ? -3 : 3), 63, SHADE);
  rect(ctx, 46, 53, 68, 1, DEEP);

  // Left mini-radar scope on console, with the black hole as one enormous blip.
  ellipse(ctx, 30, 56, 9, 6, DEEP);
  ring(ctx, 30, 56, 9, SOFT, 6);
  ring(ctx, 30, 56, 5, SHADE, 3);
  const sweep = (t / 280) % TAU;
  line(ctx, 30, 56, 30 + Math.cos(sweep) * 8, 56 + Math.sin(sweep) * 5, MID);
  ellipse(ctx, 30, lerp(51.5, 55, p), lerp(0.6, 3, p), lerp(0.6, 2, p), HOT);
  dot(ctx, 30, 56, GLINT);

  // Right status waveform on console.
  rect(ctx, 120, 51, 24, 11, DEEP);
  rect(ctx, 120, 51, 24, 1, SOFT);
  rect(ctx, 120, 61, 24, 1, SHADE);
  let last = 56;
  for (let x = 0; x < 21; x++) {
    const spike = frac(x / 21 - t / 520) < 0.12 ? 2 : 0;
    const wy = 56 + Math.round(Math.sin(x * 0.7 + t / 60) * (1 + p * 1.5)) - spike;
    line(ctx, 121 + x, last, 122 + x, wy, p > 0.7 ? GLINT : HOT);
    last = wy;
  }

  // Damage lamp: the clipped wing, flashing on a little ship diagram.
  const warn = Math.floor(t / 230) % 2 === 0;
  rect(ctx, 7, 56, 9, 1, SOFT); rect(ctx, 11, 53, 1, 7, SOFT); rect(ctx, 9, 59, 5, 1, SOFT);
  rect(ctx, 13, 55, 3, 3, warn ? GLINT : SHADE);

  // Blinking indicator LEDs.
  for (let i = 0; i < 4; i++) {
    const on = Math.floor(t / (140 + i * 35)) % 2 === 0;
    rect(ctx, 48 + i * 5, 56, 3, 2, on ? (p > 0.6 ? GLINT : HOT) : SHADE);
    rect(ctx, 94 + i * 5, 56, 3, 2, !on ? MID : SHADE);
    rect(ctx, 48 + i * 5, 60, 3, 1, LOW);
    rect(ctx, 94 + i * 5, 60, 3, 1, LOW);
  }

  // The pilot's gloved fist on the flight stick, fighting the roll.
  const stickX = 80 + Math.round(roll * 18);
  haloed(ctx, (c) => {
    line(c, stickX + 10, 63, stickX + 3, 57, LOW);
    for (let k = 0; k < 6; k++) rect(c, stickX + 3 + k, 56 + k, 7, 2, k % 3 === 0 ? SHADE : LOW);
    rect(c, stickX - 1, 55, 2, 9, SOFT);
    rect(c, stickX - 4, 52, 9, 6, MID);
    rect(c, stickX - 3, 51, 7, 1, HOT);
    for (const y of [53, 55]) rect(c, stickX - 4, y, 6, 1, SHADE);
    rect(c, stickX + 3, 54, 2, 4, HOT);
    rect(c, stickX - 1, 48, 3, 3, SOFT);
    dot(c, stickX, 48, p > 0.7 || warn ? GLINT : HOT);
  });

  // 5. Event Horizon breach transition (14850..15400): radial vector lines flare.
  if (t >= B.tunnel - 550) {
    const bp = span(t, B.tunnel - 550, B.tunnel);
    const r = easeOut(bp) * 95;
    ring(ctx, 80, 29, r, GLINT, r * 0.55);
    ring(ctx, 80, 29, r * 0.65, HOT, r * 0.36);
  }
}

// ---- Act 3: True 3D Vector-Wireframe Singularity Tunnel ----------------

const F3D = 62;
function project(x, y, z) {
  const iz = Math.max(0.25, z);
  return { x: 80 + (x * F3D) / iz, y: 32 + (y * F3D) / iz };
}

function rotate3D([x, y, z], rx, ry, rz) {
  // Roll around Z
  const cz = Math.cos(rz); const sz = Math.sin(rz);
  let x1 = x * cz - y * sz;
  let y1 = x * sz + y * cz;
  let z1 = z;
  // Pitch around X
  const cx = Math.cos(rx); const sx = Math.sin(rx);
  let y2 = y1 * cx - z1 * sx;
  let z2 = y1 * sx + z1 * cx;
  // Yaw around Y
  const cy = Math.cos(ry); const sy = Math.sin(ry);
  return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy];
}

// ---- the Starfighter, modelled in three dimensions ----------------------
//
// Model space: +x starboard, -y up, +z toward the nose. Surfaces are flat
// shaded and depth tested per pixel, so the hull stays solid at any angle.

const v3 = (x, y, z) => [x, y, z];
const mirror = ([x, y, z]) => [-x, y, z];

function buildShip() {
  const tris = [];
  const edges = [];
  const tri = (a, b, c, o = {}) => tris.push({ v: [a, b, c], ...o });
  const quad = (a, b, c, d, o) => { tri(a, b, c, o); tri(a, c, d, o); };
  const edge = (a, b, level, o = {}) => edges.push({ a, b, level, ...o });

  // Fuselage: a needle nose swelling into a faceted hull.
  const nose = v3(0, 0.04, 2.3);
  const station = (z, w, up, down) => [v3(0, -up, z), v3(w * 0.75, -up * 0.55, z), v3(w, 0.04, z), v3(0, down, z), v3(-w, 0.04, z), v3(-w * 0.75, -up * 0.55, z)];
  const A = station(1.05, 0.18, 0.16, 0.13);
  const C = station(-0.05, 0.34, 0.29, 0.22);
  const E = station(-0.98, 0.31, 0.23, 0.18);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    tri(nose, A[i], A[j], { tone: [3, 5] });
    quad(A[i], C[i], C[j], A[j], { tone: [3, 5] });
    quad(C[i], E[i], E[j], C[j], { tone: [2, 5] });
    tri(v3(0, 0, -0.98), E[i], E[j], { flat: 1 });
  }
  edge(nose, A[0], 6); edge(A[0], v3(0, -0.18, 1.1), 6);
  edge(v3(0, -0.31, -0.2), E[0], 5);
  for (let i = 0; i < 6; i++) edge(E[i], E[(i + 1) % 6], 4);

  // Bubble canopy: dark glass, bright frame.
  const front = v3(0, -0.18, 1.1);
  const crown = v3(0, -0.58, 0.42);
  const back = v3(0, -0.3, -0.2);
  const right = v3(0.26, -0.19, 0.34);
  const left = mirror(right);
  for (const side of [right, left]) {
    tri(front, side, crown, { glass: true });
    tri(crown, side, back, { glass: true });
    edge(front, side, 6); edge(side, back, 6);
  }
  edge(front, crown, 5); edge(crown, back, 5);
  // A curved reflection sliding along the glass.
  edge(v3(0.08, -0.4, 0.74), v3(0.1, -0.52, 0.44), 6);

  // Wings, canards, canted twin tails and wingtip cannon, mirrored.
  for (const s of [1, -1]) {
    const m = (p) => (s > 0 ? p : mirror(p));
    const rootF = m(v3(0.28, 0.02, 0.42));
    const rootB = m(v3(0.3, 0.05, -0.9));
    const midF = m(v3(1.02, 0.09, -0.27));
    const midB = m(v3(1.02, 0.09, -0.82));
    const tipF = m(v3(1.68, 0.15, -0.89));
    const tipB = m(v3(1.68, 0.15, -1.17));
    const tip = s > 0 ? { breakable: true } : {};
    quad(rootF, midF, midB, rootB, { tone: [2, 3] });
    quad(midF, tipF, tipB, midB, { tone: [2, 3], ...tip });
    edge(rootF, midF, 6); edge(midF, tipF, 6, tip);
    edge(rootB, midB, 4); edge(midB, tipB, 4, tip);
    // A dark gutter where wing meets hull keeps the two shapes apart.
    edge(m(v3(0.35, 0.02, 0.34)), m(v3(0.35, 0.03, -0.86)), 1);
    edge(midF, midB, 1);
    // Squadron chevron on top, intake shadow and running light underneath.
    quad(m(v3(0.54, 0.02, -0.02)), m(v3(0.74, 0.035, -0.16)), m(v3(0.8, 0.045, -0.76)), m(v3(0.6, 0.03, -0.78)), { flat: 5 });
    quad(m(v3(1.18, 0.07, -0.55)), m(v3(1.34, 0.085, -0.68)), m(v3(1.36, 0.09, -0.93)), m(v3(1.2, 0.075, -0.9)), { flat: 1, ...tip });
    quad(m(v3(0.42, 0.11, 0.12)), m(v3(0.72, 0.13, -0.1)), m(v3(0.72, 0.14, -0.6)), m(v3(0.42, 0.12, -0.6)), { flat: 1 });
    // Wingtip cannon.
    const gunF = m(v3(1.7, 0.15, -0.28));
    const gunB = m(v3(1.7, 0.15, -1.24));
    quad(m(v3(1.64, 0.1, -0.5)), m(v3(1.77, 0.15, -0.5)), m(v3(1.77, 0.15, -1.24)), m(v3(1.64, 0.1, -1.24)), { tone: [3, 4], ...tip });
    quad(m(v3(1.64, 0.21, -0.5)), m(v3(1.77, 0.15, -0.5)), m(v3(1.77, 0.15, -1.24)), m(v3(1.64, 0.21, -1.24)), { tone: [1, 2], ...tip });
    edge(gunF, gunB, 5, tip);
    // Canard.
    tri(m(v3(0.18, 0.02, 1.2)), m(v3(0.66, 0.06, 0.74)), m(v3(0.23, 0.03, 0.76)), { tone: [2, 3] });
    edge(m(v3(0.18, 0.02, 1.2)), m(v3(0.66, 0.06, 0.74)), 6);
    // Tail fin.
    const f0 = m(v3(0.2, -0.19, -0.36));
    const f1 = m(v3(0.54, -0.6, -0.99));
    const f2 = m(v3(0.54, -0.58, -1.22));
    const f3 = m(v3(0.25, -0.13, -1.04));
    quad(f0, f1, f2, f3, { tone: [1, 4] });
    edge(f0, f1, 6); edge(f1, f2, 6); edge(f0, f3, 1);

    // Engine nacelle with a white-hot throat.
    const cx = 0.23 * s;
    const hoop = (r, z) => Array.from({ length: 8 }, (_, i) => v3(cx + Math.cos((i * TAU) / 8) * r, 0.04 + Math.sin((i * TAU) / 8) * r, z));
    const intake = hoop(0.13, -0.7);
    const lip = hoop(0.17, -1.17);
    const throat = hoop(0.085, -1.185);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      quad(intake[i], lip[i], lip[j], intake[j], { tone: [1, 3] });
      tri(v3(cx, 0.04, -1.175), lip[i], lip[j], { flat: 1 });
      tri(v3(cx, 0.04, -1.19), throat[i], throat[j], { flat: 5, core: true });
      edge(lip[i], lip[j], 3);
    }
  }
  return { tris, edges };
}

const SHIP = buildShip();
const RAMP = [DEEP, SHADE, LOW, SOFT, MID, HOT, GLINT];
const LIGHT = [-0.42, -0.78, -0.46];

export function ship3dState(t) {
  const p = span(t, B.tunnel, B.paradox);
  const surge = span(t, B.window + 500, B.paradox);
  const settle = 1 - ease(t, B.window, B.paradox - 300);
  return {
    z: lerp(3.45, 3.85, ease(t, B.tunnel, B.window)) + easeIn(surge) * 6,
    // Two full barrel rolls, with a held bank between them to show the lines.
    roll: track([
      [B.tunnel, -0.55], [16150, 0.38], [16550, 0.46], [18250, TAU - 0.42],
      [18950, TAU + 0.3], [19250, TAU + 0.22], [20950, 2 * TAU], [B.paradox, 2 * TAU],
    ], t),
    pitch: 0.54 + Math.sin(p * TAU * 2) * 0.08 * (1 - surge),
    // It swings out to a near-profile twice, to show off nose, glass and fins.
    yaw: track([
      [B.tunnel, 0.5], [16150, 1.08], [16750, 1.02], [17450, 0.42], [18150, 0.55],
      [18850, 1.12], [19500, 1.05], [20100, 0.55], [B.paradox - 350, 0],
    ], t),
    x: (Math.sin(p * TAU * 1.5) * 0.3 - 0.06) * settle,
    y: Math.cos(p * TAU * 2) * 0.1 * settle - 0.14 * settle,
    charge: ease(t, B.tunnel + 1400, B.window + 200),
    heal: ease(t, B.tunnel + 1100, B.tunnel + 3200),
  };
}

function toCamera(st, p) {
  const r = rotate3D(p, st.pitch, st.yaw, st.roll);
  return [r[0] + st.x, r[1] + st.y, r[2] + st.z];
}

function toScreen(st, p) {
  const c = toCamera(st, p);
  const s = project(c[0], c[1], c[2]);
  return { x: s.x, y: s.y, iz: 1 / c[2], c, m: p };
}

// Per-frame scratch surface for the ship.
const depth = new Float64Array(W * H);
const paint = new Array(W * H);

function fillTri(a, b, c, shade) {
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(area) < 0.01) return;
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
  const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const wa = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
      const wb = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
      const wc = 1 - wa - wb;
      if (wa < -0.001 || wb < -0.001 || wc < -0.001) continue;
      const iz = wa * a.iz + wb * b.iz + wc * c.iz;
      const i = y * W + x;
      if (iz <= depth[i]) continue;
      const mx = wa * a.m[0] + wb * b.m[0] + wc * c.m[0];
      const mz = wa * a.m[2] + wb * b.m[2] + wc * c.m[2];
      const ink = shade(x, y, mx, mz);
      if (!ink) continue;
      depth[i] = iz;
      paint[i] = ink;
    }
  }
}

function strokeEdge(a, b, shade) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const x = Math.floor(lerp(a.x, b.x, f));
    const y = Math.floor(lerp(a.y, b.y, f));
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const i = y * W + x;
    const iz = lerp(a.iz, b.iz, f);
    if (iz < depth[i] * 0.975) continue;
    const ink = shade(k, lerp(a.m[0], b.m[0], f), lerp(a.m[2], b.m[2], f));
    if (!ink) continue;
    depth[i] = Math.max(depth[i], iz);
    paint[i] = ink;
  }
}

// The broken starboard wingtip rematerialises in small tiles.
const mended = (mx, mz, heal) => noise(Math.floor(mx * 11) + 40 * Math.floor(mz * 9), 83) < heal * 1.02 - 0.01;

function drawShip3D(ctx, t) {
  const st = ship3dState(t);
  depth.fill(0);
  paint.fill(null);
  const sweep = span(t, B.tunnel + 3150, B.tunnel + 3850);
  const band = sweep > 0 && sweep < 1 ? lerp(2, -1.4, sweep) : null;
  const swept = (mz) => band !== null && Math.abs(mz - band) < 0.16;

  for (const face of SHIP.tris) {
    const [a, b, c] = face.v.map((p) => toScreen(st, p));
    const u = [b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]];
    const w = [c.c[0] - a.c[0], c.c[1] - a.c[1], c.c[2] - a.c[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    const facing = n[0] * a.c[0] + n[1] * a.c[1] + n[2] * a.c[2] > 0 ? -1 : 1;
    n = n.map((k) => (k * facing) / len);
    const lambert = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    // Clean cel tones: each part keeps to its own range so shapes stay legible.
    let level;
    if (face.core) level = Math.floor(t / 70) % 3 === 0 ? 5 : 6;
    else if (face.flat !== undefined) level = face.flat;
    else if (face.glass) level = lambert > 0.86 ? 1 : 0;
    else level = Math.round(lerp(face.tone[0], face.tone[1], clamp01((lambert - 0.12) / 0.8)));
    if (st.charge > 0.6 && !face.glass && face.flat === undefined) level = Math.min(5, level + 1);
    const ink = RAMP[level];
    fillTri(a, b, c, (x, y, mx, mz) => {
      if (face.breakable && !mended(mx, mz, st.heal)) return null;
      return swept(mz) ? GLINT : ink;
    });
  }

  for (const e of SHIP.edges) {
    const a = toScreen(st, e.a);
    const b = toScreen(st, e.b);
    const level = Math.round(e.level);
    strokeEdge(a, b, (k, mx, mz) => {
      if (e.breakable && !mended(mx, mz, st.heal)) return null;
      return swept(mz) ? GLINT : RAMP[level];
    });
  }

  // The pilot: a helmet and visor riding under the glass.
  const helmet = toScreen(st, v3(0, -0.47, 0.33));
  const seen = (x, y) => x >= 0 && x < W && y >= 0 && y < H && helmet.iz >= depth[y * W + x] * 0.94;
  const hx = Math.round(helmet.x) - 1;
  const hy = Math.round(helmet.y);
  if (toCamera(st, v3(0, -0.6, 0.2))[2] < toCamera(st, v3(0, 0.2, 0.2))[2]) {
    for (const [dx, dy, ink] of [[0, 0, MID], [1, 0, HOT], [2, 0, MID], [0, 1, SOFT], [1, 1, GLINT], [2, 1, SOFT], [1, -1, MID]]) {
      if (seen(hx + dx, hy + dy)) paint[(hy + dy) * W + hx + dx] = ink;
    }
  }

  // A dark keyline lifts the hull off the tunnel behind it.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (paint[i]) continue;
      if ((x > 0 && paint[i - 1]) || (x < W - 1 && paint[i + 1]) || (y > 0 && paint[i - W]) || (y < H - 1 && paint[i + W])) dot(ctx, x, y, BG);
    }
  }
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const ink = paint[y * W + x];
      if (!ink) { x++; continue; }
      let e = x + 1;
      while (e < W && paint[y * W + e] === ink) e++;
      rect(ctx, x, y, e - x, 1, ink);
      x = e;
    }
  }

  // Afterburners: twin flames licking back toward us.
  for (const s of [1, -1]) {
    const flick = 0.5 + 0.12 * Math.sin(t / 33 + s) + (t > B.window + 500 ? 0.5 : 0);
    for (let k = 1; k <= 9; k++) {
      const f = k / 9;
      const q = toScreen(st, v3(0.23 * s + Math.sin(t / 45 + k * 2 + s) * 0.025 * f, 0.04, -1.2 - f * flick));
      const size = f < 0.25 ? 2 : 1;
      if (f > 0.6 && (k + Math.floor(t / 60)) % 2) continue;
      rect(ctx, q.x - size / 2, q.y - size / 2, size, size, f < 0.35 ? GLINT : f < 0.7 ? HOT : MID);
    }
  }

  // Wingtip running lights; the starboard one relights once the wing is whole.
  for (const s of [1, -1]) {
    if (s > 0 && st.heal < 1) continue;
    if (frac(t / 520 + (s > 0 ? 0.5 : 0)) > 0.4) continue;
    const q = toScreen(st, v3(1.72 * s, 0.15, -1.27));
    dot(ctx, q.x, q.y, GLINT);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(ctx, q.x + dx, q.y + dy, HOT);
  }

  if (st.heal < 1) drawRepair(ctx, st, t);
}

// Ragged scaffolding, sparks and shards homing in on the missing wingtip.
function drawRepair(ctx, st, t) {
  const at = (x, y, z) => toScreen(st, v3(x, y, z));
  const outline = [at(1.02, 0.09, -0.27), at(1.68, 0.15, -0.89), at(1.68, 0.15, -1.17), at(1.02, 0.09, -0.82)];
  for (let i = 0; i < 3; i++) line(ctx, outline[i].x, outline[i].y, outline[i + 1].x, outline[i + 1].y, SOFT, 3);
  for (let i = 0; i < 14; i++) {
    const home = [lerp(1.05, 1.7, noise(i, 85)), 0.12, lerp(-1.15, -0.45, noise(i, 86))];
    const arrive = clamp01(st.heal * 1.5 - noise(i, 87) * 0.5);
    if (arrive >= 1) continue;
    const far = 1 - easeIO(arrive);
    const swirl = i * 2.4 + t / 260;
    const q = at(home[0] + Math.cos(swirl) * far * 1.3, home[1] + Math.sin(swirl) * far * 0.9, home[2] - far * 0.4);
    rect(ctx, q.x, q.y, i % 3 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1, arrive > 0.5 ? GLINT : HOT);
  }
  const k = Math.floor(t / 60);
  const root = at(1.02, 0.09, lerp(-0.8, -0.3, noise(k, 88)));
  for (let i = 0; i < 4; i++) dot(ctx, root.x + (noise(k + i, 89) - 0.5) * 7, root.y + (noise(k + i, 90) - 0.5) * 7, i % 2 ? GLINT : HOT);
}

// Ribbons peeling off the wingtips draw the barrel roll in the air.
function drawContrails(ctx, t) {
  for (const s of [1, -1]) {
    let prev = null;
    for (let k = 0; k <= 13; k++) {
      const then = t - k * 38;
      if (then < B.tunnel) break;
      const st = ship3dState(then);
      if (s > 0 && st.heal < 0.9) break;
      const q = toScreen(st, v3(1.68 * s, 0.15, -1.2 - k * 0.07));
      if (prev) line(ctx, prev.x, prev.y, q.x, q.y, k < 3 ? HOT : k < 6 ? MID : k < 10 ? SOFT : LOW);
      prev = q;
    }
  }
}

function drawSingularity(ctx, t) {
  const p = span(t, B.tunnel, B.paradox);
  rect(ctx, 0, 0, W, H, BG);

  // 1. Receding 3D octagonal spacetime tunnel.
  const rings = 9;
  const sides = 8;
  const speed = 2.4;
  const ringPts = [];
  for (let i = 0; i < rings; i++) {
    // z from 0.9 to 9.9, moving smoothly toward camera.
    const z = 0.9 + frac(i / rings - p * speed) * 9.0;
    const twist = z * 0.24 - p * TAU * 1.2;
    const radius = 2.65 + Math.sin(z * 0.7 - p * 8) * 0.18;
    const pts = [];
    for (let k = 0; k < sides; k++) {
      const a = (k * TAU) / sides + twist;
      pts.push(project(Math.cos(a) * radius, Math.sin(a) * radius * 0.78, z));
    }
    ringPts.push({ z, pts });
  }
  ringPts.sort((a, b) => b.z - a.z);

  // Draw longitudinal rails connecting consecutive rings (far to near).
  for (let i = 0; i < ringPts.length - 1; i++) {
    const far = ringPts[i];
    const near = ringPts[i + 1];
    const ink = far.z > 6.4 ? DEEP : far.z > 3.8 ? SHADE : LOW;
    for (let k = 0; k < sides; k++) {
      line(ctx, far.pts[k].x, far.pts[k].y, near.pts[k].x, near.pts[k].y, ink);
    }
  }
  // Draw octagonal rings (far to near) — slightly restrained so the 3D ship pops!
  for (const r of ringPts) {
    const ink = r.z > 7.5 ? DEEP : r.z > 4.6 ? SHADE : r.z > 2.2 ? LOW : SOFT;
    for (let k = 0; k < sides; k++) {
      const a = r.pts[k];
      const b = r.pts[(k + 1) % sides];
      line(ctx, a.x, a.y, b.x, b.y, ink);
    }
  }

  // Light torn into streaks, running backwards out of the vanishing point.
  for (let i = 0; i < 26; i++) {
    const a = noise(i, 71) * TAU - p * 2.4;
    const z = frac(noise(i, 72) + p * 6);
    const d0 = 9 + z * z * 88;
    const d1 = d0 + 2 + z * 9;
    line(ctx, 80 + Math.cos(a) * d0, 32 + Math.sin(a) * d0 * 0.6, 80 + Math.cos(a) * d1, 32 + Math.sin(a) * d1 * 0.6, z > 0.7 ? MID : z > 0.4 ? LOW : SHADE);
  }
  // Heart of the singularity: a slow pulse far down the throat.
  const beat = frac(p * 7);
  ring(ctx, 80, 32, 2 + beat * 9, beat < 0.4 ? LOW : SHADE, 1.5 + beat * 6);

  // 2. Counter-clockwise rewinding chronometer around the flight path.
  const clockR = 29;
  for (let k = 0; k < 48; k++) {
    const a = (k * TAU) / 48 - p * TAU * 0.35;
    const major = k % 4 === 0;
    const inner = clockR - (major ? 3 : 0);
    line(ctx, 80 + Math.cos(a) * inner * 1.25, 32 + Math.sin(a) * inner, 80 + Math.cos(a) * clockR * 1.25, 32 + Math.sin(a) * clockR, major ? SOFT : SHADE);
  }
  const handA = -p * TAU * 3.5 - Math.PI / 2;
  for (let k = 3; k >= 0; k--) {
    // Phosphor sweep trailing the minute hand.
    const a = handA + k * 0.12;
    line(ctx, 80, 32, 80 + Math.cos(a) * 31, 32 + Math.sin(a) * 25, [MID, LOW, SHADE, DEEP][k]);
  }
  line(ctx, 80, 32, 80 + Math.cos(handA / 12) * 19, 32 + Math.sin(handA / 12) * 15, LOW);

  // 3. The Diamond Time-Portal opening at the vanishing point (19800..21600).
  if (t >= B.window) {
    const wp = ease(t, B.window, B.paradox - 250);
    const dr = wp * 24;
    // Fill diamond interior with a glimpse of the past!
    for (let dy = -Math.round(dr * 0.85); dy <= Math.round(dr * 0.85); dy++) {
      const half = Math.round((1 - Math.abs(dy) / (dr * 0.85 + 0.5)) * dr);
      rect(ctx, 80 - half, 32 + dy, half * 2 + 1, 1, BG);
    }
    if (dr > 6) {
      // Tiny preview inside the diamond: black hole dot + trapped ship + 3 Hunter blips!
      ellipse(ctx, 80 + dr * 0.42, 32, Math.max(1, dr * 0.14), Math.max(1, dr * 0.14), DEEP);
      ring(ctx, 80 + dr * 0.42, 32, Math.max(2, dr * 0.18), MID);
      rect(ctx, 80 - dr * 0.2, 32, 3, 1, HOT);
      dot(ctx, 80 + dr * 0.08, 32 - 3, MID);
      dot(ctx, 80 + dr * 0.12, 32 + 3, MID);
      dot(ctx, 80 + dr * 0.15, 32, MID);
    }
    // Blazing diamond border.
    const top = [80, 32 - dr * 0.85];
    const right = [80 + dr, 32];
    const bot = [80, 32 + dr * 0.85];
    const left = [80 - dr, 32];
    line(ctx, top[0], top[1], right[0], right[1], GLINT);
    line(ctx, right[0], right[1], bot[0], bot[1], GLINT);
    line(ctx, bot[0], bot[1], left[0], left[1], GLINT);
    line(ctx, left[0], left[1], top[0], top[1], GLINT);
  }

  // 4. Temporal healing sparks spiralling onto the 3D Starfighter.
  const st = ship3dState(t);
  if (st.charge > 0.05 && st.charge < 0.98) {
    for (let i = 0; i < 12; i++) {
      const sp = frac(p * 3.5 + i / 12);
      const a = sp * TAU * 2 + i;
      const rad = lerp(28, 3, easeIO(sp));
      dot(ctx, 80 + Math.cos(a) * rad, 32 + Math.sin(a) * rad * 0.75, sp > 0.6 ? GLINT : HOT);
    }
  }

  // 5. The Starfighter itself, solid, mid barrel roll.
  drawContrails(ctx, t);
  drawShip3D(ctx, t);

  // Mission clock: the cockpit countdown reached zero and kept going.
  const rewound = String(Math.round(p * 999)).padStart(3, '0');
  haloed(ctx, (c) => drawDigits(c, '-' + rewound, 3, 56, p > 0.7 ? GLINT : MID));
  // Hull integrity climbs back as the wing knits itself together.
  for (let i = 0; i < 8; i++) rect(ctx, 132 + i * 3, 57, 2, 4, i < 3 + Math.floor(st.heal * 5.01) ? (st.heal >= 1 ? GLINT : HOT) : SHADE);

  // 6. Wavy spacetime rift surge as we punch back into real space (21100..21600).
  if (t >= B.paradox - 500) {
    const fp = ease(t, B.paradox - 500, B.paradox);
    drawRift(ctx, 80, 32, 0.8 + fp * 2.4, t);
  }
}

// ---- Act 4: The Paradox Reveal, Hero Rescue, Salute & Seamless Loop ----

function drawAct4(ctx, t) {
  const bhx = 128;
  const bhR = 13;

  drawSpaceStars(ctx, t, 0, bhx, 32);
  drawBlackHole(ctx, bhx, 32, bhR, t);

  const past = pastSelfAt(t);
  const hero = hero4At(t);
  const kills = [B.pKill1, B.pKill2, B.pKill3];
  const hunters = [0, 1, 2].map((i) => hunterPos(i, t, B.paradox - 1600, kills[i]));

  // Converging beams pinning our past self until we take out the Hunters!
  if (past && t < B.pKill3) {
    const pulse = Math.floor(t / 85) % 2 === 0;
    hunters.forEach((h) => {
      if (!h) return;
      line(ctx, h.x - 6, h.y, past.x + 2, past.y, pulse ? HOT : MID, 2);
    });
  }

  // Surviving Hunters + explosions.
  hunters.forEach((h, i) => {
    if (h) drawHunter(ctx, h, t, i);
    const kb = hunterPos(i, kills[i] - 1, B.paradox - 1600, kills[i]);
    if (kb && t >= kills[i]) burst(ctx, kb.x, kb.y, t - kills[i], i === 2);
  });

  // Spacetime rift at x=20 as WE burst out!
  if (t >= B.paradox && t < B.paradox + 1350) {
    const open = t < B.paradox + 350 ? ease(t, B.paradox, B.paradox + 350) : 1 - ease(t, B.paradox + 450, B.paradox + 1350);
    drawRift(ctx, 20, 32, open, t);
  }

  // Our hero twin-lance shots into the three Hunters!
  kills.forEach((kt, i) => {
    if (t >= kt - 320 && t < kt) {
      const hp = hunterPos(i, kt - 1, B.paradox - 1600, kt);
      const sp = hero4At(kt - 320);
      if (sp && hp) {
        const lp = span(t, kt - 320, kt);
        drawLaserLance(ctx, sp.x + 12, sp.y - 1, hp.x - 4, hp.y - 1, lp, GLINT);
        drawLaserLance(ctx, sp.x + 12, sp.y + 1, hp.x - 4, hp.y + 1, lp, HOT);
      }
    }
  });

  // Wing-to-wing salute radio ping between Hero and Past Self!
  if (t >= B.salute2 + 350 && t < B.salute2 + 1150 && hero && past) {
    const age = t - B.salute2 - 350;
    ring(ctx, hero.x, hero.y + 5, 2 + age / 34, age < 450 ? GLINT : MID, 1 + age / 48);
  }

  // Draw Past Self (drifting toward the black hole after escape, vanishing at horizon).
  if (past && !past.vanish) {
    drawSmoke(ctx, past.x, past.y, t);
    drawStarfighter(ctx, past.x, past.y, t, { ys: past.ys, plumeLen: 2, sputter: true });
  }
  // Tiny horizon shimmer when Past Self crosses the event horizon (29100..29600).
  if (t >= B.reset - 400 && t < B.reset + 200) {
    const sp = span(t, B.reset - 400, B.reset + 200);
    ring(ctx, 126, 32, 2 + sp * 9, sp < 0.5 ? GLINT : SOFT);
  }

  // Draw Hero (us!) with phosphor trail that cools as we streak to freedom.
  if (hero) {
    const trail = hero.glow > 0.25 ? [70, 140, 215].map((dt) => hero4At(t - dt)).filter(Boolean) : null;
    drawStarfighter(ctx, hero.x, hero.y, t, {
      ghost: hero.glow > 0.35,
      ys: hero.ys,
      plumeLen: t >= B.escape ? 10 : 6,
      trail,
    });
  }
}

// ---- master stage ------------------------------------------------------

function drawStarfighter3(ctx, state, time) {
  const t = ((time % D) + D) % D;
  if (t < B.cockpit) drawAct1(ctx, t);
  else if (t < B.tunnel) drawCockpit(ctx, t);
  else if (t < B.paradox) drawSingularity(ctx, t);
  else drawAct4(ctx, t);
}

export const STARFIGHTER_3_SCENE = {
  name: 'starfighter-3',
  label: 'Starfighter 3',
  durationMs: SF3_DURATION_MS,
  stillAtMs: 12400,
  fade: 0.9,
  draw: drawStarfighter3,
};
