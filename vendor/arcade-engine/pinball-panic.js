// ---- SCENE: pinball panic -------------------------------------------------
//
// One very long turn on a table taller than the screen. A camera follows the
// ball: plunger, bumper rattle, flipper save, ramp, drop targets, a near
// drain rescued by a shove, a held breath in the centre hole, multiball, and
// one last teeter before the ball rolls home through the trough.
//
// Everything is a pure function of scene time. No create/update, no random
// numbers, nothing keyed off the cross-loop `now` clock: t=duration is the
// same picture as t=0, and Restart is exact.
//
// Ball trajectories are authored, not simulated. Free flights are parabolas
// under one shared gravity, and flipper contacts are solved from the same
// angle function that draws the flipper, so a hit cannot visibly miss.

import {
  ARCADE_BG, ARCADE_INK, ARCADE_WIDTH, ARCADE_HEIGHT,
  drawArcadeSprite, drawArcadeLine, drawArcadeCircle, drawArcadeBurst,
  drawArcadeNumber, arcadePath, arcadeClamp01, easeInOutCubic,
} from './arcade-scenes.js';

export const PINBALL_DURATION_MS = 26000;
export const PINBALL_TABLE_HEIGHT = 148;
const CAM_MAX = PINBALL_TABLE_HEIGHT - ARCADE_HEIGHT;
const GRAVITY = 0.00011; // px / ms^2

const REST = { x: 150, y: 134 };
const PULL_Y = 139;
const HOLE = { x: 73, y: 78 };

export const PINBALL_BUMPERS = {
  A: { x: 52, y: 36, r: 6 },
  B: { x: 90, y: 32, r: 6 },
  C: { x: 72, y: 56, r: 6 },
  D: { x: 42, y: 85, r: 4 },
  E: { x: 105, y: 85, r: 4 },
};

const DROP_TARGETS = [58, 69, 80]; // centre y of the three left-wall targets
const DROP_RESET_MS = 18200;

// ---- flippers -------------------------------------------------------------

const FLIP_LEN = 21;
const FLIP_REST = 0.38;
const FLIP_UP = -0.46;
export const PINBALL_FLIPPERS = {
  L: { x: 48, y: 126, side: 1, flips: [11660, 16660, 19740, 20620, 21330, 22450, 23660] },
  R: { x: 98, y: 126, side: -1, flips: [19420, 20300, 21620, 22150, 23200] },
};

// 0 at rest, 1 fully raised: 80ms strike, 130ms hold, 150ms fall.
function flipperLift(key, t) {
  let lift = 0;
  for (const at of PINBALL_FLIPPERS[key].flips) {
    const a = t - at;
    if (a < 0 || a > 360) continue;
    const v = a < 80 ? a / 80 : a < 210 ? 1 : 1 - (a - 210) / 150;
    if (v > lift) lift = v;
  }
  return lift;
}

// Ball centre resting on a flipper, `d` pixels out from the pivot.
export function pinballFlipperPoint(key, d, t) {
  const f = PINBALL_FLIPPERS[key];
  const a = FLIP_REST + (FLIP_UP - FLIP_REST) * flipperLift(key, t);
  return {
    x: f.x + f.side * (Math.cos(a) * d + Math.sin(a) * 2.6),
    y: f.y + Math.sin(a) * d - Math.cos(a) * 2.6,
  };
}

// ---- ball trajectories ----------------------------------------------------
//
// A path is a list of nodes. Each node describes how the ball ARRIVES at it:
//   default      free flight (parabola; `g` scales or zeroes gravity)
//   c: [x, y]    rail or arch: quadratic curve through that control point
//   ride: true   rolling along the flipper named by `on`
//   ease         'in' | 'out' | 'io' timing along the segment
//   hit          what gets struck at this instant

const at = (t, x, y, extra) => ({ t, x, y, ...extra });
const flip = (t, on, d, extra) => ({ t, on, d, ...extra });

