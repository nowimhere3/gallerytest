// Pirate's Cove: "The Hat Toll".
//
// A moonlit cove with a galleon at anchor and a skull carved by the sea. A
// captain rows in with a parrot, reads the map, digs past a long-suffering crab
// and opens a blazing chest. Something below notices. A tentacle takes the
// chest, the captain refuses to let go, and a very large octopus surfaces to
// settle the matter: it wants the hat. The captain rows home richer and
// bareheaded while the new owner salutes, sinks, and the tide tidies up.
//
// Every frame is a pure function of loop time.
import {
  ARCADE_BG, ARCADE_INK, ARCADE_WIDTH, ARCADE_HEIGHT,
  drawArcadeLine, drawArcadeCircle, arcadePath, arcadeClamp01, easeInOutCubic,
} from './arcade-scenes.js';

export const PIRATE_DURATION_MS = 32000;
const D = PIRATE_DURATION_MS;
const TAU = Math.PI * 2;

const DEEP = '#052713';
const SHADE = '#073817';
const LOW = ARCADE_INK[1];
const SOFT = '#0d8a28';
const MID = ARCADE_INK[2];
const HOT = ARCADE_INK[3];
const GLINT = '#a8ffa8';

const HORIZON = 34;
const MOON = { x: 101, y: 12, r: 8 };

// Whole cycles per loop keep ambient motion continuous across the seam.
const cycle = (t, cycles, phase = 0) => Math.sin(TAU * (t * cycles / D + phase));
const span = (t, a, b) => arcadeClamp01((t - a) / (b - a));
const ease = (t, a, b) => easeInOutCubic(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function rect(ctx, x, y, w, h, ink) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
const dot = (ctx, x, y, ink) => rect(ctx, x, y, 1, 1, ink);

function ellipse(ctx, cx, cy, rx, ry, ink, maxY = ARCADE_HEIGHT) {
  for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
    const y = Math.round(cy) + dy;
    if (y >= maxY) break;
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.8))));
    rect(ctx, Math.round(cx) - half, y, half * 2 + 1, 1, ink);
  }
}

// Draws a figure over a one-pixel dark outline so it stays legible against
// busy water and scenery.
function haloed(ctx, paint) {
  const parts = [];
  let ink = ARCADE_BG;
  paint({
    set fillStyle(v) { ink = v; },
    get fillStyle() { return ink; },
    fillRect(x, y, w, h) { parts.push([ink, x, y, w, h]); },
  });
  ctx.fillStyle = ARCADE_BG;
  for (const [, x, y, w, h] of parts) {
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
  }
  for (const [colour, x, y, w, h] of parts) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }
}

// ---- story state -------------------------------------------------------

const rumbleAt = (t) => span(t, 15600, 16600) * (1 - span(t, 30200, 31000));
const goldAt = (t) => ease(t, 14150, 14450) * (1 - 0.65 * span(t, 15600, 17200)) * (1 - span(t, 27800, 28600));

export function pirateShake(t) {
  const strong = (t >= 17400 && t < 17800) || (t >= 21000 && t < 22100);
  if (!strong) return { ox: 0, oy: 0 };
  const n = Math.floor(t / 70);
  return { ox: (n % 3) - 1, oy: n % 2 };
}

export function boatAt(t) {
  let x = 190;
  if (t >= 800 && t < 5600) x = lerp(186, 83, 1 - Math.pow(1 - span(t, 800, 5600), 2));
  else if (t >= 5600 && t < 28000) x = 83;
  else if (t >= 28000) x = lerp(83, 192, easeInOutCubic(span(t, 28000, 30600)));
  return { x: Math.round(x), y: 55 + Math.round(cycle(t, 17) * 0.7) };
}

export function octopusAt(t) {
  const up = ease(t, 21000, 22200) * (1 - ease(t, 29400, 31000));
  return { x: 119, y: Math.round(lerp(76, 40, up) + (up > 0.9 ? cycle(t, 20) : 0)), up };
}

// Where the chest is, from burial to the ride home.
export function chestAt(t) {
  if (t < 13000 || t >= 30600) return null;
  if (t < 14000) return { x: 33, y: Math.round(lerp(65, 56, ease(t, 13000, 14000))) };
  if (t < 18900) return { x: 33, y: 56 };
  if (t < 19900) {
    const p = ease(t, 19100, 19900);
    return { x: Math.round(lerp(33, 45, p)), y: Math.round(56 - Math.sin(p * Math.PI) * 2) };
  }
  if (t < 26600) {
    const x = arcadePath([[19900, 45], [20500, 66], [21000, 90], [21600, 76], [22400, 84], [26600, 84]], t);
    const y = arcadePath([[19900, 56], [20500, 30], [21000, 18], [21600, 34], [22400, 26], [26600, 26]], t);
    return { x: Math.round(x), y: Math.round(y + cycle(t, 22) * 1.2) };
  }
  const boat = boatAt(t);
  if (t < 27900) {
    const p = ease(t, 26600, 27900);
    return { x: Math.round(lerp(84, boat.x + 7, p)), y: Math.round(lerp(26, boat.y - 2, p)) };
  }
  return { x: boat.x + 7, y: boat.y - 2 };
}

const hasHat = (t) => t < 24400 || t >= 30600;

// ---- sky and scenery ---------------------------------------------------

const STARS = Array.from({ length: 46 }, (_, i) => ({ x: Math.floor(noise(i, 2) * 160), y: Math.floor(noise(i, 5) * 29), k: i }));

function drawSky(ctx, t) {
  for (const s of STARS) {
    const tw = cycle(t, 9 + (s.k % 7), noise(s.k, 9));
    dot(ctx, s.x, s.y, tw > 0.75 ? MID : s.k % 3 ? SHADE : LOW);
    if (s.k % 11 === 0 && tw > 0.93) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(ctx, s.x + dx, s.y + dy, LOW);
    }
  }
  // A shooting star early in the loop.
  const shoot = span(t, 3000, 3600);
  if (shoot > 0 && shoot < 1) {
    for (let i = 0; i < 7; i++) dot(ctx, 70 - shoot * 34 + i * 2, 2 + shoot * 12 - i * 0.7, i < 1 ? HOT : i < 4 ? MID : LOW);
  }

  // Moon with halo and craters.
  const flare = goldAt(t) > 0.5 ? 1 : 0;
  for (const [r, step] of [[MOON.r + 6 + flare, 0.28], [MOON.r + 3, 0.2]]) {
    for (let a = 0; a < TAU; a += step) dot(ctx, MOON.x + Math.cos(a + cycle(t, 2) * 0.1) * r, MOON.y + Math.sin(a + cycle(t, 2) * 0.1) * r, SHADE);
  }
  ellipse(ctx, MOON.x, MOON.y, MOON.r, MOON.r, MID);
  ellipse(ctx, MOON.x - 1, MOON.y - 1, MOON.r - 2, MOON.r - 2, HOT);
  for (const [dx, dy, w, h] of [[-4, -2, 3, 2], [1, 2, 3, 3], [2, -4, 2, 1], [-2, 4, 2, 1], [5, -1, 1, 2]]) rect(ctx, MOON.x + dx, MOON.y + dy, w, h, MID);

  // Two thin clouds drift once across the sky each loop.
  for (const [base, y, len, speed] of [[20, 9, 30, 1], [108, 18, 22, 1]]) {
    const x = ((base + (t / D) * 200 * speed) % 200) - 20;
    rect(ctx, x, y, len, 1, LOW);
    rect(ctx, x + 5, y - 1, len - 14, 1, SHADE);
    rect(ctx, x - 6, y + 1, len - 8, 1, SHADE);
  }
}

