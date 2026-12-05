// The Fisherman: "The Other Fisherman". The first of the Fisherman series.
//
// A still morning, seen in cross-section: sky and rowboat above, the whole lake
// below. A fisherman waits. Nothing bites but an old boot, which he throws away.
// It lands on the head of an elderly catfish who has fishing tackle of his own.
// The catfish baits a hook with a hot pie and casts it up through the surface.
// The man smells it, reaches, bites, and is hauled out of his boat. Below, he
// fights, loses, and is held up for the photograph. Then the catfish, a sporting
// fish, lets him keep the pie and throws him back. They tip hats. The man eats,
// the water settles, and far down on the bed something much larger opens an eye.
//
// Every frame is a pure function of loop time. The scene paints into its own
// 160x64 index buffer and flushes it as plain integer fillRect runs. It is
// silent.

const W = 160;
const H = 64;
const TAU = Math.PI * 2;

const RAMP = ['#03140a', '#052713', '#073817', '#0a5c22', '#0d8a28', '#00b52a', '#00ff00', '#b4ffb4'];
const BG = 0;
const DEEP = 1;
const SHADE = 2;
const LOW = 3;
const SOFT = 4;
const MID = 5;
const HOT = 6;
const GLINT = 7;

export const FISHERMAN_DURATION_MS = 36000;
const D = FISHERMAN_DURATION_MS;

export const FISHERMAN_BEATS = Object.freeze({
  cast: 1100, plop: 2100, sniff: 2900, snub: 4100, doze: 4600, tug: 5600, boot: 6900, toss: 7600, bootIn: 8300,
  arrive: 7800, bonk: 9500, glare: 10000, bait: 11200, flick: 12100, pie: 13300, smell: 14000, face: 15200,
  reach: 16600, chomp: 17900, yank: 19300, splash: 20000, fight: 20200, haul: 23200, pose: 24100, flash: 24500,
  photo: 24650, back: 27700, gift: 28300, fling: 29000, breach: 29500, land: 30500, hat: 31100, rise: 31300,
  tip: 32300, sink: 33000, eye: 33900, shut: 35300,
});
const B = FISHERMAN_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - (1 - p) * (1 - p);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
// Whole cycles per loop keep ambient motion continuous across the seam.
const wave = (t, cycles, phase = 0) => Math.sin(TAU * ((t * cycles) / D) + phase);
const bump = (t, a, b) => (t > a && t < b ? Math.sin(Math.PI * ((t - a) / (b - a))) : 0);

// Keyframes: [time, value, value, ...]. Eased between neighbours.
function keys(table, t) {
  if (t <= table[0][0]) return table[0].slice(1);
  for (let i = 1; i < table.length; i++) {
    if (t <= table[i][0]) {
      const a = table[i - 1];
      const b = table[i];
      const p = easeIO((t - a[0]) / (b[0] - a[0]));
      return a.slice(1).map((v, k) => lerp(v, b[k + 1], p));
    }
  }
  return table[table.length - 1].slice(1);
}

// ---- pixel buffer -----------------------------------------------------------

const buf = new Uint8Array(W * H);
const layer = new Int8Array(W * H).fill(-1);
let tgt = buf;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const thr = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

function px(x, y, c) {
  const a = Math.round(x);
  const b = Math.round(y);
  if (a >= 0 && b >= 0 && a < W && b < H) tgt[b * W + a] = c;
}
function rect(x, y, w, h, c) {
  for (let j = Math.round(y); j < Math.round(y) + h; j++) for (let i = Math.round(x); i < Math.round(x) + w; i++) px(i, j, c);
}
function line(x0, y0, x1, y1, c) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) px(lerp(x0, x1, i / n), lerp(y0, y1, i / n), c);
}
// A thick rounded stroke.
function cap(x0, y0, x1, y1, r, c) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = dx * dx + dy * dy || 1;
  for (let y = Math.floor(Math.min(y0, y1) - r); y <= Math.ceil(Math.max(y0, y1) + r); y++) {
    for (let x = Math.floor(Math.min(x0, x1) - r); x <= Math.ceil(Math.max(x0, x1) + r); x++) {
      const k = clamp01(((x - x0) * dx + (y - y0) * dy) / len);
      if (Math.hypot(x - x0 - dx * k, y - y0 - dy * k) <= r + 0.15) px(x, y, c);
    }
  }
}
const disc = (x, y, r, c) => cap(x, y, x, y, r, c);
function oval(cx, cy, rx, ry, c, rot = 0) {
  const R = Math.ceil(Math.max(rx, ry));
  const co = Math.cos(rot);
  const si = Math.sin(rot);
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
    for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
      const u = (x - cx) * co + (y - cy) * si;
      const v = -(x - cx) * si + (y - cy) * co;
      if ((u * u) / (rx * rx + 0.4) + (v * v) / (ry * ry + 0.4) <= 1) px(x, y, c);
    }
  }
}
function poly(pts, c) {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i]); x <= xs[i + 1]; x++) px(x, y, c);
  }
}
function ring(cx, cy, rx, ry, c, step = 1) {
  const n = Math.max(10, Math.round(Math.max(rx, ry) * 6.5));
  for (let i = 0; i < n; i += step) px(cx + Math.cos((i * TAU) / n) * rx, cy + Math.sin((i * TAU) / n) * ry, c);
}

// Draw a character on its own layer, then lay it down with a dark keyline.
function stamp(draw, keyline = BG) {
  tgt = layer;
  draw();
  tgt = buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (layer[i] < 0) continue;
      if (keyline !== null) {
        if (x > 0 && layer[i - 1] < 0) buf[i - 1] = keyline;
        if (x < W - 1 && layer[i + 1] < 0) buf[i + 1] = keyline;
        if (y > 0 && layer[i - W] < 0) buf[i - W] = keyline;
        if (y < H - 1 && layer[i + W] < 0) buf[i + W] = keyline;
      }
    }
  }
  for (let i = 0; i < W * H; i++) {
    if (layer[i] >= 0) buf[i] = layer[i];
    layer[i] = -1;
  }
}

function flush(ctx) {
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const ink = buf[y * W + x];
      let e = x + 1;
      while (e < W && buf[y * W + e] === ink) e++;
      ctx.fillStyle = RAMP[ink];
      ctx.fillRect(x, y, e - x, 1);
      x = e;
    }
  }
}

const GLYPHS = {
  P: '110101110100100', E: '111100110100111', R: '110101110101101', S: '011100010001110', O: '010101101101010',
  N: '110101101101101', A: '010101111101101', L: '100100100100111', B: '110101110101110', T: '111010010010010',
  Z: '111001010100111', '!': '010010010000010', '?': '110001010000010',
};
function text(str, x, y, c) {
  for (let i = 0; i < str.length; i++) {
    const g = GLYPHS[str[i]];
    if (!g) continue;
    for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === '1') px(x + i * 4 + q, y + r, c);
  }
}

// ---- where everything is ------------------------------------------------------

const SEA = 27; // the surface

export function actAt(t) {
  if (t >= B.glare && t < B.glare + 1100) return 'glare';
  if (t >= B.face && t < B.reach) return 'face';
  if (t >= B.photo && t < B.back) return 'photo';
  return 'lake';
}

export function boatAt(t) {
  const jolt = (at, amp) => (t >= at ? amp * Math.exp(-(t - at) / 600) * Math.sin((t - at) / 110) : 0);
  return {
    x: 50,
    y: SEA - 2 + wave(t, 12) * 0.6 + bump(t, B.land, B.land + 500) * 1.6,
    tilt: wave(t, 9, 1) * 0.015 + 0.2 * ease(t, B.chomp + 200, B.yank) * (1 - ease(t, B.yank, B.yank + 300))
      + jolt(B.yank + 200, -0.16) + jolt(B.land, 0.15) + jolt(B.tug, 0.05),
  };
}
const onBoat = (t, lx, ly) => {
  const b = boatAt(t);
  const c = Math.cos(b.tilt);
  const s = Math.sin(b.tilt);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
};
const SEAT = [-6, -3];

