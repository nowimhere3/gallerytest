// ---- SCENE: under the bodhi tree ------------------------------------------
//
// A gently smiling, round-bellied Buddha sits cross-legged, dead centre and
// facing the viewer, beneath a heart-leaved Bodhi tree. He only breathes (and
// once, near dusk, smiles a little more). Everything else is the woodland
// loving him: a dew drop and its ripple, butterflies, a songbird that lands on
// his shoulder, a squirrel that offers an acorn, a leaf that finds his palm, a
// frog, a lotus that opens, and finally fireflies that gather into his halo.
//
// Pure function of scene time. No random numbers at draw time, no mutable
// state: t=durationMs is the same picture as t=0. Every ambient oscillation
// completes a whole number of cycles per loop, and every visitor is off screen
// (and every one-off object reset) before the seam.

import {
  ARCADE_BG, ARCADE_INK, ARCADE_WIDTH, ARCADE_HEIGHT,
  drawArcadeLine, arcadePath, arcadeClamp01, easeInOutCubic,
} from './arcade-scenes.js';

export const BODHI_DURATION_MS = 32000;
const D = BODHI_DURATION_MS;
const TAU = Math.PI * 2;
const INK = { 0: ARCADE_BG, 1: ARCADE_INK[1], 2: ARCADE_INK[2], 3: ARCADE_INK[3] };

export const BODHI_CENTER_X = 80;
const GROUND_Y = 57; // last row the Buddha occupies

// ---- small helpers --------------------------------------------------------

const wave = (t, cycles, phase = 0) => Math.sin(TAU * (cycles * t / D + phase));
const smooth = (a, b, t) => easeInOutCubic(arcadeClamp01((t - a) / (b - a)));
const rect = (ctx, x, y, w, h, ink) => { ctx.fillStyle = ink; ctx.fillRect(x, y, w, h); };
const dot = (ctx, x, y, ink) => { ctx.fillStyle = ink; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };

let seed = 7919;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// Draw a string mask. '.' transparent, '0' opaque background, '1'..'3' inks.
// Horizontal runs of one ink are merged so the big Buddha stays cheap.
function drawMask(ctx, rows, left, top, flip = false, tint = null) {
  for (let r = 0; r < rows.length; r++) {
    const row = flip ? [...rows[r]].reverse().join('') : rows[r];
    let c = 0;
    while (c < row.length) {
      const ch = row[c];
      if (ch === '.') { c++; continue; }
      let e = c + 1;
      while (e < row.length && row[e] === ch) e++;
      ctx.fillStyle = tint && ch !== '0' ? tint : INK[ch];
      ctx.fillRect(left + c, top + r, e - c, 1);
      c = e;
    }
  }
}

// Creatures get a one-pixel dark outline so they read against foliage and body.
function drawSprite(ctx, rows, left, top, flip = false, tint = null) {
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawMask(ctx, rows, left + ox, top + oy, flip, ARCADE_BG);
  drawMask(ctx, rows, left, top, flip, tint);
}

// ---- THE BUDDHA -----------------------------------------------------------
//
// A round-bellied sitter: flame-tipped ushnisha, curled hair, long lobes, closed
// curved eyes, a robe open over the belly, and hands resting thumb to thumb.
// Grid rows with an odd number land on the brighter CRT scanline.
// Each mask row runs from the left silhouette to the centre seam.
// Mirroring keeps the gaze and seated posture square to the viewer.
export const BUDDHA_W = 56;
export const BUDDHA_H = 46;
export const BUDDHA_LEFT = BODHI_CENTER_X - BUDDHA_W / 2;
export const BUDDHA_TOP = GROUND_Y - BUDDHA_H + 1;

const HEAD_HALF = [ // rows 1-24
  '03', // Flame jewel on the ushnisha
  '022',
  '00121',
  '021212',
  '00112222',
  '011212121', // Curled hair
  '0121212121',
  '01212121212',
  '01111222222', // Hairline
  '01122222223', // Forehead mark
  '01222222222',
  '021222111222', // Arched brows
  '0221221222112',
  '0211222222212',
  '0211221222122', // Closed, curved eyes
  '0211222000223',
  '0221222222223',
  '0221222222212',
  '021222220222',
  '021122222000', // Smile
  '031012222223',
  '022001222222',
  '0110..111111',
  '122222', // Neck
];

