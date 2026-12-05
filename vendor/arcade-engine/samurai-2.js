// The Samurai 2: "The Other Side of the Water".
//
// The swordsman from the bridge walks out across a still lake under a full moon.
// He bows. His reflection does not. It draws first, climbs out of the water as a
// man made of night, and they fight: on the surface, then high across the face
// of the moon. When the swordsman drives the blade into the lake the whole world
// turns over on its waterline, and on the other side, where koi swim through the
// air beneath a black sun, the two of them lift their swords together and paint a
// single circle, half above the water and half below. The circle becomes the
// moon. The lake is only a lake again, and the swordsman walks on, though his
// reflection lingers just long enough to bow to whoever is watching.
//
// Every frame is a pure function of loop time. The scene composes into its own
// 160x64 index buffer, which is what lets the water mirror, ripple and turn the
// world over, then flushes it as plain integer fillRect runs.

const W = 160;
const H = 64;
const TAU = Math.PI * 2;
const SHORE = 40; // the row the figures stand on

// Phosphor ramp, dark to bright.
const RAMP = ['#03140a', '#052713', '#073817', '#0a5c22', '#0d8a28', '#00b52a', '#00ff00', '#b4ffb4'];
const BG = 0;
const DEEP = 1;
const SHADE = 2;
const LOW = 3;
const SOFT = 4;
const MID = 5;
const HOT = 6;
const GLINT = 7;

export const SAMURAI_2_DURATION_MS = 32000;
const D = SAMURAI_2_DURATION_MS;

export const SAMURAI_2_BEATS = Object.freeze({
  arrive: 400, halt: 5000, bow: 5700, wrong: 6500, draws: 8200, closeUp: 10200,
  rise: 11800, clash1: 13600, clash2: 14400, lock: 15150, leap: 16000, apex: 16650,
  land: 17400, plunge: 18650, turn: 19300, other: 20900, enso: 22700, closed: 24900,
  bowBoth: 25300, turnBack: 26600, home: 28000, leave: 29100, linger: 30000, gone: 31750,
});
const B = SAMURAI_2_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
// A sine that completes a whole number of cycles per loop, so the seam is exact.
const wave = (t, cycles, phase = 0) => Math.sin(TAU * ((t * cycles) / D + phase));

// ---- pixel buffers ------------------------------------------------------

const screen = new Uint8Array(W * H);
const world = new Uint8Array(W * H);
const layer = new Int8Array(W * H);

const surface = (buf) => ({
  buf,
  set(x, y, ink) {
    const a = Math.round(x);
    const b = Math.round(y);
    if (a >= 0 && a < W && b >= 0 && b < H) buf[b * W + a] = ink;
  },
  get(x, y) {
    return x >= 0 && x < W && y >= 0 && y < H ? buf[y * W + x] : -1;
  },
});

function box(s, x, y, w, h, ink) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  for (let j = 0; j < Math.round(h); j++) for (let i = 0; i < Math.round(w); i++) s.set(x0 + i, y0 + j, ink);
}

function line(s, x0, y0, x1, y1, ink, thick = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    const y = lerp(y0, y1, i / n);
    for (let k = 0; k < thick; k++) s.set(x + (steep ? k : 0), y + (steep ? 0 : k), ink);
  }
}

function oval(s, cx, cy, rx, ry, ink) {
  for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
    const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) * (y - cy)) / (ry * ry + 0.6)));
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) s.set(x, y, ink);
  }
}

function ring(s, cx, cy, rx, ry, ink, keep = null) {
  const n = Math.max(16, Math.round(Math.max(rx, ry) * 7));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    if (!keep || keep(i, a)) s.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, ink);
  }
}

function poly(s, pts, ink) {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.round(Math.min(...ys)); y <= Math.round(Math.max(...ys)); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x <= Math.round(xs[i + 1]); x++) s.set(x, y, ink);
  }
  for (let i = 0; i < pts.length; i++) line(s, ...pts[i], ...pts[(i + 1) % pts.length], ink);
}