// The man: seat position, body rotation and whether he is aboard.
export function manAt(t) {
  const seat = onBoat(t, SEAT[0], SEAT[1]);
  if (t < B.yank || t >= B.land) {
    const lean = 0.34 * ease(t, B.reach + 300, B.chomp) * (1 - ease(t, B.yank, B.yank + 100));
    return { x: seat[0], y: seat[1], rot: boatAt(t).tilt + lean, aboard: true };
  }
  const yankFrom = onBoat(B.yank, SEAT[0], SEAT[1]);
  if (t < B.splash) {
    const p = span(t, B.yank, B.splash);
    return { x: lerp(yankFrom[0], 94, p), y: lerp(yankFrom[1], 38, p * p) - Math.sin(Math.PI * p) * 17, rot: lerp(0.34, 2.1, p), aboard: false };
  }
  if (t < B.breach) {
    const [x, y, rot] = keys([
      [B.splash, 94, 38, 2.1], [20800, 80, 44, 0.9], [21500, 95, 40, 2.4], [22200, 74, 46, 0.4], [22900, 88, 41, 1.9],
      [B.haul, 82, 43, 1.2], [B.pose, 88, 36, Math.PI], [B.back, 88, 36, Math.PI], [B.gift, 91, 43, TAU],
      [B.fling, 90, 46, TAU + 0.3], [B.breach, 82, 27, TAU - 1.6],
    ], t);
    const kick = t >= B.fight && t < B.haul ? Math.sin(t / 55) * 1.4 : 0;
    const swing = t >= B.pose && t < B.back ? Math.sin(t / 420) * 0.05 : 0;
    return { x: x + kick, y: y - kick * 0.5, rot: rot + swing, aboard: false };
  }
  const p = span(t, B.breach, B.land);
  const to = onBoat(B.land, SEAT[0], SEAT[1]);
  return { x: lerp(82, to[0], p), y: lerp(27, to[1], p) - Math.sin(Math.PI * p) * 19, rot: lerp(TAU - 1.6, 2 * TAU, easeOut(p)), aboard: false };
}

// The catfish, and what it is doing.
export function fishAt(t) {
  const [x, y, rot] = keys([
    [B.arrive, 186, 46, 0], [9300, 128, 46, 0], [B.splash, 128, 46, 0], [20800, 133, 45, 0.08], [21500, 137, 47, -0.06],
    [22200, 128, 45, 0.1], [B.haul, 132, 46, 0], [B.pose, 122, 45, 0], [B.back, 122, 45, 0], [B.gift, 119, 46, 0],
    [B.fling, 118, 47, 0.35], [29350, 116, 44, -0.4], [30300, 124, 46, 0], [B.rise, 112, 45, 0], [B.tip - 400, 99, 31, 0.28],
    [B.sink, 99, 31, 0.28], [33700, 108, 45, -0.25], [35300, 192, 48, 0],
  ], t);
  const bonk = bump(t, B.bonk, B.bonk + 350);
  const reel = t >= B.fight && t < B.haul ? Math.sin(t / 80) * 0.8 : 0;
  return {
    x: x + reel, y: y + bonk * 3 + wave(t, 24) * 0.6, rot, visible: x < 180,
    hatTip: ease(t, B.tip, B.tip + 250) * (1 - ease(t, B.tip + 500, B.tip + 750)),
    squash: bonk,
    happy: t >= B.pose && t < 33800,
    cross: t >= B.bonk && t < B.chomp,
  };
}

// The man's rod: held in his hands, or left lying across the stern.
export function rodAt(t) {
  const [held] = keys([[0, 1], [B.reach, 1], [B.reach + 500, 0], [34900, 0], [35700, 1]], t);
  const [swing] = keys([
    [0, -1.15], [700, -1.15], [B.cast, -2.3], [B.cast + 450, -0.35], [B.plop + 500, -0.55], [B.doze, -0.55],
    [5200, -0.3], [B.tug, -0.25], [B.tug + 150, -0.05], [6400, -0.75], [B.boot, -0.85], [B.toss - 250, -1.3],
    [B.toss + 150, -0.2], [8600, -0.5], [14000, -0.45], [B.reach, -0.6], [34900, -0.6], [35700, -1.15],
  ], t);
  const hand = onBoat(t, SEAT[0] + 9, SEAT[1] - 6);
  const rest = onBoat(t, 5, -4);
  const base = [lerp(rest[0], hand[0], held), lerp(rest[1], hand[1], held)];
  const ang = lerp(-0.42, swing, held);
  const bend = bump(t, B.tug, B.boot + 400) * 3.5 + bump(t, B.tug, B.tug + 500) * 1.5;
  const len = 28;
  return { base, ang, bend, held, tip: [base[0] + Math.cos(ang) * len, base[1] + Math.sin(ang) * len + bend] };
}

// What hangs on the end of the man's line.
export function lureAt(t) {
  const tip = rodAt(t).tip;
  const dangle = [tip[0] + wave(t, 20) * 0.8, tip[1] + 7];
  if (t < B.cast + 250) return { x: dangle[0], y: dangle[1] };
  if (t < B.plop) {
    const from = [rodAt(B.cast + 250).tip[0], rodAt(B.cast + 250).tip[1] + 7];
    const p = span(t, B.cast + 250, B.plop);
    return { x: lerp(from[0], 90, p), y: lerp(from[1], SEA, p) - Math.sin(Math.PI * p) * 12 };
  }
  if (t < B.tug) {
    const sink = easeOut(span(t, B.plop, B.plop + 1300));
    return { x: 90 + wave(t, 16) * 1.2, y: lerp(SEA, 46, sink) + wave(t, 28) * 0.7 };
  }
  if (t < B.toss) {
    const at = [90 + wave(B.tug, 16) * 1.2, 46 + wave(B.tug, 28) * 0.7];
    const p = ease(t, B.tug + 200, B.boot);
    const shake = Math.sin(t / 45) * 2 * (1 - p);
    return { x: lerp(at[0], dangle[0], p) + shake, y: lerp(at[1], dangle[1] + 2, p) };
  }
  // Empty hook again, trailing back in.
  const p = ease(t, B.toss, B.toss + 900) * (1 - ease(t, B.reach, B.reach + 500));
  return { x: lerp(dangle[0], 86, p), y: lerp(dangle[1], 38, p) };
}

export function bootAt(t) {
  if (t < B.tug + 200 || t >= 35600) return null;
  if (t < B.toss) {
    const l = lureAt(t);
    return { x: l.x, y: l.y + 2, rot: wave(t, 40) * 0.25, onHook: true };
  }
  const from = lureAt(B.toss - 1);
  if (t < B.bootIn) {
    const p = span(t, B.toss, B.bootIn);
    return { x: lerp(from.x, 117, p), y: lerp(from.y + 2, SEA, p) - Math.sin(Math.PI * p) * 14, rot: p * 7 };
  }
  if (t < B.bonk) {
    const p = span(t, B.bootIn, B.bonk);
    return { x: lerp(117, 124, p) + Math.sin(p * 9) * 2 * (1 - p), y: lerp(SEA, 33, p), rot: 7 + p * 2 };
  }
  const p = span(t, B.bonk, B.bonk + 900);
  const buried = ease(t, 34600, 35600) * 8;
  return { x: lerp(124, 148, p), y: lerp(33, 58, p) - Math.sin(Math.PI * p) * 9 + buried, rot: 9 + p * 3.5 };
}