const ROBE_HALF = [ // rows 21-45
  '00000',
  '022222',
  '00222222',
  '000021222222', // Sloping shoulders, robe open at the chest
  '00221212322222',
  '0022112122232222',
  '02211121222223322',
  '021111212122222213',
  '0211112122211111122', // Chest fold
  '02111121122222222222',
  '02121110122223332222', // Round belly catching the light
  '021121101222332222222',
  '021211012223222222222',
  '0211211012222222222222',
  '00211111012222222222220', // Navel; forearms turn inward
  '021112222011222222222222',
  '0222211222221122222222222',
  '02233221112222211222200000',
  '022111122111122222111200333', // Hands in meditation, knees spread
  '0212222111111111222003323300',
  '0212222222000111100003333333',
  '0211112222222000222100022222', // Upturned soles
  '0211001002222222212222211000',
  '021111111000222222222111111',
  '00021111111110002222222222', // Crossed shins on the seat
];

// The dusk smile: corners lift a little further and the cheeks catch light.
const SMILE_ROWS = {
  17: '0221223222223',
  18: '0221222202212',
  19: '021222200222',
  21: '031012222233',
};

function buildBuddha(lift, smile) {
  const halfWidth = BUDDHA_W / 2;
  const grid = Array.from({ length: BUDDHA_H }, () => '.'.repeat(BUDDHA_W));
  const paintHalf = (pixels, y) => {
    const half = pixels.padStart(halfWidth, '.');
    const row = half + [...half].reverse().join('');
    grid[y] = [...row].map((pixel, x) => pixel === '.' ? grid[y][x] : pixel).join('');
  };
  ROBE_HALF.forEach((pixels, i) => {
    const y = 21 + i;
    // Inhaling raises the shoulders and chest by one pixel.
    if (lift && y < 29) paintHalf(pixels, y - 1);
    paintHalf(pixels, y);
  });
  HEAD_HALF.forEach((pixels, i) => {
    const y = 1 + i;
    paintHalf((smile && SMILE_ROWS[y]) || pixels, y - lift);
  });
  return grid;
}

const BUDDHA_GRIDS = [0, 1].flatMap(lift => [0, 1].map(smile => buildBuddha(lift, smile)));
export const bodhiBuddhaGrid = (lift, smile) => BUDDHA_GRIDS[lift * 2 + smile];
const buddhaSolid = (x, y, grid) => {
  const gx = x - BUDDHA_LEFT, gy = y - BUDDHA_TOP;
  return gx >= 0 && gx < BUDDHA_W && gy >= 0 && gy < BUDDHA_H && grid[gy][gx] !== '.';
};

// Breath: eight full breaths per loop (4s each). Smile: a little deeper at dusk.
export const bodhiBreathLift = t => (wave(t, 8, -0.25) > 0.35 ? 1 : 0);
export const bodhiSmile = t => (t >= 21500 && t < 29800 ? 1 : 0);

// ---- environment: static layers -------------------------------------------

const edge = x => 8 + 0.0028 * (x - 80) * (x - 80);
const CANOPY_BOTTOM = [];
const CANOPY_RECTS = [];
const HOLE_RECTS = [];
const HEARTS = [];
for (let x = 0; x < ARCADE_WIDTH; x++) {
  const bottom = Math.round(edge(x) + 1.4 * Math.sin(x * 0.7) + rnd() * 1.6);
  CANOPY_BOTTOM.push(bottom);
  CANOPY_RECTS.push([x, 0, 1, bottom, 1]);
}
for (let i = 0; i < 150; i++) {
  const x = Math.floor(rnd() * 158);
  const y = Math.floor(rnd() * (CANOPY_BOTTOM[x] - 3));
  CANOPY_RECTS.push([x, y, 2, 1, 2]);
}
for (let i = 0; i < 40; i++) {
  const x = 3 + Math.floor(rnd() * 154);
  if (Math.abs(x - 80) < 12) continue;
  const y = 1 + Math.floor(rnd() * Math.max(1, CANOPY_BOTTOM[x] - 5));
  HOLE_RECTS.push([x, y, 2, 1]);
}
for (let x = 2; x < 158; x += 3 + Math.floor(rnd() * 4)) {
  if (Math.abs(x - 80) < 10) continue;
  HEARTS.push({ x, y: CANOPY_BOTTOM[x] - 2, ph: rnd(), ink: rnd() < 0.62 ? 2 : 1 });
}
const HEART = ['22.22', '22222', '.222.', '..2..', '..1..'];