function flush(ctx, buf) {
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

// ---- the swordsman ------------------------------------------------------

// A pose, facing right. Offsets: feet from the hips, hands from the shoulders.
// `sword` is the blade angle (0 forward, negative up); null means sheathed.
const POSE = {
  x: 0, f: 1, lift: 0, drop: 0, lean: 0, bow: 0, footA: -4, footB: 4,
  hx: 4, hy: 7, ox: -4, oy: 7, sword: null, tilt: 0,
};
const pose = (o) => ({ ...POSE, ...o });

const NUMERIC = ['x', 'lift', 'drop', 'lean', 'bow', 'footA', 'footB', 'hx', 'hy', 'ox', 'oy', 'tilt'];

// Keyframed poses. Each key may override only what changes.
function keyed(keys) {
  let carry = POSE;
  const full = keys.map(([t, o, curve]) => {
    carry = { ...carry, ...o };
    return [t, carry, curve ?? easeIO];
  });
  return (t) => {
    if (t <= full[0][0]) return full[0][1];
    for (let i = 1; i < full.length; i++) {
      if (t > full[i][0]) continue;
      const [t0, a] = full[i - 1];
      const [t1, b, curve] = full[i];
      const p = curve((t - t0) / (t1 - t0));
      const out = { ...(p < 0.5 ? a : b) };
      for (const k of NUMERIC) out[k] = lerp(a[k], b[k], p);
      if (a.sword !== null && b.sword !== null) out.sword = lerp(a.sword, b.sword, p);
      return out;
    }
    return full[full.length - 1][1];
  };
}

const linear = (p) => p;

function walking(x, t, stride = 175) {
  const s = Math.sin(t / stride);
  return pose({ x, drop: Math.abs(s) > 0.75 ? 0 : 1, lean: 1, footA: -1 - s * 5, footB: 1 + s * 5, hx: 4 - s * 2, hy: 7, ox: -4 + s * 2 });
}

const STANCE = { drop: 3, lean: 2, footA: -8, footB: 7, hx: 5, hy: 5, ox: 2, oy: 7 };

const duelHero = keyed([
  [B.rise, { x: 52, drop: 2, lean: 1, footA: -7, footB: 6, hx: 3, hy: 6, ox: 1, oy: 7 }],
  [12600, { ...STANCE }],
  [12900, { sword: 0.55, hx: 7, hy: 4, ox: 5, oy: 5 }],
  [13250, { x: 54, sword: -2.2, hx: -1, hy: -4, ox: -2, oy: -3 }],
  [B.clash1, { x: 60, lean: 4, sword: -0.15, hx: 9, hy: 3, ox: 6, oy: 4, footA: -9, footB: 8 }],
  [13950, { x: 51, lean: 0, sword: -1.1, hx: 5, hy: 1, ox: 3, oy: 2 }],
  [14150, { x: 52, sword: 0.9, hx: -3, hy: 7, ox: -4, oy: 7, drop: 5 }],
  [B.clash2, { x: 61, drop: 3, lean: 4, sword: -0.8, hx: 9, hy: 0, ox: 7, oy: 2 }],
  [14750, { x: 57, sword: -1.9, hx: 1, hy: -3, ox: 0, oy: -2, lean: 1 }],
  [B.lock, { x: 62, drop: 4, lean: 4, sword: -1.0, hx: 8, hy: 2, ox: 6, oy: 3, footA: -11, footB: 7 }],
  [15750, { x: 64, drop: 5, lean: 5, sword: -1.15 }],
  [15920, { x: 54, drop: 6, lean: 2, sword: 0.5, hx: 3, hy: 6, ox: 1, oy: 7 }],
  [B.leap + 60, { x: 55 }],
  [16420, { x: 62, lift: 9, drop: 0, lean: 3, footA: -7, footB: 3, sword: -2.5, hx: -2, hy: -4, ox: -3, oy: -3 }, linear],
  [B.apex, { x: 66, lift: 10, sword: -0.35, hx: 8, hy: 1, ox: 6, oy: 2, footA: -9, footB: -2 }],
  [16950, { x: 71, lift: 11, sword: 0.35, hx: 8, hy: 4, ox: 6, oy: 5 }, linear],
  [B.land, { x: 106, lift: 0, drop: 6, lean: 5, footA: -9, footB: 8, sword: 0.45, hx: 9, hy: 4, ox: -5, oy: 4 }, linear],
  [17750, { x: 108 }],
  // Turns about to face the twin again.
  [17751, { f: -1, x: 108, drop: 2, lean: 1, sword: -1.6, hx: 3, hy: -1, ox: 2, oy: 0 }],
  [18250, { x: 104, sword: -2.25, hx: -1, hy: -5, ox: -2, oy: -4, drop: 1 }],
  [B.plunge, { x: 96, drop: 6, lean: 5, footA: -10, footB: 7, sword: 1.38, hx: 7, hy: 2, ox: 5, oy: 2 }],
  [B.turn, {}],
]);

const duelTwin = keyed([
  [B.rise, { x: 108, f: -1, drop: 2, footA: -5, footB: 5, sword: 0.9, hx: 4, hy: 6, ox: -4, oy: 7 }],
  [12900, { ...STANCE, sword: -0.5 }],
  [13250, { x: 106, sword: -2.0, hx: 0, hy: -4, ox: -1, oy: -3 }],
  [B.clash1, { x: 100, lean: 4, sword: -0.15, hx: 9, hy: 3, ox: 6, oy: 4 }],
  [13950, { x: 108, lean: 0, sword: 0.8, hx: 3, hy: 6, ox: 1, oy: 6 }],
  [14150, { x: 107, sword: -2.4, hx: -2, hy: -4, ox: -3, oy: -3 }],
  [B.clash2, { x: 99, lean: 4, sword: -0.8, hx: 9, hy: 0, ox: 7, oy: 2 }],
  [14750, { x: 103, sword: 0.5, hx: 3, hy: 6, ox: 1, oy: 6, lean: 1 }],
  [B.lock, { x: 98, drop: 4, lean: 4, sword: -1.0, hx: 8, hy: 2, ox: 6, oy: 3, footA: -11, footB: 7 }],
  [15750, { x: 96, drop: 3, lean: 3, sword: -0.9 }],
  [15920, { x: 106, drop: 6, lean: 2, sword: 0.5, hx: 3, hy: 6, ox: 1, oy: 7 }],
  [B.leap + 60, { x: 105 }],
  [16420, { x: 98, lift: 9, drop: 0, lean: 3, footA: -7, footB: 3, sword: -2.5, hx: -2, hy: -4, ox: -3, oy: -3 }, linear],
  [B.apex, { x: 94, lift: 10, sword: -0.35, hx: 8, hy: 1, ox: 6, oy: 2, footA: -9, footB: -2 }],
  [16950, { x: 89, lift: 4, sword: 0.35, hx: 8, hy: 4, ox: 6, oy: 5 }, linear],
  [B.land, { x: 54, lift: 0, drop: 6, lean: 5, footA: -9, footB: 8, sword: 0.45, hx: 9, hy: 4, ox: -5, oy: 4 }, linear],
  [17750, { x: 52 }],
  [17751, { f: 1, x: 52, drop: 2, lean: 1, sword: -1.2, hx: 4, hy: 0, ox: 3, oy: 1 }],
  [18250, { x: 56, sword: -2.1, hx: 0, hy: -5, ox: -1, oy: -4 }],
  [B.plunge, { x: 62, drop: 5, lean: 4, footA: -10, footB: 7, sword: -0.25, hx: 8, hy: 2, ox: 6, oy: 3 }],
  [B.turn, {}],
]);

// The other side: two figures face each other and paint one circle.
const otherSide = (x, f) => keyed([
  [B.turn, { x, f, drop: 3, lean: 2, footA: -8, footB: 7, sword: -0.4, hx: 6, hy: 4, ox: 4, oy: 5 }],
  [21900, { drop: 0, lean: 0, footA: -4, footB: 4, sword: 1.2, hx: 5, hy: 7, ox: -4, oy: 7 }],
  [B.enso, { drop: 4, lean: 3, footA: -8, footB: 7, sword: 0.05, hx: 9, hy: 5, ox: 6, oy: 5 }],
  [23800, { drop: 2, sword: f < 0 ? -1.35 : 0.85, hx: 7, hy: f < 0 ? -1 : 8 }],
  [B.closed, { drop: 4, sword: f < 0 ? -0.1 : 0.1, hx: 9, hy: 5 }],
  [B.bowBoth, { drop: 0, lean: 0, footA: -3, footB: 3, sword: 1.45, hx: 4, hy: 8, ox: -4, oy: 7 }],
  [25800, { bow: 1, lean: 2 }],
  [26200, {}],
  [B.turnBack, { bow: 0, lean: 0 }],
]);
const otherHero = otherSide(130, -1);
const otherTwin = otherSide(30, 1);

// Where the swordsman is, for every act that has one.
export function heroAt(t) {
  if (t < B.arrive || t >= B.gone) return null;
  if (t < B.halt) {
    const p = span(t, B.arrive, B.halt);
    const x = lerp(-14, 52, p);
    const settle = ease(t, B.halt - 450, B.halt);
    const w = walking(x, t - B.halt);
    const s = pose({ x });
    for (const k of NUMERIC) if (k !== 'x') w[k] = lerp(w[k], s[k], settle);
    return w;
  }
  if (t < B.rise) {
    return keyed([
      [B.halt, { x: 52 }],
      [B.bow, {}],
      [6150, { bow: 1, lean: 3, hx: 3, hy: 8, ox: -2, oy: 8 }],
      [6750, {}],
      [7050, { bow: 0, lean: 0, hx: 4, hy: 7, ox: -4, oy: 7 }],
      // A start: something in the water is not copying.
      [7650, { tilt: 1, lean: -1 }],
      [7850, { x: 49, lean: -3, tilt: 0, footA: -7, footB: 4, hx: 7, hy: 0, ox: -7, oy: 1 }],
      [B.draws + 500, {}],
      [9700, { x: 52, drop: 4, lean: 3, footA: -9, footB: 7, hx: 2, hy: 6, ox: 0, oy: 7 }],
      [B.rise, {}],
    ])(t);
  }
  if (t < B.turn) return duelHero(t);
  if (t < B.turnBack) return otherHero(t);
  if (t < B.leave) {
    return keyed([
      [B.turnBack, { x: 60, sword: 1.2, hx: 5, hy: 7 }],
      [B.home + 100, {}],
      [28600, { sword: 2.75, hx: 1, hy: 7, ox: -1, oy: 7, lean: 1 }],
      [28750, { sword: null }],
      [B.leave, { lean: 0, hx: 4, ox: -4 }],
    ])(t);
  }
  const p = span(t, B.leave, 31300);
  const w = walking(lerp(60, 180, p), t - B.leave, 150);
  const start = ease(t, B.leave, B.leave + 300);
  const s = pose({ x: w.x });
  for (const k of NUMERIC) if (k !== 'x') w[k] = lerp(s[k], w[k], start);
  return w;
}

// What lives in the water. Until it climbs out it is drawn mirrored.
export function reflectionAt(t) {
  if (t < B.wrong) return heroAt(t);
  if (t < B.rise) {
    return keyed([
      [B.wrong, heroAt(B.wrong)],
      // While he is still bowing, it stands up straight and folds its arms.
      [6950, { bow: 0, lean: -1, drop: 0, hx: -2, hy: 4, ox: 3, oy: 4 }],
      [7500, {}],
      [7900, { tilt: -1 }],
      [B.draws, {}],
      [8650, { tilt: 0, hx: 1, hy: 7, ox: -1, oy: 7, drop: 2, footA: -7, footB: 6 }],
      [9100, { sword: 0.9, hx: 6, hy: 5, ox: 4, oy: 6 }],
      [9600, { sword: -1.5, hx: 5, hy: -2, ox: 4, oy: -1 }],
      [B.rise, {}],
    ])(t);
  }
  if (t < B.home) return null;
  if (t < B.leave + 150) return heroAt(t);
  if (t < B.linger + 900) {
    // It stays behind, turns to us and bows.
    return keyed([
      [B.leave + 150, heroAt(B.leave + 150)],
      [29600, { x: 63, lean: 0, drop: 0, footA: -3, footB: 3, hx: 3, hy: 8, ox: -3, oy: 8, sword: null }],
      [B.linger, {}],
      [30350, { bow: 1, lean: 2 }],
      [30600, {}],
      [B.linger + 900, { bow: 0, lean: 0 }],
    ])(t);
  }
  if (t >= B.gone) return null;
  const p = span(t, B.linger + 900, B.gone);
  return walking(lerp(63, 182, p * p), t, 80);
}

// The twin once it stands on the surface.
export function twinAt(t) {
  if (t < B.rise || t >= B.turnBack) return null;
  return t < B.turn ? duelTwin(t) : otherTwin(t);
}

function skeleton(p) {
  const lift = Math.round(p.lift);
  const x = Math.round(p.x);
  const hipY = SHORE - 10 + Math.round(p.drop) - lift;
  const sx = x + p.f * Math.round(p.lean);
  const sy = hipY - 8 + Math.round(p.bow * 2);
  const headX = sx + p.f * Math.round(p.bow * 4 + p.tilt * 2);
  const headY = sy - 3 + Math.round(p.bow * 3 + Math.abs(p.tilt));
  const footY = lift > 0 ? hipY + 8 : SHORE;
  const hand = [sx + p.f * p.hx, sy + p.hy];
  const off = [sx + p.f * p.ox, sy + p.oy];
  const dir = p.sword === null ? null : [p.f * Math.cos(p.sword), Math.sin(p.sword)];
  const tip = dir && [hand[0] + dir[0] * 15, hand[1] + dir[1] * 15];
  return { x, hipY, sx, sy, headX, headY, footY, hand, off, dir, tip };
}

export function bladeTip(p) {
  const k = skeleton(p);
  return k.tip;
}

// Draws the figure into the scratch layer.
function sculpt(p, t, ink) {
  layer.fill(-1);
  const s = surface(layer);
  const { f } = p;
  const k = skeleton(p);
  const { x, hipY, sx, sy, headX, headY, footY } = k;
  // Long headband tails, lifted by the wind.
  const gust = 0.35 + 0.65 * clamp01((t - B.draws) / 900) * (1 - clamp01((t - B.home) / 800));
  for (let tail = 0; tail < 2; tail++) {
    let px = headX - f * 4;
    let py = headY + tail;
    for (let i = 1; i <= (tail ? 8 : 12); i++) {
      const nx = headX - f * (4 + i);
      const ny = headY + tail * 2 + Math.sin(i * 0.7 - t / 105 + tail * 2) * (i / 7) + i * i * 0.045 * (1 - gust);
      line(s, px, py, nx, ny, i < 7 ? ink.tail : ink.fold);
      px = nx;
      py = ny;
    }
  }
  // Scabbard, angled low behind the hip.
  line(s, x - f * 2, hipY - 1, x - f * 13, hipY + 3, ink.fold, 2);
  s.set(x - f * 13, hipY + 3, ink.trim);
  // Rear arm.
  const sleeve = (hand, shade) => {
    const mid = [(sx + hand[0]) / 2, (sy + 1 + hand[1]) / 2];
    poly(s, [[sx - 2, sy + 1], [sx + 2, sy + 1], hand, [mid[0] - f * 1, mid[1] + 3]], shade);
    line(s, sx, sy + 1, hand[0], hand[1], ink.trim);
    box(s, hand[0] - 1, hand[1] - 1, 2, 2, ink.skin);
  };
  sleeve(k.off, ink.fold);
  // Wide pleated hakama.
  const fa = x + f * Math.round(p.footA);
  const fb = x + f * Math.round(p.footB);
  const [left, right] = fa < fb ? [fa, fb] : [fb, fa];
  const spread = right - left;
  poly(s, [
    [x - 3, hipY], [x + 3, hipY], [right + 2, footY - 1], [right - 2, footY - 1],
    [x, hipY + (spread > 6 ? 5 : footY - hipY - 1)], [left + 2, footY - 1], [left - 2, footY - 1],
  ], ink.cloth);
  line(s, x - 1, hipY + 1, left, footY - 2, ink.fold);
  line(s, x + 2, hipY + 1, right + 1, footY - 2, ink.fold);
  box(s, fa - 1, footY, 4, 1, ink.trim);
  box(s, fb - 1, footY, 4, 1, ink.trim);
  // Kimono with broad shoulders, crossed collar and sash.
  poly(s, [[sx - 5, sy], [sx + 5, sy], [x + 3, hipY - 1], [x - 3, hipY - 1]], ink.cloth);
  line(s, sx - 3, sy, x + f * 1, hipY - 3, ink.trim);
  line(s, sx + 3, sy, x + f * 1, hipY - 3, ink.trim);
  box(s, x - 3, hipY - 1, 7, 2, ink.fold);
  s.set(x + f * 2, hipY - 1, ink.trim);
  // Face in the shadow of a wide straw hat.
  box(s, headX - 2, headY - 1, 5, 4, ink.fold);
  box(s, headX + (f > 0 ? 0 : -2), headY + 1, 3, 2, ink.skin);
  s.set(headX + f, headY + 1, ink.eye);
  poly(s, [[headX - 8, headY], [headX + 8, headY], [headX + 2, headY - 4], [headX - 2, headY - 4]], ink.hat);
  line(s, headX - 8, headY, headX + 8, headY, ink.brim);
  line(s, headX - 4, headY - 2, headX + 4, headY - 2, ink.fold);
  s.set(headX, headY - 5, ink.brim);
  // Sword arm, then steel.
  sleeve(k.hand, ink.cloth);
  if (k.dir) {
    const [hx, hy] = k.hand;
    line(s, hx - k.dir[0] * 4, hy - k.dir[1] * 4, hx, hy, ink.trim);
    line(s, hx + k.dir[0], hy + k.dir[1], k.tip[0], k.tip[1], GLINT);
    box(s, hx + k.dir[0] - 1, hy + k.dir[1] - 1, 2, 2, ink.brim);
  } else {
    line(s, x + f * 2, hipY - 2, x + f * 7, hipY - 4, ink.trim);
    box(s, x + f * 3, hipY - 3, 1, 3, ink.brim);
  }
}

const HERO_INK = { cloth: SOFT, fold: LOW, trim: MID, skin: HOT, eye: BG, hat: MID, brim: HOT, tail: HOT, rim: HOT, edge: BG };
const MIRROR_INK = { ...HERO_INK };
const TWIN_INK = { cloth: DEEP, fold: BG, trim: SOFT, skin: SHADE, eye: GLINT, hat: SHADE, brim: GLINT, tail: GLINT, rim: HOT, edge: MID };
const SHADOW_INK = { cloth: BG, fold: DEEP, trim: SHADE, skin: DEEP, eye: GLINT, hat: BG, brim: GLINT, tail: GLINT, rim: GLINT, edge: DEEP };
const SHADOW_HERO = { ...SHADOW_INK, eye: BG, brim: HOT, tail: HOT, rim: HOT };

// Lays the scratch layer over a surface with a one-pixel keyline and top light.
function stamp(s, ink, { clip = H, keyline = true, moonlit = false } = {}) {
  // Anything crossing the face of the moon turns to pure shadow.
  const dark = (x, y) => moonlit && Math.hypot(x - MOON.x, y - MOON.y) <= MOON.r + 0.5;
  let top = H;
  let bottom = -1;
  for (let i = 0; i < layer.length; i++) {
    if (layer[i] < 0) continue;
    const y = (i / W) | 0;
    if (y < top) top = y;
    bottom = y;
  }
  for (let y = Math.max(0, top - 1); y < Math.min(H, clip, bottom + 2); y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = layer[i];
      if (v >= 0) {
        const lit = y > 0 && layer[i - W] < 0 && v !== GLINT;
        s.set(x, y, dark(x, y) && v !== GLINT ? BG : lit ? ink.rim : v);
      } else if (keyline && ((x > 0 && layer[i - 1] >= 0) || (x < W - 1 && layer[i + 1] >= 0) || (y > 0 && layer[i - W] >= 0) || (y < H - 1 && layer[i + W] >= 0))) {
        if (!dark(x, y)) s.set(x, y, ink.edge);
      }
    }
  }
}

