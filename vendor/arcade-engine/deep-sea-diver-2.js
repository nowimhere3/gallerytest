// Deep Sea Diver 2: "Lamplight".
//
// The original Deep Sea Diver ends on a monster's eyes. This one is about being
// afraid of the dark and being wrong about it. A diver jumps from a dawn-lit
// ship and sinks past fish and jellyfish until his lamp flickers and dies. In
// the pitch black something far away blinks three times. He blinks back with
// his helmet beacon, and a ripple of light runs across the abyss, revealing a
// cathedral-sized jellyfish that was there all along. A spark relights his
// lamp, the giant carries him up through every zone he passed, and sets him at
// the ladder as the sun comes up. A small light below the waves winks goodbye.
//
// Every frame is a pure function of loop time. The module is self-contained so
// scene-library.js can register it without touching the original diver.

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

export const DIVER2_DURATION_MS = 30000;
const D = DIVER2_DURATION_MS;

export const DIVER2_BEATS = Object.freeze({
  jump: 600, splash: 1250, flicker: 11300, dark: 12600, blink: 14800, reply: 15900,
  ripple: 16800, spark: 19000, relit: 19800, lift: 21000, arrive: 27000, climb: 27800, deck: 28600, wave: 29000,
});
const B = DIVER2_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function path(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
    }
  }
  return points[points.length - 1][1];
}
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
  const a = Math.round(w);
  const b = Math.round(h);
  if (a <= 0 || b <= 0) return;
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), a, b);
}
const dot = (ctx, x, y, ink) => rect(ctx, x, y, 1, 1, ink);

function line(ctx, x0, y0, x1, y1, ink) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i++) dot(ctx, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, ink);
}

function ellipse(ctx, cx, cy, rx, ry, ink) {
  if (ry < 0.5 || rx < 0.5) { dot(ctx, cx, cy, ink); return; }
  const r = Math.floor(ry);
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.8))));
    rect(ctx, Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1, ink);
  }
}

function ring(ctx, cx, cy, r, ink, ry = r) {
  const n = Math.max(8, Math.round(Math.max(r, ry) * 7));
  for (let i = 0; i < n; i++) dot(ctx, cx + Math.cos(i * TAU / n) * r, cy + Math.sin(i * TAU / n) * ry, ink);
}

const through = (ctx, put) => ({
  set fillStyle(v) { ctx.fillStyle = v; },
  get fillStyle() { return ctx.fillStyle; },
  fillRect(x, y, w, h) { put(x, y, w, h); },
});

function circleClip(ctx, cx, cy, r) {
  return through(ctx, (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) {
      const dy = yy + 0.5 - cy;
      const half = Math.abs(dy) < r ? Math.sqrt(r * r - dy * dy) : 0;
      const l = Math.max(x, Math.round(cx - half));
      const rr = Math.min(x + w, Math.round(cx + half));
      if (rr > l) ctx.fillRect(l, yy, rr - l, 1);
    }
  });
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
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
  }
  for (const [colour, x, y, w, h] of parts) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }
}

const INK = { 0: SHADE, 1: LOW, 2: MID, 3: HOT, 4: GLINT, 5: SOFT };
const DIM = { ...INK, 3: LOW, 4: LOW };

function sprite(ctx, rows, cx, cy, { flip = false, map = INK } = {}) {
  const h = rows.length;
  const w = rows[0].length;
  for (let j = 0; j < h; j++) {
    let c = 0;
    while (c < w) {
      const ch = rows[j][flip ? w - 1 - c : c];
      if (ch === '.') { c++; continue; }
      let e = c + 1;
      while (e < w && rows[j][flip ? w - 1 - e : e] === ch) e++;
      rect(ctx, cx - w / 2 + c, cy - h / 2 + j, e - c, 1, map[ch]);
      c = e;
    }
  }
}

const DIVER = [
  '.22222..',
  '2222332.',
  '2222332.',
  '.22222..',
  '..222...',
  '.222222.',
  '5222222.',
  '5222222.',
  '.222222.',
  '..2..2..',
  '..2..2..',
  '.22..22.',
];
const FISH = ['..22.2', '232222', '..22.2'];
const DIGITS = [
  '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111',
];
function digits(ctx, n, x, y, ink) {
  const s = String(Math.min(999, Math.max(0, n))).padStart(3, '0');
  for (let i = 0; i < 3; i++) {
    const g = DIGITS[+s[i]];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r * 3 + c] === '1') dot(ctx, x + i * 4 + c, y + r, ink);
  }
}