// Contact point on a bumper, on the side facing (fx, fy).
function bump(t, key, fx, fy, extra) {
  const b = PINBALL_BUMPERS[key];
  const len = Math.hypot(fx - b.x, fy - b.y) || 1;
  return at(t, b.x + ((fx - b.x) / len) * (b.r + 2), b.y + ((fy - b.y) / len) * (b.r + 2), { hit: key, ...extra });
}

const SLING_L = (t, extra) => at(t, 37.5, 106.5, { hit: 'slL', ...extra });
const SLING_R = (t, extra) => at(t, 108.5, 106.5, { hit: 'slR', ...extra });

const MAIN_BALL = [
  at(0, REST.x, REST.y),
  at(1800, REST.x, REST.y, { g: 0 }),
  at(2850, REST.x, PULL_Y, { g: 0, ease: 'out' }),
  at(3000, REST.x, PULL_Y, { g: 0, hit: 'launch' }),
  at(3900, 150, 34, { g: 0, ease: 'out' }),
  at(4550, 124, 7, { c: [150, 9] }),
  at(5150, 70, 12, { c: [98, 2], ease: 'out', hit: 'roll' }),
  // Bumper rattle: the gaps shrink from 650ms to 220ms.
  bump(5700, 'A', 66, 22),
  bump(6350, 'B', 68, 26),
  bump(6900, 'C', 68, 38),
  bump(7400, 'A', 70, 44),
  bump(7820, 'B', 72, 44),
  bump(8180, 'C', 90, 46),
  bump(8500, 'B', 66, 40),
  bump(8780, 'A', 70, 34),
  bump(9040, 'C', 56, 48),
  bump(9280, 'B', 68, 44),
  bump(9520, 'A', 70, 48),
  bump(9760, 'C', 60, 52),
  // Falls, clips a lower bumper, slings across and lands on the left flipper.
  bump(10100, 'D', 58, 82),
  SLING_L(10380),
  SLING_R(10920),
  flip(11500, 'L', 9),
  flip(11660, 'L', 15, { ride: true, hit: 'flip' }),
  flip(11730, 'L', 18, { ride: true }),
  // Cross shot into the right ramp, which carries the ball back to the left.
  at(12120, 112, 69, { g: 0.4 }),
  at(12600, 136, 42, { c: [135, 62], hit: 'ramp' }),
  at(12980, 110, 20, { c: [136, 21] }),
  at(13480, 24, 45, { c: [50, 12], ease: 'in' }),
  // Three drop targets in a row.
  at(13740, 14, DROP_TARGETS[0], { hit: 'dt0' }),
  at(13890, 22, 63),
  at(14040, 14, DROP_TARGETS[1], { hit: 'dt1' }),
  at(14190, 22, 74),
  at(14340, 14, DROP_TARGETS[2], { hit: 'dt2' }),
  // Panic: it drifts into the left outlane, slowing as it goes.
  at(14620, 17, 87),
  at(14860, 7, 100, { g: 0 }),
  at(15200, 6, 110, { g: 0, ease: 'out', hit: 'tilt' }),
  at(15420, 8, 115, { g: 0, hit: 'tilt' }),
  // The shove: up over the divider and down the inlane.
  at(15780, 15, 88, { g: 1.2, ease: 'out' }),
  at(15990, 21, 97),
  at(16250, 22, 113, { g: 0, ease: 'in' }),
  flip(16470, 'L', 6, { g: 0 }),
  flip(16660, 'L', 14, { ride: true, hit: 'flip', ease: 'in' }),
  flip(16730, 'L', 17, { ride: true }),
  at(17120, HOLE.x, HOLE.y, { g: 0.7, ease: 'out', hit: 'hole' }),
  at(18200, HOLE.x, HOLE.y, { g: 0 }),
];

// Multiball. Ball 1 favours the right of the table.
const BALL_ONE = [
  at(18200, HOLE.x, HOLE.y, { hit: 'eject' }),
  bump(18640, 'E', 90, 78),
  flip(19320, 'R', 9),
  flip(19420, 'R', 13, { ride: true, hit: 'flip' }),
  flip(19490, 'R', 17, { ride: true }),
  bump(19980, 'D', 56, 88),
  SLING_L(20440),
  bump(20900, 'E', 94, 94),
  flip(21520, 'R', 10),
  flip(21620, 'R', 14, { ride: true, hit: 'flip' }),
  flip(21690, 'R', 17, { ride: true }),
  at(22140, 78, 80, { hit: 'ramp' }),
  SLING_R(22640),
  at(23080, 76, 126),
  at(23420, 73, 154),
];