// The bait the catfish uses.
export function pieAt(t) {
  if (t < B.bait || t >= 34600) return null;
  const f = fishAt(t);
  const held = { x: f.x - 17, y: f.y + 1 };
  if (t < B.flick) return { ...held, hot: true, size: 1, where: 'fin' };
  if (t < B.pie) {
    const p = easeIO(span(t, B.flick, B.pie));
    const from = fishAt(B.flick);
    return { x: lerp(from.x - 17, 82, p), y: lerp(from.y + 1, 22, p) - Math.sin(Math.PI * p) * 3, hot: true, size: 1, where: 'line' };
  }
  if (t < B.chomp) {
    // Coaxed a little closer to the boat, then just out of comfort.
    const [x, y] = keys([[B.pie, 82, 22], [B.pie + 500, 80, 23], [B.reach, 78, 21], [B.reach + 700, 70, 17], [B.chomp - 350, 71, 17], [B.chomp, 62, 16]], t);
    return { x, y: y + wave(t, 40) * 0.7, hot: true, size: 1, where: 'line' };
  }
  if (t < B.gift) {
    const m = manPoint(t, 10, -10);
    return { x: m[0], y: m[1], hot: false, size: 0.7, where: 'mouth' };
  }
  if (t < B.land) {
    const m = manPoint(t, 12, -6);
    const p = ease(t, B.gift, B.gift + 300);
    const a = manPoint(t, 10, -10);
    return { x: lerp(a[0], m[0], p), y: lerp(a[1], m[1], p), hot: false, size: lerp(0.7, 1, p), where: 'hand' };
  }
  // Supper: lifted for a bite, again and again, getting smaller.
  const bite = Math.max(bump(t, 31500, 32200), bump(t, 32900, 33600), bump(t, 34000, 34600));
  const m = manPoint(t, lerp(12, 8, bite), lerp(-6, -11, bite));
  const size = 1 - 0.3 * span(t, 31850, 31900) - 0.3 * span(t, 33250, 33300) - 0.4 * span(t, 34300, 34600);
  return { x: m[0], y: m[1], hot: false, size, where: 'hand' };
}

// A point in the man's own coordinates, carried into the world.
function manPoint(t, lx, ly) {
  const m = manAt(t);
  const c = Math.cos(m.rot);
  const s = Math.sin(m.rot);
  return [m.x + lx * c - ly * s, m.y + lx * s + ly * c];
}

export function hatAt(t) {
  const onHead = () => {
    const [x, y] = manPoint(t, 2, -19);
    return { x, y, rot: manAt(t).rot, loose: false };
  };
  if (t < B.yank + 150 || t >= B.hat) return onHead();
  const from = manPoint(B.yank + 150, 2, -19);
  if (t < B.splash + 600) {
    const p = span(t, B.yank + 150, B.splash + 600);
    return { x: lerp(from[0], 72, p), y: lerp(from[1], SEA - 1, p * p) - Math.sin(Math.PI * p) * 10, rot: p * TAU, loose: true };
  }
  if (t < B.land + 100) return { x: 72 + wave(t, 8) * 1.5, y: SEA - 1 + wave(t, 30) * 0.8, rot: wave(t, 20) * 0.15, loose: true };
  const to = manPoint(B.hat, 2, -19);
  const p = span(t, B.land + 100, B.hat);
  const start = [72 + wave(B.land + 100, 8) * 1.5, SEA - 1 + wave(B.land + 100, 30) * 0.8];
  return { x: lerp(start[0], to[0], p), y: lerp(start[1], to[1], p) - Math.sin(Math.PI * p) * 12, rot: -p * TAU, loose: true };
}

export function deepEyeAt(t) {
  return {
    open: ease(t, B.eye, B.eye + 500) * (1 - ease(t, B.shut - 250, B.shut)) * (1 - 0.9 * bump(t, 34750, 34950)),
    look: Math.sin(Math.PI * 2 * span(t, 34200, 35000)),
  };
}

// ---- the world ------------------------------------------------------------------

function drawSky(t) {
  for (let y = 0; y < SEA; y++) {
    const level = 2.1 + 1.7 * (y / SEA) ** 1.4;
    for (let x = 0; x < W; x++) {
      const glow = Math.max(0, 1 - Math.hypot((x - 134) / 46, (y - 20) / 20));
      buf[y * W + x] = Math.min(5, Math.floor(level + glow * glow * 1.8 + thr(x, y)));
    }
  }
  // A low morning sun.
  disc(134, 17, 7, HOT);
  disc(134, 17, 5.5, GLINT);
  rect(127, 19, 15, 1, HOT);
  rect(127, 22, 15, 1, MID);
  // Far shore: hills and pines.
  for (let x = 0; x < W; x++) {
    const h = Math.round(4 + 2.5 * Math.sin(x / 17 + 1) + 1.5 * Math.sin(x / 6.3));
    rect(x, SEA - h, 1, h, LOW);
    px(x, SEA - h, SOFT);
  }
  for (let i = 0; i < 17; i++) {
    const x = i < 9 ? 2 + i * 3.4 : 112 + (i - 9) * 6.5;
    const h = 5 + Math.round(noise(i, 3) * 5);
    if (x > 126 && x < 143) continue;
    for (let k = 0; k < h; k++) rect(x - Math.floor(k / 3), SEA - 2 - h + k, Math.floor(k / 3) * 2 + 1, 1, DEEP);
    rect(x, SEA - 2, 1, 2, DEEP);
  }
  // Mist drifting on the water.
  for (let x = 0; x < W; x++) {
    for (let y = SEA - 4; y < SEA; y++) {
      const v = Math.sin(x / 11 + wave(t, 2) * 2 + y) * 0.5 + Math.sin(x / 5 - wave(t, 3) * 2) * 0.3;
      if (v > 0.35 && thr(x, y) < 0.5) px(x, y, MID);
    }
  }
  // Two birds, far off.
  for (let i = 0; i < 2; i++) {
    const x = frac((t * 1) / D + i * 0.07 + 0.2) * 190 - 15;
    const y = 5 + i * 3 + wave(t, 7, i) * 1.5;
    const up = wave(t, 90, i * 2) > 0 ? 1 : 0;
    px(x, y, BG);
    px(x - 1, y - up, BG);
    px(x + 1, y - up, BG);
    px(x - 2, y - up, BG);
    px(x + 2, y - up, BG);
  }
}

function drawWater(t) {
  for (let y = SEA; y < H; y++) {
    const depth = (y - SEA) / (H - SEA);
    for (let x = 0; x < W; x++) {
      // Shafts of light leaning down from the sun side.
      const shaft = Math.sin((x + (y - SEA) * 0.75) / 8 + wave(t, 4) * 1.4) * Math.sin((x + (y - SEA) * 0.75) / 19 - wave(t, 3));
      const level = 2.1 - 1.7 * depth + Math.max(0, shaft) * 0.9 * (1 - depth);
      buf[y * W + x] = Math.max(0, Math.floor(level + thr(x, y) * 0.9));
    }
  }
  // The bed.
  for (let x = 0; x < W; x++) {
    const top = Math.round(59 + 1.5 * Math.sin(x / 9) + Math.sin(x / 3.7));
    rect(x, top, 1, H - top, DEEP);
    px(x, top, LOW);
    if (noise(x, 12) > 0.8) px(x, top + 2, SHADE);
  }
  // Weeds.
  for (const [wx, h, ph] of [[3, 20, 0], [8, 13, 2], [13, 17, 4], [70, 8, 1], [75, 12, 3], [152, 22, 5], [157, 14, 1], [108, 6, 2]]) {
    for (let k = 0; k < h; k++) {
      const x = wx + Math.sin(k / 3.5 + TAU * ((t * 9) / D) + ph) * (k / h) * 2.6;
      px(x, 61 - k, k > h - 4 ? MID : SOFT);
      if (k % 4 === 2) px(x + (k % 8 === 2 ? 1 : -1), 61 - k, LOW);
    }
  }
  // Bubbles forever rising.
  for (let i = 0; i < 14; i++) {
    const cycles = 4 + (i % 4);
    const p = frac((t * cycles) / D + noise(i, 20));
    const x = noise(i, 21) * W + Math.sin(p * 20 + i) * 1.5;
    const y = lerp(60, SEA + 2, p);
    px(x, y, p > 0.6 ? SOFT : LOW);
  }
}