// ---- the diver -----------------------------------------------------------

const ZPOINTS = [
  [1500, -2], [3000, 50], [6000, 200], [9000, 360], [11500, 500], [13500, 565], [15500, 580],
  [B.lift, 580], [22200, 560], [23400, 470], [24600, 300], [25800, 120], [26600, 20], [B.arrive, -10],
  [B.climb, -10], [B.deck, -29],
];
const XPOINTS = [
  [0, 108], [B.jump, 108], [1500, 78], [17000, 78], [19500, 80], [B.arrive, 80], [B.climb - 200, 98],
  [B.deck - 200, 98], [B.wave - 100, 108], [D, 108],
];

function depthAt(t) {
  if (t < B.jump) return -29;
  if (t < 1500) {
    const p = span(t, B.jump, 1500);
    return lerp(-29, -2, p) - 7 * Math.sin(p * Math.PI);
  }
  if (t >= B.deck) return -29;
  return path(ZPOINTS, t);
}
const camAt = (t) => Math.max(0, depthAt(t) + 10);

export function diverAt(t) {
  const z = depthAt(t);
  const cam = camAt(t);
  const bob = t > 9000 && t < B.arrive ? Math.sin(t / 350) * 1.2 : t < B.arrive ? 0 : 0;
  return { x: track(XPOINTS, t) + (t > 1500 && t < 17000 ? 2 * Math.sin(t / 900) : 0), y: z - cam + 36 + bob, z, cam };
}

const lampOn = (t) => {
  if (t < B.flicker) return true;
  if (t < B.dark) return noise(Math.floor(t / 70), 3) > 0.45;
  return t >= B.relit;
};

// ---- the world -----------------------------------------------------------

const SNOW = Array.from({ length: 40 }, (_, i) => ({ x: noise(i, 1) * W, y: noise(i, 2) * 620 }));
const FISHES = Array.from({ length: 16 }, (_, i) => {
  const school = i >> 2;
  return { school, x: noise(school, 5) * 200 + (i % 4) * 7, y: 30 + school * 32 + noise(i, 6) * 14, m: 3 + school };
});
const JELLIES = Array.from({ length: 7 }, (_, i) => ({ x: 22 + noise(i, 9) * 116, y: 170 + i * 22, k: 1 + (i % 2), ph: i / 7 }));
const WATCHERS = Array.from({ length: 10 }, (_, i) => ({ x: 10 + noise(i, 11) * 140, y: 390 + i * 18, ph: noise(i, 12) }));

function sky(ctx, cam, t) {
  const surface = 36 - cam;
  for (let y = 0; y < H; y++) {
    const wy = y - surface;
    rect(ctx, 0, y, W, 1, wy < 0 ? DEEP : wy < 24 ? SHADE : wy < 80 ? DEEP : BG);
  }
  if (surface > 0 && surface < H + 20) {
    // Dawn sun, half above the waterline, glitter below.
    for (let dy = 1; dy <= 11; dy++) {
      const half = Math.round(Math.sqrt(121 - dy * dy));
      rect(ctx, 30 - half, surface - dy, half * 2 + 1, 1, dy > 8 ? SOFT : dy > 3 ? MID : GLINT);
    }
    for (let k = 0; k < 8; k++) {
      const gx = 30 + Math.sin(k * 2.3 + t / 500) * (6 + k * 2);
      rect(ctx, gx, surface + 2 + k * 2, 4 - (k >> 2), 1, k < 4 ? MID : SOFT);
    }
    for (let k = 0; k < 7; k++) line(ctx, 20 + k * 20, surface + 1, 20 + k * 20 - 18, Math.min(H, surface + 60), LOW);
    for (let x = 0; x < W; x++) {
      dot(ctx, x, surface + Math.round(Math.sin(x / 5 + t / 300) * 0.8), x % 3 ? MID : GLINT);
    }
  }
}