// Ball 2 favours the left and finally slips down the left outlane.
const BALL_TWO = [
  at(18450, HOLE.x, HOLE.y, { hit: 'eject' }),
  bump(18880, 'D', 56, 78),
  flip(19640, 'L', 9),
  flip(19740, 'L', 13, { ride: true, hit: 'flip' }),
  flip(19810, 'L', 17, { ride: true }),
  bump(20280, 'E', 90, 88),
  SLING_R(20720),
  flip(21230, 'L', 11),
  flip(21330, 'L', 14, { ride: true, hit: 'flip' }),
  flip(21400, 'L', 17, { ride: true }),
  bump(21900, 'D', 28, 98),
  at(22500, 20, 90),
  at(22900, 8, 104, { g: 0 }),
  at(23600, 8, 154, { g: 0, ease: 'in' }),
];

// Ball 3 is the last one alive, and the one that comes home.
const BALL_THREE = [
  at(18700, HOLE.x, HOLE.y, { hit: 'eject' }),
  SLING_L(19130),
  bump(19520, 'E', 116, 98),
  SLING_R(19980),
  flip(20520, 'L', 10),
  flip(20620, 'L', 14, { ride: true, hit: 'flip' }),
  flip(20690, 'L', 17, { ride: true }),
  bump(21140, 'E', 93, 96),
  flip(22040, 'R', 8),
  flip(22150, 'R', 13, { ride: true, hit: 'flip' }),
  flip(22220, 'R', 17, { ride: true }),
  bump(22700, 'D', 56, 94),
  SLING_R(23120),
  flip(23560, 'L', 9),
  flip(23660, 'L', 13, { ride: true, hit: 'flip' }),
  flip(23730, 'L', 17, { ride: true }),
  at(24100, 72, 84, { hit: 'ramp' }),
  // The teeter: out to the very tip, back a little, out again, gone.
  flip(24560, 'L', 17.5),
  flip(24750, 'L', 21, { ride: true, ease: 'out' }),
  flip(24920, 'L', 19.5, { ride: true, ease: 'io' }),
  flip(25100, 'L', 22, { ride: true, ease: 'in' }),
  at(25280, 73, 143, { g: 1.2 }),
  // Trough: rolls right under the table and is lifted back onto the plunger.
  at(25740, 150, 143, { g: 0, ease: 'in' }),
  at(25940, REST.x, REST.y, { g: 0, ease: 'out' }),
  at(PINBALL_DURATION_MS, REST.x, REST.y, { g: 0 }),
];

export const PINBALL_PATHS = [MAIN_BALL, BALL_ONE, BALL_TWO, BALL_THREE];

function nodePoint(n) {
  return n.on ? pinballFlipperPoint(n.on, n.d, n.t) : n;
}

function easeSegment(kind, p) {
  if (kind === 'in') return p * p;
  if (kind === 'out') return 1 - (1 - p) * (1 - p);
  if (kind === 'io') return easeInOutCubic(p);
  return p;
}

// Position of one path at time t, or null while that ball is not on the table.
export function pinballBallAt(path, t) {
  if (t < path[0].t || t > path[path.length - 1].t) return null;
  let i = 1;
  while (i < path.length - 1 && t > path[i].t) i += 1;
  const a = path[i - 1];
  const b = path[i];
  const raw = arcadeClamp01((t - a.t) / (b.t - a.t));
  const p = easeSegment(b.ease, raw);
  if (b.ride) return pinballFlipperPoint(b.on, a.d + (b.d - a.d) * p, t);
  const from = nodePoint(a);
  const to = nodePoint(b);
  if (b.c) {
    const q = 1 - p;
    return {
      x: q * q * from.x + 2 * q * p * b.c[0] + p * p * to.x,
      y: q * q * from.y + 2 * q * p * b.c[1] + p * p * to.y,
    };
  }
  const dt = b.t - a.t;
  const sag = (GRAVITY * (b.g === undefined ? 1 : b.g) * dt * dt) / 2;
  return {
    x: from.x + (to.x - from.x) * p,
    y: from.y + (to.y - from.y) * p - sag * raw * (1 - raw),
  };
}