function drawSurface(t) {
  for (let x = 0; x < W; x++) {
    const v = Math.sin(x / 4.1 + TAU * ((t * 22) / D)) + Math.sin(x / 9.7 - TAU * ((t * 13) / D));
    px(x, SEA, v > 0.9 ? HOT : v > -0.4 ? MID : SOFT);
    if (v > 1.45) px(x, SEA - 1, SOFT);
    // The sun's path.
    if (Math.abs(x - 134) < 9 && noise(x + Math.floor(t / 240) * 31, 4) > 0.6) px(x, SEA + 1 + (x % 3), HOT);
  }
}

// Rings and thrown drops wherever something meets the water.
function splash(t, at, x, size) {
  const age = t - at;
  if (age < 0 || age > 1500) return;
  const p = age / 1500;
  for (let k = 0; k < 2; k++) {
    const r = (3 + size * 4) * easeOut(clamp01(p * 1.4 - k * 0.25)) + 1;
    if (p < 0.8) ring(x, SEA, r * 1.6, r * 0.22, k ? SOFT : GLINT, 2);
  }
  const n = Math.round(6 + size * 8);
  for (let i = 0; i < n; i++) {
    const s = age / 1000;
    const dx = (noise(i, at % 97) - 0.5) * 26 * size;
    const vy = (14 + noise(i, 31) * 20) * size;
    const y = SEA - vy * s * 2 + 44 * s * s;
    if (y < SEA) {
      px(x + dx * s, y, GLINT);
      if (size > 1) px(x + dx * s, y + 1, HOT);
    }
    // Bubbles dragged under.
    if (size > 0.7 && p < 0.7) ring(x + dx * 0.3, SEA + 3 + noise(i, 32) * 14 * size * (1 - p), 1, 1, p < 0.35 ? HOT : SOFT, 2);
  }
}

// ---- the cast -------------------------------------------------------------------

// The boat's hull sits half under the water.
function drawBoat(t) {
  stamp(() => {
    const q = (pts, c) => poly(pts.map(([x, y]) => onBoat(t, x, y)), c);
    q([[-23, -4], [24, -5], [19, 3], [12, 6], [-15, 6], [-20, 3]], LOW);
    q([[-23, -4], [24, -5], [22.5, -2.5], [-22, -1.5]], MID);
    for (const y of [1, 4]) line(...onBoat(t, -19, y), ...onBoat(t, 18, y - 0.5), SHADE);
    line(...onBoat(t, -23, -4.5), ...onBoat(t, 24, -5.5), HOT);
    // Lunch pail at the bow.
    q([[13, -10], [19, -10], [18.5, -5], [13.5, -5]], SOFT);
    line(...onBoat(t, 13, -10), ...onBoat(t, 19, -10), HOT);
    line(...onBoat(t, 14, -12), ...onBoat(t, 18, -12), MID);
  });
}

// The man, drawn in his own coordinates: facing right, seat at the origin.
function man(x, y, rot, o = {}) {
  const s = o.s ?? 1;
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s, y + (lx * n + ly * c) * s];
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r * s, ink);
  const flail = o.flail ?? 0;
  const hang = o.hang ?? 0;
  const feet = hang > 0 ? [[1 + Math.sin(flail) * 0.5, 12], [-9 - Math.sin(flail) * 1.5, 7]]
    : flail ? [[8 + Math.sin(flail) * 4, 5 + Math.cos(flail) * 4], [5 - Math.sin(flail) * 4, 8 - Math.cos(flail) * 3]]
      : [[11, 3], [9, 4]];
  const knees = hang > 0 ? [[1, 6], [-6, 2]] : flail ? [[6, 1], [3, 3]] : [[8, -3], [6, -2]];
  const handA = o.hand ?? [9, -6];
  const handB = o.back ?? [7, -5];
  // Far arm and leg.
  C([1, -9], handB, 1, SOFT);
  C([0, 0], knees[1], 1.5, LOW);
  C(knees[1], feet[1], 1.2, LOW);
  // Torso: a thick jersey with a bright back.
  C([0, -1], [1, -8], 3.2, MID);
  C([-2, -2], [-1, -9], 0.4, HOT);
  C([0, -4], [2, -4], 0.4, SOFT);
  // Near leg, with boot.
  C([0, 0], knees[0], 1.7, SOFT);
  C(knees[0], feet[0], 1.4, SOFT);
  C(feet[0], [feet[0][0] + 2, feet[0][1]], 1.1, MID);
  // Head, nose, beard, eye.
  C([2, -14], [2, -14], 3.4, HOT);
  C([5.6, -13.5], [6, -13.5], 1, HOT);
  C([2.5, -11], [4.5, -10.5], 2.2, GLINT);
  C([1.5, -12], [1.5, -12], 1.4, GLINT);
  if (o.mouth) C([5, -11], [5.5, -11], o.mouth, BG);
  if (o.shut) C([3, -15], [4.4, -15], 0.2, BG);
  else {
    C([4, -15], [4, -15], o.wide ? 1.3 : 0.4, o.wide ? GLINT : BG);
    if (o.wide) C([4.4, -15], [4.4, -15], 0.3, BG);
  }
  // Near arm and hand.
  const elbow = [(1 + handA[0]) / 2 - 1, (-9 + handA[1]) / 2 + 2];
  C([1, -9], elbow, 1.4, HOT);
  C(elbow, handA, 1.2, HOT);
  C(handA, handA, 1.3, GLINT);
}

function hat(x, y, rot, s = 1) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s, y + (lx * n + ly * c) * s];
  cap(...P(-5, 1.5), ...P(6, 1.5), 0.7 * s, MID);
  cap(...P(-2, -1), ...P(2.5, -1), 1.9 * s, SOFT);
  cap(...P(-3, 0.3), ...P(3.5, 0.3), 0.4 * s, GLINT);
}

