// The Samurai: "The Cut That Opened the Morning".
//
// A lone swordsman walks onto a bridge in a night storm. Lightning shows what
// the storm really is: a horned giant filling the sky. The rain stops in
// mid-air, we close in on the swordsman's eyes, and one cut crosses the frame.
// Nothing happens. The blade goes slowly home, and at the click of the guard
// the night itself slides apart along the line of the cut. Dawn pours through,
// the giant comes undone into blossom, and one petal finds an open hand. Then
// the weather closes over and the bridge is empty again.
//
// Every frame is a pure function of loop time.
import {
  ARCADE_BG, ARCADE_INK, ARCADE_WIDTH, ARCADE_HEIGHT,
  drawArcadeLine, drawArcadeCircle, arcadePath, arcadeClamp01, easeInOutCubic,
} from './arcade-scenes.js';

export const SAMURAI_DURATION_MS = 30000;
const D = SAMURAI_DURATION_MS;
const TAU = Math.PI * 2;
const W = ARCADE_WIDTH;
const H = ARCADE_HEIGHT;

const DEEP = '#052713';
const SHADE = '#073817';
const LOW = ARCADE_INK[1];
const SOFT = '#0d8a28';
const MID = ARCADE_INK[2];
const HOT = ARCADE_INK[3];
const GLINT = '#a8ffa8';

// Key moments, shared with the tests.
export const SAMURAI_BEATS = Object.freeze({
  halt: 5800, lightning: 7000, still: 9900, closeUp: 11900, draw: 14200, hold: 14550,
  sheathe: 16300, click: 18500, split: 18800, dawn: 21200, nightfall: 27000,
});

const cycle = (t, cycles, phase = 0) => Math.sin(TAU * (t * cycles / D + phase));
const span = (t, a, b) => arcadeClamp01((t - a) / (b - a));
const ease = (t, a, b) => easeInOutCubic(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function rect(ctx, x, y, w, h, ink) {
  const a = Math.round(w);
  const b = Math.round(h);
  if (a <= 0 || b <= 0) return;
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), a, b);
}
const dot = (ctx, x, y, ink) => rect(ctx, x, y, 1, 1, ink);

function ellipse(ctx, cx, cy, rx, ry, ink) {
  for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.8))));
    rect(ctx, Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1, ink);
  }
}

// A drawing surface that passes every rectangle through `put`.
const through = (ctx, put) => ({
  set fillStyle(v) { ctx.fillStyle = v; },
  get fillStyle() { return ctx.fillStyle; },
  fillRect(x, y, w, h) { put(x, y, w, h); },
});

// Draws a figure over a one-pixel dark outline.
function haloed(ctx, paint, edge = ARCADE_BG) {
  const parts = [];
  let ink = edge;
  paint({
    set fillStyle(v) { ink = v; },
    get fillStyle() { return ink; },
    fillRect(x, y, w, h) { parts.push([ink, x, y, w, h]); },
  });
  ctx.fillStyle = edge;
  for (const [, x, y, w, h] of parts) {
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
  }
  for (const [colour, x, y, w, h] of parts) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }
}

// ---- time --------------------------------------------------------------

// Rain keeps its own clock: it all but stops while the swordsman concentrates,
// then pours through the missing time when the sky breaks.
export function rainClock(t) {
  return arcadePath([[0, 0], [9300, 9300], [10100, 9750], [18800, 9790], [20800, 20800], [D, D]], t);
}
const frozenAt = (t) => t >= 9900 && t < 18800;
const rainAmount = (t) => t < 20300 ? 1 : t < 22200 ? 1 - span(t, 20300, 22200) : span(t, 27300, 29000);
export const dawnAt = (t) => ease(t, 18800, 22600) * (1 - ease(t, 27200, 29400));
const windAt = (t) => 0.35 + 0.65 * span(t, 5600, 7600) * (1 - span(t, 9500, 10200)) + 0.8 * span(t, 18800, 19400) * (1 - span(t, 21500, 24000));

export function samuraiShake(t) {
  const hit = (t >= 7000 && t < 7250) || (t >= 10600 && t < 11700) || (t >= 18800 && t < 19700);
  if (!hit) return { ox: 0, oy: 0 };
  const n = Math.floor(t / 60);
  return { ox: (n % 3) - 1, oy: (n % 2) - (t >= 18800 ? 1 : 0) };
}

const lightningAt = (t) => {
  for (const [at, len] of [[7000, 330], [7900, 420], [10650, 260], [11350, 200]]) {
    if (t >= at && t < at + len) return ((t - at) % 140) < 80 ? 1 : 0.35;
  }
  return 0;
};

// ---- skies -------------------------------------------------------------

const STARS = Array.from({ length: 26 }, (_, i) => ({ x: Math.floor(noise(i, 2) * W), y: Math.floor(noise(i, 5) * 22), k: i }));

function cloudBank(ctx, t, y, ink, laps, seed, size) {
  for (let i = 0; i < 7; i++) {
    const x = ((noise(i, seed) * 220 + (t / D) * 220 * laps) % 220) - 30;
    const cy = y + noise(i, seed + 1) * 5;
    ellipse(ctx, x, cy, size + noise(i, seed + 2) * 8, 2 + noise(i, seed + 3) * 2, ink);
    ellipse(ctx, x + 9, cy - 2, size * 0.55, 2, ink);
  }
}