// Stamps the layer upside down beneath the shore, broken up by the water.
function stampMirrored(s, t, dim, calm, awake) {
  for (let y = SHORE + 1; y < H; y++) {
    const src = 2 * SHORE + 1 - y;
    const depth = y - SHORE;
    const sway = Math.round(wave(t, 29, depth * 0.13) * (depth / 16) * (1 - calm * 0.6) + ripplePush(t, 80, y));
    for (let x = 0; x < W; x++) {
      const from = x - sway;
      if (from < 0 || from >= W) continue;
      const v = layer[src * W + from];
      if (v < 0) {
        // Once it wakes, a cold edge picks it out of the dark water.
        if (awake && from > 0 && from < W - 1 && (layer[src * W + from - 1] >= 0 || layer[src * W + from + 1] >= 0 || layer[(src - 1) * W + from] >= 0)) s.set(x, y, MID);
        continue;
      }
      if (!awake && depth > 4 && (y + Math.floor(t / 160)) % 6 === 0) continue;
      s.set(x, y, v === GLINT ? (awake ? GLINT : HOT) : Math.max(DEEP, v - dim));
    }
  }
}

// ---- water --------------------------------------------------------------

// Every disturbance of the lake: [time, x, strength].
const RIPPLES = [
  [1200, 4, 0.5], [2000, 17, 0.5], [2850, 29, 0.5], [3700, 42, 0.5], [4600, 51, 0.7],
  [2600, 118, 0.6], [B.wrong, 52, 0.8], [8650, 52, 1], [9600, 52, 1.2],
  [B.rise, 108, 2], [12250, 108, 1.5], [B.clash1, 80, 1.6], [B.clash2, 80, 1.6], [B.lock, 80, 1.8],
  [B.leap + 60, 55, 1.4], [B.leap + 60, 105, 1.4], [B.land, 106, 1.8], [B.land, 54, 1.8], [B.plunge, 80, 3],
  [B.closed, 80, 1.6], [29250, 66, 0.5], [29900, 90, 0.5], [30450, 116, 0.5],
];