function drawHeadland(ctx, t) {
  // Far island with a jungle crown.
  for (let x = 0; x < 46; x++) {
    const h = Math.max(0, Math.round(15 - x * 0.34 + 2.2 * Math.sin(x / 3.1) + Math.sin(x * 1.3)));
    if (!h) continue;
    rect(ctx, x, HORIZON - h, 1, h, DEEP);
    dot(ctx, x, HORIZON - h, x % 5 === 0 ? LOW : SHADE);
  }
  // A watch fire up on the ridge.
  dot(ctx, 7, 18, cycle(t, 90) + cycle(t, 53) > 0 ? HOT : MID);
  dot(ctx, 7, 19, LOW);
}

function drawGalleon(ctx, t) {
  const bob = Math.round(cycle(t, 8) * 0.6);
  const y = HORIZON + bob;
  // Hull with raised stern castle.
  for (let i = 0; i < 6; i++) rect(ctx, 46 + i, y - 4 + i, 33 - i * 2, 1, i === 0 ? SOFT : LOW);
  rect(ctx, 70, y - 8, 9, 4, LOW);
  rect(ctx, 69, y - 9, 11, 1, SOFT);
  drawArcadeLine(ctx, 46, y - 4, 38, y - 9, LOW);
  // Lamplit stern windows.
  for (const x of [72, 75]) rect(ctx, x, y - 7, 2, 2, cycle(t, 31, x * 0.1) > -0.7 ? HOT : MID);
  for (let x = 50; x < 68; x += 5) dot(ctx, x, y - 2, DEEP);
  // Masts, yards, furled canvas and rigging.
  for (const [mx, top, w] of [[53, y - 20, 9], [63, y - 25, 12], [73, y - 19, 8]]) {
    rect(ctx, mx, top, 1, y - 4 - top, SOFT);
    for (const [dy, span2] of [[4, w - 3], [11, w]]) {
      rect(ctx, mx - (span2 >> 1), top + dy, span2 + 1, 1, SOFT);
      for (let i = -(span2 >> 1) + 1; i < span2 >> 1; i += 1) if (i) dot(ctx, mx + i, top + dy + 1 + (Math.abs(i) % 3 === 1 ? 1 : 0), LOW);
    }
  }
  drawArcadeLine(ctx, 38, y - 9, 53, y - 20, SHADE);
  drawArcadeLine(ctx, 53, y - 20, 63, y - 25, SHADE);
  drawArcadeLine(ctx, 63, y - 25, 79, y - 9, SHADE);
  // The black flag, snapping.
  for (let i = 0; i < 8; i++) {
    const wave = Math.round(cycle(t, 40, -i * 0.13) * (i / 5));
    rect(ctx, 64 + i, y - 26 + wave, 1, 4, MID);
    if (i === 3 || i === 4) rect(ctx, 64 + i, y - 25 + wave, 1, 2, DEEP);
  }
  // Reflection.
  for (let i = 1; i < 6; i++) {
    const dx = Math.round(cycle(t, 22, i * 0.23) * 1.5);
    rect(ctx, 50 + i * 2 + dx, HORIZON + 1 + i * 2, 26 - i * 4, 1, SHADE);
  }
}

function drawSkullRock(ctx, t) {
  const rumble = rumbleAt(t);
  // The sea stack, jaw sunk in the surf.
  for (let x = 128; x < 160; x++) {
    const n = (x - 148) / 20;
    const top = Math.round(9 + n * n * 17 + noise(x, 3) * 2);
    rect(ctx, x, top, 1, HORIZON + 5 - top, SHADE);
    dot(ctx, x, top, SOFT);
    if (x < 133) dot(ctx, x, top + 1, LOW);
  }
  ellipse(ctx, 147, 21, 11, 10, LOW);
  ellipse(ctx, 145, 18, 7, 5, SOFT);
  ellipse(ctx, 146, 19, 7, 5, LOW);
  const lit = rumble > 0 && (rumble > 0.8 || Math.floor(t / 110) % 2 === 0);
  for (const ex of [142, 153]) {
    ellipse(ctx, ex, 23, 3, 3, ARCADE_BG);
    if (lit) {
      ellipse(ctx, ex, 24, 1, 1, HOT);
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2]]) dot(ctx, ex + dx, 24 + dy, MID);
    } else if (cycle(t, 6, ex * 0.07) > 0.92) dot(ctx, ex, 24, SOFT);
  }
  rect(ctx, 147, 27, 2, 3, ARCADE_BG);
  dot(ctx, 146, 29, ARCADE_BG);
  dot(ctx, 149, 29, ARCADE_BG);
  rect(ctx, 138, 33, 19, 5, ARCADE_BG);
  for (let x = 139; x < 157; x += 3) {
    rect(ctx, x, 32, 2, 3, LOW);
    rect(ctx, x + 1, 37, 2, 2, LOW);
  }
}

function drawSea(ctx, t) {
  rect(ctx, 0, HORIZON, 128, 1, LOW);
  const rumble = rumbleAt(t);
  // Rolling ripple dashes that widen as they come nearer.
  for (let row = 0; row < 13; row++) {
    const y = HORIZON + 2 + row * 2 + (row > 7 ? 1 : 0);
    const len = 2 + (row >> 1);
    for (let i = 0; i < 9; i++) {
      const drift = cycle(t, 4 + (row % 3) + Math.round(rumble), noise(i, row)) * (3 + rumble * 2);
      const x = Math.round(noise(i, row + 20) * 170 - 5 + drift);
      if (cycle(t, 11 + (i % 4), noise(row, i)) > -0.35) rect(ctx, x, y, len, 1, row < 4 ? DEEP : SHADE);
    }
  }
  // Moon road.
  for (let y = HORIZON + 1; y < 64; y += 2) {
    const k = (y - HORIZON) / 2;
    const width = 3 + k * 0.7;
    for (let j = 0; j < 3; j++) {
      const x = MOON.x + cycle(t, 13 + j * 5, noise(k, j + 40)) * width;
      const len = 1 + Math.round(noise(k, j + 60) * 3);
      rect(ctx, x - len / 2, y, len, 1, j === 0 ? (y < 44 ? MID : SOFT) : LOW);
    }
  }
  // Surf breaking at the foot of the skull.
  for (let x = 126; x < 160; x += 3) {
    const f = cycle(t, 26, x * 0.043);
    rect(ctx, x, 39 + Math.round(f), 2, 1, f > 0.5 ? MID : LOW);
  }
}