// The storm made flesh: horns, brow, burning eyes and a fanged mouth.
function drawOni(ctx, t) {
  const rise = ease(t, 7000, 9100);
  if (rise <= 0 || t >= 21400) return;
  const lunge = ease(t, 10300, 11100);
  const flash = lightningAt(t);
  const x = Math.round(100 - lunge * 4);
  const y = Math.round(lerp(52, 16, rise) + lunge * 3 + cycle(t, 20) * 0.8);
  const body = flash > 0.5 ? SOFT : SHADE;
  const edge = flash > 0.5 ? MID : SOFT;
  // Shoulders and mane of cloud.
  ellipse(ctx, x, y + 24, 42, 12, DEEP);
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * (0.92 + i * 0.097);
    ellipse(ctx, x + Math.cos(a) * 23, y + 3 + Math.sin(a) * 19 + cycle(t, 45, i * 0.19), 5, 4, DEEP);
  }
  // Horns.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 15; i++) {
      const p = i / 14;
      const hx = x + side * (10 + p * 15 - p * p * 6);
      const hy = y - 10 - p * 13;
      rect(ctx, hx - 2 * (1 - p), hy, 1 + 4 * (1 - p), 1, i % 4 === 3 ? edge : flash > 0.5 ? GLINT : SOFT);
    }
  }
  ellipse(ctx, x, y, 19, 15, edge);
  ellipse(ctx, x, y + 1, 18, 14, body);
  // Heavy brows meeting in a scowl.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) rect(ctx, x + side * (2 + i), y - 3 - Math.round(i * 0.55), 1, 3, edge);
    const open = ease(t, 8450, 8750);
    if (open > 0) {
      for (let i = 0; i < 8; i++) {
        const top = y - 1 - Math.round(i * 0.45);
        rect(ctx, x + side * (3 + i), top + 1, 1, Math.max(1, Math.round(4 * open) - (i > 5 ? 1 : 0)), flash > 0.5 || lunge > 0.5 ? GLINT : HOT);
      }
      rect(ctx, x + side * 6 - 0, y - 1, 1, 2, ARCADE_BG);
    }
    rect(ctx, x + side * 3 - 1, y + 6, 2, 2, ARCADE_BG);
  }
  rect(ctx, x - 2, y + 3, 5, 3, edge);
  // The roar.
  const gape = Math.round(3 + lunge * 5 + (lunge > 0.9 ? cycle(t, 150) : 0));
  rect(ctx, x - 12, y + 9, 25, gape, ARCADE_BG);
  rect(ctx, x - 12, y + 8, 25, 1, edge);
  rect(ctx, x - 11, y + 9 + gape, 23, 1, edge);
  for (let i = -10; i <= 10; i += 4) {
    rect(ctx, x + i, y + 9, 2, 1, MID);
    rect(ctx, x + i + 2, y + 8 + gape, 1, 1, MID);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      rect(ctx, x + side * 9 - (i < 2 ? 1 : 0), y + 8 + gape - i, i < 2 ? 3 : 1, 1, HOT);
      rect(ctx, x + side * 6, y + 9 + i * 0.6, 1, 1, HOT);
    }
  }
  // A clawed hand comes over the mountains.
  if (lunge > 0) {
    const hx = x - 34 + Math.round(lunge * 5);
    const hy = Math.round(lerp(52, 23, lunge));
    ellipse(ctx, hx, hy, 8, 6, body);
    for (let f = 0; f < 4; f++) {
      drawArcadeLine(ctx, hx - 6 + f * 4, hy - 4, hx - 9 + f * 5, hy - 11, edge);
      drawArcadeLine(ctx, hx - 5 + f * 4, hy - 4, hx - 8 + f * 5, hy - 11, edge);
      dot(ctx, hx - 9 + f * 5, hy - 12, HOT);
    }
  }
}

function drawNightSky(ctx, t, withOni) {
  const flash = lightningAt(t);
  rect(ctx, -2, -2, W + 4, 52, flash > 0.5 ? SHADE : ARCADE_BG);
  for (const s of STARS) if (cycle(t, 8 + (s.k % 5), noise(s.k, 9)) > 0.2) dot(ctx, s.x, s.y, s.k % 4 ? SHADE : LOW);
  // A thin moon, smothered and uncovered by the weather.
  ellipse(ctx, 30, 11, 7, 7, MID);
  ellipse(ctx, 29, 10, 5, 5, HOT);
  ellipse(ctx, 34, 8, 6, 6, flash > 0.5 ? SHADE : ARCADE_BG);
  for (let a = 0; a < TAU; a += 0.3) dot(ctx, 30 + Math.cos(a) * 11, 11 + Math.sin(a) * 11, DEEP);
  cloudBank(ctx, t, 3, DEEP, 1, 31, 12);
  cloudBank(ctx, t, 14, flash > 0 ? LOW : DEEP, 2, 47, 9);
  if (withOni) drawOni(ctx, t);
  // Forked lightning.
  if (flash > 0.5) {
    const bolt = t < 7500 ? [[136, 0], [130, 9], [138, 13], [128, 25], [133, 29], [126, 40]]
      : t < 9000 ? [[58, 0], [64, 8], [55, 14], [62, 22], [56, 33], [61, 41]]
        : [[146, 0], [139, 11], [149, 18], [140, 31], [144, 42]];
    for (let i = 1; i < bolt.length; i++) {
      drawArcadeLine(ctx, ...bolt[i - 1], ...bolt[i], GLINT);
      drawArcadeLine(ctx, bolt[i - 1][0] + 1, bolt[i - 1][1], bolt[i][0] + 1, bolt[i][1], MID);
    }
  }
}

const sunAt = (t) => ({ x: 56, y: Math.round(lerp(42, 20, ease(t, 19600, 25800))) });

function drawDawnSky(ctx, t) {
  const bands = [[0, SHADE], [8, '#094a1c'], [17, LOW], [25, SOFT], [34, '#00a326']];
  bands.forEach(([y, ink], i) => {
    const next = bands[i + 1]?.[0] ?? 50;
    rect(ctx, -2, y - (i ? 0 : 2), W + 4, next - y + (i ? 0 : 2), ink);
    if (i) for (let x = (i % 2); x < W; x += 3) { dot(ctx, x, y - 1, ink); }
  });
  const sun = sunAt(t);
  // Slow turning rays.
  for (let k = 0; k < 14; k++) {
    const a = k * TAU / 14 + (t / D) * TAU * 1.5;
    for (let r = 16; r < 70; r += 2) {
      const y = sun.y + Math.sin(a) * r * 0.75;
      if (y >= 0 && y < 46) dot(ctx, sun.x + Math.cos(a) * r, y, r < 32 ? HOT : MID);
    }
  }
  ellipse(ctx, sun.x, sun.y, 14, 14, SOFT);
  ellipse(ctx, sun.x, sun.y, 12, 12, MID);
  ellipse(ctx, sun.x, sun.y, 10, 10, HOT);
  ellipse(ctx, sun.x - 2, sun.y - 2, 6, 6, GLINT);
  // Long thin morning clouds.
  for (let i = 0; i < 5; i++) {
    const x = ((noise(i, 61) * 200 + (t / D) * 200) % 200) - 20;
    const y = 8 + i * 6;
    rect(ctx, x, y, 16 + noise(i, 62) * 18, 1, i < 2 ? SOFT : HOT);
    rect(ctx, x + 5, y + 1, 12, 1, i < 2 ? LOW : SOFT);
  }
  // Three cranes cross the sunrise.
  const flight = span(t, 21800, 27400);
  if (flight > 0 && flight < 1) {
    for (const [dx, dy, k] of [[0, 0, 0], [-11, 5, 1], [-20, -2, 2]]) {
      const x = -8 + flight * 200 + dx;
      const y = 15 + dy - flight * 8;
      const flap = Math.round(Math.sin(t / 130 + k * 1.7) * 3);
      haloed(ctx, (g) => {
        rect(g, x - 2, y, 6, 1, GLINT);
        dot(g, x + 4, y - 1, GLINT);
        drawArcadeLine(g, x, y, x - 4, y - flap, GLINT);
        drawArcadeLine(g, x + 1, y, x + 5, y - flap, HOT);
      }, DEEP);
    }
  }
}

// ---- the cut -----------------------------------------------------------

export const cutLineY = (x) => 43 - x * 0.24;