export function pinballBalls(t) {
  const balls = [];
  PINBALL_PATHS.forEach((path, index) => {
    // The main ball hands over to the three multiball paths at the eject.
    if (index === 0 && t >= DROP_RESET_MS) return;
    const pos = pinballBallAt(path, t);
    if (pos && pos.y < PINBALL_TABLE_HEIGHT + 2) balls.push({ ...pos, path, index });
  });
  return balls;
}

export const PINBALL_HITS = PINBALL_PATHS.flatMap((path) =>
  path.filter((n) => n.hit).map((n) => ({ t: n.t, hit: n.hit, ...nodePoint(n) }))
).sort((a, b) => a.t - b.t);

// Milliseconds since the most recent matching hit (Infinity if none yet).
function sinceHit(key, t) {
  let age = Infinity;
  for (const h of PINBALL_HITS) {
    if (h.t > t) break;
    if (h.hit === key) age = t - h.t;
  }
  return age;
}

// ---- camera ---------------------------------------------------------------

const CAMERA_KEYS = [
  [0, 84], [3000, 84], [3200, 68], [3400, 36], [3600, 15], [3900, 2], [4300, 0], [5150, 0],
  [5700, 8], [6900, 14], [8180, 15], [9760, 18], [10380, 66], [10920, 70],
  [11500, 82], [11800, 82], [12120, 52], [12600, 14], [12980, 0], [13480, 22],
  [13740, 32], [14340, 48], [14860, 70], [15420, 76], [15780, 62], [16250, 76],
  [16500, 84], [16750, 84], [17120, 48], [18150, 46], [18600, 70], [21000, 73],
  [23500, 75], [24500, 84], [PINBALL_DURATION_MS, 84],
];

// The keyframes are linear; averaging a short window rounds every corner so
// the pan never starts or stops with a jerk.
export function pinballCamera(t) {
  let sum = 0;
  for (let i = -4; i <= 4; i++) sum += arcadePath(CAMERA_KEYS, t + i * 55);
  return Math.max(0, Math.min(CAM_MAX, sum / 9));
}

// Whole-table shake: [time, amplitude in pixels, length in ms].
const SHAKES = [[3000, 1, 180], [15200, 5, 220], [15420, 6, 330], [18200, 3, 380], [18450, 2, 220], [18700, 2, 260]];

function shake(t) {
  let x = 0;
  for (const [start, amp, len] of SHAKES) {
    const a = t - start;
    if (a >= 0 && a < len) x += Math.round(Math.cos(a / 28) * amp * (1 - a / len));
  }
  return x;
}

// ---- score ----------------------------------------------------------------

const POINTS = { A: 100, B: 100, C: 150, D: 250, E: 250, slL: 50, slR: 50, roll: 500, ramp: 2500, dt0: 500, dt1: 500, dt2: 1500, tilt: 0, hole: 5000, eject: 1000, flip: 10 };
const SCORE_RESET_MS = 25500;

function score(t) {
  if (t >= SCORE_RESET_MS) return 0;
  let total = 0;
  for (const h of PINBALL_HITS) {
    if (h.t > t) break;
    const mult = h.t >= DROP_RESET_MS ? 3 : 1;
    // Points roll up over a quarter second instead of snapping.
    total += Math.round((POINTS[h.hit] || 0) * mult * arcadeClamp01((t - h.t) / 250 + 0.2));
  }
  return total;
}

// ---- drawing --------------------------------------------------------------

const BALL_SPRITE = ['.333.', '33333', '33333', '33332', '.322.'];

function line(ctx, ox, oy, x0, y0, x1, y1, ink) {
  drawArcadeLine(ctx, x0 + ox, y0 + oy, x1 + ox, y1 + oy, ink);
}