function manPose(t) {
  const m = manAt(t);
  const o = {};
  const rod = rodAt(t);
  const local = (p) => {
    const c = Math.cos(-m.rot);
    const s = Math.sin(-m.rot);
    return [(p[0] - m.x) * c - (p[1] - m.y) * s, (p[0] - m.x) * s + (p[1] - m.y) * c];
  };
  if (rod.held > 0.5 && m.aboard) {
    o.hand = local(rod.base);
    o.back = [o.hand[0] - 2, o.hand[1] + 1];
  }
  if (t >= B.doze && t < B.tug) o.shut = t > B.doze + 350;
  if (t >= B.tug && t < B.boot) o.wide = t < B.tug + 700;
  if (t >= B.boot && t < B.toss - 200) o.mouth = 0.6;
  if (t >= B.smell && t < B.face) { o.shut = true; }
  if (t >= B.reach && t < B.yank) {
    const p = ease(t, B.reach, B.reach + 700);
    const pie = pieAt(t);
    const to = pie && pie.where === 'line' ? local([pie.x - 4, pie.y + 1]) : [11, -11];
    const reachTo = [Math.min(15, to[0]), Math.max(-17, Math.min(-3, to[1]))];
    o.hand = [lerp(9, reachTo[0], p), lerp(-6, reachTo[1], p)];
    o.wide = true;
    o.mouth = t >= B.chomp - 400 ? 1.5 : 0.7;
    if (t >= B.chomp) { o.wide = true; o.hand = [4, -1]; o.back = [-5, -3]; o.mouth = 0; }
  }
  if (!m.aboard) {
    o.wide = true;
    if (t < B.haul) {
      o.flail = t / 70;
      o.hand = [Math.cos(t / 80) * 8 + 3, -13 + Math.sin(t / 80) * 7];
      o.back = [Math.cos(t / 95 + 2) * 7 - 2, -12 + Math.sin(t / 95 + 2) * 7];
    } else if (t < B.gift) {
      o.hang = 1;
      o.flail = t / 300;
      o.hand = [11, -18];
      o.back = [-9, -17];
    } else {
      o.wide = false;
      o.flail = t < B.fling ? 0 : t / 120;
      o.hand = [12, -5];
      o.back = [-6, -10];
    }
  }
  if (t >= B.land && t < 34900) {
    const pie = pieAt(t);
    if (pie) o.hand = local([pie.x, pie.y + 3]);
    o.wide = t < B.hat + 150;
    o.shut = (t > 31850 && t < 32200) || (t > 33250 && t < 33600);
    // A courteous tip of the hat, with the free hand.
    const tip = ease(t, B.tip + 150, B.tip + 400) * (1 - ease(t, B.tip + 650, B.tip + 900));
    o.back = [lerp(-2, 4, tip), lerp(-2, -18, tip)];
  }
  return o;
}

function drawMan(t) {
  const m = manAt(t);
  const o = manPose(t);
  const h = hatAt(t);
  const lift = bump(t, B.tip + 150, B.tip + 900) * 3;
  stamp(() => {
    man(m.x, m.y, m.rot, o);
    if (!h.loose) hat(h.x + Math.sin(m.rot) * lift, h.y - lift, h.rot);
  });
  if (h.loose) stamp(() => hat(h.x, h.y, h.rot));
}

// The catfish, facing left. Coordinates are its own, centred on the body.
function catfish(x, y, rot, o = {}) {
  const s = o.s ?? 1;
  const t = o.t ?? 0;
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s, y + (lx * n + ly * c) * s];
  const O = (lx, ly, rx, ry, ink, r = 0) => oval(...P(lx, ly), rx * s, ry * s, ink, rot + r);
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r * s, ink);
  const swish = Math.sin(t / 190) * 2.5;
  const q = o.squash ?? 0;
  // Tail.
  C([10, 1], [17, 0 + swish * 0.4], 2.6, SOFT);
  poly([P(15, swish * 0.4), P(23, -7 + swish), P(20, swish * 0.7), P(23, 7 + swish)], SOFT);
  C([17, swish * 0.4], [21, -4 + swish], 0.4, MID);
  // Dorsal fin.
  poly([P(-1, -7), P(6, -13), P(9, -5)], LOW);
  // Body and belly.
  O(0, q, 14, 8.5 - q * 2, SOFT);
  O(-2, 3 + q, 11, 4.5, MID);
  O(-4, 5 + q, 7, 1.8, HOT);
  for (let k = 0; k < 7; k++) C([2 + (k % 4) * 2.6, -4 + Math.floor(k / 4) * 3], [2 + (k % 4) * 2.6, -4 + Math.floor(k / 4) * 3], 0.3, LOW);
  C([-2, -3], [0, 3], 0.5, LOW);
  // Mouth.
  if (o.happy) { C([-14, 1], [-9, 3.5], 0.5, BG); C([-9, 3.5], [-7, 2], 0.3, BG); }
  else C([-14, 2.5], [-7, 2], 0.5, BG);
  // Eye and brow.
  O(-7.5, -3.5 + q, 3, 3, GLINT);
  C([-8.5, -3.2 + q], [-8.5, -3.2 + q], 1.1, BG);
  if (o.cross) C([-12, -8], [-4, -5.4], 0.8, BG);
  else C([-11, -7.6], [-4.5, -7.8], 0.6, HOT);
  // Long whiskers, always moving.
  for (const [sy, len, ph] of [[0.5, 11, 0], [3.5, 9, 1.7]]) {
    let prev = P(-13, sy);
    for (let k = 1; k <= len; k++) {
      const now = P(-13 - k * 0.55 + (k > 4 ? (k - 4) * 0.2 : 0), sy + k * 0.75 + Math.sin(t / 260 + k * 0.55 + ph) * k * 0.12);
      line(prev[0], prev[1], now[0], now[1], GLINT);
      prev = now;
    }
  }
  // A well-loved bucket hat.
  const lift = (o.tip ?? 0) * 4;
  C([-11, -8 - lift + q * 3], [3, -8.6 - lift + q * 3], 0.8, HOT);
  poly([P(-8, -9 - lift + q * 3), P(-6, -13 - lift + q * 3), P(0, -13.4 - lift + q * 3), P(2, -9 - lift + q * 3)], MID);
  C([-7, -10 - lift + q * 3], [1, -10.4 - lift + q * 3], 0.4, BG);
  C([-2, -12 - lift + q * 3], [-2, -12 - lift + q * 3], 0.7, GLINT);
  // Pectoral fin, which does duty as an arm.
  const arm = o.arm ?? [-2, 9];
  C([1, 3], arm, 1.9, MID);
  C(arm, arm, 2.2, HOT);
}

// Where the catfish's rod is, and where its line goes.
export function fishRodAt(t) {
  if (t < B.flick - 300 || t >= B.gift) return null;
  const f = fishAt(t);
  const [ang] = keys([
    [B.flick - 300, -0.9], [B.flick, -0.35], [B.flick + 450, -2.2], [B.pie + 600, -1.9], [B.chomp - 100, -1.95],
    [B.chomp + 200, -1.55], [B.yank, -0.8], [B.splash + 300, -2.6], [21500, -2.2], [22200, -2.75], [B.haul, -2.2],
    [B.pose, -1.9], [B.back, -1.9], [B.gift, -2.5],
  ], t);
  const base = [f.x - 3, f.y + 7];
  const bend = (t >= B.chomp && t < B.haul ? 4 + Math.sin(t / 60) * 1.4 : t >= B.pose && t < B.back ? 3 : 0);
  return { base, tip: [base[0] + Math.cos(ang) * 22, base[1] + Math.sin(ang) * 22 + bend], bend };
}

export function lineEndAt(t) {
  if (!fishRodAt(t)) return null;
  if (t >= B.pose && t < B.back) {
    const [x, y] = manPoint(t, 1, 12);
    return { x, y };
  }
  const p = pieAt(t);
  return p && (p.where === 'line' || p.where === 'mouth') ? { x: p.x, y: p.y } : null;
}

function rodAndLine(base, tip, bend, end, ink, sag = 0) {
  const mid = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2 - bend * 0.75];
  let prev = base;
  for (let i = 1; i <= 12; i++) {
    const p = i / 12;
    const now = [
      (1 - p) ** 2 * base[0] + 2 * p * (1 - p) * mid[0] + p * p * tip[0],
      (1 - p) ** 2 * base[1] + 2 * p * (1 - p) * mid[1] + p * p * tip[1],
    ];
    line(prev[0], prev[1] + 1, now[0], now[1] + 1, BG);
    line(prev[0], prev[1], now[0], now[1], ink);
    prev = now;
  }
  px(tip[0], tip[1], GLINT);
  if (!end) return;
  prev = tip;
  for (let i = 1; i <= 16; i++) {
    const p = i / 16;
    const now = [lerp(tip[0], end[0], p), lerp(tip[1], end[1], p) + Math.sin(Math.PI * p) * sag];
    line(prev[0], prev[1], now[0], now[1], now[1] < SEA ? GLINT : HOT);
    prev = now;
  }
}