// Splits the night along the cut and slides the halves apart, losing pixels as
// they go.
function drawSplitSky(ctx, t) {
  const p = span(t, SAMURAI_BEATS.split, SAMURAI_BEATS.dawn);
  const gap = 1 - Math.pow(1 - p, 1.7);
  const decay = span(t, 19900, SAMURAI_BEATS.dawn);
  const shiftUp = [Math.round(-gap * 22), Math.round(-gap * 27)];
  const shiftDown = [Math.round(gap * 22), Math.round(gap * 27)];
  const put = (x, y, w, h) => {
    for (let cx = Math.max(-2, x); cx < Math.min(W + 2, x + w); cx++) {
      const line = Math.round(cutLineY(cx));
      for (const [from, to, [dx, dy]] of [[y, Math.min(y + h, line), shiftUp], [Math.max(y, line), y + h, shiftDown]]) {
        if (to <= from) continue;
        // Whole 2x2 flakes break away.
        if (decay > 0) {
          for (let cy = from; cy < to; cy++) if (noise((cx >> 1) * 53 + (cy >> 1), 7) > decay) ctx.fillRect(cx + dx, cy + dy, 1, 1);
        } else ctx.fillRect(cx + dx, from + dy, 1, to - from);
      }
    }
  };
  // Light pours through the widening wound before the morning resolves.
  if (p < 0.62) {
    for (let x = -1; x <= W; x++) {
      const top = Math.round(cutLineY(x - shiftUp[0]) + shiftUp[1]);
      const bottom = Math.round(cutLineY(x - shiftDown[0]) + shiftDown[1]);
      const mid = (top + bottom) / 2;
      const half = (bottom - top) / 2;
      rect(ctx, x, top, 1, bottom - top, p < 0.4 ? MID : SOFT);
      rect(ctx, x, mid - half * 0.55, 1, half * 1.1, p < 0.4 ? HOT : MID);
      if (p < 0.3) rect(ctx, x, mid - half * (0.18 - p * 0.5), 1, half * (0.36 - p), GLINT);
    }
  }
  drawNightSky(through(ctx, put), SAMURAI_BEATS.split - 1, true);
  // The raw edges blaze.
  for (let x = 0; x < W; x += 1) {
    if (noise(x, 13) < decay) continue;
    const line = cutLineY(x);
    const thick = p < 0.35 ? 2 : 1;
    rect(ctx, x + shiftUp[0], line + shiftUp[1] - 1, 1, thick, GLINT);
    rect(ctx, x + shiftDown[0], line + shiftDown[1], 1, thick, GLINT);
  }
}

// Nightfall returns as a ragged cloud front sweeping in from the right.
function drawSkies(ctx, t) {
  if (t < SAMURAI_BEATS.split) { drawNightSky(ctx, t, true); return; }
  if (t < SAMURAI_BEATS.dawn) { drawDawnSky(ctx, t); drawSplitSky(ctx, t); return; }
  if (t < SAMURAI_BEATS.nightfall) { drawDawnSky(ctx, t); return; }
  const p = ease(t, SAMURAI_BEATS.nightfall, 29300);
  if (p >= 1) { drawNightSky(ctx, t, false); return; }
  drawDawnSky(ctx, t);
  const edge = (y) => Math.round(W + 16 - p * (W + 34) + Math.sin(y / 4 + t / 260) * 5 + Math.sin(y / 1.9) * 2);
  drawNightSky(through(ctx, (x, y, w, h) => {
    for (let cy = y; cy < y + h; cy++) {
      const left = Math.max(x, edge(cy));
      if (x + w > left) ctx.fillRect(left, cy, x + w - left, 1);
    }
  }), t, false);
  for (let y = 0; y < 48; y++) rect(ctx, edge(y) - 2, y, 2, 1, y % 3 ? LOW : SOFT);
}

// ---- land --------------------------------------------------------------

const farRidge = (x) => Math.round(36 - 9 * Math.exp(-Math.pow((x - 126) / 22, 2)) - 4 * Math.exp(-Math.pow((x - 78) / 15, 2)) + Math.sin(x / 5.3) + Math.sin(x / 2.1) * 0.6);
const nearRidge = (x) => Math.round(42 - 7 * Math.exp(-Math.pow((x - 22) / 18, 2)) - 3 * Math.exp(-Math.pow((x - 150) / 20, 2)) + Math.sin(x / 3.7) * 0.8);

function drawMountains(ctx, t) {
  const lit = lightningAt(t) > 0.5;
  const day = dawnAt(t);
  for (let x = -1; x <= W; x++) {
    const a = farRidge(x);
    rect(ctx, x, a, 1, 50 - a, day > 0.5 ? '#094a1c' : DEEP);
    dot(ctx, x, a, lit || day > 0.5 ? MID : SHADE);
    // Morning haze lifts the distant slopes away from whatever stands before them.
    if (x > 113 && x < 139 && a < 31 && (x + a) % 3) dot(ctx, x, a + 1, day > 0.5 ? SOFT : SHADE);
  }
  // Mist lying in the valley.
  for (let i = 0; i < 9; i++) {
    const x = ((noise(i, 21) * 190 + (t / D) * 190) % 190) - 20;
    rect(ctx, x, 37 + (i % 4), 14 + noise(i, 22) * 16, 1, day > 0.5 ? SOFT : SHADE);
  }
  for (let x = -1; x <= W; x++) {
    const b = nearRidge(x);
    rect(ctx, x, b, 1, 52 - b, day > 0.5 ? SHADE : ARCADE_BG);
    dot(ctx, x, b, lit ? SOFT : day > 0.5 ? LOW : SHADE);
    // Pines along the crest.
    if (x % 5 === 2) { rect(ctx, x, b - 2, 1, 2, SHADE); rect(ctx, x - 1, b - 1, 3, 1, SHADE); }
  }
  // A pagoda on the shoulder of the hill.
  const px = 24;
  const base = nearRidge(px);
  for (let tier = 0; tier < 3; tier++) {
    const y = base - 3 - tier * 5;
    const half = 7 - tier * 2;
    rect(ctx, px - half + 2, y, half * 2 - 3, 4, ARCADE_BG);
    rect(ctx, px - half, y - 1, half * 2 + 1, 1, day > 0.5 ? MID : LOW);
    dot(ctx, px - half - 1, y - 2, LOW);
    dot(ctx, px + half + 1, y - 2, LOW);
    if (tier < 2) dot(ctx, px, y + 1, cycle(t, 37, tier * 0.4) > -0.6 ? HOT : SOFT);
  }
  rect(ctx, px, base - 19, 1, 5, LOW);
}

function drawStream(ctx, t) {
  const day = dawnAt(t);
  rect(ctx, -2, 50, W + 4, 16, ARCADE_BG);
  for (let row = 0; row < 7; row++) {
    const y = 50 + row * 2;
    for (let i = 0; i < 12; i++) {
      const x = ((noise(i, row + 3) * 176 + (t / D) * 176 * (1 + (row % 3))) % 176) - 8;
      rect(ctx, x, y, 2 + noise(i, row + 9) * 5, 1, day > 0.5 ? (row < 3 ? LOW : SHADE) : DEEP);
    }
  }
  // Reflections: moon by night, a road of sun by morning.
  for (let y = 51; y < H; y += 2) {
    const k = (y - 49) / 2;
    const x = (day > 0.35 ? 56 : 30) + cycle(t, 17, noise(y, 4)) * k;
    rect(ctx, x - k / 2, y, 2 + k, 1, day > 0.35 ? (y < 57 ? HOT : MID) : SHADE);
  }
}