function curve(ctx, ox, oy, from, ctrl, to, ink, step = 1) {
  ctx.fillStyle = ink;
  for (let i = 0; i <= 48; i += step) {
    const p = i / 48;
    const q = 1 - p;
    ctx.fillRect(
      Math.round(q * q * from[0] + 2 * q * p * ctrl[0] + p * p * to[0] + ox),
      Math.round(q * q * from[1] + 2 * q * p * ctrl[1] + p * p * to[1] + oy),
      1, 1
    );
  }
}

function drawCabinet(ctx, ox, oy, t) {
  const ink1 = ARCADE_INK[1];
  const ink2 = ARCADE_INK[2];
  // Outer walls and the top arch.
  line(ctx, ox, oy, 2, 28, 2, PINBALL_TABLE_HEIGHT, ink2);
  line(ctx, ox, oy, 157, 28, 157, PINBALL_TABLE_HEIGHT, ink2);
  curve(ctx, ox, oy, [2, 28], [2, 2], [34, 2], ink2);
  line(ctx, ox, oy, 34, 2, 124, 2, ink2);
  curve(ctx, ox, oy, [124, 2], [157, 2], [157, 28], ink2);
  // Plunger lane.
  line(ctx, ox, oy, 144, 40, 144, 139, ink2);
  // Outlane dividers running down into the flipper pivots.
  for (const [x0, x1, x2] of [[13, 14, 47], [133, 132, 99]]) {
    line(ctx, ox, oy, x0, 95, x1, 115, ink2);
    line(ctx, ox, oy, x1, 115, x2, 126, ink2);
  }
  // Rollover lanes at the top; lamps chase across them.
  // 150 steps per loop divides by both lamp groups (3 and 5): no seam hiccup.
  const chase = Math.floor((t * 150) / PINBALL_DURATION_MS);
  for (const x of [55, 69, 83]) line(ctx, ox, oy, x + 8, 9, x + 8, 16, ink2);
  line(ctx, ox, oy, 49, 9, 49, 16, ink2);
  const rolled = sinceHit('roll', t) < 900;
  [56, 70, 84].forEach((x, i) => {
    ctx.fillStyle = (rolled && Math.floor(t / 100) % 2 === 0) || chase % 3 === i ? ARCADE_INK[3] : ink1;
    ctx.fillRect(x + ox - 1, 12 + oy, 3, 2);
  });
  // Floor inserts: side rails of lamps, the ramp arrows and the drain dots.
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = (chase + i) % 5 === 0 ? ink2 : ink1;
    ctx.fillRect(6 + ox, 30 + i * 3 + oy, 2, 1);
    ctx.fillRect(140 + ox, 52 + i * 5 + oy, 2, 2);
  }
  for (let i = 0; i < 3; i++) {
    const lit = (Math.floor(t / 130) % 4) === 2 - i;
    const x = 124;
    const y = 90 - i * 6;
    line(ctx, ox, oy, x - 3, y, x, y - 3, lit ? ink2 : ink1);
    line(ctx, ox, oy, x, y - 3, x + 3, y, lit ? ink2 : ink1);
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = (chase + i) % 5 < 2 ? ink2 : ink1;
    ctx.fillRect(65 + i * 4 + ox, 110 + Math.abs(i - 2) * -2 + oy, 2, 2);
  }
  // Trough under the playfield.
  line(ctx, ox, oy, 60, 146, 156, 146, ink1);
}

function drawRamp(ctx, ox, oy, t) {
  const live = sinceHit('ramp', t) < 700;
  const ink = live ? ARCADE_INK[2] : ARCADE_INK[1];
  // Two dashed rails a few pixels apart read as an overpass, not a wall.
  for (const off of [-4, 4]) {
    curve(ctx, ox, oy, [112 + off, 72], [136 + off, 62], [136 + off, 42], ink, 2);
    curve(ctx, ox, oy, [136, 42 + off], [136, 21 + off], [110, 20 + off], ink, 2);
    curve(ctx, ox, oy, [110, 20 + off], [50, 12 + off], [24, 45 + off], ink, 2);
  }
}