function drawMansTackle(t) {
  const rod = rodAt(t);
  const l = lureAt(t);
  const loose = rod.held < 0.5;
  const sag = t > B.plop && t < B.tug ? 1.5 : 0;
  rodAndLine(rod.base, rod.tip, rod.bend, loose && t > B.reach + 500 && t < 34900 ? [rod.tip[0] + 1, rod.tip[1] + 6] : [l.x, l.y], MID, sag);
  if (!loose && !(t >= B.tug + 200 && t < B.toss)) {
    // Hook, and the worm until the boot takes it.
    px(l.x, l.y + 1, GLINT);
    px(l.x - 1, l.y + 2, GLINT);
    if (t < B.tug) for (let k = 0; k < 4; k++) px(l.x - 1 + Math.sin(t / 130 + k) * 1.2, l.y + 2 + k, HOT);
  }
}

function boot(x, y, rot) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + lx * c - ly * n, y + lx * n + ly * c];
  cap(...P(-1, -3), ...P(-1, 2), 2, SOFT);
  cap(...P(-1, 2), ...P(4, 2.5), 1.6, SOFT);
  line(...P(-3, -4), ...P(1, -4), HOT);
  line(...P(-3, 4.5), ...P(5, 4.5), BG);
  px(...P(0, -1), GLINT);
  px(...P(0, 1), GLINT);
}

function pie(x, y, size, hot, t) {
  const w = 7 * (0.45 + size * 0.55);
  stamp(() => {
    // Domed crust with steam slits, a fluted rim, a tin dish.
    oval(x, y - 0.5, w - 1, 3.6 * size, HOT);
    for (let k = -1; k <= 1; k++) line(x + k * 3 - 1, y - 1, x + k * 3 + 1, y - 2.5 * size, LOW);
    for (let i = -Math.round(w); i <= Math.round(w); i++) {
      px(x + i, y, GLINT);
      if (i & 1) px(x + i, y - 1, GLINT);
    }
    poly([[x - w, y + 1], [x + w, y + 1], [x + w - 2.5, y + 4], [x - w + 2.5, y + 4]], SOFT);
    line(x - w + 2, y + 2, x + w - 2, y + 2, MID);
  });
  if (!hot) return;
  for (let s = -1; s <= 1; s++) {
    if (y - 4 < SEA) {
      for (let k = 0; k < 8; k++) {
        const yy = y - 6 - k;
        const xx = x + s * 4 + Math.sin(k * 0.8 - t / 160) * 1.3;
        if (thr(Math.round(xx), Math.round(yy)) > k / 11) px(xx, yy, GLINT);
      }
    } else {
      // Under water the heat comes off it as little bubbles.
      const p = frac(t / 700 + s / 3);
      const yy = y - 5 - p * 10;
      if (yy > SEA + 1) ring(x + s * 4 + Math.sin(p * 9) * 1.5, yy, 0.8, 0.8, p < 0.5 ? GLINT : HOT);
    }
  }
}

function minnow(x, y, dir, ink, t, ph = 0) {
  const flick = Math.sin(t / 70 + ph) > 0 ? 1 : -1;
  stamp(() => {
    oval(x, y, 3.6, 2, ink);
    poly([[x - dir * 2, y], [x - dir * 7, y - 2.6 + flick * 0.5], [x - dir * 7, y + 2.6 + flick * 0.5]], ink);
    line(x - dir, y - 3, x + dir, y - 2, ink);
    px(x + dir * 2, y - 0.6, BG);
    px(x + dir * 3, y + 0.8, BG);
  });
}

function drawMinnows(t) {
  // The first one inspects the worm and finds it beneath him.
  if (t > B.plop + 300 && t < 5600) {
    const [x, y] = keys([[B.plop + 300, 56, 52], [B.sniff, 80, 48], [B.sniff + 500, 82, 48], [B.sniff + 700, 80, 48], [B.snub, 82, 49], [4300, 82, 49], [5500, 28, 55]], t);
    const dir = t < B.snub + 100 ? 1 : -1;
    minnow(x, y, dir, HOT, t);
    if (t > B.snub - 350 && t < B.snub + 150) text('?', x + 3, y - 9, HOT);
  }
  // Spectators for the fight and the weigh-in.
  const show = ease(t, 20600, 21600) * (1 - ease(t, B.fling, B.fling + 900));
  if (show > 0) {
    [[30, 44, 0], [40, 54, 2], [53, 47, 4], [150, 55, 1], [66, 55, 3]].forEach(([hx, hy, ph], i) => {
      const dir = hx < 110 ? 1 : -1;
      const x = hx - dir * 60 * (1 - show);
      const hop = t > B.pose ? Math.abs(Math.sin(t / 130 + ph)) * 3 : Math.sin(t / 220 + ph) * 1.5;
      minnow(x, hy - hop, dir, i % 2 ? MID : HOT, t, ph);
    });
  }
}

function crab(x, y, t, flash) {
  stamp(() => {
    for (const k of [-4, -2, 2, 4]) line(x + k * 0.8, y + 1, x + k * 1.4, y + 4, MID);
    oval(x, y, 4.5, 2.5, MID);
    for (const k of [-2, 2]) {
      line(x + k, y - 2, x + k, y - 4, MID);
      px(x + k, y - 4, GLINT);
    }
    // The camera.
    rect(x + 4, y - 6, 8, 5, SOFT);
    rect(x + 4, y - 6, 8, 1, HOT);
    rect(x + 6, y - 8, 3, 2, MID);
    disc(x + 9, y - 3.5, 1.4, flash ? GLINT : BG);
    line(x + 3, y - 1, x + 5, y - 3, HOT);
  });
}

function drawCrab(t) {
  const [x] = keys([[22600, -16], [B.pose, 62], [B.back, 62], [29200, -16]], t);
  if (x < -12) return;
  crab(x, 55 - Math.abs(Math.sin(x * 0.9)) * (t < B.pose || t > B.back ? 1.5 : 0), t, t >= B.flash - 100 && t < B.photo);
}

function drawDeepEye(t) {
  const e = deepEyeAt(t);
  // To anyone who doesn't know better it is simply a large rock.
  oval(36, 62, 23, 8, DEEP);
  ring(36, 62, 23, 8, SHADE, 2);
  line(23, 58, 49, 58, SHADE);
  if (e.open <= 0.02) return;
  const ry = 5.6 * e.open;
  for (let dx = -15; dx <= 15; dx++) {
    const half = ry * (1 - (dx / 15) ** 2);
    const top = Math.round(57 - half);
    const bottom = Math.round(57 + half * 0.8);
    for (let y = top; y <= bottom; y++) {
      const off = dx - e.look * 5;
      const iris = Math.hypot(off, (y - 57) * 1.1);
      const slit = Math.abs(off) < 1.3 - Math.abs(y - 57) * 0.12;
      px(36 + dx, y, iris < 5.5 ? (slit ? BG : iris < 3.5 ? GLINT : HOT) : SHADE);
    }
    // Lids as heavy as ledges of stone.
    px(36 + dx, top - 1, BG);
    px(36 + dx, top - 2, SOFT);
    px(36 + dx, top - 3, LOW);
    px(36 + dx, bottom + 1, BG);
    px(36 + dx, bottom + 2, LOW);
  }
  px(38 + e.look * 5, 56, GLINT);
  // Anything small nearby has an opinion.
  if (e.open > 0.4) for (let i = 0; i < 5; i++) {
    const p = frac(t / 600 + i / 5);
    ring(20 + i * 8 + Math.sin(p * 8), 50 - p * 16, 0.8, 0.8, p < 0.5 ? HOT : SOFT);
  }
}