const HILLS = [];
for (let x = 0; x < ARCADE_WIDTH; x++) {
  const y = 46 + Math.round(2 * Math.sin(x / 13) + 1.5 * Math.sin(x / 5.3 + 1));
  HILLS.push([x, y, 1, 58 - y, 1]);
  if (x % 3 === 0) HILLS.push([x, y, 1, 1, 2]);
}
const STARS = [];
for (let i = 0; i < 16; i++) {
  const left = i % 2 === 0;
  STARS.push({ x: left ? 4 + Math.floor(rnd() * 54) : 100 + Math.floor(rnd() * 19), y: 20 + Math.floor(rnd() * 24), ph: rnd() });
}
const GRASS = [];
for (let x = 1; x < ARCADE_WIDTH; x += 4 + Math.floor(rnd() * 5)) {
  if (x > 8 && x < 48) continue; // the pond
  GRASS.push({ x, h: 2 + Math.floor(rnd() * 3), ph: rnd() });
}

// ---- masks for the creatures ----------------------------------------------

const BIRD_SIT = ['..222...', '.2202...', '3222222.', '.2322222', '..22222.', '...1.1..'];
const BIRD_UP = ['.2....2.', '..2..2..', '3202222.', '.2222222', '..2222..', '........'];
const BIRD_DOWN = ['3202222.', '.2222222', '.2222222', '2.2222.2', '2......2', '........'];
const BUTTERFLY = [['22.22', '22322', '.2.2.'], ['.2.2.', '..3..', '.2.2.'], ['..2..', '..3..', '..2..'], ['.2.2.', '..3..', '.2.2.']];
const SQ_RUN = [
  ['..........22', '........2222', '.22....22222', '3202.2222222', '.22222222222', '..222222222.', '.22.2..2.22.', '.2..2..2..2.'],
  ['..........22', '........2222', '.22....22222', '3202.2222222', '.22222222222', '..222222222.', '..22.22.22..', '...2.....2..'],
];
const SQ_SIT = ['.3.....3...', '.2222222.22', '.2022202.22', '.2223222.22', '..22222..22', '..22222.222', '.222222222.', '.222222222.', '.2222222.2.', '..22.22....'];
const SQ_PEEK = ['2...2', '22222', '20202', '.222.'];
const ACORN = ['111', '222', '.2.'];
const FROG = ['.3...3.', '.22222.', '2222222', '.2.1.2.'];
const LOTUS = [
  ['....3....', '...232...', '...222...', '....1....'],
  ['.2..3..2.', '.22.2.22.', '..22222..', '...111...'],
  ['2..2.2..2', '.22.3.22.', '..22222..', '..3.1.3..'],
];

// ---- choreography ---------------------------------------------------------

const day = t => arcadePath([[0, 0], [5000, 1], [18000, 1], [25000, 0], [32000, 0]], t);
const halo = t => arcadePath([[0, 0], [25000, 0], [27500, 1], [29500, 1], [30800, 0], [32000, 0]], t);
const gust = t => (t > 26000 && t < 27600 ? Math.sin(Math.PI * (t - 26000) / 1600) : 0);