function drawBumper(ctx, ox, oy, key, t) {
  const b = PINBALL_BUMPERS[key];
  const age = sinceHit(key, t);
  const hot = age < 130;
  const x = b.x + ox;
  const y = b.y + oy;
  const swell = hot ? 1 : 0;
  drawArcadeCircle(ctx, x, y, b.r + swell, hot ? ARCADE_INK[3] : ARCADE_INK[2]);
  if (age < 260) drawArcadeCircle(ctx, x, y, b.r + 2 + Math.round((age / 260) * 5), age < 130 ? ARCADE_INK[2] : ARCADE_INK[1]);
  const core = hot ? b.r - 1 : b.r - 3;
  ctx.fillStyle = hot ? ARCADE_INK[3] : Math.floor(t / 650) % 2 === 0 ? ARCADE_INK[2] : ARCADE_INK[1];
  for (let dy = -core; dy <= core; dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, core * core - dy * dy)));
    ctx.fillRect(x - half, y + dy, half * 2 + 1, 1);
  }
}

function drawSling(ctx, ox, oy, key, t) {
  const mirror = key === 'slR';
  const X = (x) => (mirror ? 146 - x : x);
  const age = sinceHit(key, t);
  const hot = age < 140;
  const bulge = hot ? 3 : 0;
  const ink = hot ? ARCADE_INK[3] : ARCADE_INK[2];
  line(ctx, ox, oy, X(26), 96, X(26), 112, ARCADE_INK[1]);
  line(ctx, ox, oy, X(26), 112, X(39), 119, ARCADE_INK[1]);
  const mx = 32.5 + bulge;
  const my = 107.5 - bulge * 0.6;
  line(ctx, ox, oy, X(26), 96, X(mx), my, ink);
  line(ctx, ox, oy, X(mx), my, X(39), 119, ink);
}

function drawDropTargets(ctx, ox, oy, t) {
  DROP_TARGETS.forEach((y, i) => {
    const age = sinceHit(`dt${i}`, t);
    const down = age !== Infinity && t < DROP_RESET_MS;
    const rising = t >= DROP_RESET_MS && t < DROP_RESET_MS + 300;
    if (down && age > 120) {
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(8 + ox, y - 3 + oy, 1, 7);
      return;
    }
    ctx.fillStyle = (down && age <= 120) || (rising && Math.floor(t / 60) % 2 === 0) ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(8 + ox + (down ? -1 : 0), y - 4 + oy, 4, 8);
  });
}

function drawHole(ctx, ox, oy, t) {
  const holding = t >= 17120 && t < DROP_RESET_MS;
  const x = HOLE.x + ox;
  const y = HOLE.y + oy;
  drawArcadeCircle(ctx, x, y, 4, holding ? ARCADE_INK[3] : ARCADE_INK[1]);
  if (!holding) return;
  // The held breath: rings close in on the hole, faster and faster.
  const p = (t - 17120) / (DROP_RESET_MS - 17120);
  const phase = (p * p * 6 + p * 2) % 1;
  drawArcadeCircle(ctx, x, y, 5 + Math.round((1 - phase) * 15), phase > 0.6 ? ARCADE_INK[3] : ARCADE_INK[2]);
}

function drawFlipper(ctx, ox, oy, key, t) {
  const f = PINBALL_FLIPPERS[key];
  const lift = flipperLift(key, t);
  const a = FLIP_REST + (FLIP_UP - FLIP_REST) * lift;
  const tx = f.x + f.side * Math.cos(a) * FLIP_LEN;
  const ty = f.y + Math.sin(a) * FLIP_LEN;
  // A tapered three-row blade, brighter all over while it is striking.
  const body = lift > 0 ? ARCADE_INK[3] : ARCADE_INK[2];
  line(ctx, ox, oy, f.x, f.y - 1, tx, ty, ARCADE_INK[3]);
  line(ctx, ox, oy, f.x, f.y, tx, ty + 1, body);
  line(ctx, ox, oy, f.x, f.y + 1, tx, ty + 1, body);
  line(ctx, ox, oy, f.x, f.y + 2, f.x + (tx - f.x) * 0.6, f.y + 2 + (ty - f.y) * 0.6, ARCADE_INK[2]);
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(f.x + ox - 2, f.y + oy - 1, 4, 4);
  // Swing marks: a dotted arc left behind the tip on the way up.
  if (lift > 0 && f.flips.some((v) => t >= v && t - v < 110)) {
    ctx.fillStyle = ARCADE_INK[2];
    for (let s = FLIP_REST; s > a + 0.12; s -= 0.17) {
      ctx.fillRect(
        Math.round(f.x + f.side * Math.cos(s) * (FLIP_LEN + 2)) + ox,
        Math.round(f.y + Math.sin(s) * (FLIP_LEN + 2)) + oy,
        1, 1
      );
    }
  }
}