export const deckY = (x) => 55 - Math.round(2.6 * Math.sin(Math.PI * arcadeClamp01(x / W)));

function drawBridge(ctx, t) {
  const day = dawnAt(t);
  // Railing behind the walker.
  for (let x = -1; x <= W; x++) {
    dot(ctx, x, deckY(x) - 7, day > 0.5 ? MID : LOW);
    dot(ctx, x, deckY(x) - 4, SHADE);
  }
  for (let x = 6; x < W; x += 25) {
    const y = deckY(x);
    rect(ctx, x, y - 9, 2, 9, LOW);
    rect(ctx, x - 1, y - 10, 4, 1, MID);
    rect(ctx, x, y - 12, 2, 2, SOFT);
    dot(ctx, x, y - 13, MID);
  }
}

function drawDeck(ctx, t) {
  for (let x = -1; x <= W; x++) {
    const y = deckY(x);
    rect(ctx, x, y + 1, 1, 1, dawnAt(t) > 0.5 ? MID : SOFT);
    rect(ctx, x, y + 2, 1, 2, x % 9 === 0 ? ARCADE_BG : SHADE);
    dot(ctx, x, y + 4, LOW);
  }
  for (let x = 18; x < W; x += 41) {
    rect(ctx, x, deckY(x) + 5, 4, H - deckY(x) - 5, SHADE);
    rect(ctx, x, deckY(x) + 5, 1, H, LOW);
    rect(ctx, x - 2 + Math.round(cycle(t, 31, x * 0.01)), 63, 9, 1, LOW);
  }
}

export const lanternLit = (t) => t < 6500 || t >= 29000 || (t >= 21600 && t < 27600 ? false : t < 6900 && Math.floor(t / 70) % 2 === 0);

function drawLantern(ctx, t) {
  const x = 148;
  haloed(ctx, (g) => {
    rect(g, x - 2, 49, 7, 2, LOW);
    rect(g, x, 43, 3, 6, LOW);
    rect(g, x - 3, 41, 9, 2, SOFT);
    rect(g, x - 2, 35, 7, 6, LOW);
    rect(g, x - 5, 33, 13, 2, SOFT);
    rect(g, x - 3, 31, 9, 2, LOW);
    rect(g, x, 29, 3, 2, SOFT);
  });
  if (lanternLit(t)) {
    const f = cycle(t, 97) + cycle(t, 61);
    rect(ctx, x - 1, 36, 5, 4, HOT);
    rect(ctx, x, 37, 3, 2, f > 0 ? GLINT : HOT);
    for (let a = 0; a < TAU; a += TAU / 20) dot(ctx, x + 1.5 + Math.cos(a) * (9 + (f > 0.8 ? 1 : 0)), 37.5 + Math.sin(a) * 7, SHADE);
  } else {
    rect(ctx, x - 1, 36, 5, 4, ARCADE_BG);
    // A last thread of smoke.
    const s = span(t, 6900, 8600);
    if (s > 0 && s < 1) for (let i = 0; i < 6; i++) dot(ctx, x + 1 - i * 2 - s * 8, 30 - i - s * 4 + Math.sin(i + t / 90), LOW);
  }
}

function drawBamboo(ctx, t) {
  const wind = windAt(t);
  [[3, 0.0, 2], [11, 0.37, 1], [-1, 0.71, 1]].forEach(([base, ph, width], k) => {
    const bend = (y) => Math.round(Math.pow((H - y) / H, 2) * (wind * 5 + cycle(t, 14 + k * 3, ph) * 2));
    for (let y = k === 1 ? 14 : 0; y < H; y++) {
      const x = base + bend(y);
      rect(ctx, x, y, width + 1, 1, (y + k * 5) % 11 === 0 ? MID : (y + k * 5) % 11 === 1 ? ARCADE_BG : k === 1 ? SHADE : LOW);
    }
    for (let j = 0; j < 4; j++) {
      const y = 6 + j * 11 + k * 4;
      const x = base + bend(y) + width;
      const flutter = Math.round(cycle(t, 60 + j * 7, ph + j * 0.2) * (0.5 + wind));
      for (const [len, drop] of [[8, 3], [6, -2]]) {
        drawArcadeLine(ctx, x, y, x + len, y + drop + flutter, k === 1 ? LOW : SOFT);
        drawArcadeLine(ctx, x + 2, y + 1, x + len - 2, y + drop + flutter + 1, SHADE);
      }
    }
  });
}

// A bare cherry bough that flowers when the morning comes.
const BLOOMS = Array.from({ length: 46 }, (_, i) => {
  const p = noise(i, 201);
  return { x: Math.round(162 - p * 44 + (noise(i, 202) - 0.5) * 9), y: Math.round(2 + p * 8 + (noise(i, 203) - 0.4) * 10), at: 20600 + noise(i, 204) * 2800 };
});

function drawBough(ctx, t) {
  const sway = Math.round(cycle(t, 11) * windAt(t));
  const limbs = [[161, 0, 146, 6], [146, 6, 132, 7], [132, 7, 119, 12], [146, 6, 140, 15], [132, 7, 127, 2], [161, 8, 150, 16], [140, 15, 133, 17]];
  haloed(ctx, (g) => {
    for (const [a, b, c, d] of limbs) {
      drawArcadeLine(g, a, b, c, d + sway, LOW);
      if (a > 140) drawArcadeLine(g, a, b + 1, c, d + 1 + sway, SOFT);
    }
  });
  for (const f of BLOOMS) {
    const open = span(t, f.at, f.at + 500) * (1 - span(t, 27200 + (f.at % 900), 28200 + (f.at % 900)));
    if (open <= 0) continue;
    const y = f.y + sway;
    if (open < 0.5) dot(ctx, f.x, y, MID);
    else {
      haloed(ctx, (g) => { rect(g, f.x - 1, y, 3, 1, HOT); rect(g, f.x, y - 1, 1, 3, HOT); }, DEEP);
      dot(ctx, f.x, y, GLINT);
    }
  }
}

// ---- weather and petals ------------------------------------------------