const beachTop = (x) => x < 30 ? 47 + Math.round(Math.sin(x / 7)) : Math.round(47 + Math.pow((x - 30) / 42, 2) * 17);

function drawBeach(ctx, t) {
  for (let x = 0; x < 74; x++) {
    const top = beachTop(x);
    if (top >= 64) break;
    rect(ctx, x, top, 1, 64 - top, DEEP);
    dot(ctx, x, top, SOFT);
    if (x % 2 === 0) dot(ctx, x, top + 1, LOW);
    // Foam creeping up and down the sand.
    const foam = Math.round(cycle(t, 10, x * 0.012) * 1.5);
    if ((x + foam * 3) % 7 < 4) dot(ctx, x + 1, top - 1 + foam, foam > 0 ? LOW : MID);
  }
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(noise(i, 71) * 66);
    const y = beachTop(x) + 3 + Math.floor(noise(i, 72) * 12);
    if (y < 64) dot(ctx, x, y, i % 5 ? SHADE : LOW);
  }
  // Old bones and a starfish.
  rect(ctx, 52, 61, 5, 1, LOW);
  for (const x of [51, 57]) { dot(ctx, x, 60, LOW); dot(ctx, x, 62, LOW); }
  for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1]]) dot(ctx, 7 + dx, 61 + dy, SOFT);
}

function drawPalm(ctx, t) {
  const sway = cycle(t, 7) * 1.3 + rumbleAt(t) * cycle(t, 60) * 0.8;
  // Leaning ringed trunk.
  for (let y = 52; y >= 11; y--) {
    const p = (52 - y) / 41;
    const x = Math.round(2 + Math.sin(p * 1.5) * 12 + sway * p * p);
    rect(ctx, x - 1, y, p < 0.4 ? 4 : 3, 1, y % 3 === 0 ? SOFT : SHADE);
    dot(ctx, x + (p < 0.4 ? 2 : 1), y, SOFT);
  }
  const hx = Math.round(15 + sway);
  const fronds = [[-16, 3, -6], [-12, -8, -7], [-1, -11, -5], [11, -8, -8], [18, 2, -8], [10, 9, -4], [-9, 10, -3]];
  fronds.forEach(([dx, dy, lift], k) => {
    const tipSway = cycle(t, 12, k * 0.17) * 1.4;
    for (let i = 0; i <= 16; i++) {
      const p = i / 16;
      const x = hx + dx * p;
      const y = 11 + dy * p + lift * Math.sin(p * Math.PI) * 0.7 + tipSway * p * p;
      rect(ctx, x, y, 2, 1, p < 0.75 ? SOFT : MID);
      if (i % 2 === 0 && i > 1) rect(ctx, x, y + 1, 1, 1 + Math.round((1 - p) * 3), LOW);
    }
  });
  for (const [dx, dy] of [[-2, 1], [1, 2], [-1, 3]]) ellipse(ctx, hx + dx, 11 + dy, 1, 1, SOFT);
}

function drawFireflies(ctx, t) {
  for (let i = 0; i < 7; i++) {
    const x = 6 + noise(i, 81) * 34 + cycle(t, 3 + (i % 3), noise(i, 82)) * 6;
    const y = 27 + noise(i, 83) * 17 + cycle(t, 5 + (i % 4), noise(i, 84)) * 3;
    const glow = cycle(t, 19 + i, noise(i, 85));
    if (glow > 0.2) dot(ctx, x, y, glow > 0.8 ? GLINT : SOFT);
  }
}

// ---- dig site ----------------------------------------------------------

function drawDigSite(ctx, t) {
  const dug = span(t, 9500, 12900);
  const filled = span(t, 30300, 31200);
  const hole = dug * (1 - filled);
  if (hole <= 0.02 || t < 9500) {
    // X marks it.
    const ink = t >= 8500 && t < 9500 && Math.floor(t / 160) % 2 ? HOT : MID;
    drawArcadeLine(ctx, 29, 54, 37, 58, ink);
    drawArcadeLine(ctx, 37, 54, 29, 58, ink);
    return;
  }
  const w = Math.round(6 + hole * 12);
  rect(ctx, 33 - (w >> 1), 55, w, 2 + Math.round(hole * 2), ARCADE_BG);
  rect(ctx, 33 - (w >> 1) - 1, 54, w + 2, 1, LOW);
  // Spoil heap.
  for (let i = 0; i < Math.round(hole * 4); i++) rect(ctx, 20 + i, 56 - i, 8 - i * 2, 1, LOW);
}

function drawShovel(ctx, x, y) {
  rect(ctx, x, y - 8, 1, 8, SOFT);
  rect(ctx, x - 1, y - 9, 3, 1, SOFT);
  rect(ctx, x - 1, y, 3, 3, MID);
}

function drawSand(ctx, t) {
  for (let stroke = 0; stroke < 4; stroke++) {
    const p = (t - (9950 + stroke * 850)) / 620;
    if (p < 0 || p >= 1) continue;
    for (let i = 0; i < 12; i++) {
      const q = arcadeClamp01(p * (0.85 + noise(i, stroke) * 0.35));
      const x = lerp(34, 12 + noise(i, 91) * 10, q);
      const y = lerp(54, 58, q) - Math.sin(q * Math.PI) * (10 + noise(i, 92) * 6);
      rect(ctx, x, y, i % 3 ? 1 : 2, 1, i % 2 ? MID : SOFT);
    }
  }
  // The shovel finds wood.
  const clunk = span(t, 12850, 13200);
  if (clunk > 0 && clunk < 1) {
    for (let a = 0; a < 8; a++) {
      const r = 3 + clunk * 8;
      dot(ctx, 33 + Math.cos(a * TAU / 8) * r, 53 + Math.sin(a * TAU / 8) * r * 0.7, clunk < 0.5 ? HOT : MID);
    }
  }
}