function drawShip(ctx, cam, t) {
  if (cam > 90) return;
  const oy = 36 - cam + Math.round(Math.sin(t / 700) * 0.7);
  const y = (wy) => oy + wy;
  for (let wy = -21; wy <= 1; wy++) {
    const left = 94 + Math.round((wy + 21) * 0.4);
    rect(ctx, left, y(wy), 158 - left, 1, wy % 6 === 0 ? SHADE : DEEP);
    dot(ctx, left, y(wy), MID);
  }
  rect(ctx, 94, y(-26), 64, 2, MID);
  for (let k = 0; k < 5; k++) dot(ctx, 110 + k * 9, y(-14), GLINT);
  rect(ctx, 124, y(-40), 24, 14, SHADE);
  rect(ctx, 124, y(-40), 24, 1, MID);
  rect(ctx, 127, y(-36), 5, 4, GLINT);
  rect(ctx, 136, y(-36), 5, 4, GLINT);
  rect(ctx, 138, y(-48), 4, 8, SOFT);
  rect(ctx, 98, y(-36), 2, 10, MID);
  rect(ctx, 98, y(-36), 12, 1, MID);
  for (let wy = -24; wy < 6; wy += 3) { rect(ctx, 97, y(wy), 3, 1, SOFT); }
  rect(ctx, 97, y(-24), 1, 30, MID);
  rect(ctx, 99, y(-24), 1, 30, MID);
}

function drawFish(ctx, cam, t) {
  for (const f of FISHES) {
    const x = ((f.x - t * 200 * f.m / D) % 200 + 200) % 200 - 20;
    const y = f.y - cam + 36 + Math.sin(t / 420 + f.x) * 1.2;
    if (y > -4 && y < H + 4) sprite(ctx, FISH, x, y);
  }
}

function drawJelly(ctx, cam, t) {
  JELLIES.forEach((j, i) => {
    const x = j.x + 8 * Math.sin(TAU * (t * j.k / D + j.ph));
    const y = j.y - cam + 36 + 2 * Math.sin(t / 500 + i);
    if (y < -16 || y > H + 16) return;
    const rx = 5 + Math.round(Math.sin(t / 380 + i) * 1.2);
    ring(ctx, x, y, rx + 3, SHADE, rx * 0.8 + 3);
    for (let dy = -3; dy <= 0; dy++) {
      const half = Math.round(rx * Math.sqrt(1 - (dy * dy) / 16));
      rect(ctx, x - half, y + dy, half * 2 + 1, 1, dy === -3 ? SOFT : dy === 0 ? MID : LOW);
    }
    for (let k = -1; k <= 1; k++) {
      for (let s = 1; s <= 9; s++) dot(ctx, x + k * 2 + Math.sin(s / 2 + t / 300 + k) * 1.2, y + s, s % 4 === 0 ? SOFT : LOW);
    }
  });
}

function drawSnow(ctx, cam, t, dv, lamp) {
  for (const s of SNOW) {
    const y = s.y - cam + 36;
    if (y < 0 || y >= H) continue;
    const x = (s.x + Math.sin(t / 800 + s.y) * 2 + W) % W;
    const deep = s.y > 340;
    const inCone = lamp && x > dv.x + 3 && x < dv.x + 50 && Math.abs(y - (dv.y - 3)) < (x - dv.x) * 0.8 + 3;
    if (!deep || inCone) dot(ctx, x, y, inCone ? SOFT : LOW);
  }
  for (const w of WATCHERS) {
    const y = w.y - cam + 36;
    if (y < 0 || y >= H) continue;
    if (frac(t / 2600 + w.ph) < 0.12) { dot(ctx, w.x, y, SOFT); dot(ctx, w.x + 3, y, SOFT); }
  }
}

function drawLampCone(ctx, dv, t) {
  const lx = dv.x + 5;
  const ly = dv.y - 3;
  const a = 0.62;
  for (let i = 4; i < 44; i++) {
    const half = i * 0.3;
    const cx = lx + Math.cos(a) * i;
    const cy = ly + Math.sin(a) * i;
    for (let k = -Math.round(half); k <= Math.round(half); k++) {
      const edge = Math.abs(k) >= Math.round(half) - 0;
      if (edge || (i + k) % 2 === 0) dot(ctx, cx + Math.sin(a) * k, cy - Math.cos(a) * k, edge ? SOFT : LOW);
    }
  }
  rect(ctx, lx - 1, ly - 1, 2, 2, GLINT);
}

// ---- the giant -----------------------------------------------------------

const GIANT = { x: 80, rx: 76, ry: 34 };
const FIRST = { x: 124, y: 38 };