// Only a handful are ever alive at once; gather them once per instant rather
// than searching the whole list for every pixel of water.
let liveAt = null;
let live = [];
function liveRipples(t) {
  if (t !== liveAt) {
    liveAt = t;
    live = RIPPLES.filter(([at]) => t > at && t - at <= 1500);
  }
  return live;
}

function ripplePush(t, x, y) {
  let push = 0;
  for (const [at, rx, k] of liveRipples(t)) {
    const age = t - at;
    const dist = Math.hypot(x - rx, (y - SHORE) * 3.2);
    const off = dist - age * 0.06;
    if (Math.abs(off) < 7) push += Math.sin(off * 1.3) * k * (1 - age / 1500);
  }
  return push;
}

function drawRipples(s, t, bright) {
  for (const [at, rx, k] of RIPPLES) {
    const age = t - at;
    if (age <= 0 || age > 1500) continue;
    const life = 1 - age / 1500;
    for (let n = 0; n < (k > 1 ? 3 : 2); n++) {
      const r = age * 0.06 - n * 7;
      if (r < 2) continue;
      const ink = life * k > 1 ? (n ? MID : bright) : life > 0.5 ? SOFT : LOW;
      ring(s, rx, SHORE + 1, r, r * 0.28, ink, (i, a) => Math.sin(a) > 0 && (life > 0.35 || i % 2 === 0));
    }
  }
}

// Fills everything below the shore with a wavering reflection of what is above.
function mirrorLake(s, t, dim, calm) {
  for (let y = SHORE + 1; y < H; y++) {
    const depth = y - SHORE;
    for (let x = 0; x < W; x++) {
      const sway = wave(t, 23, depth * 0.17) * (depth / 9) * (1 - calm * 0.7) + wave(t, 41, depth * 0.31 + x * 0.004) * 0.6 + ripplePush(t, x, y);
      const from = Math.max(0, Math.min(W - 1, Math.round(x + sway)));
      let v = Math.max(BG, s.buf[(2 * SHORE + 1 - y) * W + from] - dim);
      if ((depth + Math.floor(t / 400)) % 5 === 0 && v > DEEP) v -= 1;
      s.buf[y * W + x] = v;
    }
  }
}

// ---- the night shore ----------------------------------------------------

export const MOON = Object.freeze({ x: 80, y: 15, r: 12 });

const STARS = Array.from({ length: 54 }, (_, i) => ({ x: Math.floor(noise(i, 2) * W), y: Math.floor(noise(i, 3) * 30), k: i }));

const farHills = (x) => Math.round(32 - 9 * Math.exp(-(((x - 30) / 20) ** 2)) - 6 * Math.exp(-(((x - 140) / 17) ** 2)) - 2 * Math.exp(-(((x - 104) / 12) ** 2)) + Math.sin(x / 4.3) * 0.8);
const nearHills = (x) => Math.round(37 - 5 * Math.exp(-(((x - 8) / 22) ** 2)) - 3 * Math.exp(-(((x - 156) / 14) ** 2)) + Math.sin(x / 2.9) * 0.6);