function drawCrab(ctx, t) {
  const buried = span(t, 10500, 12800);
  const shakeOff = span(t, 15900, 16300);
  const x = Math.round(arcadePath([[0, 15], [900, 15], [2200, 20], [3400, 12], [4600, 15], [16400, 15], [17400, 9], [19000, 9], [20000, 24], [23000, 24], [25000, 18], [26500, 15], [D, 15]], t));
  const moving = (t > 900 && t < 4600) || (t > 16400 && t < 17400) || (t > 19000 && t < 26500);
  const step = moving ? Math.floor(t / 110) % 2 : 0;
  const hidden = buried * (1 - shakeOff);
  const y = 59;
  if (hidden < 0.95) {
    haloed(ctx, (c) => {
      rect(c, x - 3, y - 1, 7, 3, MID);
      rect(c, x - 2, y - 2, 5, 1, SOFT);
      for (const side of [-1, 1]) {
        dot(c, x + side * 2, y - 4, HOT);
        dot(c, x + side * 2, y - 3, MID);
        for (let k = 0; k < 2; k++) dot(c, x + side * (4 + k), y + 1 + ((k + step) % 2), SOFT);
        // Claws: raised in protest after the burial, and waving goodbye.
        const raised = (t >= 16300 && t < 17300) || (t >= 28400 && t < 29600 && side > 0);
        const cy = raised ? y - 5 - (Math.floor(t / 140) % 2) : y - 1;
        rect(c, x + side * 5 - 1, cy, 3, 2, HOT);
        dot(c, x + side * 5, cy, ARCADE_BG);
      }
    });
  }
  if (hidden > 0) {
    const h = Math.round(hidden * 5);
    for (let i = 0; i < h; i++) rect(ctx, x - 7 + i, y + 2 - i, 15 - i * 2, 1, i === h - 1 ? SOFT : LOW);
    if (hidden >= 0.95) { dot(ctx, x - 1, y - 4, HOT); dot(ctx, x + 2, y - 4, Math.floor(t / 400) % 3 ? HOT : LOW); }
  }
  if (shakeOff > 0 && shakeOff < 1) {
    for (let i = 0; i < 10; i++) dot(ctx, x + (noise(i, 95) - 0.5) * 26 * shakeOff, y - 3 - Math.sin(shakeOff * Math.PI) * noise(i, 96) * 9, MID);
  }
}

// ---- chest and treasure ------------------------------------------------

function drawGoldRays(ctx, t) {
  const gold = goldAt(t);
  const chest = chestAt(t);
  if (!chest || gold <= 0.05 || t >= 19200) return;
  for (let k = 0; k < 9; k++) {
    const a = -Math.PI + 0.22 + k * 0.34 + cycle(t, 14) * 0.08;
    const reach = (16 + (k % 3) * 8 + cycle(t, 48, k * 0.21) * 3) * gold;
    for (let r = 11; r < reach + 8; r += 2) dot(ctx, chest.x + Math.cos(a) * r, chest.y - 8 + Math.sin(a) * r, r < 18 ? MID : LOW);
  }
  const burst = span(t, 14150, 14750);
  if (burst > 0 && burst < 1) drawArcadeCircle(ctx, chest.x, chest.y - 8, Math.round(4 + burst * 22), burst < 0.4 ? HOT : MID);
}

function drawChest(ctx, t) {
  const c = chestAt(t);
  if (!c) return;
  const open = t >= 14150 && t < 18950;
  const buriedClip = t < 14000 ? 57 : ARCADE_HEIGHT;
  haloed(ctx, (g) => {
    const r = (x, y, w, h, ink) => { if (y < buriedClip) rect(g, x, y, w, Math.min(h, buriedClip - y), ink); };
    const { x, y } = c;
    r(x - 7, y - 6, 15, 7, SOFT);
    r(x - 7, y - 6, 15, 1, HOT);
    r(x - 5, y - 5, 1, 6, MID);
    r(x + 5, y - 5, 1, 6, MID);
    r(x - 1, y - 4, 3, 3, HOT);
    r(x, y - 3, 1, 1, ARCADE_BG);
    if (open) {
      r(x - 7, y - 14, 15, 4, LOW);
      r(x - 7, y - 14, 15, 1, MID);
      r(x - 5, y - 13, 1, 3, MID);
      r(x + 5, y - 13, 1, 3, MID);
      for (let i = 0; i < 4; i++) r(x - 6 + i * 2, y - 7 - i, 13 - i * 4, 1, i % 2 ? GLINT : HOT);
    } else {
      r(x - 6, y - 10, 13, 1, MID);
      r(x - 7, y - 9, 15, 3, LOW);
      r(x - 5, y - 9, 1, 3, MID);
      r(x + 5, y - 9, 1, 3, MID);
    }
  });
  if (open) {
    for (let i = 0; i < 5; i++) {
      const p = frac(t / 900 + i * 0.2);
      const sx = c.x - 6 + noise(i, Math.floor(t / 900 + i * 0.2)) * 12;
      const sy = c.y - 11 - p * 9;
      dot(ctx, sx, sy, p < 0.5 ? GLINT : MID);
      if (p > 0.25 && p < 0.5) { dot(ctx, sx - 1, sy, MID); dot(ctx, sx + 1, sy, MID); dot(ctx, sx, sy - 1, MID); dot(ctx, sx, sy + 1, MID); }
    }
  }
  // Coins shaken loose while the chest takes to the air.
  for (let i = 0; i < 7; i++) {
    const born = 19950 + i * 330;
    const p = (t - born) / 750;
    if (p < 0 || p >= 1) continue;
    const from = chestAt(born);
    rect(ctx, from.x - 5 + noise(i, 99) * 10, from.y - 5 + p * p * 34, Math.floor(t / 80 + i) % 2 ? 2 : 1, 2, HOT);
  }
}

// ---- the captain -------------------------------------------------------

// Captain's face by mood, then the coat below it. Facing right.
const CAPTAIN_FACES = {
  grin: [
    '..13333...',
    '.113k3kk..',
    '.11333kk3.',
    '.13333333.',
    '..11gg1...',
    '..111111..',
  ],
  shock: [
    '..13333...',
    '.113k3kk..',
    '.113k3kk3.',
    '.13333333.',
    '..11kk1...',
    '..11kk11..',
  ],
  sad: [
    '..13333...',
    '.113k3kk..',
    '.11333kk3.',
    '.13333333.',
    '..111111..',
    '..11kk11..',
  ],
};
const CAPTAIN_COAT = [
  '.2222gg22.',
  '.22222g22.',
  '.kkkk33kk.',
  '222222d222',
  '22d22.2222',
];
const CAPTAIN_INKS = { 1: LOW, 2: MID, 3: HOT, g: GLINT, d: SOFT, k: ARCADE_BG };

// Drawn around a foot position; `f` is the facing direction.
function paintCaptain(ctx, x, y, f, pose, t) {
  const r = (dx, dy, w, h, ink) => rect(ctx, f > 0 ? x + dx : x - dx - w + 1, y + dy, w, h, ink);
  const line = (a, b, ink) => drawArcadeLine(ctx, x + f * a[0], y + a[1], x + f * b[0], y + b[1], ink);
  const { legs = 'stand', front = [4, -6], back = [-4, -5], hat = true, face = 'grin' } = pose;

  // Legs: one boot, one wooden peg.
  if (legs === 'stand') {
    r(1, -4, 2, 4, SOFT); r(1, -1, 4, 2, MID);
    r(-2, -4, 1, 5, HOT);
  } else if (legs === 'walkA') {
    line([1, -4], [4, -1], SOFT); r(3, -1, 4, 2, MID);
    line([-2, -4], [-4, 0], HOT);
  } else if (legs === 'walkB') {
    r(0, -4, 2, 4, SOFT); r(0, -1, 4, 2, MID);
    line([-1, -4], [0, 0], HOT);
  } else if (legs === 'dangle') {
    const kick = Math.round(cycle(t, 105) * 2);
    line([1, -4], [3 + kick, 1], SOFT); r(3 + kick, 1, 3, 2, MID);
    line([-2, -4], [-3 - kick, 2], HOT);
  }
  // Back arm sits behind the coat.
  line([-3, -9], back, SOFT);
  r(back[0], back[1], 2, 2, MID);
  // Head, beard and long coat from one authored grid.
  const face_ = CAPTAIN_FACES[face] ?? CAPTAIN_FACES.grin;
  [...face_, ...CAPTAIN_COAT].forEach((row, dy) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') r(i - 4, dy - 15, 1, 1, CAPTAIN_INKS[row[i]]);
  });
  if (hat) paintHat(ctx, x, y - 16, f);
  else {
    // Bald crown, spotted bandana, and a loose knot.
    r(-2, -17, 5, 2, HOT); r(-1, -18, 3, 1, HOT);
    r(-3, -16, 6, 1, SOFT); r(-4, -15, 1, 3, SOFT); r(-5, -13, 1, 2, SOFT);
    r(1, -18, 1, 1, GLINT);
  }
  // Front arm over the coat, with a bright cuff and hand.
  line([-1, -8], front, SHADE);
  line([-1, -9], [front[0], front[1] - 1], MID);
  r(front[0], front[1], 2, 2, HOT);
}