function drawFish(t) {
  const f = fishAt(t);
  if (!f.visible) return;
  const rod = fishRodAt(t);
  let arm = [-2, 9 + Math.sin(t / 200)];
  const p = pieAt(t);
  if (p && p.where === 'fin') arm = [-12, 6];
  if (rod) arm = [-4, 8];
  const tip = f.hatTip;
  if (tip > 0) arm = [lerp(arm[0], -3, tip), lerp(arm[1], -13, tip)];
  if (t >= B.pose && t < B.back) arm = [-5, 8];
  // The rock it fishes from.
  if (t >= B.arrive && t < 31000) stamp(() => {
    oval(134, 60, 13, 4.5, SHADE);
    line(124, 58, 142, 57, LOW);
  });
  stamp(() => catfish(f.x, f.y, f.rot, { t, arm, tip, squash: f.squash, happy: f.happy, cross: f.cross }));
  if (rod) {
    const to = lineEndAt(t);
    const end = to ? [to.x, to.y] : null;
    rodAndLine(rod.base, rod.tip, rod.bend, end, GLINT, t < B.chomp && t > B.pie ? 1.5 : 0);
  }
  if (t >= B.bonk && t < B.glare) {
    // Seeing stars.
    for (let i = 0; i < 3; i++) {
      const a = t / 90 + (i * TAU) / 3;
      const x = f.x - 5 + Math.cos(a) * 11;
      const y = f.y - 17 + Math.sin(a) * 2.5;
      px(x, y, GLINT);
      px(x - 1, y, HOT);
      px(x + 1, y, HOT);
      px(x, y - 1, HOT);
      px(x, y + 1, HOT);
    }
  }
}

function drawEffects(t) {
  splash(t, B.plop, 90, 0.45);
  splash(t, B.tug, 90, 0.35);
  splash(t, B.bootIn, 117, 0.7);
  splash(t, B.flick + 700, 91, 0.6);
  splash(t, B.splash - 150, 92, 1.7);
  splash(t, B.breach, 82, 1.3);
  splash(t, B.splash + 600, 72, 0.3);
  splash(t, B.rise + 450, 96, 0.55);
  splash(t, B.sink + 350, 101, 0.45);
  if (t >= B.doze + 300 && t < B.tug) {
    for (let i = 0; i < 3; i++) {
      const p = frac((t - B.doze) / 900 - i / 3);
      if (t - B.doze - 300 < i * 300) continue;
      text('Z', 52 + p * 13, 7 - p * 8, p < 0.5 ? GLINT : HOT);
    }
  }
  if (t >= B.tug && t < B.tug + 600) text('!', 55, 0, GLINT);
  if (t >= B.chomp && t < B.yank) {
    text('!', 40, 0, GLINT);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      const r = 5 + span(t, B.chomp, B.chomp + 400) * 9;
      const p = pieAt(t);
      if (t < B.chomp + 400) line(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.8, p.x + Math.cos(a) * (r + 3), p.y + Math.sin(a) * (r + 3) * 0.8, GLINT);
    }
  }
  // The fight stirs up the whole lake.
  if (t >= B.fight && t < B.haul) {
    const m = manAt(t);
    for (let i = 0; i < 12; i++) {
      const p = frac(t / 520 + noise(i, 40));
      const a = noise(i, 41) * TAU;
      const x = m.x + Math.cos(a) * (5 + p * 15);
      const y = m.y - 6 + Math.sin(a) * (3 + p * 8) - p * 7;
      if (y > SEA + 1) ring(x, y, p > 0.5 ? 1.2 : 0.4, p > 0.5 ? 1.2 : 0.4, p < 0.6 ? HOT : SOFT, 1);
    }
  }
}

function drawLake(t) {
  drawSky(t);
  drawWater(t);
  drawSurface(t);
  drawDeepEye(t);
  drawCrab(t);
  drawMinnows(t);
  drawFish(t);
  const m = manAt(t);
  const p = pieAt(t);
  if (m.aboard) {
    drawMan(t);
    drawBoat(t);
    drawMansTackle(t);
  } else {
    drawBoat(t);
    drawMansTackle(t);
    drawMan(t);
    const rod = fishRodAt(t);
    const to = lineEndAt(t);
    if (rod && to) line(rod.tip[0], rod.tip[1], to.x, to.y, GLINT);
  }
  const b = bootAt(t);
  if (b) stamp(() => boot(b.x, b.y, b.rot));
  if (p) pie(p.x, p.y, p.size, p.hot, t);
  drawEffects(t);
}

// ---- close-ups ------------------------------------------------------------------

function bars() {
  rect(0, 0, W, 6, BG);
  rect(0, 58, W, 6, BG);
}

// The catfish is not amused.
function cuGlare(t) {
  const p = span(t, B.glare, B.glare + 1100);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(0.7 + 1.3 * (1 - y / H) + thr(x, y) * 0.9);
  for (let i = 0; i < 10; i++) {
    const q = frac(noise(i, 60) + p * 0.6);
    ring(noise(i, 61) * W, 60 - q * 55, 1 + (i % 2), 1 + (i % 2), SOFT, 1);
  }
  const lid = ease(t, B.glare + 250, B.glare + 650);
  stamp(() => {
    oval(80, 46, 62, 30, SOFT);
    oval(80, 58, 50, 17, MID);
    for (let i = 0; i < 26; i++) disc(40 + noise(i, 62) * 80, 24 + noise(i, 63) * 12, 0.6, LOW);
    for (const [ex, d] of [[53, 1], [107, -1]]) {
      oval(ex, 33, 15, 11, GLINT);
      disc(ex + d * 3, 35, 5, BG);
      disc(ex + d * 4.5, 33.5, 1.2, GLINT);
      // Heavy lids closing to a slit.
      poly([[ex - 17, 20], [ex + 17, 20], [ex + 17, 22 + lid * (d > 0 ? 8 : 12)], [ex - 17, 22 + lid * (d > 0 ? 12 : 8)]], SOFT);
      line(ex - 16, 22 + lid * (d > 0 ? 12 : 8), ex + 16, 22 + lid * (d > 0 ? 8 : 12), BG);
    }
    cap(36, 19 + lid * 4, 69, 25 + lid * 5, 1.8, BG);
    cap(124, 19 + lid * 4, 91, 25 + lid * 5, 1.8, BG);
    // Mouth, turned firmly down.
    cap(48, 55, 66, 50, 1.2, BG);
    cap(66, 50, 94, 50, 1.2, BG);
    cap(94, 50, 112, 55, 1.2, BG);
    for (const d of [-1, 1]) {
      let prev = [80 + d * 30, 50];
      for (let k = 1; k <= 16; k++) {
        const now = [80 + d * (30 + k * 2.8), 50 - Math.sin(k / 4.5) * 5 + k * 0.5 + Math.sin(t / 120 + k / 2) * 1.2];
        cap(prev[0], prev[1], now[0], now[1], 0.8, GLINT);
        prev = now;
      }
    }
    // Hat, with a lump rising under it.
    oval(80, 17, 52, 3, HOT);
    poly([[46, 16], [56, 2], [104, 2], [114, 16]], MID);
    disc(93, 7, 3 + 4 * easeOut(span(t, B.glare, B.glare + 500)), MID);
    rect(49, 11, 62, 3, BG);
    disc(66, 8, 2, GLINT);
    ring(66, 8, 3.5, 3.5, HOT, 2);
  });
  bars();
}