function drawNightSky(s, t) {
  for (const star of STARS) {
    const tw = wave(t, 9 + (star.k % 7), noise(star.k, 4));
    s.set(star.x, star.y, tw > 0.85 ? MID : star.k % 3 ? DEEP : SHADE);
    if (tw > 0.96 && star.k % 6 === 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.set(star.x + dx, star.y + dy, SHADE);
  }
  // Halo, then the full moon.
  ring(s, MOON.x, MOON.y, MOON.r + 7, MOON.r + 7, DEEP, (i) => i % 2 === 0);
  ring(s, MOON.x, MOON.y, MOON.r + 4, MOON.r + 4, SHADE, (i) => i % 3 !== 0);
  oval(s, MOON.x, MOON.y, MOON.r, MOON.r, MID);
  oval(s, MOON.x - 1, MOON.y - 1, MOON.r - 2, MOON.r - 2, HOT);
  oval(s, MOON.x - 4, MOON.y - 4, 4, 3, GLINT);
  for (const [dx, dy, rx, ry] of [[4, -2, 3, 2], [-2, 4, 4, 2], [6, 5, 2, 1], [-7, 1, 1, 2]]) oval(s, MOON.x + dx, MOON.y + dy, rx, ry, MID);
  // Thin clouds sliding across it, two whole passes per loop.
  for (let i = 0; i < 7; i++) {
    const x = ((noise(i, 8) * 240 + (t / D) * 240 * (1 + (i % 2))) % 240) - 40;
    const y = 5 + noise(i, 9) * 20;
    const len = 18 + noise(i, 10) * 22;
    for (let k = 0; k < len; k++) {
      const px = Math.round(x + k);
      const under = s.get(px, Math.round(y));
      if (under >= 0) s.set(px, y, under >= MID ? SOFT : SHADE);
      if (k > 5 && k < len - 7) s.set(px, y + 1, s.get(px, Math.round(y + 1)) >= MID ? SOFT : DEEP);
    }
  }
}

function drawLand(s, t) {
  for (let x = 0; x < W; x++) {
    const a = farHills(x);
    for (let y = a; y <= SHORE; y++) s.set(x, y, y === a ? SHADE : DEEP);
    const b = nearHills(x);
    for (let y = b; y <= SHORE; y++) s.set(x, y, y === b ? LOW : BG);
    if (x % 4 === 1 && noise(x, 12) > 0.35) line(s, x, b - 1 - noise(x, 13) * 3, x, b, SHADE);
  }
  // Mist lying on the water.
  for (let i = 0; i < 11; i++) {
    const x = ((noise(i, 15) * 210 + (t / D) * 210) % 210) - 25;
    box(s, x, 36 + (i % 4), 12 + noise(i, 16) * 20, 1, i % 3 ? DEEP : SHADE);
  }
  // A torii standing in the shallows.
  const gx = 136;
  box(s, gx - 11, 21, 25, 2, MID);
  box(s, gx - 13, 20, 4, 1, MID); box(s, gx + 12, 20, 4, 1, MID);
  box(s, gx - 9, 23, 21, 1, SHADE);
  box(s, gx - 8, 27, 19, 1, SOFT);
  for (const px of [gx - 6, gx + 6]) { box(s, px, 22, 2, 19, SOFT); box(s, px, 22, 1, 19, MID); box(s, px - 1, 38, 4, 3, LOW); }
  box(s, gx, 23, 2, 4, SOFT);
  // A twisted pine leaning in from the left.
  line(s, 0, 40, 5, 28, BG, 4);
  line(s, 5, 28, 3, 17, BG, 3);
  line(s, 3, 17, 14, 11, BG, 2);
  line(s, 8, 40, 9, 29, LOW);
  line(s, 6, 17, 14, 12, LOW);
  const sway = Math.round(wave(t, 7) * 0.8);
  for (const [cx, cy, rx] of [[15, 10, 10], [3, 7, 9], [21, 17, 7], [1, 21, 6]]) {
    oval(s, cx + sway, cy + 1, rx, 2, BG);
    oval(s, cx + sway, cy, rx - 1, 2, SHADE);
    for (let i = -rx + 1; i < rx; i += 2) s.set(cx + sway + i, cy - 2 + (Math.abs(i) > rx - 4 ? 1 : 0), LOW);
  }
}

function drawStones(s) {
  for (let x = 1; x < W; x += 13) {
    box(s, x, SHORE + 1, 8, 1, SHADE);
    box(s, x + 2, SHORE + 1, 3, 1, LOW);
  }
}

// Moonlight scattered into a column on the water.
function drawMoonRoad(s, t, strength) {
  if (strength <= 0) return;
  for (let y = SHORE + 3; y < H; y++) {
    const depth = y - SHORE;
    for (let i = 0; i < 3; i++) {
      const phase = noise(y * 3 + i, 18);
      const on = wave(t, 31 + i * 7, phase);
      if (on < 0.2 || phase > strength) continue;
      const x = MOON.x + wave(t, 11 + i, phase + 0.3) * (5 + depth * 0.55);
      box(s, x - 1, y, on > 0.75 ? 4 : 2, 1, on > 0.9 ? HOT : on > 0.6 ? SOFT : LOW);
    }
  }
}

function drawForeground(s, t) {
  // Reeds at either corner.
  for (let i = 0; i < 22; i++) {
    const side = i < 11 ? 0 : 1;
    const x = side ? 141 + noise(i, 21) * 21 : noise(i, 21) * 22 - 3;
    const h = 7 + noise(i, 22) * 13;
    const bend = wave(t, 8 + (i % 4), noise(i, 23)) * 2 + (side ? -2 : 2);
    line(s, x, 63, x + bend * 0.4, 63 - h * 0.6, BG, 2);
    line(s, x + bend * 0.4, 63 - h * 0.6, x + bend, 63 - h, i % 3 ? SHADE : LOW);
    line(s, x - 1, 63, x - 1 + bend * 0.4, 63 - h * 0.6, SHADE);
    if (i % 4 === 0) box(s, x + bend - 1, 63 - h - 3, 2, 4, LOW);
  }
  // Maple leaves coming down, and fireflies.
  for (let i = 0; i < 9; i++) {
    const fall = frac(noise(i, 25) + (t / D) * (3 + (i % 3)));
    const x = ((noise(i, 26) * 190 - fall * 36 + Math.sin(fall * 19 + i) * 4) % 190 + 190) % 190 - 15;
    const y = fall * 72 - 5;
    const turn = Math.floor(fall * 26 + i) % 3;
    if (turn === 0) { box(s, x, y, 3, 1, SOFT); s.set(x + 1, y - 1, MID); s.set(x + 1, y + 1, LOW); }
    else if (turn === 1) { s.set(x, y, MID); s.set(x + 1, y + 1, SOFT); }
    else box(s, x, y, 2, 2, LOW);
  }
  for (let i = 0; i < 8; i++) {
    const x = noise(i, 28) * W + wave(t, 4 + (i % 3), noise(i, 29)) * 9;
    const y = 29 + noise(i, 30) * 29 + wave(t, 7 + (i % 4), noise(i, 31)) * 4;
    const glow = wave(t, 19 + i, noise(i, 32));
    if (glow > 0.1) s.set(x, y, glow > 0.7 ? GLINT : MID);
    if (glow > 0.88) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.set(x + dx, y + dy, SOFT);
  }
}

// ---- strikes ------------------------------------------------------------

const CLASHES = [
  [B.clash1, 80, 27, 1], [B.clash2, 80, 24, 1], [B.lock, 80, 26, 0.9], [B.apex, 80, 12, 1.4], [B.plunge, 82, 40, 1.8],
];

function drawClashes(s, t) {
  for (const [at, x, y, k] of CLASHES) {
    const age = t - at;
    if (age < 0 || age > 520) continue;
    const p = age / 520;
    const r = (6 + 16 * (1 - (1 - p) ** 3)) * k;
    if (p < 0.2) oval(s, x, y, 3 * k, 3 * k, GLINT);
    const arm = (1 - p) * 9 * k;
    line(s, x - arm * 1.8, y, x + arm * 1.8, y, GLINT);
    line(s, x, y - arm, x, y + arm, GLINT);
    if (p < 0.7) ring(s, x, y, r * 0.8, r * 0.55, p < 0.3 ? HOT : SOFT, (i) => i % 2 === 0);
    for (let i = 0; i < 16 * k; i++) {
      const a = noise(i, at % 97) * TAU;
      const d = r * (0.4 + noise(i, 41) * 0.9);
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d * 0.7 + p * p * 11;
      line(s, sx, sy, sx - Math.cos(a) * 2 * (1 - p), sy - Math.sin(a) * 2 * (1 - p), p < 0.45 ? GLINT : p < 0.75 ? HOT : SOFT);
    }
  }
  // The blades grinding, locked.
  if (t > B.lock && t < 15800) {
    const n = Math.floor(t / 55);
    for (let i = 0; i < 7; i++) {
      const x = 80 + (noise(n + i, 43) - 0.5) * 15;
      const y = 25 + (noise(n + i, 44) - 0.35) * 13;
      s.set(x, y, i % 2 ? GLINT : HOT);
    }
  }
}

// A crescent of afterglow behind a fast blade.
function drawSlashTrail(s, t, at, ink) {
  const now = at(t);
  if (!now || now.sword === null) return;
  let prev = bladeTip(now);
  for (let k = 1; k <= 7; k++) {
    const then = at(t - k * 28);
    if (!then || then.sword === null || then.f !== now.f) break;
    const tip = bladeTip(then);
    const d = Math.hypot(tip[0] - prev[0], tip[1] - prev[1]);
    if (d > 1.5 && d < 18) {
      line(s, prev[0], prev[1], tip[0], tip[1], k < 3 ? ink : k < 5 ? MID : SOFT, k < 3 ? 2 : 1);
    }
    prev = tip;
  }
}

// The twin pulling itself up out of the lake.
function drawRising(s, t) {
  const p = span(t, B.rise, 12600);
  if (p <= 0 || p >= 1) return;
  for (let i = 0; i < 70; i++) {
    const q = clamp01(p * 1.35 - noise(i, 46) * 0.35);
    if (q <= 0 || q >= 1) continue;
    const x = 108 + (noise(i, 47) - 0.5) * (14 + q * 34);
    const y = SHORE - Math.sin(q * Math.PI) * (8 + noise(i, 48) * 30);
    line(s, x, y, x, y + 1 + noise(i, 49) * 3, i % 4 === 0 ? GLINT : i % 2 ? HOT : SOFT);
  }
  const h = Math.sin(p * Math.PI) * 25;
  for (const dx of [-11, -8, 8, 11]) line(s, 108 + dx, SHORE, 108 + dx * 1.35, SHORE - h * (Math.abs(dx) > 9 ? 0.55 : 0.85), dx % 2 ? MID : HOT);
}

// Fractures racing out across the mirror from the point of the blade.
const CRACKS = Array.from({ length: 11 }, (_, i) => {
  const a = (i / 11) * TAU + noise(i, 51) * 0.4;
  const pts = [[82, SHORE]];
  let x = 82;
  let y = SHORE;
  for (let k = 1; k <= 6; k++) {
    x += Math.cos(a + (noise(i * 7 + k, 52) - 0.5) * 1.3) * 15;
    y += Math.sin(a + (noise(i * 7 + k, 53) - 0.5) * 1.3) * 9;
    pts.push([x, y]);
  }
  return pts;
});

function drawCracks(s, t) {
  const p = span(t, B.plunge + 90, B.turn);
  if (p <= 0 || t >= B.turn) return;
  CRACKS.forEach((pts, i) => {
    const reach = p * 7 - noise(i, 55);
    for (let k = 0; k < pts.length - 1; k++) {
      const f = clamp01(reach - k);
      if (f <= 0) break;
      const [ax, ay] = pts[k];
      const bx = lerp(ax, pts[k + 1][0], f);
      const by = lerp(ay, pts[k + 1][1], f);
      line(s, ax, ay + 1, bx, by + 1, BG);
      line(s, ax, ay, bx, by, k < 2 ? GLINT : HOT);
    }
  });
  const r = p * 30;
  ring(s, 82, SHORE, r, r * 0.55, p < 0.6 ? HOT : MID, (i) => i % 3 !== 0);
}

function figure(s, p, t, ink, opts) {
  if (!p) return;
  sculpt(p, t, ink);
  stamp(s, ink, opts);
}

function reflect(s, p, t, ink, dim, calm, awake = false) {
  if (!p) return;
  sculpt(p, t, ink);
  stampMirrored(s, t, dim, calm, awake);
}

function drawNight(s, t) {
  s.buf.fill(BG);
  drawNightSky(s, t);
  drawLand(s, t);
  const calm = ease(t, B.halt, B.wrong) * (1 - ease(t, B.rise, B.rise + 300));
  mirrorLake(s, t, 2, calm);
  drawMoonRoad(s, t, 1 - calm * 0.65);

  // The surface darkens as the thing beneath wakes.
  const dread = ease(t, B.draws, 9800) * (1 - span(t, B.rise, 12400));
  if (dread > 0) {
    const p = reflectionAt(t);
    if (p) {
      const rx = Math.round(p.x);
      for (let y = SHORE + 2; y < H; y++) for (let x = 0; x < W; x++) {
        if (Math.abs(x - rx) < dread * 34 - (y - SHORE) * 0.3 && s.buf[y * W + x] > BG) s.buf[y * W + x] -= 1;
      }
      for (let i = 0; i < 12; i++) {
        const q = frac(noise(i, 57) + t / 900);
        s.set(rx + (noise(i, 58) - 0.5) * 34, H - 1 - q * 22, q > 0.6 ? MID : LOW);
      }
    }
  }

  drawRipples(s, t, HOT);
  drawStones(s);

  const hero = heroAt(t);
  const twin = twinAt(t);
  const echo = reflectionAt(t);
  const awake = t >= B.wrong && t < B.rise;
  if (t < B.rise || t >= B.home) {
    // The water stills so that its farewell can be seen.
    const lingering = t > B.leave + 450;
    const armed = awake && t > B.draws;
    const hush = lingering ? ease(t, B.leave + 450, B.linger) : calm;
    reflect(s, echo, t, armed ? TWIN_INK : MIRROR_INK, armed || lingering ? 0 : 1, hush, armed || lingering);
  } else {
    // After the twin climbs out, each casts an ordinary reflection.
    if (hero && hero.lift < 12) reflect(s, hero, t, HERO_INK, 2, 0);
    if (twin && t > 12600 && twin.lift < 12) reflect(s, twin, t, TWIN_INK, 1, 0);
  }

  if (t >= B.rise && t < B.turn) {
    drawSlashTrail(s, t, heroAt, GLINT);
    drawSlashTrail(s, t, twinAt, HOT);
  }
  if (twin) {
    const emerge = ease(t, B.rise + 80, 12600);
    if (emerge < 1) {
      // It rises through the surface head first.
      const sink = Math.round((1 - emerge) * 27);
      sculpt(twin, t, TWIN_INK);
      const copy = layer.slice();
      layer.fill(-1);
      for (let y = sink; y <= SHORE; y++) for (let x = 0; x < W; x++) layer[y * W + x] = copy[(y - sink) * W + x];
      stamp(s, TWIN_INK, { clip: SHORE + 1 });
    } else figure(s, twin, t, TWIN_INK, { moonlit: twin.lift > 0.5 });
  }
  figure(s, hero, t, HERO_INK, { moonlit: !!hero && hero.lift > 0.5 });
  drawRising(s, t);
  drawClashes(s, t);

  // The click of the guard as the blade goes home.
  const click = span(t, 28750, 29080);
  if (click > 0 && click < 1) {
    const arm = (1 - click) * 7;
    line(s, 63 - arm, 28, 63 + arm, 28, GLINT);
    line(s, 63, 28 - arm, 63, 28 + arm, GLINT);
  }
  // A start of surprise.
  if (t >= 7780 && t < 8350) { box(s, 48, 9, 2, 5, GLINT); box(s, 48, 15, 2, 2, GLINT); }

  drawForeground(s, t);
  drawCracks(s, t);
  // The painted circle lingers around the moon and fades into its halo.
  const after = span(t, B.home - 200, 29400);
  if (t >= B.turnBack + 700 && after < 1) ring(s, MOON.x, MOON.y, MOON.r + 4 + after * 5, MOON.r + 4 + after * 5, after < 0.35 ? GLINT : after < 0.65 ? HOT : SOFT, (i) => noise(i, 61) > after);
}

// ---- close-up: two pairs of eyes across the waterline -------------------

function eyes(s, t, below) {
  const open = below ? ease(t, 10850, 11100) : 0.45 + ease(t, 11250, 11500) * 0.4;
  const push = ease(t, B.closeUp, B.rise);
  const cy = 18;
  // Skin, hat brim and a lock of loose hair.
  for (let y = 0; y < 32; y++) {
    const half = Math.round(y < 17 ? 44 - Math.max(0, 12 - y) : 44 - ((y - 17) / 15) ** 1.7 * 25);
    for (let x = 80 - half; x <= 80 + half; x++) s.set(x, y, below ? (y < 14 ? BG : DEEP) : y < 14 ? SHADE : LOW);
    s.set(80 - half, y, below ? MID : SOFT);
    s.set(80 + half, y, below ? MID : HOT);
  }
  for (let x = 0; x < W; x++) {
    const n = (x - 80) / 80;
    const edge = Math.round(7 + n * n * 7 + push * 1.5);
    for (let y = 0; y < edge; y++) s.set(x, y, (x + y * 2) % 7 === 0 || (x - y * 2 + 700) % 7 === 0 ? (below ? DEEP : LOW) : below ? SHADE : SOFT);
    s.set(x, edge, below ? GLINT : HOT);
    s.set(x, edge + 1, BG);
  }
  for (const side of [-1, 1]) {
    const ex = 80 + side * 22;
    for (let i = -14; i <= 14; i++) {
      const brow = cy - 6 - Math.round(i * side * 0.22) + (below ? 0 : Math.round(push));
      box(s, ex + i, brow - 1, 1, Math.abs(i) > 10 ? 2 : 3, BG);
      const arch = 1 - (i * i) / 150;
      if (arch <= 0.05 || Math.abs(i) > 11) continue;
      const top = cy - Math.round(arch * 5 * open);
      const bottom = cy + Math.round(arch * 3 * open);
      for (let y = top; y <= bottom; y++) s.set(ex + i, y, below ? HOT : MID);
      s.set(ex + i, top - 1, BG);
      s.set(ex + i, bottom + 1, below ? SOFT : SHADE);
    }
    if (open > 0.2) {
      if (below) {
        // Slit pupils, burning.
        box(s, ex - 1, cy - 4 * open, 2, 7 * open, BG);
        box(s, ex - 7, cy - 1, 4, 1, GLINT); box(s, ex + 4, cy - 1, 4, 1, GLINT);
      } else {
        oval(s, ex - side, cy, 3, Math.max(1, 3 * open), BG);
        s.set(ex - side - 1, cy - 1, GLINT);
        s.set(ex - side - 2, cy - 1, GLINT);
      }
    }
  }
  line(s, 81, 17, 78, 26, below ? LOW : SOFT);
  line(s, 78, 26, 82, 27, below ? LOW : SOFT);
  line(s, 105, 21, 112, 28, below ? MID : HOT);
  if (!below) box(s, 75, 29, 11, 1, BG);
  for (let i = 0; i < 17; i++) box(s, 43 + Math.sin(i / 5 + t / 380) * 2 - i * 0.2, 8 + i, 2, 1, BG);
}

function drawCloseUp(s, t) {
  // Compose the lower face the right way up, then pour it into the water.
  s.buf.fill(BG);
  eyes(s, t, true);
  const other = s.buf.slice(0, 32 * W);
  s.buf.fill(BG);
  eyes(s, t, false);
  const stir = 0.6 + ease(t, 11100, B.rise) * 2.2;
  for (let y = 33; y < H; y++) {
    const src = 64 - y;
    for (let x = 0; x < W; x++) {
      const from = Math.max(0, Math.min(W - 1, Math.round(x + Math.sin(y * 0.8 - t / 130) * stir * ((y - 32) / 22))));
      s.buf[y * W + x] = other[Math.min(31, src) * W + from];
    }
  }
  // A grin the swordsman is not wearing.
  const grin = ease(t, 11300, 11550);
  if (grin > 0) {
    for (let i = -13; i <= 13; i++) {
      const y = 36 + Math.round((1 - (i * i) / 169) * 2);
      const x = 80 + i + Math.round(Math.sin(y * 0.8 - t / 130) * 0.6);
      if (Math.abs(i) <= 13 * grin) { s.set(x, y, GLINT); if (i % 3 === 0) s.set(x, y - 1, GLINT); }
    }
  }
  // The waterline, and one drop that breaks it.
  for (let x = 0; x < W; x++) s.set(x, 32, noise(x + Math.floor(t / 120), 63) > 0.25 ? HOT : MID);
  const fall = span(t, B.closeUp + 250, 10850);
  if (fall > 0 && fall < 1) box(s, 80, 20 + fall * fall * 11, 2, 3, GLINT);
  const age = t - 10850;
  if (age > 0 && age < 620) for (let n = 0; n < 3; n++) {
    const r = age * 0.12 - n * 9;
    if (r > 2) ring(s, 80, 32, r, r * 0.07, age < 260 && !n ? GLINT : MID, (i) => i % 2 === 0 || (n === 0 && age < 420));
  }
  box(s, 0, 0, W, 3, BG);
  box(s, 0, H - 3, W, 3, BG);
  if (t < B.closeUp + 90) for (let y = 0; y < H; y += 2) box(s, 0, y, W, 1, LOW);
}

// ---- the other side -----------------------------------------------------

function koi(dest, x, y, f, t, size, seed) {
  layer.fill(-1);
  const s = surface(layer);
  const beat = t / 170 + seed;
  const bend = (k) => Math.sin(beat - k * 4) * k * 2.2 * size;
  const body = [];
  const belly = [];
  for (let i = 0; i <= 10; i++) {
    const k = i / 10;
    const half = Math.sin(Math.min(1, k * 1.25 + 0.12) * Math.PI * 0.9) * 3.2 * size + 0.4;
    const px = x - f * k * 19 * size;
    body.push([px, y + bend(k) - half]);
    belly.unshift([px, y + bend(k) + half]);
  }
  const tx = x - f * 19 * size;
  const ty = y + bend(1);
  poly(s, [[tx, ty], [tx - f * 7 * size, ty - 4 * size + bend(1.2) * 0.3], [tx - f * 4 * size, ty], [tx - f * 7 * size, ty + 4 * size + bend(1.2) * 0.3]], MID);
  poly(s, [...body, ...belly], HOT);
  line(s, x - f * 6 * size, y + bend(0.3) + 2, x - f * 10 * size, y + bend(0.5) + 6 * size, SOFT, 2);
  oval(s, x - f * 6 * size, y + bend(0.3) - 1, 2.4 * size, 1.5 * size, GLINT);
  oval(s, x - f * 13 * size, y + bend(0.7), 2 * size, 1.2 * size, BG);
  s.set(x - f * 2, y + bend(0.1) - 1, BG);
  line(s, x + f, y + 1, x + f * 4, y + 3, MID);
  stamp(dest, { rim: GLINT, edge: BG });
}

// The one-stroke circle: the swordsman paints above, the twin below.
export const ENSO = Object.freeze({ x: 80, y: SHORE, rx: 33, ry: 23 });
export const ensoProgress = (t) => ease(t, B.enso, B.closed);

function drawEnso(s, t) {
  const p = ensoProgress(t);
  if (p <= 0) return;
  const flare = span(t, 25900, B.turnBack);
  for (const half of [0, 1]) {
    const n = Math.round(p * 130);
    for (let i = 0; i <= n; i++) {
      const q = i / 130;
      const a = half ? q * Math.PI : Math.PI + q * Math.PI;
      const weight = 1.1 + Math.sin(q * Math.PI * 0.9 + 0.15) * 2.6 + flare;
      for (let w = -Math.ceil(weight / 2); w <= Math.ceil(weight / 2); w++) {
        // Dry-brush streaks toward the end of the stroke.
        if (Math.abs(w) > weight / 2) continue;
        if (q > 0.55 && noise(w + 9, 66 + half) < (q - 0.55) * 1.3 && noise(i >> 2, 67 + w) > 0.35) continue;
        const x = ENSO.x + Math.cos(a) * (ENSO.rx + w);
        const y = ENSO.y + Math.sin(a) * (ENSO.ry + w * 0.8);
        s.set(x, y, Math.abs(w) < weight / 4 || flare > 0.5 ? GLINT : HOT);
      }
    }
    if (p < 1) {
      const a = half ? p * Math.PI : Math.PI + p * Math.PI;
      const x = ENSO.x + Math.cos(a) * ENSO.rx;
      const y = ENSO.y + Math.sin(a) * ENSO.ry;
      for (let k = 1; k < 6; k++) { s.set(x + k, y, GLINT); s.set(x - k, y, GLINT); if (k < 4) { s.set(x, y + k, GLINT); s.set(x, y - k, GLINT); } }
    }
  }
  const done = span(t, B.closed, B.closed + 900);
  if (done > 0 && done < 1) ring(s, ENSO.x, ENSO.y, ENSO.rx + done * 60, ENSO.ry + done * 40, done < 0.4 ? GLINT : HOT, (i) => i % 2 === 0);
}

function drawOtherSide(s, t) {
  // A bright, wrong sky: banded phosphor with dithered seams.
  const bands = [[0, SHADE], [11, LOW], [24, SOFT], [35, MID]];
  s.buf.fill(BG);
  for (let y = 0; y <= SHORE; y++) {
    let b = 0;
    while (b + 1 < bands.length && y >= bands[b + 1][0]) b++;
    for (let x = 0; x < W; x++) s.set(x, y, bands[b + 1] && y >= bands[b + 1][0] - 2 && (x + y) % 2 === 0 ? bands[b + 1][1] : bands[b][1]);
  }
  // Mountains hang from the top of the world.
  for (let x = 0; x < W; x++) {
    const h = Math.round(2 + 8 * Math.exp(-(((x - 24) / 13) ** 2)) + 11 * Math.exp(-(((x - 142) / 11) ** 2)) + 3 * Math.exp(-(((x - 108) / 7) ** 2)) + Math.sin(x / 2.7) * 0.9);
    for (let y = 0; y < h; y++) s.set(x, y, y === h - 1 ? LOW : DEEP);
  }
  // The black sun and its slow corona.
  const spin = (t / D) * TAU * 3;
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * TAU + spin;
    const reach = 15 + (k % 2 ? 4 : 9) + wave(t, 17, k * 0.13) * 2;
    line(s, MOON.x + Math.cos(a) * 14, MOON.y + Math.sin(a) * 14, MOON.x + Math.cos(a) * reach, MOON.y + Math.sin(a) * reach, k % 2 ? MID : HOT);
  }
  oval(s, MOON.x, MOON.y, 12, 12, GLINT);
  oval(s, MOON.x + 1, MOON.y + 1, 10.5, 10.5, BG);
  // Lanterns drifting upward.
  for (let i = 0; i < 10; i++) {
    const rise = frac(noise(i, 71) + (t / D) * 4);
    const x = noise(i, 72) * W + Math.sin(rise * 11 + i) * 3;
    const y = 40 - rise * 46;
    box(s, x, y, 3, 4, BG);
    box(s, x, y + 1, 3, 2, GLINT);
    s.set(x + 1, y + 4, HOT);
  }
  // Koi swimming through the air.
  const swim = t - B.turn;
  koi(s, -4 + swim * 0.022, 17 + wave(t, 6) * 3, 1, t, 1.2, 0);
  koi(s, 172 - swim * 0.018, 8 + wave(t, 5, 0.4) * 2, -1, t, 0.85, 2);
  koi(s, 196 - swim * 0.025, 28 + wave(t, 7, 0.2) * 2, -1, t, 0.65, 4);
  mirrorLake(s, t, 1, 0.5);
  // Lotus pads.
  for (const [x, y, r] of [[18, 52, 6], [143, 55, 8], [63, 61, 5], [104, 47, 4]]) {
    oval(s, x + wave(t, 5, x * 0.01), y, r, 1.4, BG);
    box(s, x - r + 2, y - 1, r, 1, SHADE);
    if (r > 5) { box(s, x + 1, y - 3, 3, 2, GLINT); s.set(x + 2, y - 4, HOT); }
  }
  drawRipples(s, t, GLINT);
  for (let x = 0; x < W; x++) s.set(x, SHORE + 1, noise(x + Math.floor(t / 150), 73) > 0.3 ? HOT : SOFT);

  const hero = t < B.turnBack ? otherHero(t) : null;
  const twin = t < B.turnBack ? otherTwin(t) : null;
  reflect(s, hero, t, SHADOW_HERO, 0, 0);
  reflect(s, twin, t, SHADOW_INK, 0, 0);
  drawEnso(s, t);
  figure(s, twin, t, SHADOW_INK);
  figure(s, hero, t, SHADOW_HERO);
}