function paintHat(ctx, x, brimY, f = 1) {
  const r = (dx, dy, w, h, ink) => rect(ctx, f > 0 ? x + dx : x - dx - w + 1, brimY + dy, w, h, ink);
  r(-5, 0, 11, 1, MID);
  r(-6, -1, 2, 1, MID); r(5, -1, 2, 1, MID);
  r(-3, -3, 7, 3, SOFT);
  r(-2, -4, 5, 1, MID);
  r(0, -3, 2, 2, ARCADE_BG);
  r(0, -3, 2, 1, GLINT); r(0, -2, 1, 1, GLINT);
  // The plume.
  r(-4, -4, 2, 1, HOT); r(-6, -5, 3, 1, HOT); r(-7, -4, 1, 2, SOFT);
}

// Where the captain is and what they are doing.
export function captainAt(t) {
  const boat = boatAt(t);
  const rowing = (x, y) => {
    const s = cycle(t, 40);
    return { x, y, f: -1, legs: 'sit', front: [5 + Math.round(s * 2), -7], back: [3 + Math.round(s * 2), -6] };
  };
  if (t < 800 || t >= 30600) return null;
  if (t < 5800) return rowing(boat.x - 3, boat.y + 2);
  if (t < 6600) {
    const p = span(t, 5800, 6600);
    return { x: lerp(boat.x - 3, 62, p), y: lerp(boat.y + 2, 60, p) - Math.sin(p * Math.PI) * 15, f: -1, legs: 'walkA', front: [5, -13], back: [-5, -13] };
  }
  if (t < 7600) {
    return { x: lerp(62, 48, span(t, 6600, 7600)), y: 59, f: -1, legs: Math.floor(t / 170) % 2 ? 'walkA' : 'walkB' };
  }
  if (t < 9300) return { x: 48, y: 59, f: -1, front: [6, -10], back: [3, -8], map: true };
  if (t < 12950) {
    // Four strokes: lift, drive, heave.
    const p = frac((t - 9400) / 850);
    const hand = p < 0.35 ? [4, -13] : p < 0.65 ? [8, -4] : [3, -11];
    return { x: 47, y: 59 + (p >= 0.35 && p < 0.65 ? 1 : 0), f: -1, front: hand, back: [hand[0] - 3, hand[1] + 2], shovel: p, legs: p >= 0.35 && p < 0.65 ? 'walkA' : 'stand' };
  }
  if (t < 14200) return { x: 48, y: 59, f: -1, front: [7, -6], back: [5, -5], face: 'shock' };
  if (t < 16200) {
    const hop = Math.abs(Math.sin((t - 14200) / 190)) * 5;
    return { x: 50, y: 59 - hop, f: -1, front: [7, -17], back: [-6, -17], legs: hop > 2 ? 'walkA' : 'stand' };
  }
  if (t < 18100) {
    // Admiring one coin against the moon, back turned to the trouble.
    return { x: 49, y: 59, f: -1, front: [6, -15], back: [-3, -5], coin: true };
  }
  if (t < 18900) return { x: 49, y: 59 - Math.round(Math.sin(span(t, 18100, 18500) * Math.PI) * 4), f: -1, front: [7, -13], back: [-6, -12], face: 'shock' };
  const chest = chestAt(t);
  if (t < 19900) return { x: chest.x + 14, y: 59, f: -1, legs: 'walkA', front: [7, -5], back: [6, -4], face: 'shock' };
  if (t < 26600) {
    // Hanging on for dear gold.
    const grab = ease(t, 19900, 20300);
    return { x: chest.x + lerp(14, 3, grab), y: chest.y + lerp(3, 22, grab), f: -1, legs: 'dangle', front: [lerp(7, 5, grab), lerp(-5, -21, grab)], back: [lerp(6, -5, grab), lerp(-4, -20, grab)], hat: hasHat(t), face: t < 24400 ? 'shock' : t < 25600 ? 'sad' : 'grin' };
  }
  if (t < 27900) {
    const p = ease(t, 26600, 27900);
    return { x: lerp(chest.x + 3, boat.x - 5, p), y: lerp(chest.y + 22, boat.y + 2, p), f: 1, legs: p < 0.85 ? 'dangle' : 'sit', front: [6, -9], back: [4, -8], hat: false };
  }
  const bye = t < 29300;
  return { ...rowing(boat.x - 5, boat.y + 2), f: 1, hat: false, front: bye ? [5 + Math.round(cycle(t, 90) * 2), -18] : [6, -7] };
}

function drawCaptain(ctx, t) {
  const c = captainAt(t);
  if (!c) return;
  const x = Math.round(c.x);
  const y = Math.round(c.y);
  haloed(ctx, (g) => paintCaptain(g, x, y, c.f, { ...c, hat: c.hat ?? hasHat(t) }, t));
  if (c.shovel !== undefined) {
    const [hx, hy] = [x - c.front[0], y + c.front[1]];
    if (c.shovel < 0.35) drawShovel(ctx, hx - 1, hy + 5);
    else if (c.shovel < 0.65) drawShovel(ctx, hx - 1, hy + 2);
    else { drawArcadeLine(ctx, hx + 4, hy + 4, hx - 6, hy - 3, SOFT); rect(ctx, hx - 9, hy - 5, 3, 3, MID); }
  }
  if (t >= 13000 && t < 30400) {
    // The abandoned shovel stands in the heap.
    if (t < 30000) drawShovel(ctx, 21, 53);
  }
  if (c.map) {
    haloed(ctx, (g) => {
      rect(g, x - 11, y - 14, 6, 8, MID);
      rect(g, x - 11, y - 14, 6, 1, HOT);
      rect(g, x - 10, y - 11, 2, 1, ARCADE_BG);
      dot(g, x - 8, y - 9, ARCADE_BG);
    });
  }
  if (c.coin) {
    const cx = x - 8;
    const cy = y - 19;
    const flip = Math.floor(t / 130) % 3;
    rect(ctx, cx + (flip === 2 ? 1 : 0), cy, flip === 2 ? 1 : 3, 3, HOT);
    if (Math.floor(t / 330) % 2) for (const [dx, dy] of [[1, -3], [1, 5], [-3, 1], [5, 1]]) dot(ctx, cx + dx, cy + dy, GLINT);
  }
}