function flutter(t, xs, ys, amp, ph) {
  const a = arcadePath(amp, t);
  return {
    x: arcadePath(xs, t) + a * Math.sin(TAU * t / 760 + ph),
    y: arcadePath(ys, t) + a * 0.8 * Math.sin(TAU * t / 460 + ph * 2),
  };
}
const BF = [
  { t0: 3500, t1: 10600, ph: 0.3, tint: null,
    xs: [[3500, -6], [5200, 36], [6800, 60], [7800, 56], [8700, 74], [9400, 108], [10600, 168]],
    ys: [[3500, 36], [5200, 26], [6800, 31], [7800, 34], [8700, 22], [9400, 14], [10600, 2]],
    amp: [[3500, 2.2], [10600, 2.2]] },
  { t0: 17400, t1: 24200, ph: 1.9, tint: ARCADE_INK[3],
    xs: [[17400, 168], [19000, 126], [20600, 70], [21800, 44], [23000, 30], [24200, -8]],
    ys: [[17400, 14], [19000, 28], [20600, 24], [21800, 38], [23000, 30], [24200, 12]],
    amp: [[17400, 2.4], [24200, 2.4]] },
  { t0: 17900, t1: 31800, ph: 4.1, tint: null,
    xs: [[17900, 170], [19200, 130], [20400, 98], [21600, 62], [23000, 74], [25500, 84], [27000, 86], [29600, 86], [30500, 120], [31800, 170]],
    ys: [[17900, 6], [19200, 20], [20400, 30], [21600, 22], [23000, 38], [25500, 49], [27000, 50], [29600, 50], [30500, 20], [31800, -6]],
    amp: [[17900, 2.2], [23000, 2], [25500, 0], [29600, 0], [30500, 2.4], [31800, 2.4]] },
];
function drawButterflies(ctx, t) {
  BF.forEach((b, i) => {
    if (t < b.t0 || t > b.t1) return;
    const p = flutter(t, b.xs, b.ys, b.amp, b.ph);
    const landed = i === 2 && t >= 25500 && t < 29600;
    const frame = landed ? (Math.floor(t / 900) % 4 === 3 ? 1 : 2) : [0, 1, 2, 1][Math.floor(t / 85 + b.ph * 7) % 4];
    drawMask(ctx, BUTTERFLY[frame], Math.round(p.x) - 2, Math.round(p.y) - 1, false, b.tint);
  });
}

// Songbird: arrives, perches and sings on the branch, hops, flies to his
// shoulder, sings once more, and leaves.
const PERCH = { x: 117, y: 21 };
const SHOULDER = { x: 91, y: 38 };
function drawBird(ctx, t, lift) {
  if (t < 6500 || t > 18400) return;
  const flap = Math.floor(t / 70) % 2 ? BIRD_UP : BIRD_DOWN;
  let mask = BIRD_SIT, x, y, bob = 0;
  if (t < 8000) { // flying in
    const p = (t - 6500) / 1500;
    x = 168 + (PERCH.x - 168) * (1 - Math.pow(1 - p, 2)); y = 4 + (PERCH.y - 4 - 6) * p + Math.sin(p * Math.PI) * -4;
    mask = p < 0.94 ? flap : BIRD_SIT; y = PERCH.y - 5 + (p < 0.94 ? (y - (PERCH.y - 5)) : 0);
    x = p < 0.94 ? x : PERCH.x;
  } else if (t < 10400) { x = PERCH.x; y = PERCH.y - 5; bob = Math.floor(t / 260) % 2 && t > 8300 && t < 9900 ? 1 : 0; }
  else if (t < 10800) { x = PERCH.x - 5 * ((t - 10400) / 400); y = PERCH.y - 5 - Math.sin(Math.PI * (t - 10400) / 400) * 3; }
  else if (t < 12000) { // across to the shoulder
    const p = (t - 10800) / 1200;
    x = PERCH.x - 5 + (SHOULDER.x - (PERCH.x - 5)) * p;
    y = PERCH.y - 5 + (SHOULDER.y - 5 - (PERCH.y - 5)) * p * p - Math.sin(p * Math.PI) * 8;
    mask = p < 0.93 ? flap : BIRD_SIT;
  } else if (t < 17000) { x = SHOULDER.x; y = SHOULDER.y - 5 - lift; bob = Math.floor(t / 520) % 2 && ((t > 14000 && t < 15200) || (t > 12600 && t < 13400)) ? 1 : 0; }
  else { // off, up and away
    const p = (t - 17000) / 1400;
    x = SHOULDER.x - 14 * p * p - 6 * p; y = SHOULDER.y - 5 - 46 * p;
    mask = flap;
    if (p > 1) return;
  }
  drawSprite(ctx, mask, Math.round(x) - 4, Math.round(y) + bob, false);
  // Song: little notes rise from the beak.
  for (const [a, b] of [[8300, 9900], [13000, 14400]]) {
    if (t < a || t > b) continue;
    const base = t < 10000 ? PERCH : SHOULDER;
    for (let k = 0; k < 3; k++) {
      const age = ((t - a) / 600 + k / 3) % 1;
      const nx = base.x - 7 - age * 5 + Math.sin(age * TAU) * 1.4, ny = base.y - 8 - age * 9;
      if (age > 0.08) { dot(ctx, nx, ny, ARCADE_INK[3]); dot(ctx, nx + 1, ny - 1, ARCADE_INK[age > 0.7 ? 1 : 2]); }
    }
  }
}