function drawRain(ctx, t, count, seed, speed, len, ink) {
  const amount = rainAmount(t);
  if (amount <= 0) return;
  const clock = rainClock(t);
  const frozen = frozenAt(t) && t >= 10100;
  const slant = 0.35 + windAt(Math.min(t, 9000)) * 0.15;
  for (let i = 0; i < count; i++) {
    if (noise(i, seed + 4) > amount) continue;
    const fall = frac(noise(i, seed) + clock / D * speed);
    const y = fall * 76 - 8;
    const x = ((noise(i, seed + 1) * 200 - y * slant) % 200 + 200) % 200 - 16;
    if (frozen) {
      // Held in the air, each drop a bead of light.
      dot(ctx, x, y, noise(i, seed + 2) > 0.5 ? MID : SOFT);
      if (cycle(t, 23 + (i % 9), noise(i, seed + 3)) > 0.93) { dot(ctx, x, y, GLINT); dot(ctx, x, y - 1, SOFT); dot(ctx, x - 1, y, SOFT); dot(ctx, x + 1, y, SOFT); dot(ctx, x, y + 1, SOFT); }
    } else {
      for (let k = 0; k < len; k++) dot(ctx, x - k * slant, y + k, k < 2 ? ink : DEEP);
    }
  }
}

function drawSplashes(ctx, t) {
  if (frozenAt(t) || rainAmount(t) < 0.4) return;
  for (let i = 0; i < 14; i++) {
    const beat = t / 300 + noise(i, 88);
    const p = frac(beat);
    if (p > 0.5) continue;
    const x = noise(i + Math.floor(beat) * 17, 89) * W;
    const y = deckY(x);
    dot(ctx, x - p * 4, y - p * 3, MID);
    dot(ctx, x + p * 4, y - p * 3, MID);
  }
}

// The giant comes apart into blossom, and the blossom rides the morning wind.
function drawPetals(ctx, t) {
  if (t < 19500 || t >= 28600) return;
  for (let i = 0; i < 96; i++) {
    const born = 19500 + noise(i, 301) * 1900;
    const age = (t - born) / 1000;
    if (age < 0) continue;
    const sx = 100 + (noise(i, 302) - 0.5) * 52;
    const sy = 20 + (noise(i, 303) - 0.5) * 30;
    const swirl = age * (2 + noise(i, 304) * 2) + i;
    const burst = 1 - Math.exp(-age * 1.6);
    let x = sx + (sx - 100) * burst * 0.9 - age * (4 + noise(i, 305) * 9) + Math.sin(swirl) * 6 * burst;
    const y = sy + (sy - 20) * burst * 0.5 + age * (1 + noise(i, 306) * 4) + Math.cos(swirl * 0.8) * 4 * burst;
    x = ((x % 176) + 176) % 176 - 8;
    if (y > 63 || noise(i, 307) < Math.max(0.82 * span(t, 22600, 24600), span(t, 26800, 28500))) continue;
    const flat = Math.floor(swirl * 2) % 2;
    haloed(ctx, (g) => rect(g, x, y, flat ? 2 : 1, flat ? 1 : 2, i % 4 === 0 ? GLINT : HOT), DEEP);
  }
}

// ---- the swordsman -----------------------------------------------------

const INKS = { 1: LOW, 2: MID, 3: HOT, d: SOFT, s: SHADE, g: GLINT, k: ARCADE_BG };
// Anchored at column 9 of the bottom (obi) row, facing right.
const HEAD_HAT = [
  '.........3.........',
  '.......33233.......',
  '.....332222233.....',
  '...3322d222d2233...',
  '.33dd2222d2222dd33.',
  '3333333333333333333',
  '.....sssssssss.....',
  '......ssss3sg3.....',
  '......sss333333....',
  '.......s23333......',
];
const HEAD_BARE = [
  '...................',
  '...................',
  '........222........',
  '.........22........',
  '.......22222.......',
  '......22222222.....',
  '.....22223333333...',
  '.....22233333k33...',
  '......22333333333..',
  '.......233333gg....',
];
const TORSO = [
  '.....22222g3g2.....',
  '...22222222gg2222..',
  '..222d222222d22222.',
  '..22.d22222d222.22.',
  '.....d2222d2222....',
  '......ddd33ddd.....',
  '......sss33sss.....',
];

function paintGrid(ctx, grid, ax, ay, f) {
  grid.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== '.') dot(ctx, ax + f * (c - 9), ay - (grid.length - 1 - r), INKS[row[c]]);
    }
  });
}

// Where the swordsman is and how they are standing. Offsets are relative to
// the hips and mirrored by the facing `f`.
export function samuraiPose(t) {
  const base = { f: 1, drop: 0, lean: 0, feet: [-5, 5], hat: true, hand: [8, 2], off: [-7, 2], blade: null, hilt: true };
  const B = SAMURAI_BEATS;
  const at = (x, extra) => ({ ...base, x, ...extra });
  if (t < 300 || t >= 29700) return null;
  if (t < B.halt) {
    const x = lerp(-16, 44, span(t, 300, B.halt));
    const s = Math.sin((t - 300) / 190);
    return at(x, { drop: Math.abs(s) > 0.8 ? 0 : 1, feet: [Math.round(-1 - s * 6), Math.round(1 + s * 6)], hand: [7 - Math.round(s * 2), 2], off: [-6 + Math.round(s * 3), 2] });
  }
  if (t < 8900) return at(44, { hand: t > 7500 ? [6, -2] : [8, 2] });
  if (t < B.closeUp) {
    const p = ease(t, 8900, 9900);
    return at(44, { drop: Math.round(p * 5), lean: Math.round(p * 3), feet: [Math.round(lerp(-5, -12, p)), Math.round(lerp(5, 10, p))], hand: [Math.round(lerp(6, 5, p)), 0], off: [-2, 0] });
  }
  if (t < B.draw) return at(44, { drop: 5, lean: 3, feet: [-12, 10], hand: [5, 0], off: [-2, 0] });
  if (t < B.hold) {
    const p = span(t, B.draw, B.hold);
    return at(lerp(44, 122, 1 - Math.pow(1 - p, 3)), { drop: 6, lean: 6, feet: [-14, 10], hand: [15, -6], off: [-9, 1], blade: [-0.32, 22] });
  }
  if (t < B.sheathe) {
    const settle = Math.round(Math.sin(span(t, B.hold, B.hold + 300) * Math.PI) * 3);
    return at(122 + settle, { drop: 6, lean: 5, feet: [-13, 10], hand: [14, -4], off: [-9, 1], blade: [-0.2, 22] });
  }
  if (t < B.click) {
    // The blade swings round and slides home, a little at a time.
    const turn = ease(t, B.sheathe, 17100);
    const slide = ease(t, 17250, B.click);
    return at(122, {
      drop: Math.round(lerp(6, 3, turn)), lean: Math.round(lerp(5, 1, turn)), feet: [-10, 8],
      hand: [Math.round(lerp(14, lerp(-1, 5, slide), turn)), Math.round(lerp(-4, lerp(2, 0, slide), turn))], off: [-8, 2],
      blade: [lerp(-0.2, 2.82, turn), lerp(22, 17, turn) * (1 - slide) + 1], hilt: false,
    });
  }
  if (t < 22600) {
    const p = ease(t, 19600, 21000);
    return at(122, { drop: Math.round(lerp(3, 0, p)), lean: Math.round(lerp(1, 0, p)), feet: [Math.round(lerp(-10, -5, p)), Math.round(lerp(8, 5, p))], hand: [5, 0], off: [-7, 2] });
  }
  if (t < 23500) {
    // Turns to meet the sun and reaches for the brim.
    const p = ease(t, 22750, 23500);
    return at(122, { f: -1, hand: [Math.round(lerp(7, 7, p)), Math.round(lerp(2, -13, p))], off: [-7, 2] });
  }
  if (t < 25800) {
    const p = ease(t, 23500, 24100);
    return at(122, { f: -1, hat: false, hand: [Math.round(lerp(7, 16, p)), Math.round(lerp(-13, -8, p))], off: [Math.round(lerp(6, -6, p)), Math.round(lerp(-12, 3, p))], heldHat: true });
  }
  if (t < 26700) {
    const bow = Math.sin(span(t, 25800, 26700) * Math.PI);
    return at(122, { f: -1, hat: false, lean: Math.round(bow * 5), drop: Math.round(bow * 2), hand: [Math.round(lerp(16, 9, bow)), Math.round(lerp(-8, 0, bow))], off: [-6, 3], heldHat: true, bow });
  }
  if (t < 27300) return at(122, { f: -1, hand: [7, t < 27000 ? -13 : 2], off: [-7, 2] });
  const s = Math.sin((t - 27300) / 175);
  return at(lerp(122, 182, span(t, 27300, 29600)), { drop: Math.abs(s) > 0.8 ? 0 : 1, feet: [Math.round(-1 - s * 6), Math.round(1 + s * 6)], hand: [7 - Math.round(s * 2), 2], off: [-6 + Math.round(s * 3), 2] });
}