// The map, held up for the audience: the cove, a dotted route and the X.
function drawMapInset(ctx, t) {
  const open = ease(t, 7650, 7950) * (1 - ease(t, 9050, 9300));
  if (open <= 0.05) return;
  const w = Math.round(46 * open);
  const left = 57 - (w >> 1);
  haloed(ctx, (g) => {
    rect(g, left, 3, w, 28, SHADE);
    rect(g, left, 3, w, 1, MID);
    rect(g, left, 30, w, 1, MID);
    rect(g, left - 1, 2, 2, 30, MID);
    rect(g, left + w - 1, 2, 2, 30, MID);
  });
  if (open < 0.95) return;
  // Island coastline.
  const coast = [[40, 25], [38, 17], [43, 9], [52, 11], [58, 7], [70, 9], [76, 17], [71, 26], [58, 24], [50, 28], [40, 25]];
  for (let i = 1; i < coast.length; i++) drawArcadeLine(ctx, ...coast[i - 1], ...coast[i], SOFT);
  for (const [px, py] of [[45, 14], [49, 17]]) { drawArcadeLine(ctx, px - 2, py + 2, px, py - 1, MID); drawArcadeLine(ctx, px, py - 1, px + 2, py + 2, MID); }
  const route = [[74, 28], [71, 25], [68, 22], [64, 22], [60, 21], [58, 18], [59, 15], [62, 14]];
  const shown = Math.floor(span(t, 7950, 8600) * route.length);
  route.slice(0, shown).forEach(([px, py]) => dot(ctx, px, py, HOT));
  if (t >= 8550) {
    const ink = Math.floor(t / 140) % 2 ? GLINT : HOT;
    drawArcadeLine(ctx, 63, 11, 68, 16, ink);
    drawArcadeLine(ctx, 68, 11, 63, 16, ink);
  }
}

// ---- boat and parrot ---------------------------------------------------

function drawBoat(ctx, t) {
  const { x, y } = boatAt(t);
  if (x > 180) return;
  const moving = (t >= 800 && t < 5400) || t >= 28000;
  haloed(ctx, (g) => {
    rect(g, x - 14, y, 29, 1, MID);
    for (let i = 1; i < 6; i++) rect(g, x - 14 + i, y + i, 29 - i * 2, 1, i === 3 ? LOW : SOFT);
    rect(g, x - 15, y - 2, 2, 3, MID);
    rect(g, x + 14, y - 2, 2, 3, MID);
    rect(g, x - 15, y - 8, 1, 6, SOFT);
  });
  // Bow lantern.
  const lx = x - 15;
  rect(ctx, lx - 1, y - 11, 3, 3, cycle(t, 70) > -0.6 ? GLINT : HOT);
  rect(ctx, lx - 1, y - 12, 3, 1, SOFT);
  for (let a = 0; a < TAU; a += TAU / 12) dot(ctx, lx + Math.cos(a) * 4, y - 10 + Math.sin(a) * 4, LOW);
  for (let i = 0; i < 3; i++) rect(ctx, lx - 2 + Math.round(cycle(t, 33, i * 0.31) * 2), y + 7 + i, 4 - i, 1, SOFT);
  // Oar and wake.
  const s = moving ? cycle(t, 40) : -0.4;
  const dip = moving ? Math.max(0, Math.cos(TAU * t * 40 / D)) : 0;
  drawArcadeLine(ctx, x - 1, y - 3, x + 4 + Math.round(s * 8), y + 7 - Math.round(dip * 4), MID);
  rect(ctx, x + 3 + Math.round(s * 8), y + 6 - Math.round(dip * 4), 3, 2, HOT);
  if (moving) {
    const dir = t < 6000 ? 1 : -1;
    for (let i = 0; i < 10; i++) {
      const wx = x + dir * (16 + i * 3);
      rect(ctx, wx, y + 5 + Math.round(Math.sin(i * 1.7 + t / 120)) + (i % 2) * 2, 2, 1, i < 4 ? MID : LOW);
    }
  } else rect(ctx, x - 12 + Math.round(cycle(t, 23)), y + 7, 25, 1, LOW);
}

export function parrotAt(t) {
  if (t < 800 || t >= 30600) return null;
  const boat = boatAt(t);
  const shoulder = () => { const c = captainAt(t); return [c.x - c.f * 6, c.y - 12]; };
  if (t < 7700) { const [x, y] = shoulder(); return { x, y, fly: t >= 5800 && t < 6600, f: -1 }; }
  const at = (list) => [arcadePath(list.map(([k, x]) => [k, x]), t), arcadePath(list.map(([k, , y]) => [k, y]), t)];
  if (t < 8500) {
    const [x, y] = at([[7700, 54, 47], [8100, 40, 36], [8500, 33, 50]]);
    return { x, y, fly: true, f: -1 };
  }
  if (t < 9400) return { x: 33, y: 50 - (Math.floor(t / 160) % 2) * 2, fly: false, f: 1, squawk: true };
  if (t < 14300) {
    const [x, y] = at([[9400, 33, 50], [10000, 58, 43], [14000, 58, 43], [14300, 56, 40]]);
    // Perched on a mooring post to supervise.
    return { x, y, fly: t < 10000 || t >= 14000, f: -1 };
  }
  if (t < 16300) {
    const a = (t - 14300) / 2000 * TAU * 2;
    const join = ease(t, 14300, 14750);
    return { x: lerp(56, 44 + Math.cos(a) * 18, join), y: lerp(40, 28 + Math.sin(a) * 8, join), fly: true, f: Math.sin(a) > 0 ? -1 : 1 };
  }
  if (t < 18400) {
    const [x, y] = at([[16300, 62, 28], [16800, 64, 32], [18400, 64, 32]]);
    return { x, y, fly: true, f: 1, alarm: t > 16700, squawk: t > 16700 };
  }
  if (t < 26600) {
    const [x, y] = at([[18400, 64, 32], [19400, 22, 30], [21200, 40, 14], [23000, 52, 16], [24600, 48, 22], [26600, 56, 18]]);
    return { x: x + cycle(t, 34) * 2, y: y + cycle(t, 47) * 2, fly: true, f: 1, squawk: t > 24400 && t < 25200 };
  }
  const p = ease(t, 26600, 28200);
  const seat = [boat.x + 13, boat.y - 5];
  return { x: lerp(56, seat[0], p), y: lerp(18, seat[1], p), fly: p < 0.95, f: 1 };
}