// Squirrels. A peeks round the trunk, runs to Buddha's knee, sits up like him
// and offers an acorn. B comes chasing; A snatches the acorn back and both race
// behind the trunk.
const KNEE_TOP = 38;
function drawSquirrels(ctx, t) {
  // peeks
  if ((t > 10800 && t < 11700) || (t > 12200 && t < 12800)) drawMask(ctx, SQ_PEEK, 119, 40, false);
  const run = (x, y, flip) => drawSprite(ctx, SQ_RUN[Math.floor(t / 120) % 2], Math.round(x), Math.round(y), flip);
  // A
  if (t >= 13000 && t < 14300) run(arcadePath([[13000, 123], [14300, 112]], t), 52, false);
  else if (t >= 14300 && t < 15100) {
    const p = (t - 14300) / 800;
    drawSprite(ctx, SQ_RUN[1], Math.round(112 - 8 * p), Math.round(52 - 14 * p - Math.sin(p * Math.PI) * 6), false);
  } else if (t >= 15100 && t < 19000) {
    const twitch = Math.floor(t / 700) % 2 === 1 && t < 17000;
    drawSprite(ctx, SQ_SIT, 99, KNEE_TOP + (twitch ? 1 : 0), false);
    if (t < 17200) drawMask(ctx, ACORN, 102, KNEE_TOP + 5 + (twitch ? 1 : 0), false);
    else drawMask(ctx, ACORN, 95, 44, false);
  } else if (t >= 19000 && t < 19500) {
    const p = (t - 19000) / 500;
    drawSprite(ctx, SQ_RUN[1], Math.round(104 + 6 * p), Math.round(38 + 14 * p - Math.sin(p * Math.PI) * 4), true);
    drawMask(ctx, ACORN, Math.round(103 - 8 * (1 - p) + 2 * p), Math.round(44 + 9 * p), false);
  } else if (t >= 19500 && t < 21200) {
    const x = arcadePath([[19500, 110], [21200, 123]], t);
    run(x, 52, true); drawMask(ctx, ACORN, Math.round(x) + 9, 54, false);
  }
  // B
  if (t >= 18400 && t < 19200) run(arcadePath([[18400, 123], [19200, 114]], t), 52, false);
  else if (t >= 19200 && t < 19600) run(114, 52, false);
  else if (t >= 19600 && t < 21700) run(arcadePath([[19600, 114], [21700, 123]], t), 52, true);
}

// The leaf that falls into his palm, rests there, then is carried off by a gust.
function drawLeaf(ctx, t) {
  const LEAF = ['.3.3.', '33333', '.333.', '..3..'];
  let x, y;
  if (t >= 16500 && t < 20800) {
    const p = (t - 16500) / 4300;
    x = 62 + 18 * p + 6 * Math.sin(p * Math.PI * 3) * (1 - p * 0.6);
    y = 10 + 42 * p;
  } else if (t >= 20800 && t < 26000) { x = 80; y = 52; }
  else if (t >= 26000 && t < 28200) {
    const p = (t - 26000) / 2200;
    x = 80 + 80 * p; y = 52 - 52 * p - Math.sin(p * Math.PI * 2) * 6;
  } else return;
  drawSprite(ctx, LEAF, Math.round(x) - 2, Math.round(y) - 2, false);
}