// ---- turning the world over ---------------------------------------------

// Both faces of the world hinge on the waterline like the two sides of a card.
export function turnAt(t) {
  for (const [from, to, near, far] of [[B.turn, B.other, 'night', 'other'], [B.turnBack, B.home, 'other', 'night']]) {
    if (t < from || t >= to) continue;
    const angle = easeIO(span(t, from, to)) * Math.PI;
    return { face: angle < Math.PI / 2 ? near : far, scale: Math.abs(Math.cos(angle)), angle };
  }
  return null;
}

function drawTurn(t, turn) {
  const w = surface(world);
  const leaving = turn.angle < Math.PI / 2;
  if (turn.face === 'night') drawNight(w, leaving ? B.turn - 1 : t);
  else drawOtherSide(w, leaving ? B.turnBack - 1 : t);
  screen.fill(BG);
  const s = surface(screen);
  for (let i = 0; i < 40; i++) s.set(noise(i, 75) * W, noise(i, 76) * H, i % 3 ? DEEP : SHADE);
  const sc = Math.max(0.015, turn.scale);
  for (let y = 0; y < H; y++) {
    const from = Math.round(SHORE + (y - SHORE) / sc);
    if (from < 0 || from >= H) continue;
    for (let x = 0; x < W; x++) {
      // The far edge of the turning plane recedes a little.
      const taper = 1 + (1 - sc) * ((SHORE - y) / H) * (leaving ? 0.7 : -0.7);
      const fx = Math.round(80 + (x - 80) * taper);
      if (fx < 0 || fx >= W) continue;
      const v = world[from * W + fx];
      screen[y * W + x] = sc < 0.45 ? Math.max(BG, v - 1) : v;
    }
  }
  // The edge of the world catches the light.
  if (turn.scale < 0.5) {
    const heat = 1 - turn.scale * 2;
    for (let x = 0; x < W; x++) {
      if (noise(x, 77) > heat + 0.3) continue;
      s.set(x, SHORE, GLINT);
      if (heat > 0.8) { s.set(x, SHORE - 1, HOT); s.set(x, SHORE + 1, HOT); }
    }
  }
  // Splinters of mirror thrown off as it goes.
  const fly = Math.sin(turn.angle);
  for (let i = 0; i < 26; i++) {
    const x = 80 + (noise(i, 78) - 0.5) * 200 * (0.35 + fly * 0.65);
    const y = SHORE + (noise(i, 79) - 0.62) * 90 * fly;
    if (fly > 0.2) { s.set(x, y, i % 3 ? HOT : GLINT); if (i % 4 === 0) { s.set(x + 1, y, MID); s.set(x, y + 1, MID); } }
  }
}