function drawParrot(ctx, t) {
  // The post it rests on while the captain digs.
  rect(ctx, 57, 46, 3, 12, LOW);
  rect(ctx, 57, 46, 3, 1, MID);
  rect(ctx, 56, 50, 5, 1, SOFT);
  const bird = parrotAt(t);
  if (!bird) return;
  const x = Math.round(bird.x);
  const y = Math.round(bird.y);
  const f = bird.f;
  const flap = Math.floor(t / 90) % 2;
  haloed(ctx, (g) => {
    const r = (dx, dy, w, h, ink) => rect(g, f > 0 ? x + dx : x - dx - w + 1, y + dy, w, h, ink);
    r(-1, -3, 3, 4, HOT);
    r(0, -5, 3, 2, HOT);
    r(1, -5, 1, 1, ARCADE_BG);
    r(3, -4, 2, 1, MID);
    if (bird.squawk && Math.floor(t / 120) % 2) r(3, -2, 2, 1, MID);
    r(0, -7, 1, 2, MID);
    r(-2, 0, 2, 2, SOFT); r(-3, 2, 1, 3, SOFT);
    if (bird.fly) r(-4, flap ? -7 : -1, 4, flap ? 5 : 3, MID);
    else { r(-2, -2, 2, 3, SOFT); r(0, 1, 1, 1, SOFT); }
  });
  if (bird.alarm) {
    rect(ctx, x + 4, y - 14, 2, 5, GLINT);
    rect(ctx, x + 4, y - 8, 2, 2, GLINT);
  }
}

// ---- the octopus -------------------------------------------------------

// A tapering arm along a quadratic curve, grown out to `reach` of its length.
function tentacle(ctx, a, b, c, reach, t, phase = 0, thick = 3) {
  if (reach <= 0.02) return;
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const p = (i / 30) * reach;
    const q = 1 - p;
    const wig = Math.sin(p * 9 - t / 170 + phase) * 1.4 * Math.sin(Math.PI * p);
    pts.push([q * q * a[0] + 2 * q * p * b[0] + p * p * c[0] + wig * 0.4, q * q * a[1] + 2 * q * p * b[1] + p * p * c[1] + wig, i / 30]);
  }
  haloed(ctx, (g) => {
    for (const [x, y, p] of pts) ellipse(g, x, y, thick * (1 - p * 0.75), thick * (1 - p * 0.75), SOFT);
  });
  pts.forEach(([x, y, p], i) => {
    const r = thick * (1 - p * 0.75);
    dot(ctx, x, y - r, MID);
    if (i % 3 === 0 && p < 0.9) dot(ctx, x, y + r * 0.5, HOT);
  });
}

function foam(ctx, x, y, w, t) {
  for (let i = -w; i <= w; i += 2) rect(ctx, x + i, y + Math.round(Math.sin(i * 1.3 + t / 120)), 2, 1, Math.abs(i) % 4 ? MID : HOT);
}

// The arm that takes the chest, then politely returns it.
function drawGrabArm(ctx, t) {
  const reach = ease(t, 17400, 18900) * (1 - ease(t, 27900, 28500));
  if (reach <= 0.02) return;
  const base = [98, 66];
  let tip = [34, 51];
  if (t >= 18900 && t < 27900) { const c = chestAt(t); tip = [c.x + 5, c.y - 3]; }
  else if (t >= 27900) tip = [90, 53];
  const lift = t < 18900 ? 22 : Math.min(base[1], tip[1]) - 14;
  tentacle(ctx, base, [(base[0] + tip[0]) / 2 + 8, lift], tip, reach, t, 0, 3);
  // A coil around the prize.
  if (t >= 18900 && t < 27900) {
    const c = chestAt(t);
    for (let i = -8; i <= 8; i++) {
      const dy = Math.round(Math.sin((i + 8) / 16 * Math.PI) * 2);
      rect(ctx, c.x + i, c.y - 4 + dy, 1, 2, i % 3 ? SOFT : HOT);
    }
  }
  foam(ctx, 98, 62, 6, t);
}

function drawHatArm(ctx, t) {
  const o = octopusAt(t);
  if (t >= 23500 && t < 25600) {
    const reach = ease(t, 23500, 24400) * (1 - ease(t, 25250, 25600));
    const c = captainAt(Math.min(t, 24400));
    let tip = [c.x + 2, c.y - 20];
    if (t >= 24400) {
      const p = ease(t, 24400, 25200);
      tip = [lerp(c.x + 2, o.x, p), lerp(c.y - 20, o.y - 14, p) - Math.sin(p * Math.PI) * 9];
    }
    tentacle(ctx, [137, 56], [132, -6], tip, reach, t, 2, 3);
    if (t >= 24400 && t < 25250) haloed(ctx, (g) => paintHat(g, Math.round(tip[0]), Math.round(tip[1]) + 1, -1));
  }
  // Salute, from the brim of the new hat.
  if (t >= 28300 && t < 30000) {
    const reach = ease(t, 28300, 28800) * (1 - ease(t, 29500, 30000));
    const flick = ease(t, 29100, 29350);
    tentacle(ctx, [141, 58], [154, 30], [lerp(o.x + 9, 142, flick), lerp(o.y - 13, 16, flick)], reach, t, 4, 3);
  }
}