const PETALS = Array.from({ length: 12 }, (_, i) => ({
  x0: 18 + ((i * 53) % 124), dx: (i % 2 ? 1 : -1) * (8 + (i % 4) * 4), delay: i * 330, dur: 3200 + (i % 3) * 400,
}));
function drawPetals(ctx, t) {
  PETALS.forEach((p, i) => {
    const age = t - (26200 + p.delay);
    if (age < 0 || age > p.dur) return;
    const q = age / p.dur;
    if (Math.abs(p.x0 - 80) < 14 && q < 0.8) return;
    const x = p.x0 + p.dx * q + 3 * Math.sin(q * TAU * 1.4 + i);
    const y = CANOPY_BOTTOM[Math.min(159, Math.max(0, Math.round(p.x0)))] + q * (57 - CANOPY_BOTTOM[Math.min(159, Math.max(0, Math.round(p.x0)))]);
    dot(ctx, x, y, q > 0.85 ? ARCADE_INK[1] : i % 3 === 0 ? ARCADE_INK[3] : ARCADE_INK[2]);
    if (i % 2 === 0) dot(ctx, x + 1, y, ARCADE_INK[1]);
  });
}

// ---- drawing --------------------------------------------------------------

function drawHeartLeaves(ctx, t) {
  const g = gust(t);
  for (const h of HEARTS) {
    const sway = 0.7 * wave(t, 8, h.ph) + 0.5 * wave(t, 5, h.ph * 2) + g * 1.6 * wave(t, 40, h.ph);
    const dx = Math.round(sway);
    drawMask(ctx, HEART, h.x - 2 + dx, h.y, false, INK[h.ink]);
  }
}

function drawTrunk(ctx) {
  // branches under the canopy
  const thick = (pts, ink) => {
    for (let i = 1; i < pts.length; i++) {
      for (let o = -1; o <= 1; o++) drawArcadeLine(ctx, pts[i - 1][0], pts[i - 1][1] + o, pts[i][0], pts[i][1] + o, o === 1 ? ARCADE_INK[1] : ink);
    }
  };
  thick([[96, 11], [110, 15], [124, 27]], ARCADE_INK[2]);
  thick([[64, 12], [40, 15], [14, 24]], ARCADE_INK[2]);
  // trunk
  for (let y = 24; y <= 59; y++) {
    const half = Math.round(arcadePath([[24, 3], [40, 5], [52, 6], [56, 9], [59, 12]], y));
    rect(ctx, 128 - half, y, half * 2, 1, ARCADE_INK[1]);
    dot(ctx, 128 - half, y, ARCADE_INK[2]);
    if ((y * 7) % 11 < 6) dot(ctx, 126, y, ARCADE_INK[2]);
    if ((y * 5) % 13 < 4) dot(ctx, 130, y, ARCADE_INK[2]);
  }
}

function drawGround(ctx, t) {
  rect(ctx, 0, 58, ARCADE_WIDTH, 6, ARCADE_INK[1]);
  for (let x = 0; x < ARCADE_WIDTH; x += 2) dot(ctx, x, 58, ARCADE_INK[2]);
  for (const gr of GRASS) {
    const sway = Math.round(wave(t, 8, gr.ph));
    for (let k = 0; k < gr.h; k++) dot(ctx, gr.x + (k > 0 ? sway : 0), 57 - k, k === gr.h - 1 ? ARCADE_INK[2] : ARCADE_INK[1]);
  }
  // rocks
  drawMask(ctx, ['.222.', '22222'], 143, 56, false);
  drawMask(ctx, ['.22.', '2222'], 150, 56, false, ARCADE_INK[1]);
}

// The lotus seat: a fan of petals he sits upon.
const PETAL = ['....3....', '...202...', '..20002..', '.2000002.', '200000002', '222222222'];
function drawLotusSeat(ctx) {
  for (let k = -6; k <= 6; k++) {
    const x = BODHI_CENTER_X - 4 + k * 8, drop = Math.round(Math.abs(k) * 0.55);
    drawMask(ctx, PETAL, x, 57 + drop - 0, false);
  }
  rect(ctx, 28 + 12, 62, 80, 2, ARCADE_INK[1]);
}