function drawPlunger(ctx, ox, oy, t) {
  // Head follows the ball down during the pull, then snaps past rest.
  const head = arcadePath([[0, 137], [1800, 137], [2850, 142], [3000, 142], [3050, 135], [3200, 137]], t);
  const top = Math.round(head) + oy;
  ctx.fillStyle = t > 1800 && t < 3200 ? ARCADE_INK[3] : ARCADE_INK[2];
  ctx.fillRect(146 + ox, top, 9, 1);
  const bottom = PINBALL_TABLE_HEIGHT - 1 + oy;
  const span = bottom - top - 1;
  ctx.fillStyle = ARCADE_INK[2];
  for (let i = 0; i < 4; i++) {
    const y = top + 1 + Math.round(((i + 0.5) / 4) * span);
    ctx.fillRect(147 + ox + (i % 2) * 2, y, 5, 1);
  }
}

function drawBall(ctx, ox, oy, ball, t) {
  // Explicit trail from the path itself, so a high background fade can keep
  // the scrolling table crisp while fast balls still smear.
  for (const [lag, ink] of [[90, ARCADE_INK[1]], [60, ARCADE_INK[1]], [30, ARCADE_INK[2]]]) {
    const past = pinballBallAt(ball.path, t - lag);
    if (!past || Math.hypot(past.x - ball.x, past.y - ball.y) < 2.5) continue;
    ctx.fillStyle = ink;
    ctx.fillRect(Math.round(past.x + ox) - 1, Math.round(past.y + oy) - 1, 2, 2);
  }
  const x = Math.round(ball.x + ox) - 2;
  const y = Math.round(ball.y + oy) - 2;
  // Dark halo separates the ball from whatever furniture it crosses.
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(x, y - 1, 5, 7);
  ctx.fillRect(x - 1, y, 7, 5);
  // Swallowed by, or spat out of, the centre hole.
  const sinking = ball.index === 0 && t >= 17120;
  const born = ball.index > 0 ? t - ball.path[0].t : Infinity;
  if ((sinking && t > 17300) || born < 60) {
    if (sinking && t > 17500) return;
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(x + 1, y + 1, 3, 3);
    return;
  }
  drawArcadeSprite(ctx, BALL_SPRITE, x, y, 1);
}

// Contact sparks are rays with a hollow centre: a solid core the size of the
// ball would read as an extra ball. Only the hole and the third target get the
// toolkit's full burst.
function drawSparks(ctx, ox, oy, t) {
  for (const h of PINBALL_HITS) {
    if (h.t > t) break;
    const age = t - h.t;
    if (age >= 560) continue;
    if (h.hit === 'hole' || h.hit === 'dt2') {
      drawArcadeBurst(ctx, { x: h.x + ox, y: h.y + oy, born: h.t, seed: 1.3, reach: 18 }, t, 560);
      continue;
    }
    const bumper = h.hit in PINBALL_BUMPERS;
    if (!bumper && h.hit !== 'flip' && h.hit !== 'eject' && !h.hit.startsWith('sl') && !h.hit.startsWith('dt')) continue;
    const life = bumper || h.hit === 'eject' ? 260 : 170;
    if (age >= life) continue;
    const p = age / life;
    const reach = 5 + p * (bumper || h.hit === 'eject' ? 8 : 5);
    ctx.fillStyle = p < 0.5 ? ARCADE_INK[3] : ARCADE_INK[2];
    for (let i = 0; i < 6; i++) {
      // Flipper strikes spray upward only, away from the blade.
      const angle = h.hit === 'flip' ? Math.PI * (1.1 + i * 0.16) : (i / 6) * Math.PI * 2 + (h.t % 11) * 0.57;
      ctx.fillRect(Math.round(h.x + ox + Math.cos(angle) * reach), Math.round(h.y + oy + Math.sin(angle) * reach), 1, 1);
    }
  }
}