function drawGiant(ctx, t, cy) {
  const ry = GIANT.ry + 2 * Math.sin(t / 800);
  for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
    if (cy + dy < -1 || cy + dy > H) continue;
    const half = Math.round(GIANT.rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    rect(ctx, GIANT.x - half, cy + dy, half * 2 + 1, 1, dy > ry * 0.55 ? SHADE : DEEP);
  }
  for (let k = 0; k <= 16; k++) {
    const a = k * Math.PI / 16;
    line(ctx, GIANT.x, cy - 4, GIANT.x + Math.cos(a) * GIANT.rx * 0.97, cy + Math.sin(a) * ry * 0.97, k % 2 ? SHADE : LOW);
  }
  for (const rr of [0.35, 0.65]) for (let k = 0; k < 40; k++) {
    const a = k * Math.PI / 40;
    dot(ctx, GIANT.x + Math.cos(a) * GIANT.rx * rr, cy + Math.sin(a) * ry * rr, LOW);
  }
  // Skirt: a travelling wave of light.
  const n = 70;
  for (let k = 0; k <= n; k++) {
    const a = k * Math.PI / n;
    const x = GIANT.x + Math.cos(a) * GIANT.rx;
    const y = cy + Math.sin(a) * ry;
    const w = Math.sin(a * 9 - t / 140);
    dot(ctx, x, y, w > 0.6 ? HOT : w > 0 ? MID : SOFT);
    dot(ctx, x, y + 1, SHADE);
  }
  // Tentacles with beads of light running down them.
  for (let k = 0; k < 13; k++) {
    const a = Math.PI * (0.07 + 0.86 * k / 12);
    const ax = GIANT.x + Math.cos(a) * GIANT.rx;
    const ay = cy + Math.sin(a) * ry;
    const len = 26 + (k % 3) * 9;
    for (let s = 1; s <= len; s++) {
      const bead = frac(s / 9 - t / 700 + k * 0.17) < 0.15;
      dot(ctx, ax + Math.sin(s / 6 - t / 500 + k) * 2, ay + s, bead ? HOT : s % 2 ? LOW : SOFT);
    }
  }
}

// ---- staging -------------------------------------------------------------

function drawDiver(ctx, dv, t) {
  const flip = false;
  const dark = t >= B.dark && t < B.relit;
  haloed(ctx, (c) => {
    sprite(c, DIVER, dv.x, dv.y, { flip, map: dark ? DIM : INK });
    const waving = t >= B.wave || t < 500 || (t > B.climb && t < B.wave && false);
    if (waving) rect(c, dv.x + 4, dv.y - 3 - (Math.floor(t / 180) % 2 ? 3 : 2), 1, 4, MID);
    // Helmet beacon: three answering flashes in the dark.
    const flash = [0, 1, 2].some((i) => t >= B.reply + i * 300 && t < B.reply + i * 300 + 150);
    if (flash) { rect(c, dv.x - 1, dv.y - 8, 2, 2, GLINT); }
  });
  const flash = [0, 1, 2].some((i) => t >= B.reply + i * 300 && t < B.reply + i * 300 + 150);
  if (flash) ring(ctx, dv.x, dv.y - 7, 5, SOFT, 4);
}

function drawHose(ctx, dv, t, cam) {
  const top = Math.max(0, 36 - cam - 26);
  const x0 = dv.x - 5;
  for (let y = Math.min(H, Math.round(dv.y)); y > top; y -= 1) {
    if (y % 3 === 2) continue;
    const sx = t < B.jump ? x0 : x0 + Math.sin(y / 8 + t / 700) * 2 * (1 - (y - top) / (H + 1) * 0.3);
    dot(ctx, sx, y, y < 36 - cam ? LOW : SHADE);
  }
}

function drawHud(ctx, t, z) {
  if (t < 1500 || t > B.deck) return;
  const flick = t > B.flicker && t < B.dark && noise(Math.floor(t / 70), 3) < 0.45;
  if (!flick) digits(ctx, Math.round(Math.max(0, z) * 1.6), 3, 3, MID);
}