function drawPond(ctx, t) {
  // water
  rect(ctx, 12, 59, 31, 1, ARCADE_BG); rect(ctx, 9, 60, 37, 2, ARCADE_BG); rect(ctx, 11, 62, 33, 1, ARCADE_BG); rect(ctx, 14, 63, 27, 1, ARCADE_BG);
  rect(ctx, 12, 58, 31, 1, ARCADE_INK[2]);
  // slow ambient shimmer
  for (let k = 0; k < 4; k++) dot(ctx, 16 + ((k * 7 + Math.floor(t / 1600)) % 26) + 4, 60 + (k % 3), ARCADE_INK[1]);
  // lily pad and frog
  rect(ctx, 11, 60, 9, 1, ARCADE_INK[2]); rect(ctx, 12, 61, 7, 1, ARCADE_INK[1]);
  const croak = (t > 9000 && t < 9700) || (t > 22400 && t < 23100);
  const blink = (t > 5500 && t < 5650) || (t > 14200 && t < 14350);
  drawSprite(ctx, FROG, 12, 56, false);
  if (blink) { dot(ctx, 13, 56, ARCADE_INK[1]); dot(ctx, 17, 56, ARCADE_INK[1]); }
  if (croak) rect(ctx, 14, 59, 3, 1, ARCADE_INK[3]);
  // the lotus
  const open = arcadePath([[0, 0], [21500, 0], [24000, 1], [28500, 1], [31500, 0], [32000, 0]], t);
  rect(ctx, 36, 54, 1, 5, ARCADE_INK[1]);
  rect(ctx, 35, 57, 1, 1, ARCADE_INK[1]); // leaf on stalk
  drawMask(ctx, LOTUS[open < 0.34 ? 0 : open < 0.67 ? 1 : 2], 32, 50, false);
  // dew drop: forms at dawn, falls into the pond, ripples
  const dewHeld = t < 2500 || t >= 29500;
  if (dewHeld) {
    const size = t >= 29500 ? (t < 30800 ? 1 : 2) : 2;
    rect(ctx, 28, 18, 1, size, ARCADE_INK[3]);
    if (t > 800 && t < 1400) dot(ctx, 29, 18, ARCADE_INK[2]);
  } else if (t < 3300) {
    const p = (t - 2500) / 800;
    dot(ctx, 28, 18 + p * p * 41, ARCADE_INK[3]);
    dot(ctx, 28, 17 + p * p * 41, ARCADE_INK[1]);
  } else if (t < 5200) {
    const r = (t - 3300) / 1900;
    const rx = 2 + Math.round(r * 9), ink = r < 0.55 ? ARCADE_INK[3] : r < 0.8 ? ARCADE_INK[2] : ARCADE_INK[1];
    for (let a = 0; a < 2; a++) { dot(ctx, 28 - rx, 61 - a, ink); dot(ctx, 28 + rx, 61 - a, ink); }
    rect(ctx, 28 - rx + 1, 62, rx * 2 - 1, 1, ink);
    if (r < 0.7) rect(ctx, 28 - Math.round(rx * 0.5), 60, Math.round(rx), 1, ARCADE_INK[1]);
  }
}

function drawRays(ctx, t, dayV) {
  if (dayV < 0.25) return;
  for (let i = 0; i < 3; i++) {
    const x0 = 6 + i * 26 + Math.round(2 * wave(t, 2, i * 0.3));
    for (let y = 2; y < 56; y += 2) {
      const x = x0 + Math.round(y * 0.42);
      if (x > 62) break;
      rect(ctx, x, y, 3, 1, ARCADE_INK[1]);
    }
  }
}

function drawStars(ctx, t, dayV) {
  if (dayV > 0.7) return;
  for (const s of STARS) {
    const tw = wave(t, 20, s.ph);
    if (tw > -0.2) dot(ctx, s.x, s.y, tw > 0.7 && dayV < 0.1 ? ARCADE_INK[2] : ARCADE_INK[1]);
  }
}

function drawHalo(ctx, t, grid) {
  const h = halo(t);
  if (h <= 0.02) return;
  for (let k = 0; k < 150; k++) {
    const a = (k / 150) * TAU;
    const x = Math.round(BODHI_CENTER_X - 0.5 + Math.cos(a) * 15), y = Math.round(BUDDHA_TOP + 15 + Math.sin(a) * 15);
    if (buddhaSolid(x, y, grid)) continue;
    dot(ctx, x, y, ARCADE_INK[1]);
    if (h > 0.55 && k % 2 === 0) dot(ctx, x, y, ARCADE_INK[2]);
    if (h > 0.9 && k % 7 === 0) dot(ctx, x, y, ARCADE_INK[3]);
  }
}