function ribbon(ctx, x, y, dir, len, t, wind, phase) {
  for (let i = 0; i < len; i++) {
    const p = i / len;
    const wave = Math.sin(i * 0.65 - t / 95 + phase) * p * 2.6;
    const droop = p * p * (1 - Math.min(1, wind)) * 9;
    rect(ctx, x + dir * i, y + wave + droop, 1, p < 0.6 ? 2 : 1, p < 0.5 ? HOT : MID);
  }
}

function drawSamurai(ctx, t) {
  const pose = samuraiPose(t);
  if (!pose) return;
  const { f, drop, lean, feet, hand, off } = pose;
  const x = Math.round(pose.x);
  const floor = deckY(x);
  const hipY = floor - 11 + drop;
  const sx = x + f * lean;
  const wind = frozenAt(t) && t < SAMURAI_BEATS.draw ? 0.9 : windAt(t);
  const clock = frozenAt(t) ? rainClock(t) : t;
  haloed(ctx, (g) => {
    // Headband tails and sash stream behind.
    ribbon(g, sx - f * (pose.hat ? 5 : 2), hipY - 10, -f, pose.hat ? 13 : 8, clock, pose.hat ? wind : wind * 0.4, 0);
    ribbon(g, sx - f * 5, hipY - 8, -f, 9, clock, wind, 2.2);
    // Scabbard, angled low behind the hip.
    drawArcadeLine(g, x - f * 3, hipY - 1, x - f * 17, hipY + 4, SOFT);
    drawArcadeLine(g, x - f * 3, hipY, x - f * 17, hipY + 5, LOW);
    dot(g, x - f * 17, hipY + 4, HOT);
    // Wide pleated hakama from hips to feet.
    const rows = floor - hipY;
    for (let r = 1; r <= rows; r++) {
      const p = r / Math.max(1, rows);
      const a = x + f * lerp(-4, feet[0] - 2, p);
      const b = x + f * lerp(4, feet[1] + 2, p);
      const left = Math.min(a, b);
      const right = Math.max(a, b);
      rect(g, left, hipY + r, right - left + 1, 1, SOFT);
      // The parting between the legs.
      const spread = Math.abs(feet[1] - feet[0]);
      const open = Math.max(0, p - 0.3) * Math.max(0, spread - 4);
      const mid = x + f * lerp(0, (feet[0] + feet[1]) / 2, p);
      if (open >= 1) rect(g, mid - open / 2, hipY + r, open, 1, ARCADE_BG);
      dot(g, left, hipY + r, MID);
      dot(g, right, hipY + r, MID);
      if (p > 0.2) { dot(g, x + f * lerp(-1, feet[0] + 1, p), hipY + r, LOW); dot(g, x + f * lerp(2, feet[1] - 1, p), hipY + r, LOW); }
    }
    for (const foot of feet) rect(g, x + f * foot - 2, floor, 5, 1, HOT);
    paintGrid(g, TORSO, sx, hipY, f);
    paintGrid(g, pose.hat ? HEAD_HAT : HEAD_BARE, sx, hipY - TORSO.length, f);
  });
  // Hilt resting at the belt.
  if (pose.hilt && !pose.blade && !pose.heldHat) {
    haloed(ctx, (g) => {
      drawArcadeLine(g, x + f * 2, hipY - 1, x + f * 9, hipY - 4, MID);
      for (const i of [4, 6, 8]) dot(g, x + f * i, hipY - 1 - Math.round((i - 2) * 0.43), GLINT);
      rect(g, x + f * 3, hipY - 3, 1, 4, HOT);
    });
  }
  const sleeve = (from, to) => {
    const ax = sx + f * from[0];
    const ay = hipY + from[1];
    const bx = sx + f * to[0];
    const by = hipY + to[1];
    haloed(ctx, (g) => {
      drawArcadeLine(g, ax, ay, bx, by, MID);
      drawArcadeLine(g, ax, ay + 1, bx, by + 1, SOFT);
      drawArcadeLine(g, ax, ay + 2, Math.round((ax + bx) / 2), Math.round((ay + by) / 2) + 2, SOFT);
      rect(g, bx - 1, by - 1, 3, 3, HOT);
    });
  };
  sleeve([-4, -5], off);
  sleeve([4, -5], hand);
  if (pose.blade) {
    const [angle, len] = pose.blade;
    const hx = sx + f * hand[0];
    const hy = hipY + hand[1];
    const dx = f * Math.cos(angle);
    const dy = Math.sin(angle);
    haloed(ctx, (g) => {
      drawArcadeLine(g, hx + dx * 2, hy + dy * 2, hx + dx * len, hy + dy * len, GLINT);
      drawArcadeLine(g, hx - dx * 4, hy - dy * 4, hx, hy, SOFT);
    });
    rect(ctx, hx + dx * 2 - 1, hy + dy * 2 - 1, 2, 3, HOT);
    // A bead of light runs down the steel.
    if (t >= SAMURAI_BEATS.hold && t < SAMURAI_BEATS.sheathe) {
      const p = span(t, 15200, 15900);
      if (p > 0 && p < 1) {
        const gx = hx + dx * len * p;
        const gy = hy + dy * len * p;
        for (const [ox, oy] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [0, 1], [0, -2], [0, 2]]) dot(ctx, gx + ox, gy + oy, GLINT);
      }
    }
  }
  if (pose.heldHat) {
    const hx = sx + f * off[0];
    const hy = hipY + off[1];
    haloed(ctx, (g) => {
      rect(g, hx - 8, hy + 2, 17, 1, HOT);
      rect(g, hx - 6, hy + 1, 13, 1, MID);
      rect(g, hx - 4, hy, 9, 1, SOFT);
      rect(g, hx - 2, hy - 1, 5, 1, MID);
      rect(g, hx, hy - 2, 1, 1, HOT);
    });
  }
  // The guard meets the mouth of the scabbard.
  const click = span(t, SAMURAI_BEATS.click, SAMURAI_BEATS.click + 380);
  if (click > 0 && click < 1) {
    const cx = x + f * 4;
    const cy = hipY - 2;
    drawArcadeCircle(ctx, cx, cy, Math.round(2 + click * 9), click < 0.5 ? GLINT : MID);
    for (let i = -6; i <= 6; i++) { dot(ctx, cx + i, cy, GLINT); if (Math.abs(i) < 5) dot(ctx, cx, cy + i, GLINT); }
  }
}