function drawOctopus(ctx, t) {
  const o = octopusAt(t);
  if (o.up <= 0.01) return;
  const water = 54;
  const { x, y } = o;
  // Side arms curling out of the swell.
  const arms = ease(t, 21500, 22600) * (1 - ease(t, 29300, 30300));
  tentacle(ctx, [x - 12, 60], [x - 24, 56], [x - 22, 45 + cycle(t, 25) * 3], arms, t, 1, 2.5);
  tentacle(ctx, [x + 14, 60], [x + 30, 57], [x + 27, 44 + cycle(t, 21, 0.4) * 3], arms, t, 3, 2.5);
  haloed(ctx, (g) => {
    ellipse(g, x, y, 15, 15, LOW, water);
    ellipse(g, x, y + 9, 13, 7, LOW, water);
  });
  // Moonlit rim, mottling and brow.
  for (let a = Math.PI * 0.95; a < Math.PI * 2.05; a += 0.07) {
    const py = y + Math.sin(a) * 15;
    if (py < water) dot(ctx, x + Math.cos(a) * 15, py, a > Math.PI * 1.1 && a < Math.PI * 1.55 ? MID : SOFT);
  }
  ellipse(ctx, x - 7, y - 8, 3, 2, SOFT, water);
  for (const [dx, dy] of [[5, -10], [9, -6], [-1, -12], [11, 0], [-11, -1], [3, -7]]) if (y + dy < water) rect(ctx, x + dx, y + dy, 2, 1, SOFT);

  const happy = t >= 25500 && t < 29300;
  const blink = (t > 22900 && t < 23050) || (t > 25000 && t < 25120);
  const look = t < 23300 ? -2 : t < 24500 ? -2 : -1;
  for (const side of [-1, 1]) {
    const ex = x + side * 6;
    const ey = y + 2;
    if (ey + 4 >= water + 3) continue;
    if (happy) {
      for (let i = -3; i <= 3; i++) rect(ctx, ex + i, ey - 2 + Math.round(i * i / 3), 1, 2, GLINT);
      rect(ctx, ex + side * 3 - 1, ey + 5, 3, 1, MID);
    } else if (blink) rect(ctx, ex - 3, ey, 7, 1, HOT);
    else {
      ellipse(ctx, ex, ey, 4, 4, HOT, water);
      ellipse(ctx, ex + look, ey + 1, 2, 2, ARCADE_BG, water);
      dot(ctx, ex + look - 1, ey, GLINT);
      // Heavy lids while it considers the offer.
      const lid = t >= 23100 && t < 23600 ? 3 : 1;
      rect(ctx, ex - 4, ey - 4, 9, lid, SOFT);
      drawArcadeLine(ctx, ex - 4, ey - 6 + (t < 23600 ? side : -side), ex + 4, ey - 6 - (t < 23600 ? side : -side), MID);
    }
  }
  const my = y + 9;
  if (my < water - 1) {
    if (happy) { rect(ctx, x - 3, my, 7, 1, HOT); rect(ctx, x - 2, my + 1, 5, 1, ARCADE_BG); rect(ctx, x - 1, my + 2, 3, 1, MID); }
    else { rect(ctx, x - 2, my, 4, 2, SOFT); rect(ctx, x - 1, my, 2, 1, ARCADE_BG); }
  }
  if (t >= 25200) {
    const tilt = happy ? Math.round(Math.sin((t - 25500) / 260)) : 0;
    haloed(ctx, (g) => paintHat(g, x + tilt, y - 13 - (tilt ? 1 : 0), -1));
  }
  // Water sheeting off the head as it rises.
  const drip = span(t, 21200, 22200) * (1 - span(t, 22600, 23400));
  if (drip > 0) {
    for (let i = 0; i < 14; i++) {
      const dx = Math.round((noise(i, 111) - 0.5) * 28);
      const dy = frac(t / 420 + noise(i, 112));
      const py = y - 12 + dy * 26;
      if (py < water) rect(ctx, x + dx, py, 1, 2, i % 2 ? HOT : MID);
    }
  }
  foam(ctx, x, water, Math.round(12 + o.up * 6), t);
  for (let i = 0; i < 4; i++) rect(ctx, x - 14 + i * 3 + Math.round(cycle(t, 29, i * 0.27) * 2), water + 3 + i * 2, 26 - i * 6, 1, SHADE);
}

// ---- water effects and finale ------------------------------------------

function drawDisturbance(ctx, t) {
  // Bubbles and rings where something is coming up.
  if (t >= 15800 && t < 21200) {
    const grow = span(t, 15800, 19000);
    for (let i = 0; i < 16; i++) {
      if (i / 16 > grow) continue;
      const p = frac(t / (520 + (i % 4) * 90) + noise(i, 121));
      const x = 112 + (noise(i, 122) - 0.5) * 30;
      const y = 52 - p * 8;
      if (p < 0.75) { dot(ctx, x, y, MID); if (i % 3 === 0) drawArcadeCircle(ctx, Math.round(x), Math.round(y), 1, SOFT); }
      else rect(ctx, x - 2, y + 1, 5, 1, HOT);
    }
    for (let k = 0; k < 3; k++) {
      const p = frac(t / 1100 + k / 3);
      const r = 4 + p * 22 * (0.4 + grow * 0.6);
      for (let a = 0; a < TAU; a += 0.22) dot(ctx, 112 + Math.cos(a) * r, 52 + Math.sin(a) * r * 0.22, p < 0.5 ? SOFT : SHADE);
    }
  }
  // Splashes: the arm breaks the surface, then the head.
  for (const [born, x, size] of [[17400, 98, 14], [21050, 119, 30]]) {
    const p = (t - born) / 900;
    if (p < 0 || p >= 1) continue;
    for (let i = 0; i < size * 1.4; i++) {
      const dx = (noise(i, born) - 0.5) * size * 2.4;
      rect(ctx, x + dx * p, 56 - Math.sin(p * Math.PI) * (8 + noise(i, 131) * size) , 1, i % 3 ? 1 : 2, p < 0.5 ? HOT : MID);
    }
  }
}

function drawFarewell(ctx, t) {
  // The hat is the last thing to go under; it resurfaces on the captain's head
  // only in the next telling.
  const sinking = span(t, 30800, 31400);
  if (t >= 30700 && sinking < 1) {
    const y = 50 + Math.round(sinking * 7 + Math.sin(t / 130));
    haloed(ctx, (g) => paintHat(g, 119, Math.min(y, 55), -1));
    rect(ctx, 108, 54, 23, 8, ARCADE_BG);
    foam(ctx, 119, 54, Math.round(11 - sinking * 7), t);
  }
  if (t >= 31150 && t < 31800) {
    const p = span(t, 31150, 31800);
    for (let i = 0; i < 5; i++) dot(ctx, 113 + i * 3, 55 - p * 6 - (i % 2) * 2, p < 0.5 ? MID : LOW);
  }
  // A single wave tidies the beach.
  const wave = span(t, 30000, 31600);
  if (wave > 0 && wave < 1) {
    const edge = Math.round(76 - Math.sin(wave * Math.PI) * 62);
    for (let x = edge; x < 76; x++) {
      const y = Math.min(62, beachTop(x) + 2 + Math.round(Math.sin(x / 3 + t / 110)));
      if (y < 50 || x - edge < 4) rect(ctx, x, y, 1, 2, MID);
      else dot(ctx, x, y + 5, SOFT);
    }
    for (let i = 0; i < 12; i++) dot(ctx, edge + noise(i, 141) * 6, 51 + noise(i, 142) * 11, HOT);
  }
}

function drawPiratesCove(ctx, state, time) {
  const t = time % D;
  const { ox, oy } = pirateShake(t);
  // Shake by offsetting every rectangle, so no canvas transform is needed.
  const g = ox || oy ? {
    set fillStyle(v) { ctx.fillStyle = v; },
    get fillStyle() { return ctx.fillStyle; },
    fillRect(x, y, w, h) { ctx.fillRect(x + ox, y + oy, w, h); },
  } : ctx;

  drawSky(g, t);
  drawHeadland(g, t);
  drawSea(g, t);
  drawGalleon(g, t);
  drawSkullRock(g, t);
  drawDisturbance(g, t);
  drawBeach(g, t);
  drawGoldRays(g, t);
  drawPalm(g, t);
  drawDigSite(g, t);
  drawOctopus(g, t);
  drawParrot(g, t);
  drawCrab(g, t);
  const aboard = t < 5800 || t >= 27900;
  if (aboard) drawCaptain(g, t);
  drawChest(g, t);
  drawBoat(g, t);
  if (!aboard) drawCaptain(g, t);
  drawGrabArm(g, t);
  drawHatArm(g, t);
  drawSand(g, t);
  drawFarewell(g, t);
  drawFireflies(g, t);
  drawMapInset(g, t);
}

export const PIRATES_COVE_SCENE = {
  name: 'pirates-cove',
  label: "Pirate's Cove",
  durationMs: PIRATE_DURATION_MS,
  stillAtMs: 26100,
  fade: 0.94,
  draw: drawPiratesCove,
};