function drawHud(ctx, t) {
  // Score box, fixed to the glass rather than the table.
  const value = score(t);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(4, 0, 29, 8);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(4, 8, 29, 1);
  const blink = (t >= SCORE_RESET_MS && t < PINBALL_DURATION_MS - 100 && Math.floor(t / 100) % 2 === 0)
    || (t >= DROP_RESET_MS && t < 19200 && Math.floor(t / 90) % 2 === 0);
  if (!blink) drawArcadeNumber(ctx, String(value).padStart(7, '0'), 5, 1, t >= DROP_RESET_MS && t < SCORE_RESET_MS ? ARCADE_INK[3] : ARCADE_INK[2]);

  // Tilt warning: a boxed exclamation mark, no lettering.
  if (t >= 15100 && t < 16350 && Math.floor(t / 120) % 2 === 0) {
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(112, 3, 15, 15);
    ctx.fillStyle = ARCADE_BG;
    ctx.fillRect(114, 5, 11, 11);
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(118, 6, 3, 6);
    ctx.fillRect(118, 13, 3, 2);
    ctx.fillRect(0, 0, 1, ARCADE_HEIGHT);
    ctx.fillRect(ARCADE_WIDTH - 1, 0, 1, ARCADE_HEIGHT);
  }
}

function drawPinballScene(ctx, state, t) {
  const cam = Math.round(pinballCamera(t));
  const ox = shake(t);
  const oy = -cam;

  drawCabinet(ctx, ox, oy, t);
  drawRamp(ctx, ox, oy, t);
  drawDropTargets(ctx, ox, oy, t);
  drawSling(ctx, ox, oy, 'slL', t);
  drawSling(ctx, ox, oy, 'slR', t);
  for (const key of Object.keys(PINBALL_BUMPERS)) drawBumper(ctx, ox, oy, key, t);
  drawHole(ctx, ox, oy, t);
  drawPlunger(ctx, ox, oy, t);

  // Lights go down while the hole holds the ball, then slam back on.
  if (t > 17250 && t < DROP_RESET_MS) {
    ctx.globalAlpha = 0.6 * arcadeClamp01((t - 17250) / 300);
    ctx.fillStyle = ARCADE_BG;
    ctx.fillRect(0, 0, ARCADE_WIDTH, ARCADE_HEIGHT);
    ctx.globalAlpha = 1;
    drawHole(ctx, ox, oy, t);
  }
  // Multiball: the walls strobe in the gaps between hits.
  if (t >= DROP_RESET_MS && t < 23400) {
    const beat = Math.floor(t / 150);
    ctx.fillStyle = beat % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[2];
    for (let y = (beat % 3) * 3; y < ARCADE_HEIGHT; y += 9) {
      ctx.fillRect(0, y, 1, 4);
      ctx.fillRect(ARCADE_WIDTH - 1, y, 1, 4);
    }
    if (t < DROP_RESET_MS + 700) drawArcadeCircle(ctx, HOLE.x + ox, HOLE.y + oy, 6 + Math.round((t - DROP_RESET_MS) / 7), ARCADE_INK[2]);
  }

  drawFlipper(ctx, ox, oy, 'L', t);
  drawFlipper(ctx, ox, oy, 'R', t);
  drawSparks(ctx, ox, oy, t);
  for (const ball of pinballBalls(t)) drawBall(ctx, ox, oy, ball, t);
  drawHud(ctx, t);
}

export const PINBALL_PANIC_SCENE = {
  name: 'pinball-panic',
  durationMs: PINBALL_DURATION_MS,
  // All three balls live, flippers working, drop targets freshly reset.
  stillAtMs: 19450,
  fade: 0.92,
  draw: drawPinballScene,
};