const FIREFLIES = Array.from({ length: 12 }, (_, i) => ({
  ang: (i / 12) * TAU, sx: 12 + ((i * 41) % 136), sy: 38 + ((i * 17) % 18), t0: 21000 + i * 260,
}));
function fireflyAt(f, i, t) {
  if (t < f.t0 || t >= 31200) return null;
  const age = t - f.t0;
  const wx = f.sx + 7 * Math.sin(t / 900 + i) + age * 0.003 * (i % 2 ? 1 : -1);
  const wy = f.sy - age * 0.0016 + 3 * Math.sin(t / 700 + i * 2);
  const ringA = f.ang + (t - 27000) * 0.00035;
  const rx = BODHI_CENTER_X - 0.5 + Math.cos(ringA) * 15, ry = BUDDHA_TOP + 15 + Math.sin(ringA) * 15;
  const to = smooth(25000 + i * 40, 27300, t);
  let x = wx + (rx - wx) * to, y = wy + (ry - wy) * to;
  const leave = smooth(29600, 31200, t);
  x += (rx - BODHI_CENTER_X) * leave * 2.4; y -= leave * 52;
  return { x, y, age, ringed: to > 0.98 && leave < 0.02 };
}
function drawFireflies(ctx, t) {
  FIREFLIES.forEach((f, i) => {
    const p = fireflyAt(f, i, t);
    if (!p) return;
    let ink = p.age < 500 ? 1 : p.age < 1000 ? 2 : 3;
    if (!p.ringed && t < 25000 && (Math.floor(t / 160) + i) % 7 === 0) ink = 1;
    dot(ctx, p.x, p.y, INK[ink]);
    if (ink === 3) {
      dot(ctx, p.x - 1, p.y, ARCADE_INK[1]); dot(ctx, p.x + 1, p.y, ARCADE_INK[1]);
      dot(ctx, p.x, p.y - 1, ARCADE_INK[1]); dot(ctx, p.x, p.y + 1, ARCADE_INK[1]);
    }
  });
  // a single soft flash as the ring closes
  if (t > 27300 && t < 27800) {
    const r = (t - 27300) / 500, cx = BODHI_CENTER_X, cy = BUDDHA_TOP + 15;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; dot(ctx, cx + Math.cos(a) * (16 + r * 6), cy + Math.sin(a) * (16 + r * 6), ARCADE_INK[r < 0.6 ? 3 : 2]); }
  }
}

function drawBodhiScene(ctx, state, tIn) {
  const t = ((tIn % D) + D) % D;
  const dayV = day(t);
  const lift = bodhiBreathLift(t);
  const grid = bodhiBuddhaGrid(lift, bodhiSmile(t));

  rect(ctx, 0, 0, ARCADE_WIDTH, ARCADE_HEIGHT, ARCADE_BG);
  drawStars(ctx, t, dayV);
  drawRays(ctx, t, dayV);
  for (const r of HILLS) rect(ctx, r[0], r[1], r[2], r[3], INK[r[4]]);
  drawGround(ctx, t);
  drawPond(ctx, t);
  drawLotusSeat(ctx);
  drawMask(ctx, grid, BUDDHA_LEFT, BUDDHA_TOP, false);
  drawSquirrels(ctx, t);
  drawTrunk(ctx);
  for (const r of CANOPY_RECTS) rect(ctx, r[0], r[1], r[2], r[3], INK[r[4]]);
  for (const h of HOLE_RECTS) rect(ctx, h[0], h[1], h[2], h[3], ARCADE_BG);
  drawHeartLeaves(ctx, t);
  drawBird(ctx, t, lift);
  drawButterflies(ctx, t);
  drawLeaf(ctx, t);
  drawPetals(ctx, t);

  // Dawn and dusk: a veil of background over the whole picture.
  const veil = 0.4 * (1 - dayV);
  if (veil > 0.01) {
    ctx.globalAlpha = veil;
    rect(ctx, 0, 0, ARCADE_WIDTH, ARCADE_HEIGHT, ARCADE_BG);
    ctx.globalAlpha = 1;
  }
  drawHalo(ctx, t, grid);
  drawFireflies(ctx, t);
}

export const BODHI_TREE_SCENE = {
  name: 'under-the-bodhi-tree',
  durationMs: BODHI_DURATION_MS,
  // Squirrel on the knee, butterfly on his hand, lotus open, smile deepened.
  stillAtMs: 23600,
  fade: 0.84,
  draw: drawBodhiScene,
};