// Against the sunrise the figure turns to silhouette, edged with light.
const BACKLIT = { [SOFT]: DEEP, [MID]: SHADE, [LOW]: ARCADE_BG, [SHADE]: ARCADE_BG, [DEEP]: ARCADE_BG };

function drawBacklitSamurai(ctx, t) {
  const parts = [];
  let ink = ARCADE_BG;
  drawSamurai({
    set fillStyle(v) { ink = v; },
    get fillStyle() { return ink; },
    fillRect(x, y, w, h) { if (ink !== ARCADE_BG) parts.push([ink, x, y, w, h]); },
  }, t);
  ctx.fillStyle = ARCADE_BG;
  for (const [, x, y, w, h] of parts) ctx.fillRect(x - 2, y - 1, w + 4, h + 2);
  ctx.fillStyle = MID;
  for (const [, x, y, w, h] of parts) {
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
  }
  for (const [colour, x, y, w, h] of parts) {
    ctx.fillStyle = BACKLIT[colour] ?? colour;
    ctx.fillRect(x, y, w, h);
  }
}

// One petal chooses the open hand.
export function chosenPetal(t) {
  if (t < 22800 || t >= 27300) return null;
  const hand = { x: 122 - 16, y: deckY(122) - 11 - 8 - 3 };
  if (t < 24900) {
    const p = easeInOutCubic(span(t, 22800, 24900));
    return { x: lerp(66, hand.x, p) + Math.sin(p * 11) * 9 * (1 - p), y: lerp(-3, hand.y, p) + Math.sin(p * 17) * 3 * (1 - p), landed: false };
  }
  if (t < 26000) return { ...hand, landed: true };
  const p = easeInOutCubic(span(t, 26000, 27300));
  return { x: hand.x - p * 56 + Math.sin(p * 6) * 3, y: hand.y - p * 26, landed: false };
}

function drawChosenPetal(ctx, t) {
  const petal = chosenPetal(t);
  if (!petal) return;
  const { x, y, landed } = petal;
  haloed(ctx, (g) => {
    rect(g, x - 1, y, 3, 2, GLINT);
    dot(g, x + (Math.floor(t / 200) % 2 && !landed ? 2 : -2), y - 1, GLINT);
  });
  const glow = landed ? Math.sin(span(t, 24900, 26000) * Math.PI) : 0;
  if (glow > 0.15) {
    for (let a = 0; a < TAU; a += TAU / 10) {
      const r = 3 + glow * 4;
      dot(ctx, x + Math.cos(a + t / 400) * r, y + Math.sin(a + t / 400) * r, GLINT);
    }
  }
}

// ---- the dash and the cut ----------------------------------------------

function drawDash(ctx, t) {
  if (t >= SAMURAI_BEATS.draw && t < 15150) {
    const p = span(t, SAMURAI_BEATS.draw, SAMURAI_BEATS.hold);
    const fade = span(t, SAMURAI_BEATS.hold, 15150);
    // Speed lines and fading after-images across the bridge.
    for (let i = 0; i < 16; i++) {
      const y = 28 + noise(i, 401) * 26;
      const x = 38 + noise(i, 402) * 50 + fade * 30;
      rect(ctx, x, y, (14 + noise(i, 403) * 30) * p * (1 - fade), 1, i % 3 ? LOW : MID);
    }
    for (const [gx, ink] of [[58, LOW], [80, LOW], [101, SOFT]]) {
      if (fade > (gx - 40) / 90) continue;
      const ghost = through(ctx, (x, y, w, h) => { if (y % 2 === 0) { ctx.fillStyle = ink; ctx.fillRect(x, y, w, h); } });
      const hipY = deckY(gx) - 5;
      paintGrid(ghost, TORSO, gx, hipY, 1);
      paintGrid(ghost, HEAD_HAT, gx, hipY - TORSO.length, 1);
      for (let r = 1; r <= 5; r++) rect(ghost, gx - 4 - r * 2, hipY + r, 9 + r * 4, 1, ink);
    }
  }
  // The line of the cut: a flash, a long nothing, then it returns.
  const first = t >= SAMURAI_BEATS.draw + 120 && t < 15300;
  const again = t >= SAMURAI_BEATS.click + 60 && t < SAMURAI_BEATS.split;
  if (!first && !again) return;
  const reach = again ? 1 : span(t, SAMURAI_BEATS.draw + 120, SAMURAI_BEATS.draw + 300);
  const dying = first ? span(t, 14750, 15300) : 0;
  for (let x = 0; x < W * reach; x++) {
    if (noise(x, 411) < dying) continue;
    const y = cutLineY(x);
    dot(ctx, x, y, GLINT);
    if (t < 14750 || again) { dot(ctx, x, y - 1, MID); dot(ctx, x, y + 1, MID); }
  }
}

// ---- the close-up ------------------------------------------------------