// The man catches the scent.
function cuFace(t) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(1.5 + 1.6 * (y / H) + thr(x, y) * 0.9);
  const open = ease(t, B.face + 350, B.face + 600);
  const sniff = Math.max(bump(t, B.face + 50, B.face + 230), bump(t, B.face + 250, B.face + 430));
  stamp(() => {
    // Face.
    oval(64, 32, 31, 26, HOT);
    // Beard.
    oval(66, 54, 34, 14, GLINT);
    for (let i = 0; i < 26; i++) line(38 + i * 2.2, 50 + noise(i, 66) * 4, 37 + i * 2.2, 56 + noise(i, 67) * 6, MID);
    // Eyes.
    for (const ex of [50, 76]) {
      if (open < 0.1) cap(ex - 7, 26, ex + 7, 26, 0.7, BG);
      else {
        oval(ex, 26, 7.5, 7 * open, GLINT);
        ring(ex, 26, 8, 7.5 * open, BG);
        disc(ex + 3, 26, 3 * open, BG);
        disc(ex + 4, 25, 0.8, GLINT);
      }
      cap(ex - 7, 16 - open * 3, ex + 7, 15 - open * 4, 1.4, SOFT);
    }
    // A large, working nose.
    oval(72, 37 - sniff * 2, 9 + sniff, 6.5 + sniff, MID);
    oval(70, 35 - sniff * 2, 4, 2.5, HOT);
    disc(76, 40 - sniff * 2, 1.2 + sniff * 1.2, BG);
    // Moustache, and a tongue when the eyes open.
    cap(52, 47, 70, 43, 3, GLINT);
    cap(70, 43, 90, 47, 3, GLINT);
    if (open > 0.5) {
      oval(70, 52, 8, 3, BG);
      cap(72, 53, 78, 56 + Math.sin(t / 90), 2.4, MID);
    }
    // Hat brim.
    cap(24, 11, 110, 9, 2.6, MID);
    poly([[38, 8], [46, 0], [88, 0], [96, 8]], SOFT);
    rect(40, 5, 55, 2, GLINT);
  });
  // The aroma: one fat ribbon from the pie straight up his nose.
  for (let x = 140; x > 80; x--) {
    const q = (140 - x) / 60;
    const y = lerp(40, 38, q) + Math.sin(x / 7.5 + t / 110) * 6 * Math.sin(Math.PI * q);
    const thick = 1.5 + 2.5 * Math.sin(Math.PI * q);
    for (let k = -Math.round(thick); k <= Math.round(thick); k++) {
      if (thr(x, Math.round(y + k)) < 1 - Math.abs(k) / (thick + 0.6)) px(x, y + k, GLINT);
    }
  }
  for (let i = 0; i < 6; i++) {
    const p = frac(t / 800 + i / 6);
    const x = lerp(140, 86, p);
    const y = 40 + (i % 2 ? -1 : 1) * (7 + (i % 3) * 3) * Math.sin(Math.PI * p);
    px(x, y, GLINT);
    px(x - 1, y, HOT);
    px(x + 1, y, HOT);
    px(x, y - 1, HOT);
    px(x, y + 1, HOT);
  }
  pie(147, 42, 1.4, false, t);
  bars();
}

// The catch, strung up by the ankles and facing the camera.
function portraitCatch(x, T, t) {
  const drift = Math.sin(t / 420) * 0.8;
  stamp(() => {
    // Arms dangling, one still not letting go of the pie.
    cap(x - 5, T + 27, x - 14 - drift, T + 40, 1.5, MID);
    cap(x + 4, T + 27, x + 14 - drift, T + 39, 1.5, MID);
    disc(x - 14 - drift, T + 41, 2, HOT);
    disc(x + 14 - drift, T + 40, 2, HOT);
    // One leg held by the line, the other doing as it likes.
    cap(x - 1, T + 17, x, T + 6, 2.2, SOFT);
    cap(x + 3, T + 17, x + 12, T + 12, 2.2, SOFT);
    cap(x + 12, T + 12, x + 17, T + 18, 1.9, SOFT);
    cap(x, T + 5, x + 4, T + 4, 1.8, HOT);
    cap(x + 17, T + 18, x + 21, T + 16, 1.8, HOT);
    // Jersey.
    cap(x, T + 19, x - 1, T + 27, 5, MID);
    cap(x - 5, T + 18, x + 4, T + 18, 1, LOW);
    line(x - 4, T + 23, x + 3, T + 23, HOT);
  });
  stamp(() => {
    // Upside down: beard first, then the mouth, the nose and two round eyes.
    disc(x - 1, T + 38, 7, HOT);
    oval(x - 1, T + 32, 7, 3.5, GLINT);
    for (let k = -5; k <= 5; k += 2) px(x - 1 + k, T + 28 + Math.abs(k) / 3, GLINT);
    line(x - 3, T + 34, x + 1, T + 34, BG);
    oval(x - 1, T + 37, 2, 1.6, MID);
    for (const ex of [x - 4, x + 2]) {
      disc(ex, T + 41, 2, GLINT);
      px(ex, T + 41, BG);
      line(ex - 1, T + 44, ex + 1, T + 44, LOW);
    }
  });
  pie(x - 18 - drift, T + 40, 0.6, false, t);
  stamp(() => hat(x + 12, T + 46 + Math.sin(t / 300) * 0.6, Math.PI + 0.2));
}

// The photograph.
function cuPhoto(t) {
  const local = t - B.photo;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(0.4 + thr(x, y) * 0.8);
  const drop = Math.round(lerp(-5, 0, easeOut(span(local, 0, 350))));
  const L = 26;
  const R = 134;
  const T = 2 + drop;
  // White card, dark print.
  rect(L + 3, T + 3, R - L, 59, BG);
  rect(L, T, R - L, 59, GLINT);
  for (let y = T + 3; y < T + 49; y++) {
    for (let x = L + 3; x < R - 3; x++) {
      const burst = Math.sin(Math.atan2(y - (T + 28), x - 80) * 14 + local / 600) > 0.25 ? 0.9 : 0;
      px(x, y, Math.floor(1.4 + burst + thr(x, y) * 0.7));
    }
  }
  const sway = Math.sin(t / 420) * 1.2;
  // Proud as can be, holding the catch up by the line.
  stamp(() => catfish(62, T + 31, 0.0, { t, s: 1.15, happy: true, arm: [10, -3] }));
  line(73, T + 28, 110 + sway * 0.2, T + 5, GLINT);
  line(72, T + 29, 78, T + 25, MID);
  portraitCatch(110 + sway, T, t);
  // Drips.
  for (let i = 0; i < 4; i++) {
    const p = frac(t / 700 + i / 4);
    const y = T + 22 + p * 24;
    if (y < T + 48) px(119 + i * 3, y, p < 0.5 ? GLINT : HOT);
  }
  // Tape and corners.
  for (const [cx, cy] of [[L, T], [R - 9, T]]) for (let k = 0; k < 9; k++) px(cx + k, cy + (cx === L ? 8 - k : k), MID);
  const words = 'PERSONAL BEST';
  text(words, Math.round(80 - (words.length * 4 - 1) / 2), T + 52, BG);
  // The flash, fading.
  const f = 1 - span(local, 0, 300);
  if (f > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < f) buf[y * W + x] = GLINT;
}

// ---- the scene ------------------------------------------------------------------

function drawFishermanScene(ctx, state, time) {
  const t = ((time % D) + D) % D;
  buf.fill(0);
  const act = actAt(t);
  if (act === 'glare') cuGlare(t);
  else if (act === 'face') cuFace(t);
  else if (act === 'photo') cuPhoto(t);
  else {
    drawLake(t);
    const f = span(t, B.flash, B.photo);
    if (t >= B.flash && t < B.photo) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < f) buf[y * W + x] = GLINT;
  }
  flush(ctx);
}

export const FISHERMAN_SCENE = {
  name: 'the-fisherman',
  label: 'The Fisherman',
  durationMs: FISHERMAN_DURATION_MS,
  stillAtMs: 26200,
  fade: 1,
  draw: drawFishermanScene,
};