// ---- staging ------------------------------------------------------------

function shakeAt(t) {
  for (const [at, len] of [[B.rise, 600], [B.clash1, 220], [B.clash2, 220], [B.apex, 380], [B.land, 200], [B.plunge, 500]]) {
    if (t >= at && t < at + len) {
      const n = Math.floor(t / 55);
      return [(n % 3) - 1, (n % 2)];
    }
  }
  return null;
}

function drawSamurai2(ctx, state, time) {
  const t = ((time % D) + D) % D;
  const turn = turnAt(t);
  const s = surface(screen);
  if (turn) drawTurn(t, turn);
  else if (t >= B.closeUp && t < B.rise) drawCloseUp(s, t);
  else if (t >= B.turn && t < B.home) drawOtherSide(s, t);
  else drawNight(s, t);

  // The instant of the leap's clash: the night inverts around two shadows.
  if (t >= B.apex && t < B.apex + 90) {
    for (let i = 0; i < screen.length; i++) screen[i] = screen[i] <= SHADE ? LOW : screen[i] >= HOT ? BG : screen[i];
  }

  const shake = shakeAt(t);
  if (shake) {
    world.set(screen);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      screen[y * W + x] = world[Math.max(0, Math.min(H - 1, y - shake[1])) * W + Math.max(0, Math.min(W - 1, x - shake[0]))];
    }
  }
  flush(ctx, screen);
}

export const SAMURAI_2_SCENE = {
  name: 'samurai-2',
  label: 'The Samurai 2',
  durationMs: SAMURAI_2_DURATION_MS,
  stillAtMs: 25750,
  fade: 0.92,
  draw: drawSamurai2,
};