function drawCloseUp(ctx, t) {
  const B = SAMURAI_BEATS;
  const p = span(t, B.closeUp, B.draw);
  const push = Math.round(p * 3);
  rect(ctx, 0, 0, W, H, ARCADE_BG);
  // Beads of rain hang around us.
  for (let i = 0; i < 40; i++) {
    const x = noise(i, 501) * W + (noise(i, 503) - 0.5) * p * 8;
    const y = 8 + noise(i, 502) * 48;
    dot(ctx, x, y, i % 3 ? SHADE : SOFT);
    if (i % 7 === 0) { dot(ctx, x, y + 1, LOW); dot(ctx, x + 1, y, LOW); }
  }
  // Face in the shadow of the hat.
  for (let y = 18; y < 52; y++) {
    const half = y < 40 ? 50 : 50 - (y - 40) * 2;
    rect(ctx, 80 - half, y, half * 2, 1, y < 24 ? DEEP : SHADE);
    dot(ctx, 80 - half, y, LOW);
    dot(ctx, 80 + half - 1, y, SOFT);
  }
  const open = ease(t, 12450, 12900);
  const glare = t >= 13750;
  for (const side of [-1, 1]) {
    const ex = 80 + side * 22;
    const ey = 31;
    // Brow driven down toward the nose.
    for (let i = -14; i <= 13; i++) rect(ctx, ex + side * i, ey - 6 + Math.round((i + 14) * -0.2) + 2 - push / 3, 1, 3 - (i > 9 ? 1 : 0), ARCADE_BG);
    for (let i = -13; i <= 12; i++) dot(ctx, ex + side * i, ey - 7 + Math.round((i + 14) * -0.2) + 2 - push / 3, LOW);
    for (let i = -11; i <= 11; i++) {
      const arch = 1 - (i * i) / 130;
      const lidTop = ey - Math.round(arch * 4 * open) - (side * i > 4 ? 1 : 0);
      const lidBottom = ey + Math.round(arch * 2 * open) - (side * i > 5 ? 1 : 0);
      rect(ctx, ex + i, lidTop, 1, lidBottom - lidTop + 1, open > 0.1 ? HOT : MID);
      dot(ctx, ex + i, lidTop - 1, ARCADE_BG);
      dot(ctx, ex + i, lidBottom + 1, LOW);
    }
    if (open > 0.3) {
      const ix = ex - side * 1 + (t >= 13200 ? 1 : 0);
      ellipse(ctx, ix, ey - 1, 3, Math.round(3 * open), ARCADE_BG);
      rect(ctx, ix - 2, ey - 2, 2, 1, GLINT);
      if (glare) { rect(ctx, ix - 8, ey - 2, 16, 1, GLINT); rect(ctx, ix - 2, ey - 6, 1, 9, GLINT); }
    }
  }
  // Nose, and an old scar through one cheek.
  drawArcadeLine(ctx, 81, 31, 78, 41, LOW);
  drawArcadeLine(ctx, 78, 41, 82, 42, LOW);
  drawArcadeLine(ctx, 108, 36, 117, 45, SOFT);
  drawArcadeLine(ctx, 110, 36, 119, 45, LOW);
  // Wet hair across the face, stirring.
  for (const [x0, len, k] of [[39, 24, 0], [44, 17, 1], [122, 22, 2]]) {
    for (let i = 0; i < len; i++) rect(ctx, x0 + Math.sin(i / 6 + t / 420 + k) * 2 * (i / len) + i * (k === 2 ? 0.25 : -0.15), 18 + i, 2, 1, ARCADE_BG);
  }
  // The hat: a broad woven brim across the top of the frame.
  for (let x = 0; x < W; x++) {
    const n = (x - 80) / 80;
    const edge = Math.round(17 + n * n * 8 + push / 2);
    const crown = Math.round(Math.abs(n) * 17 - 5);
    const top = Math.max(0, crown);
    rect(ctx, x, top, 1, edge - top, LOW);
    for (let y = top; y < edge - 2; y++) if ((x + y * 2) % 9 === 0 || (x - y * 2 + 640) % 9 === 0) dot(ctx, x, y, SHADE);
    dot(ctx, x, top, SOFT);
    rect(ctx, x, edge - 2, 1, 2, MID);
    dot(ctx, x, edge, ARCADE_BG);
    if (x % 23 === 11) dot(ctx, x, edge + 1 + Math.round(p * 1.4), GLINT);
  }
  // Below: the sword, and a thumb easing the guard free.
  const thumb = ease(t, 13150, 13600);
  const gx = Math.round(60 + thumb * 8);
  rect(ctx, 0, 52, W, 12, ARCADE_BG);
  rect(ctx, 0, 54, 54, 7, LOW);
  rect(ctx, 0, 54, 54, 1, SOFT);
  rect(ctx, 50, 53, 5, 9, MID);
  if (gx > 61) {
    rect(ctx, 55, 56, gx - 55, 3, GLINT);
    rect(ctx, 55, 59, gx - 55, 1, MID);
  }
  haloed(ctx, (g) => {
    rect(g, gx - 4, 50, 4, 14, HOT);
    rect(g, gx - 3, 51, 1, 12, GLINT);
    rect(g, gx, 54, 62, 7, SOFT);
    for (let x = gx + 3; x < gx + 58; x += 8) {
      drawArcadeLine(g, x, 54, x + 6, 60, HOT);
      drawArcadeLine(g, x + 6, 54, x, 60, MID);
    }
    rect(g, gx + 62, 53, 4, 9, MID);
  });
  haloed(ctx, (g) => {
    rect(g, gx - 10, 46, 8, 4, MID);
    rect(g, gx - 5, 49, 4, 3, HOT);
    rect(g, gx - 22, 47, 13, 5, SOFT);
  });
  const shine = span(t, 13650, 14050);
  if (shine > 0 && shine < 1) {
    const sx = 55 + shine * (gx - 52);
    for (let i = -7; i <= 7; i++) { dot(ctx, sx + i, 57, GLINT); if (Math.abs(i) < 6) dot(ctx, sx, 57 + i, GLINT); }
  }
  // Cinema bars, and a flash into the draw.
  const bar = Math.round(3 * ease(t, B.closeUp, B.closeUp + 250));
  rect(ctx, 0, 0, W, bar, ARCADE_BG);
  rect(ctx, 0, H - bar, W, bar, ARCADE_BG);
  if (t < B.closeUp + 90) for (let y = 0; y < H; y += 2) rect(ctx, 0, y, W, 1, LOW);
}

function drawSamuraiScene(ctx, state, time) {
  const t = time % D;
  if (t >= SAMURAI_BEATS.closeUp && t < SAMURAI_BEATS.draw) { drawCloseUp(ctx, t); return; }
  if (t >= SAMURAI_BEATS.draw && t < SAMURAI_BEATS.draw + 110) {
    // The instant of the draw: white frame, black figure.
    rect(ctx, 0, 0, W, H, MID);
    for (let x = 0; x < W; x++) rect(ctx, x, cutLineY(x) - 1, 1, 3, GLINT);
    drawSamurai(through(ctx, (x, y, w, h) => { ctx.fillStyle = ARCADE_BG; ctx.fillRect(x, y, w, h); }), t);
    return;
  }
  const { ox, oy } = samuraiShake(t);
  const g = ox || oy ? through(ctx, (x, y, w, h) => ctx.fillRect(x + ox, y + oy, w, h)) : ctx;
  drawSkies(g, t);
  drawMountains(g, t);
  drawStream(g, t);
  drawRain(g, t, 55, 600, 22, 4, LOW);
  drawBridge(g, t);
  drawDeck(g, t);
  drawLantern(g, t);
  drawBough(g, t);
  drawPetals(g, t);
  if (dawnAt(t) > 0.6) drawBacklitSamurai(g, t);
  else drawSamurai(g, t);
  drawChosenPetal(g, t);
  drawBamboo(g, t);
  drawRain(g, t, 34, 700, 31, 5, MID);
  drawSplashes(g, t);
  drawDash(g, t);
}

export const SAMURAI_SCENE = {
  name: 'samurai',
  label: 'The Samurai',
  durationMs: SAMURAI_DURATION_MS,
  stillAtMs: 19050,
  fade: 0.95,
  draw: drawSamuraiScene,
};