function drawDeepSea(ctx, state, time) {
  const t = ((time % D) + D) % D;
  const dv = diverAt(t);
  const { cam } = dv;
  const lift = t >= B.lift && t < B.arrive + 600;

  sky(ctx, cam, t);
  drawShip(ctx, cam, t);
  drawFish(ctx, cam, t);
  drawJelly(ctx, cam, t);
  drawSnow(ctx, cam, t, dv, lampOn(t));
  drawHose(ctx, dv, t, cam);

  // The spark, the ripple and the giant.
  if (t >= B.blink && t < B.ripple + 600) {
    const on = [0, 1, 2].some((i) => t >= B.blink + i * 300 && t < B.blink + i * 300 + 150);
    if (on) { rect(ctx, FIRST.x - 1, FIRST.y - 1, 3, 3, HOT); dot(ctx, FIRST.x, FIRST.y, GLINT); ring(ctx, FIRST.x, FIRST.y, 5, LOW); }
    else if (t < B.ripple) dot(ctx, FIRST.x, FIRST.y, SHADE);
  }
  if (t >= B.ripple) {
    const R = (t - B.ripple) * 0.054;
    const giantY = -14 + (t >= B.arrive - 400 ? ease(t, B.arrive - 400, B.climb + 400) * 90 : 0) + (lift ? 0 : 0);
    if (giantY < 74) {
      const g = R > 200 ? ctx : circleClip(ctx, FIRST.x, FIRST.y, R);
      drawGiant(g, t, giantY);
    }
    if (R < 200 && R > 2) {
      ring(ctx, FIRST.x, FIRST.y, R, GLINT);
      ring(ctx, FIRST.x, FIRST.y, R + 2, SOFT);
    }
    // Plankton: the rest of the sea answering.
    if (t < B.arrive) {
      for (let i = 0; i < 70; i++) {
        const x = noise(i, 21) * W;
        const y = noise(i, 22) * H;
        if (Math.hypot(x - FIRST.x, y - FIRST.y) < R) {
          const age = (R - Math.hypot(x - FIRST.x, y - FIRST.y)) / 0.054;
          dot(ctx, x, y, age < 160 ? GLINT : Math.sin(t / 300 + i) > 0.2 ? MID : SOFT);
        }
      }
    }
    // The tentacle that carries him.
    if (t >= B.lift - 800 && t < B.climb) {
      line(ctx, 80 + Math.sin(t / 400) * 2, 14, dv.x + 3, dv.y - 3, MID);
      line(ctx, 80 + Math.sin(t / 400) * 2 + 1, 14, dv.x + 4, dv.y - 3, SOFT);
    }
  }

  // The relighting spark.
  if (t >= B.spark && t < B.relit) {
    const p = ease(t, B.spark, B.relit);
    const x = lerp(96, dv.x + 5, p);
    const y = lerp(24, dv.y - 3, p) - 5 * Math.sin(p * Math.PI);
    rect(ctx, x - 1, y - 1, 3, 3, MID);
    dot(ctx, x, y, GLINT);
  }
  if (t >= B.relit && t < B.relit + 500) ring(ctx, dv.x + 5, dv.y - 3, (t - B.relit) / 40, GLINT);
  if (t >= B.dark && t < B.dark + 400) ring(ctx, dv.x + 5, dv.y - 3, (t - B.dark) / 60, SOFT);
  if (t >= B.splash && t < B.splash + 800) {
    const age = t - B.splash;
    const surf = 36 - cam;
    ring(ctx, 78, surf, age / 45, GLINT, age / 160 + 0.6);
    for (let i = 0; i < 7; i++) dot(ctx, 78 + (noise(i, 4) - 0.5) * age * 0.07, surf - age * 0.03 * (0.4 + noise(i, 5)) + age * age * 0.00006, MID);
  }

  if (dv.z > 4 && lampOn(t) && !(t >= B.dark && t < B.relit)) drawLampCone(ctx, dv, t);
  drawDiver(ctx, dv, t);
  drawHud(ctx, t, dv.z);

  // Bubbles from the helmet, thicker while he is being carried.
  for (let i = 0; i < 6; i++) {
    const age = (t / (lift ? 600 : 1200) + i / 6) % 1;
    dot(ctx, dv.x + 3 + Math.sin(i * 3 + age * 6) * 2, dv.y - 7 - age * 20, age > 0.7 ? SOFT : MID);
  }

  // Marker of the surviving light: a small glow below the waves at the end.
  if (t >= B.wave - 200) {
    const surf = 36 - cam;
    const k = Math.floor((t - 29200) / 300);
    if (t >= 29200 && t < 30100 && (t - 29200) % 300 < 150 && k < 3) {
      rect(ctx, 69, surf + 14, 3, 3, HOT);
      ring(ctx, 70, surf + 15, 4, SOFT);
    } else if (t >= B.wave) dot(ctx, 70, surf + 15, SOFT);
  }
}

export const DEEP_SEA_DIVER_2_SCENE = {
  name: 'deep-sea-diver-2',
  label: 'Deep Sea Diver 2',
  durationMs: DIVER2_DURATION_MS,
  stillAtMs: 20400,
  fade: 0.9,
  draw: drawDeepSea,
};
