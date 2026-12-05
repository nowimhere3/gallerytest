// The Samurai 3: "The Last Snow".
//
// The swordsman of the bridge and the lake is old now. With a child and a paper
// lantern he climbs through the snow to a bare tree on the summit, and the storm
// he once cut apart comes back for him as winter. His arm is no longer enough.
// In the steel of the fallen blade he meets his own young eyes, and every
// swordsman he has ever been (the rain, the leap, the circle on the water) runs
// back into him for one last cut. The cut lets spring out of the sky. He gives
// the child the sword, rests against the flowering tree and comes apart into
// petals that fly away as a crane. The child puts on a hat that is far too big,
// starts down the mountain, and turns to bow. A single brushed circle closes.
//
// Every frame is a pure function of loop time. The scene composes into its own
// 160x64 index buffer and flushes it as plain integer fillRect runs.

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

export const SAMURAI_3_DURATION_MS = 34000;
const D = SAMURAI_3_DURATION_MS;

export const SAMURAI_3_BEATS = Object.freeze({
  climb: 500, summit: 6200, kneel: 7900, wind: 8800, giant: 9500, stand: 10300,
  swipe: 12500, fall: 12850, closeUp: 14100, young: 15200, memory: 16700,
  rain: 16900, leap: 17900, circle: 18900, merge: 19900, raise: 20500, cut: 21100,
  bloom: 21250, spring: 22900, give: 23700, rest: 25100, scatter: 26200,
  crane: 27400, hatOn: 28500, depart: 29700, farewell: 31300, iris: 32500, dark: 33750,
});
const B = SAMURAI_3_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
// A sine that completes a whole number of cycles per loop, so the seam is exact.
const wave = (t, cycles, phase = 0) => Math.sin(TAU * ((t * cycles) / D + phase));
const pulse = (t, at, len) => (t >= at && t < at + len ? 1 - (t - at) / len : 0);

function path(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return lerp(v0, v1, easeIO((t - t0) / (t1 - t0)));
    }
  }
  return points[points.length - 1][1];
}

// ---- pixel buffers ------------------------------------------------------

const screen = new Uint8Array(W * H);
const other = new Uint8Array(W * H);
const layer = new Int8Array(W * H);

const surface = (buf) => ({
  buf,
  set(x, y, ink) {
    const a = Math.round(x);
    const b = Math.round(y);
    if (a >= 0 && a < W && b >= 0 && b < H) buf[b * W + a] = ink;
  },
});

function box(s, x, y, w, h, ink) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.min(W, x0 + Math.round(w));
  const y1 = Math.min(H, y0 + Math.round(h));
  for (let j = Math.max(0, y0); j < y1; j++) for (let i = Math.max(0, x0); i < x1; i++) s.buf[j * W + i] = ink;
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
  if (rx < 0.5 || ry < 0.4) { s.set(cx, cy, ink); return; }
  for (let y = Math.max(0, Math.ceil(cy - ry)); y <= Math.min(H - 1, Math.floor(cy + ry)); y++) {
    const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) * (y - cy)) / (ry * ry + 0.5)));
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) s.set(x, y, ink);
  }
}

function ring(s, cx, cy, rx, ry, ink, keep = null) {
  const n = Math.min(520, Math.max(16, Math.round(Math.max(rx, ry) * 7)));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    if (!keep || keep(i, a)) s.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, ink);
  }
}

function poly(s, pts, ink) {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.max(0, Math.round(Math.min(...ys))); y <= Math.min(H - 1, Math.round(Math.max(...ys))); y++) {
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

// Lays whatever was painted on the scratch layer over a surface, inside a keyline.
function stamp(s, { edge = BG, rim = null, flat = null } = {}) {
  let top = H;
  let bottom = -1;
  for (let i = 0; i < layer.length; i++) {
    if (layer[i] < 0) continue;
    const y = (i / W) | 0;
    if (y < top) top = y;
    bottom = y;
  }
  for (let y = Math.max(0, top - 1); y < Math.min(H, bottom + 2); y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = layer[i];
      if (v >= 0) {
        const lit = rim !== null && y > 0 && layer[i - W] < 0 && v !== GLINT;
        s.buf[i] = lit ? rim : flat !== null && v !== GLINT ? flat : v;
      } else if (edge !== null && ((x > 0 && layer[i - 1] >= 0) || (x < W - 1 && layer[i + 1] >= 0) || (y > 0 && layer[i - W] >= 0) || (y < H - 1 && layer[i + W] >= 0))) s.buf[i] = edge;
    }
  }
}

function cutout(s, paint, options) {
  layer.fill(-1);
  paint(surface(layer));
  stamp(s, options);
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

// Facing right; offsets are feet from the hips and hands from the shoulders.
// `sword` is the blade angle (0 forward, negative up); null means sheathed.
const POSE = {
  x: 80, y: 52, f: 1, drop: 0, lean: 0, nod: 0, footA: -4, footB: 4,
  hx: 4, hy: 7, ox: -4, oy: 7, sword: null, age: 'old', hat: true, sit: false, shut: false, held: true,
};
const pose = (o) => ({ ...POSE, ...o });
const NUMERIC = ['x', 'y', 'drop', 'lean', 'nod', 'footA', 'footB', 'hx', 'hy', 'ox', 'oy'];

function keyed(keys) {
  let carry = POSE;
  const full = keys.map(([t, o]) => {
    carry = { ...carry, ...o };
    return [t, carry];
  });
  return (t) => {
    if (t <= full[0][0]) return full[0][1];
    for (let i = 1; i < full.length; i++) {
      if (t > full[i][0]) continue;
      const [t0, a] = full[i - 1];
      const [t1, b] = full[i];
      const p = easeIO((t - t0) / (t1 - t0));
      const out = { ...(p < 0.5 ? a : b) };
      for (const k of NUMERIC) out[k] = lerp(a[k], b[k], p);
      if (a.sword !== null && b.sword !== null) out.sword = lerp(a.sword, b.sword, p);
      return out;
    }
    return full[full.length - 1][1];
  };
}

const INK = {
  old: { cloth: SHADE, fold: DEEP, trim: MID, skin: MID, hat: SOFT, brim: GLINT, hair: GLINT },
  young: { cloth: SOFT, fold: LOW, trim: MID, skin: HOT, hat: MID, brim: HOT, hair: HOT },
};

function paintSwordsman(s, p, t) {
  const ink = INK[p.age];
  const { f } = p;
  const old = p.age === 'old';
  const x = Math.round(p.x);
  const floor = Math.round(p.y);
  const hipY = p.sit ? floor - 3 : floor - 10 + Math.round(p.drop);
  const sx = x + f * Math.round(p.lean);
  const sy = hipY - 8 + Math.round(p.nod);
  const hx = sx + f * Math.round(p.nod * 1.6 + (old ? 1 : 0));
  const hy = sy - 3 + Math.round(p.nod);
  const hand = [sx + f * p.hx, sy + p.hy];
  const offHand = [sx + f * p.ox, sy + p.oy];
  const wind = p.age === 'young' ? 1 : 0.45 + 0.55 * ease(t, B.wind, B.giant) * (1 - ease(t, B.spring, B.spring + 500));
  const flutter = (i, k) => Math.sin(i * 0.7 - t / 110 + k) * (i / 7) * wind;
  // Young: headband tails. Old: a long white mane.
  for (let tail = 0; tail < (old ? 3 : 2); tail++) {
    let px = hx - f * 3;
    let py = hy + tail;
    const n = old ? 7 - tail : tail ? 8 : 13;
    for (let i = 1; i <= n; i++) {
      const nx = hx - f * (3 + i * (old ? 0.7 + wind * 0.4 : 1));
      const ny = hy + tail * 1.7 + flutter(i, tail * 2) + i * i * (old ? 0.09 * (1.2 - wind) : 0.012);
      line(s, px, py, nx, ny, old ? (tail === 1 ? HOT : GLINT) : i < 8 ? HOT : MID);
      px = nx;
      py = ny;
    }
  }
  if (p.sword === null && p.held) line(s, x - f * 2, hipY - 1, x - f * 13, hipY + (p.sit ? 1 : 3), SOFT, 1);
  const arm = (to, shade) => {
    const mid = [(sx + to[0]) / 2, (sy + 1 + to[1]) / 2];
    poly(s, [[sx - 2, sy + 1], [sx + 2, sy + 1], to, [mid[0] - f, mid[1] + 3]], shade);
    line(s, sx, sy + 1, to[0], to[1], ink.trim);
    box(s, to[0] - 1, to[1] - 1, 2, 2, ink.skin);
  };
  arm(offHand, ink.fold);
  if (p.sit) {
    poly(s, [[x - 4, hipY - 1], [x + 3, hipY - 1], [x + f * 12, floor - 3], [x + f * 12, floor], [x - f * 5, floor]], ink.cloth);
    line(s, x, hipY, x + f * 10, floor - 2, ink.fold);
    box(s, x + f * 12 - 1, floor - 2, 3, 2, ink.trim);
  } else {
    const fa = x + f * Math.round(p.footA);
    const fb = x + f * Math.round(p.footB);
    const [left, right] = fa < fb ? [fa, fb] : [fb, fa];
    poly(s, [[x - 3, hipY], [x + 3, hipY], [right + 2, floor - 1], [right - 2, floor - 1],
      [x, hipY + (right - left > 6 ? 5 : floor - hipY - 1)], [left + 2, floor - 1], [left - 2, floor - 1]], ink.cloth);
    line(s, x - 1, hipY + 1, left, floor - 2, ink.fold);
    line(s, x + 2, hipY + 1, right + 1, floor - 2, ink.fold);
    box(s, fa - 1, floor, 4, 1, ink.trim);
    box(s, fb - 1, floor, 4, 1, ink.trim);
  }
  poly(s, [[sx - 5, sy], [sx + 4, sy], [x + 3, hipY - 1], [x - 3, hipY - 1]], ink.cloth);
  line(s, sx - 3, sy, x + f, hipY - 3, ink.trim);
  line(s, sx + 3, sy, x + f, hipY - 3, ink.trim);
  box(s, x - 3, hipY - 1, 7, 2, ink.fold);
  // Head.
  box(s, hx - 2, hy - 1, 5, 4, ink.fold);
  box(s, hx + (f > 0 ? 0 : -2), hy, 3, 3, ink.skin);
  s.set(hx + f, hy + 1, p.shut ? ink.fold : old ? BG : GLINT);
  if (old) {
    // A long white beard.
    const sway = Math.round(flutter(6, 1));
    poly(s, [[hx - 1, hy + 3], [hx + f * 3, hy + 2], [hx + f * 3 - f * sway, hy + 6], [hx + f - f * sway, hy + 9], [hx, hy + 5]], GLINT);
    s.set(hx + f, hy, GLINT);
    s.set(hx + f * 2, hy, GLINT);
  }
  if (p.hat) {
    poly(s, [[hx - 8, hy], [hx + 8, hy], [hx + 2, hy - 4], [hx - 2, hy - 4]], ink.hat);
    line(s, hx - 8, hy, hx + 8, hy, ink.brim);
    line(s, hx - 4, hy - 2, hx + 4, hy - 2, ink.fold);
    s.set(hx, hy - 5, ink.brim);
  } else {
    oval(s, hx, hy - 2, 2.6, 1.8, old ? HOT : ink.fold);
    box(s, hx - f * 2, hy - 5, 2, 2, old ? GLINT : HOT);
  }
  arm(hand, ink.cloth);
  if (p.sword !== null) {
    const dx = f * Math.cos(p.sword);
    const dy = Math.sin(p.sword);
    line(s, hand[0] - dx * 4, hand[1] - dy * 4, hand[0], hand[1], ink.trim);
    line(s, hand[0] + dx, hand[1] + dy, hand[0] + dx * 15, hand[1] + dy * 15, GLINT);
    box(s, hand[0] + dx - 1, hand[1] + dy - 1, 2, 2, HOT);
  }
}

const swordsman = (s, p, t, options = { rim: HOT }) => cutout(s, (g) => paintSwordsman(g, p, t), options);

// The old man's life on the summit, from arrival to rest.
const summitMan = keyed([
  [B.summit, { x: 22, y: 52, drop: 2, lean: 3, nod: 1, footA: -4, footB: 4, hx: 5, hy: 6, ox: -3, oy: 7 }],
  [7400, { x: 70 }],
  [B.kneel, { drop: 5, lean: 2, nod: 2, footA: -8, footB: 3, hx: 5, hy: 6, ox: 2, oy: 7 }],
  [B.wind + 300, {}],
  // Something has found him. He turns to face it.
  [B.wind + 301, { f: -1 }],
  [B.stand, { drop: 2, lean: 2, nod: 0, footA: -7, footB: 6, hx: 2, hy: 6, ox: -1, oy: 7 }],
  [10301, { sword: 0.7 }],
  [11300, { x: 68, sword: -1.0, hx: 6, hy: 1, ox: 4, oy: 3 }],
  // The blade wavers.
  [11900, { sword: -0.55, hx: 7, hy: 3, ox: 5, oy: 4, drop: 3 }],
  [B.swipe, { sword: -1.35, hx: 4, hy: -1, ox: 2, oy: 0, drop: 3, lean: 3 }],
  [B.fall, { x: 86, drop: 5, lean: -3, nod: 2, sword: 0.9, hx: 6, hy: 5, ox: -6, oy: 5, footA: -9, footB: 6 }],
  [13500, { x: 90, drop: 6, lean: 3, nod: 3, sword: 1.45, hx: 7, hy: 3, ox: 4, oy: 6 }],
  [B.closeUp, {}],
  [B.memory, {}],
]);

const springMan = keyed([
  [B.spring - 1700, { x: 82, y: 52, f: -1, drop: 0, lean: 1, footA: -6, footB: 6, sword: 0.5, hx: 7, hy: 6, ox: -4, oy: 7 }],
  [B.spring, {}],
  [B.give, { x: 106, f: -1, sit: true, lean: -3, nod: 1, sword: null, hx: 8, hy: 6, ox: 3, oy: 8 }],
  [24300, { hx: 12, hy: 3 }],
  [B.rest, { hx: 5, hy: 8, held: false }],
  [25600, { nod: 3, shut: true }],
  [B.scatter, {}],
]);

export function oldManAt(t) {
  if (t >= B.summit && t < B.memory) return summitMan(t);
  if (t >= B.cut && t < B.scatter + 700) return springMan(t);
  return null;
}

// ---- the child ----------------------------------------------------------

// A very small person with a topknot, a lantern, and later a great deal to carry.
function paintChild(s, c, t) {
  const { x, y, f = 1, walk = 0, bow = 0, lantern = false, sword = false, hat = false, hatDrop = 0, reach = 0 } = c;
  const X = Math.round(x);
  const Y = Math.round(y);
  const step = walk ? Math.round(Math.sin(t / 120) * 2) : 0;
  const bx = X + f * Math.round(bow * 3);
  const top = Y - 8 + Math.round(bow * 2) - (walk && Math.abs(step) === 0 ? 1 : 0);
  line(s, X - 1, Y - 3, X - 2 - step, Y, SOFT, 2);
  line(s, X + 1, Y - 3, X + 1 + step, Y, SOFT, 2);
  poly(s, [[bx - 2, top], [bx + 2, top], [X + 3, Y - 2], [X - 3, Y - 2]], SOFT);
  line(s, bx - 2, top + 3, bx + 2, top + 3, LOW);
  const hx = bx + f * Math.round(bow * 3);
  const hy = top - 3 + Math.round(bow * 3);
  oval(s, hx, hy, 2.6, 2.6, HOT);
  s.set(hx + f, hy, BG);
  if (!hat) { box(s, hx - 3 * f, hy - 2, 2, 2, SOFT); box(s, hx - 1, hy - 4, 2, 2, SOFT); line(s, hx - 2, hy - 2, hx + 2, hy - 2, SOFT); }
  if (hat) {
    const hh = hy - 3 + hatDrop * 3;
    poly(s, [[hx - 8, hh + 1], [hx + 8, hh + 1], [hx + 2, hh - 3], [hx - 2, hh - 3]], MID);
    line(s, hx - 8, hh + 1, hx + 8, hh + 1, GLINT);
    line(s, hx - 4, hh - 1, hx + 4, hh - 1, LOW);
  }
  const ax = bx + f * (3 + reach * 3);
  const ay = top + 3 - reach * 2;
  line(s, bx, top + 1, ax, ay, MID);
  s.set(ax, ay, GLINT);
  if (lantern) {
    line(s, ax, ay, ax + f * 3, ay - 2, LOW);
    const lx = ax + f * 3 + Math.round(Math.sin(t / 240));
    box(s, lx - 1, ay - 1, 3, 4, HOT);
    box(s, lx, ay, 1, 2, GLINT);
    box(s, lx - 1, ay - 2, 3, 1, LOW);
  }
  if (sword) {
    // Far too long for its new owner: it rides on a shoulder.
    line(s, ax + f, ay + 1, ax - f * 4, ay - 1, SOFT, 2);
    line(s, ax - f * 4, ay - 1, ax - f * 18, ay - 8, GLINT);
    box(s, ax - f * 4, ay - 2, 1, 4, HOT);
  }
}

const child = (s, c, t) => cutout(s, (g) => paintChild(g, c, t), { rim: GLINT });

export function childAt(t) {
  if (t >= B.summit && t < B.memory) {
    const x = path([[B.summit, 2], [7900, 52], [B.wind + 350, 52], [B.stand + 300, 112]], t);
    const moving = t < 7900 || (t > B.wind + 350 && t < B.stand + 300);
    return { x, y: 52, f: t > B.stand + 300 ? -1 : 1, walk: moving ? 1 : 0, lantern: true };
  }
  if (t >= B.cut && t < B.depart) {
    // It runs out into the blossom, then comes back to where he sits.
    const x = path([[21800, 112], [B.spring, 58], [B.give + 100, 58], [24300, 83], [28100, 83], [B.hatOn, 93], [29300, 92]], t);
    const hat = t >= B.hatOn;
    return {
      x, y: 52, f: t < B.spring ? -1 : 1, walk: (t > 21800 && t < B.spring) || (t > B.give + 100 && t < 24300) || (t > 28100 && t < B.hatOn) ? 1 : 0,
      reach: ease(t, 24000, 24500) * (1 - ease(t, 25000, 25400)), sword: t >= 24700, hat,
      hatDrop: hat ? 1 - ease(t, 29000, 29400) : 0,
    };
  }
  if (t >= B.depart) {
    const x = path([[B.depart, 92], [B.farewell, 42]], t);
    const turned = t >= B.farewell + 150;
    return {
      x, y: 52 + (92 - x) * 0.1, f: turned ? 1 : -1, walk: t < B.farewell ? 1 : 0, sword: true, hat: true,
      bow: ease(t, B.farewell + 350, B.farewell + 700) * (1 - ease(t, B.farewell + 1000, B.farewell + 1300)),
    };
  }
  return null;
}

// ---- weather ------------------------------------------------------------

export const stormAt = (t) => ease(t, B.wind, B.giant + 600) * (1 - ease(t, B.cut, B.cut + 300));

// Three depths of snow. Wind drives it sideways when the storm arrives.
function snow(s, t, density = 1) {
  const storm = stormAt(t);
  // The travel is integrated so that a rising wind never makes flakes jump back.
  const gale = Math.max(0, Math.min(t, B.cut) - B.wind) * 0.06;
  for (let i = 0; i < 120; i++) {
    const depth = i % 3;
    if (noise(i, 91) > density * (0.55 + storm * 0.45)) continue;
    const fall = frac(noise(i, 92) + (t / D) * (6 + depth * 4));
    const x = ((noise(i, 93) * 200 + Math.sin(fall * 17 + i) * 3 + gale * (1 + depth * 0.7)) % 180 + 180) % 180 - 10;
    const y = fall * 70 - 3;
    const ink = depth === 0 ? SOFT : depth === 1 ? MID : GLINT;
    s.set(x, y, ink);
    if (storm > 0.3) for (let k = 1; k < 2 + depth * storm * 2; k++) s.set(x - k, y - k * 0.25, k > 2 ? LOW : ink - 1);
    else if (depth === 2 && i % 4 === 0) { s.set(x + 1, y, MID); s.set(x, y + 1, MID); }
  }
}

function gradient(s, bands, from, to) {
  for (let y = from; y < to; y++) {
    let b = 0;
    while (b + 1 < bands.length && y >= bands[b + 1][0]) b++;
    const next = bands[b + 1];
    for (let x = 0; x < W; x++) s.buf[y * W + x] = next && y >= next[0] - 2 && (x + y) % 2 === 0 ? next[1] : bands[b][1];
  }
}

// A jagged snow mountain: lit on one face, shadowed on the other.
function mountain(s, cx, peak, width, base, body, lit, shadow) {
  const reach = width;
  for (let x = Math.max(0, cx - reach); x < Math.min(W, cx + reach); x++) {
    const top = Math.round(peak + (Math.abs(x - cx) / reach) * (base - peak) + Math.sin(x * 0.71) * 1.2 + Math.sin(x * 0.29) * 1.4);
    for (let y = Math.max(0, top); y <= base; y++) {
      const seam = cx + Math.sin(y * 0.55) * 2.5 + (y - peak) * 0.25;
      const capped = y - top < 5 - Math.abs(x - cx) / reach * 4 + Math.sin(x * 1.7) * 2;
      s.buf[y * W + x] = capped ? (x < seam ? lit : body + 1) : x < seam ? body : shadow;
    }
  }
}

// ---- act 1: the climb ---------------------------------------------------

export const slopeY = (x) => Math.round(61 - x * 0.2 + Math.sin(x * 0.09) * 1.5);

export function climbAt(t) {
  const p = span(t, B.climb, B.summit);
  // He rests once, halfway.
  const x = path([[B.climb, 6], [2700, 52], [3500, 52], [B.summit, 118]], t);
  return { x, y: slopeY(x), resting: t > 2700 && t < 3500, p };
}

function drawClimb(s, t) {
  gradient(s, [[0, BG], [9, DEEP], [24, SHADE], [38, LOW]], 0, H);
  for (let i = 0; i < 28; i++) if (wave(t, 11 + (i % 6), noise(i, 5)) > -0.3) s.set(noise(i, 6) * W, noise(i, 7) * 22, i % 5 ? SOFT : GLINT);
  // The same moon, low and pale.
  ring(s, 30, 15, 15, 15, SHADE, (i) => i % 2 === 0);
  oval(s, 30, 15, 10, 10, MID);
  oval(s, 28, 13, 7, 7, HOT);
  oval(s, 26, 11, 3, 2, GLINT);
  oval(s, 34, 18, 2, 1.5, SOFT);
  const pan = t / 900;
  mountain(s, Math.round(64 - pan), 14, 52, 48, SHADE, SOFT, DEEP);
  mountain(s, Math.round(146 - pan * 1.4), 6, 60, 52, LOW, MID, SHADE);
  mountain(s, Math.round(8 - pan * 0.7), 27, 40, 55, LOW, SOFT, SHADE);
  // The slope itself.
  for (let x = 0; x < W; x++) {
    const top = slopeY(x);
    for (let y = top; y < H; y++) {
      const d = y - top;
      s.buf[y * W + x] = d === 0 ? HOT : d < 2 ? MID : d < 5 ? SOFT : d < 9 ? ((x + y) % 2 ? SOFT : LOW) : LOW;
    }
  }
  // The summit tree, waiting.
  line(s, 145, slopeY(145), 146, 18, BG, 3);
  for (const [a, b, c, d] of [[146, 24, 136, 15], [147, 22, 156, 13], [146, 19, 141, 8], [138, 17, 131, 17], [152, 17, 159, 18], [141, 11, 135, 7]]) line(s, a, b, c, d, BG, 1);
  // Snow-laden pines.
  for (const [x, size] of [[104, 17], [123, 23], [147, 18], [60, 10]]) {
    const y = 66;
    cutout(s, (g) => {
      for (let k = 0; k < 4; k++) {
        const w = size * 0.52 * (1 - k * 0.2);
        const low = y - k * size * 0.24;
        const top = low - size * 0.38;
        poly(g, [[x - w, low], [x, top], [x + w, low]], DEEP);
        // Snow lying along each tier.
        line(g, x - w, low - 1, x, top, GLINT);
        line(g, x, top, x + w * 0.55, low - size * 0.17, SOFT);
        for (let i = -w + 2; i < w - 1; i += 3) g.set(x + i, low, SHADE);
      }
    });
  }
  const a = climbAt(t);
  // Footprints left behind them.
  for (let x = 4; x < a.x - 6; x += 5) { s.set(x, slopeY(x) + 1, LOW); s.set(x + 1, slopeY(x) + 1, SHADE); }
  const step = a.resting ? 0 : Math.sin(a.x * 0.55);
  const kid = Math.max(-8, a.x - 20 - (a.resting ? -4 : Math.sin(t / 500) * 3));
  child(s, { x: kid, y: slopeY(kid), walk: a.resting ? 0 : 1, lantern: true }, t);
  // Lantern light on the snow.
  ring(s, kid + 6, slopeY(kid) - 3, 8, 6, MID, (i) => i % 3 === 0);
  swordsman(s, pose({
    x: a.x, y: a.y, drop: a.resting ? 4 : Math.abs(step) > 0.7 ? 1 : 2, lean: 3, nod: a.resting ? 2 : 1,
    footA: -1 - step * 4, footB: 1 + step * 4, hx: 7, hy: 5, ox: -3, oy: 7, held: true,
  }), t);
  // He leans on a staff.
  const staff = a.x + 10 + (a.resting ? 0 : step * 2);
  line(s, staff - 1, a.y - 13, staff + 1, slopeY(staff), BG, 3);
  line(s, staff, a.y - 13, staff + 2, slopeY(staff), MID);
  // His breath.
  const puff = frac(t / 1300);
  if (puff < 0.6) ring(s, a.x + 9 + puff * 9, a.y - 17 - puff * 3, 1 + puff * 3, 1 + puff * 2, puff < 0.3 ? MID : SOFT, (i) => i % 2 === 0);
  snow(s, t, 1);
}

// ---- the summit ---------------------------------------------------------

// One tree, grown once: bare in winter, buried in blossom in spring.
const BRANCHES = [];
const TIPS = [];
(function grow(x, y, a, len, thick, id) {
  const x2 = x + Math.cos(a) * len;
  const y2 = y + Math.sin(a) * len;
  BRANCHES.push([x, y, x2, y2, thick]);
  if (thick <= 1) { TIPS.push([x2, y2]); return; }
  grow(x2, y2, a - 0.55 - noise(id, 95) * 0.35, len * 0.78, thick - 1, id * 2 + 1);
  grow(x2, y2, a + 0.5 + noise(id, 96) * 0.4, len * 0.76, thick - 1, id * 2 + 2);
  if (thick > 2) TIPS.push([x2, y2]);
}(128, 40, -1.68, 12, 4, 1));
// Two long low boughs, reaching out over the summit.
for (const [x, y, x2, y2] of [[127, 38, 106, 25], [106, 25, 94, 27], [106, 25, 99, 17], [129, 36, 148, 27], [148, 27, 159, 29]]) {
  BRANCHES.push([x, y, x2, y2, 2]);
  TIPS.push([x2, y2]);
}

function drawTree(s, t, bloom) {
  cutout(s, (g) => {
    poly(g, [[117, 54], [124, 50], [124, 39], [132, 39], [131, 49], [141, 54]], DEEP);
    line(g, 125, 40, 124, 50, SOFT);
    for (const [a, b, c, d, thick] of BRANCHES) {
      line(g, a, b, c, d, DEEP, thick);
      if (bloom === 0) line(g, a, b - 1, c, d - 1, thick > 1 ? HOT : MID);
    }
  }, { edge: BG });
  if (bloom <= 0) return;
  TIPS.forEach(([x, y], i) => {
    const sway = Math.round(wave(t, 12, i * 0.11) * 0.8);
    const r = (3.4 + noise(i, 97) * 3.6) * bloom;
    oval(s, x + sway, y + 1, r, r * 0.65, LOW);
    oval(s, x + sway - 1, y, r * 0.75, r * 0.5, MID);
    for (let k = 0; k < 9; k++) {
      const px = x + sway + (noise(i * 13 + k, 98) - 0.5) * r * 2;
      const py = y + (noise(i * 13 + k, 99) - 0.65) * r * 1.2;
      s.set(px, py, k < 3 ? GLINT : HOT);
      if (k < 2) { s.set(px + 1, py, HOT); s.set(px, py + 1, HOT); }
    }
  });
}

const groundY = (x) => Math.round(53 - 1.5 * Math.exp(-(((x - 128) / 18) ** 2)) + (Math.abs(x - 80) > 62 ? (Math.abs(x - 80) - 62) * 0.15 : 0));

function drawSummit(s, t) {
  const storm = stormAt(Math.min(t, B.cut - 1));
  gradient(s, [[0, BG], [12, DEEP], [28, SHADE], [40, LOW]], 0, H);
  for (let i = 0; i < 24; i++) if (storm < 0.5 && wave(t, 11 + (i % 6), noise(i, 5)) > -0.2) s.set(noise(i, 8) * W, noise(i, 9) * 24, i % 5 ? SOFT : GLINT);
  mountain(s, 30, 33, 46, 54, SHADE, SOFT, DEEP);
  mountain(s, 84, 41, 34, 54, SHADE, LOW, DEEP);
  mountain(s, 158, 30, 38, 54, SHADE, SOFT, DEEP);
}

function drawSnowfield(s) {
  for (let x = 0; x < W; x++) {
    const top = groundY(x);
    for (let y = top; y < H; y++) {
      const d = y - top;
      s.buf[y * W + x] = d === 0 ? HOT : d < 2 ? MID : d < 5 ? SOFT : d < 7 ? ((x + y) % 2 ? SOFT : LOW) : LOW;
    }
  }
  for (let i = 0; i < 26; i++) box(s, noise(i, 101) * W, 56 + noise(i, 102) * 8, 2 + noise(i, 103) * 8, 1, i % 3 ? SHADE : MID);
}

// ---- the winter ---------------------------------------------------------

export const giantAt = (t) => ({
  form: ease(t, B.giant, B.giant + 1100) * (t < B.cut ? 1 : 0),
  x: path([[B.giant, 18], [B.swipe - 500, 30], [B.fall + 200, 40], [B.closeUp, 36]], t),
  y: path([[B.giant, 34], [B.stand + 500, 19]], t) + wave(t, 24) * 1.2,
});

// The thing from the first night, come back wearing the blizzard.
function drawGiant(s, t) {
  const g = giantAt(t);
  if (g.form <= 0) return;
  const { x, y, form } = g;
  const mine = (px, py) => noise(Math.floor((px - t / 38) / 2) + py * 53, 104) < form;
  // A body of driving snow.
  for (let py = 0; py < 54; py++) {
    for (let px = 0; px < 110; px++) {
      const head = Math.hypot((px - x) / 25, (py - y) / 19);
      const shoulders = Math.hypot((px - x + 4) / 48, (py - y - 30) / 17);
      if (head > 1.18 && shoulders > 1.1) continue;
      if (!mine(px, py)) continue;
      const inner = Math.min(head, shoulders);
      const streak = Math.sin(py * 0.9 + (px - t / 14) * 0.17) + Math.sin(py * 0.37 - (px - t / 21) * 0.09);
      if (inner > 1) { if (streak > 0.7) s.set(px, py, SOFT); }
      else s.set(px, py, inner > 0.9 ? (streak > 0 ? MID : SOFT) : streak > 1.25 ? SOFT : streak > 0.3 ? LOW : SHADE);
    }
  }
  if (form < 0.45) return;
  // Horns.
  for (const side of [-1, 1]) {
    cutout(s, (c) => {
      poly(c, [[x + side * 11, y - 13], [x + side * 25, y - 18], [x + side * 30, y - 28], [x + side * 31, y - 16], [x + side * 20, y - 7]], MID);
      line(c, x + side * 12, y - 13, x + side * 25, y - 18, GLINT);
      line(c, x + side * 25, y - 18, x + side * 30, y - 28, GLINT);
    });
    // Burning eyes under a heavy brow.
    const glare = t > B.swipe - 300 ? 1.25 : 1;
    poly(s, [[x + side * 3, y - 1], [x + side * 16, y - 8 * glare], [x + side * 13, y]], GLINT);
    box(s, x + side * 10 - 1, y - 4, 2, 3, BG);
    line(s, x + side * 2, y - 4, x + side * 19, y - 11, BG, 2);
    line(s, x + side * 2, y - 5, x + side * 19, y - 12, HOT);
  }
  // A maw of icicles.
  const gape = 3 + ease(t, B.swipe - 600, B.swipe) * 5 + wave(t, 61) * 0.8;
  oval(s, x, y + 10, 14, gape, BG);
  for (let i = -12; i <= 12; i += 4) {
    const edge = gape * Math.sqrt(Math.max(0, 1 - (i / 14) ** 2));
    poly(s, [[x + i - 1, y + 10 - edge], [x + i + 1, y + 10 - edge], [x + i, y + 10 - edge + 3.5]], GLINT);
    if (i % 8 === 0) poly(s, [[x + i + 1, y + 10 + edge], [x + i + 3, y + 10 + edge], [x + i + 2, y + 7 + edge]], HOT);
  }
  // The great hand: raised, then swept across the summit.
  const rise = ease(t, B.swipe - 1100, B.swipe - 300);
  const sweep = ease(t, B.swipe - 150, B.swipe + 330);
  if (rise > 0 && t < B.swipe + 900) {
    const cx = lerp(lerp(46, 70, rise), 88, sweep);
    const cy = lerp(lerp(50, 9, rise), 41, sweep) + (t > B.swipe + 450 ? span(t, B.swipe + 450, B.swipe + 900) * 30 : 0);
    cutout(s, (c) => {
      line(c, x + 24, y + 22, cx - 8, cy + 3, LOW, 7);
      oval(c, cx, cy, 8, 6, SOFT);
      for (let f = 0; f < 4; f++) {
        const a = lerp(-1.5, 0.3, sweep) + f * 0.48;
        const kx = cx + Math.cos(a) * 11;
        const ky = cy + Math.sin(a) * 10;
        line(c, cx, cy, kx, ky, SOFT, 3);
        line(c, kx, ky, kx + Math.cos(a + 0.7) * 7, ky + Math.sin(a + 0.7) * 7, GLINT);
      }
    }, { rim: HOT });
  }
}

function drawWinter(s, t) {
  drawSummit(s, t);
  drawGiant(s, t);
  drawSnowfield(s);
  drawTree(s, t, 0);
  const man = oldManAt(t);
  const kid = childAt(t);
  // The child's lantern holds a small circle of warmth.
  if (kid) ring(s, kid.x + kid.f * 7, kid.y - 4, 8 + wave(t, 51), 6, MID, (i) => i % 3 === 0);
  if (kid) child(s, kid, t);
  if (man) swordsman(s, man, t, { rim: HOT });
  if (t >= 8950 && t < 9500) { box(s, man.x + 2, 25, 2, 4, GLINT); box(s, man.x + 2, 30, 2, 2, GLINT); }
  // The staff, set down.
  if (t > B.kneel) line(s, 55, 55, 72, 56, SOFT);
  // The blow lands.
  const hit = t - B.swipe - 150;
  if (hit > 0 && hit < 800) {
    const p = hit / 800;
    for (let i = 0; i < 46; i++) {
      const a = -0.2 - noise(i, 106) * 2.7;
      const r = easeOut(p) * (14 + noise(i, 107) * 46);
      line(s, 78 + Math.cos(a) * r, 52 + Math.sin(a) * r * 0.7 + p * p * 18, 78 + Math.cos(a) * (r + 2), 52 + Math.sin(a) * (r + 2) * 0.7 + p * p * 18, p < 0.4 ? GLINT : i % 2 ? HOT : MID);
    }
    if (p < 0.12) oval(s, 80, 38, 12, 9, GLINT);
  }
  snow(s, t, 1);
}

// ---- close-up: two ages in one blade ------------------------------------

export const youngEyesAt = (t) => ease(t, B.young, B.young + 650);

function drawBladeCloseUp(s, t) {
  s.buf.fill(BG);
  const push = ease(t, B.closeUp, B.memory);
  const open = 0.28 + ease(t, 14500, 14900) * 0.16 + youngEyesAt(t) * 0.2;
  // The old face above, deep under the hat.
  for (let y = 5; y < 34; y++) {
    const half = 52 - Math.max(0, y - 22) * 1.2;
    box(s, 80 - half, y, half * 2, 1, y < 11 ? DEEP : y < 15 ? SHADE : LOW);
  }
  for (let x = 0; x < W; x++) {
    const edge = Math.round(6 + ((x - 80) / 80) ** 2 * 8 + push);
    for (let y = 0; y < edge; y++) s.set(x, y, (x + y * 2) % 7 === 0 || (x - y * 2 + 700) % 7 === 0 ? LOW : SHADE);
    s.set(x, edge, SOFT);
  }
  for (const side of [-1, 1]) {
    const ex = 80 + side * 23;
    // Heavy white brows, and a lifetime of creases.
    for (let i = -14; i <= 14; i++) {
      const by = 15 - Math.round(i * side * 0.18) + Math.round(Math.abs(i) / 9);
      box(s, ex + i, by, 1, 3, Math.abs(i) > 11 ? MID : (i + side * 3) % 4 === 0 ? HOT : GLINT);
      const arch = 1 - (i * i) / 130;
      if (arch <= 0.05) continue;
      const top = 23 - Math.round(arch * 4 * open);
      const bottom = 23 + Math.round(arch * 3 * open);
      for (let y = top; y <= bottom; y++) s.set(ex + i, y, MID);
      s.set(ex + i, top - 1, BG);
      s.set(ex + i, bottom + 1, SHADE);
    }
    oval(s, ex - side * 2, 23, 2, Math.max(0.6, 2.4 * open), BG);
    s.set(ex - side * 2 - 1, 22, GLINT);
    for (let k = 0; k < 3; k++) line(s, ex + side * 14, 22 + k * 2.5, ex + side * (21 - k), 21 + k * 4, SHADE);
    line(s, ex - 9, 28, ex + 7, 29, SHADE);
    // Moustache.
    poly(s, [[80, 30], [80 + side * 14, 31], [80 + side * 24, 34], [80 + side * 12, 34], [80, 33]], GLINT);
  }
  line(s, 81, 21, 78, 28, SHADE);
  line(s, 78, 28, 83, 29, SHADE);
  // The blade, lying across the frame, and what it remembers.
  const top = (x) => Math.round(37 - (x - 80) * 0.025);
  for (let x = 0; x < W; x++) {
    const y = top(x);
    s.set(x, y - 2, BG);
    s.set(x, y - 1, GLINT);
    box(s, x, y, 1, 17, DEEP);
    // The temper line.
    const temper = y + 17 + Math.round(Math.sin(x * 0.42) * 1.2 + Math.sin(x * 0.17));
    box(s, x, y + 17, 1, 5, MID);
    box(s, x, temper, 1, 2, HOT);
    s.set(x, y + 22, BG);
    s.set(x, y + 1, SHADE);
  }
  const young = youngEyesAt(t);
  const reveal = ease(t, 14650, B.young);
  for (const side of [-1, 1]) {
    const ex = 80 + side * 23;
    const ey = top(ex) + 10;
    for (let i = -13; i <= 13; i++) {
      // Reflected brow: dark and sharp where the old one is white.
      const by = ey - 6 - Math.round(i * side * 0.3);
      if (noise(i + side * 40, 108) < reveal) box(s, ex + i, by, 1, 2, young > 0.4 ? HOT : SOFT);
      const arch = 1 - (i * i) / 125;
      if (arch <= 0.05 || reveal <= 0) continue;
      const lift = young > 0 ? young : 0.12;
      const a = ey - Math.round(arch * 5 * lift);
      const b = ey + Math.round(arch * 3 * lift);
      for (let y = a; y <= b; y++) s.set(ex + i, y, young > 0.5 ? HOT : SOFT);
      s.set(ex + i, a - 1, young > 0.5 ? GLINT : MID);
      s.set(ex + i, b + 1, MID);
    }
    if (young > 0.25) {
      oval(s, ex - side * 2, ey, 3, 4 * young, BG);
      box(s, ex - side * 2 - 2, ey - 2, 2, 2, GLINT);
    }
  }
  // Snow resting on the steel, and a gleam running along it.
  const gleam = lerp(-30, 200, span(t, 15900, B.memory));
  if (t > 15900) for (let y = 34; y < 62; y++) for (let k = 0; k < 14; k++) {
    const x = Math.round(gleam - (y - 34) * 0.8 + k);
    if (x >= 0 && x < W) s.buf[y * W + x] = Math.min(GLINT, s.buf[y * W + x] + (k > 4 && k < 10 ? 4 : 2));
  }
  for (let i = 0; i < 30; i++) {
    const fall = frac(noise(i, 109) + t / 3400);
    s.set(noise(i, 110) * W + Math.sin(fall * 9 + i) * 3, fall * 68 - 2, i % 3 ? MID : GLINT);
  }
  // A tear of melted snow rings the steel.
  const drop = span(t, 14750, B.young - 40);
  if (drop > 0 && drop < 1) box(s, 80, 30 + drop * drop * 15, 2, 3, GLINT);
  const age = t - B.young;
  if (age > 0 && age < 700) for (let n = 0; n < 2; n++) {
    const r = age * 0.14 - n * 11;
    if (r > 2) ring(s, 80, 47, r, r * 0.22, age < 280 ? GLINT : MID, (i) => i % 2 === 0 || age < 380);
  }
}

// ---- every swordsman he has been ----------------------------------------

// A brushed circle, heavy at the start of the stroke and dry at its end.
function brush(s, cx, cy, rx, ry, p, weight = 3, start = -1.9) {
  const n = Math.round(clamp01(p) * 150);
  for (let i = 0; i <= n; i++) {
    const q = i / 150;
    const a = start + q * TAU * 0.93;
    const w = weight * (0.35 + Math.sin(q * Math.PI * 0.85 + 0.35) * 0.75);
    for (let k = -Math.ceil(w / 2); k <= Math.ceil(w / 2); k++) {
      if (Math.abs(k) > w / 2) continue;
      if (q > 0.6 && noise(k + 11, 111) < (q - 0.6) * 1.7 && noise(i >> 3, 112 + k) > 0.35) continue;
      s.set(cx + Math.cos(a) * (rx + k), cy + Math.sin(a) * (ry + k * 0.7), Math.abs(k) < w / 4 ? GLINT : HOT);
    }
  }
}

const YOUNG = { age: 'young', y: 55, held: true };

export function selvesAt(t) {
  const merge = ease(t, B.merge, B.raise - 80);
  const make = (at, from, to) => {
    if (t < at) return null;
    const enter = easeOut(span(t, at, at + 420));
    const x = lerp(lerp(from, to, enter), 80, merge);
    return { x, show: enter };
  };
  return { rain: make(B.rain, -20, 30), leap: make(B.leap, 180, 128), circle: make(B.circle, 80, 80), merge };
}

function drawMemory(s, t) {
  s.buf.fill(BG);
  const selves = selvesAt(t);
  const gone = selves.merge;
  // A slow vortex of snow around the center of him.
  for (let i = 0; i < 130; i++) {
    const q = frac(noise(i, 113) - (t - B.memory) / (2600 - gone * 1400));
    const a = noise(i, 114) * TAU + (1 - q) * 4;
    const r = 6 + q * 95;
    const x = 80 + Math.cos(a) * r;
    const y = 36 + Math.sin(a) * r * 0.45;
    s.set(x, y, q < 0.25 ? MID : q < 0.55 ? SOFT : LOW);
    if (gone > 0.2) s.set(80 + Math.cos(a - 0.06) * (r + 4), 36 + Math.sin(a - 0.06) * (r + 4) * 0.45, LOW);
  }
  const fade = 1 - ease(t, B.merge, B.merge + 450);
  // The night of the rain: lightning, bridge rail, the draw.
  if (selves.rain) {
    const { x, show } = selves.rain;
    if (fade > 0.3) {
      for (let i = 0; i < 26; i++) {
        const q = frac(noise(i, 115) + t / 420);
        const rx = 4 + noise(i, 116) * 54;
        if (noise(i, 117) < show) line(s, rx - q * 8, q * 52, rx - q * 8 - 2, q * 52 + 4, SOFT);
      }
      box(s, 4, 56, 54 * show, 1, SOFT);
      for (let k = 8; k < 4 + 54 * show; k += 12) box(s, k, 56, 2, 6, LOW);
      if (t - B.rain > 180 && t - B.rain < 330) for (const [a, b, c, d] of [[50, 0, 42, 9], [42, 9, 48, 13], [48, 13, 38, 26]]) line(s, a, b, c, d, GLINT);
    }
    const cut = ease(t, B.rain + 330, B.rain + 520);
    swordsman(s, pose({ ...YOUNG, x, f: 1, drop: 4, lean: 3, footA: -9, footB: 8, sword: lerp(1.9, -0.25, cut), hx: lerp(-2, 10, cut), hy: lerp(8, 3, cut), ox: -4, oy: 6 }), t);
    if (cut > 0.2 && t < B.rain + 800) line(s, x + 2, 52, x + 34, 38, GLINT);
  }
  // The moon above the lake, and the leap across it.
  if (selves.leap) {
    const { x, show } = selves.leap;
    if (fade > 0.3) { oval(s, 130, 16, 13 * show, 13 * show, SOFT); oval(s, 128, 14, 9 * show, 9 * show, MID); }
    const hang = Math.sin(span(t, B.leap, B.merge) * Math.PI * 0.8) * 6;
    swordsman(s, pose({ ...YOUNG, x, y: 42 - hang * (1 - gone) + gone * 13, f: -1, lean: 3, footA: -9, footB: -1, sword: lerp(-2.4, 0.2, ease(t, B.leap + 280, B.leap + 560)), hx: 7, hy: 0, ox: 4, oy: 2 }), t);
  }
  // The circle painted on the water.
  if (selves.circle) {
    const { x, show } = selves.circle;
    const p = ease(t, B.circle + 150, B.circle + 950);
    brush(s, 80, 33, 40 + gone * 6, 27 + gone * 3, p, 3.4);
    if (fade > 0.3) for (let k = 0; k < 7; k++) box(s, x - 18 + k * 6 + wave(t, 40, k * 0.2) * 2, 57 + (k % 2) * 2, 5 * show, 1, k % 2 ? SOFT : MID);
    const arc = lerp(-1.5, 0.5, p);
    swordsman(s, pose({ ...YOUNG, x, f: 1, drop: 3, lean: 2, footA: -8, footB: 7, sword: arc, hx: 8, hy: 2 + arc * 3, ox: 5, oy: 5 }), t);
  }
  // And the one who is all of them.
  const bright = ease(t, B.merge + 150, B.raise);
  if (bright > 0) {
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + t / 1400;
      line(s, 80 + Math.cos(a) * 17, 40 + Math.sin(a) * 15, 80 + Math.cos(a) * (17 + bright * (12 + (i % 3) * 14)), 40 + Math.sin(a) * (15 + bright * (6 + (i % 3) * 7)), i % 3 ? SOFT : MID);
    }
    const lift = ease(t, B.raise, B.cut - 150);
    swordsman(s, pose({
      ...YOUNG, x: 80, f: -1, drop: lerp(4, 1, lift), lean: lerp(2, -1, lift), footA: -9, footB: 8,
      sword: lerp(0.8, -1.75, lift), hx: lerp(6, 1, lift), hy: lerp(5, -6, lift), ox: lerp(3, 0, lift), oy: lerp(6, -5, lift),
    }), t, { rim: GLINT, edge: bright > 0.5 ? GLINT : BG });
    if (t > B.raise + 250) {
      const k = span(t, B.raise + 250, B.cut);
      const star = Math.sin(k * Math.PI) * 14;
      line(s, 80 - star, 15, 80 + star, 15, GLINT);
      line(s, 80, 15 - star * 0.6, 80, 15 + star * 0.6, GLINT);
    }
  }
  for (const at of [B.rain, B.leap, B.circle]) if (t >= at && t < at + 80) for (let y = 0; y < H; y += 2) box(s, 0, y, W, 1, SHADE);
}

// ---- the cut, and spring ------------------------------------------------

function drawSpringSky(s, t) {
  gradient(s, [[0, DEEP], [13, SHADE], [28, LOW], [42, SOFT]], 0, H);
  // A vast morning sun setting into a sea of cloud.
  const sink = ease(t, B.spring, B.iris) * 5;
  for (let k = 0; k < 18; k++) {
    const a = Math.PI + (k / 17) * Math.PI;
    const reach = 30 + (k % 2) * 16 + wave(t, 14, k * 0.21) * 3;
    line(s, 38 + Math.cos(a) * 21, 38 + sink + Math.sin(a) * 21, 38 + Math.cos(a) * reach, 38 + sink + Math.sin(a) * reach, k % 2 ? LOW : SOFT);
  }
  oval(s, 38, 38 + sink, 17, 17, HOT);
  oval(s, 38, 37 + sink, 13, 13, GLINT);
  mountain(s, 12, 37, 30, 54, LOW, MID, SHADE);
  mountain(s, 74, 43, 28, 54, LOW, SOFT, SHADE);
  mountain(s, 154, 29, 40, 54, SHADE, SOFT, DEEP);
  for (let i = 0; i < 16; i++) {
    const x = ((noise(i, 118) * 210 + (t / D) * 210) % 210) - 25;
    const y = 45 + noise(i, 119) * 8;
    oval(s, x, y, 9 + noise(i, 120) * 12, 1.6, i % 2 ? LOW : SOFT);
  }
}

function drawSpringGround(s, t) {
  for (let x = 0; x < W; x++) {
    const top = groundY(x);
    for (let y = top; y < H; y++) {
      const d = y - top;
      s.buf[y * W + x] = d === 0 ? HOT : d < 2 ? LOW : d < 7 ? SHADE : DEEP;
    }
    // New grass.
    if (noise(x, 121) > 0.55) {
      const bend = Math.round(wave(t, 19, x * 0.02));
      s.set(x, top - 1, MID);
      if (noise(x, 122) > 0.6) s.set(x + bend, top - 2, HOT);
    }
  }
  for (let i = 0; i < 44; i++) {
    const x = noise(i, 123) * W;
    const y = 56 + noise(i, 124) * 8;
    s.set(x, y, i % 4 === 0 ? GLINT : i % 2 ? MID : SOFT);
    if (i % 4 === 0) { s.set(x + 1, y, HOT); s.set(x, y + 1, MID); }
  }
}

function petal(s, x, y, turn, ink = GLINT) {
  if (turn === 0) { s.set(x, y, ink); s.set(x + 1, y, HOT); }
  else if (turn === 1) { s.set(x, y, ink); s.set(x, y + 1, HOT); }
  else s.set(x, y, HOT);
}

function petalFall(s, t, count) {
  for (let i = 0; i < count; i++) {
    const fall = frac(noise(i, 125) + (t / D) * (5 + (i % 4)));
    const x = ((noise(i, 126) * 200 - fall * 44 + Math.sin(fall * 21 + i) * 4) % 190 + 190) % 190 - 15;
    petal(s, x, fall * 72 - 4, Math.floor(fall * 31 + i) % 3);
  }
}

// ---- petals and the crane -----------------------------------------------

export function craneAt(t) {
  const p = span(t, B.crane, 31600);
  return {
    x: path([[B.crane, 96], [28500, 78], [29600, 54], [31600, 36]], t),
    y: path([[B.crane, 31], [28500, 22], [29600, 20], [31600, 25]], t),
    k: lerp(1, 0.28, easeIO(span(t, 29200, 31600))),
    flap: Math.sin((t - B.crane) / 170),
    p,
  };
}

// A crane flying left, broad wings beating.
function paintCrane(s, c) {
  const { x, y, k, flap } = c;
  const P = (pts, ink) => poly(s, pts.map(([a, b]) => [x + a * k, y + b * k]), ink);
  const L = (a, b, d, e, ink, th = 1) => line(s, x + a * k, y + b * k, x + d * k, y + e * k, ink, th);
  const lift = -flap * 15;
  // Far wing.
  P([[1, -1], [8, lift * 0.75 - 4], [20, lift * 0.95 - 5], [15, lift * 0.55], [18, lift * 0.55 + 3], [10, 0]], MID);
  oval(s, x, y + k, 9 * k, 3.4 * k, HOT);
  // Neck, head, beak.
  L(-7, 0, -15, -3, GLINT, 2);
  L(-15, -3, -19, -5, GLINT, 2);
  oval(s, x - 20 * k, y - 5 * k, 2.2 * k, 1.8 * k, GLINT);
  L(-22, -5, -29, -3, MID);
  if (k > 0.6) s.set(x - 20 * k, y - 5.5 * k, BG);
  // Tail and trailing legs.
  P([[7, -1], [17, 1], [14, 3], [7, 3]], GLINT);
  L(9, 3, 23, 6, SOFT);
  // Near wing, with separate flight feathers.
  P([[-5, 0], [-3, lift * 0.65 - 1], [6, lift - 2], [11, lift * 0.8], [8, lift * 0.45 + 1], [6, 2]], GLINT);
  for (let i = 0; i < 4; i++) L(6 + i * 2, lift - 2 + i * 1.2, 15 + i * 1.5, lift * 1.08 + i * 3, i % 2 ? HOT : GLINT);
}

const body = { points: null, from: null };
// The pixels of the resting man, which become the petals.
function restingPixels() {
  if (body.points) return body.points;
  layer.fill(-1);
  paintSwordsman(surface(layer), { ...springMan(B.scatter), hat: false }, B.scatter);
  const all = [];
  for (let i = 0; i < layer.length; i++) if (layer[i] >= 0) all.push([i % W, (i / W) | 0, layer[i]]);
  body.points = all;
  return all;
}

export function petalsAt(t) {
  return { gone: span(t, B.scatter, B.scatter + 700), formed: span(t, B.scatter + 100, B.crane + 500) };
}

function drawTransformation(s, t) {
  if (t < B.scatter) return;
  const { gone, formed } = petalsAt(t);
  const source = restingPixels();
  const c = craneAt(Math.max(t, B.crane));
  layer.fill(-1);
  paintCrane(surface(layer), c);
  const target = [];
  for (let i = 0; i < layer.length; i++) if (layer[i] >= 0) target.push([i % W, (i / W) | 0]);
  if (formed >= 1) {
    stamp(s, { edge: BG });
    // A trail of petals shed from the wings.
    for (let i = 0; i < 46; i++) {
      const q = frac(noise(i, 128) + t / 800);
      const then = craneAt(t - q * 700);
      if (t - q * 700 < B.crane + 500 || (t > 31600 && q * 700 < t - 31600)) continue;
      petal(s, then.x + 8 * then.k + (noise(i, 129) - 0.4) * 22 * then.k, then.y + (noise(i, 130) - 0.5) * 16 * then.k + q * 9, i % 3);
    }
    return;
  }
  if (!target.length) return;
  source.forEach(([sx, sy, ink], i) => {
    // He comes apart from the top down.
    const delay = clamp01((sy - 28) / 26) * 0.45 + noise(i, 131) * 0.25;
    const q = easeIO(clamp01(formed * 1.7 - delay));
    const [tx, ty] = target[Math.floor((i * target.length) / source.length)];
    const swirl = Math.sin(q * Math.PI);
    const a = noise(i, 132) * TAU + q * 5;
    const x = lerp(sx, tx, q) + Math.cos(a) * swirl * 13;
    const y = lerp(sy, ty, q) + Math.sin(a) * swirl * 8 - swirl * 5;
    // Still part of him, with light beginning to show through.
    if (q < 0.015) s.set(sx, sy, noise(i, Math.floor(t / 90)) < gone * 0.22 ? GLINT : ink);
    else if (q > 0.88) petal(s, x, y, (i + Math.floor(t / 110)) % 3);
    else s.set(x, y, i % 3 === 0 ? GLINT : i % 3 === 1 ? HOT : MID);
  });
}

function drawSpring(s, t) {
  drawSpringSky(s, t);
  drawSpringGround(s, t);
  drawTree(s, t, 1);
  const kid = childAt(t);
  const man = oldManAt(t);
  const scattering = t >= B.scatter;
  // The hat stays where he sat until small hands claim it.
  if (scattering && t < B.hatOn) {
    const fall = easeIO(span(t, B.scatter + 150, B.scatter + 900));
    const hx = lerp(104, 99, fall);
    const hy = lerp(40, 52, fall);
    cutout(s, (g) => {
      poly(g, [[hx - 8, hy], [hx + 8, hy], [hx + 2, hy - 4], [hx - 2, hy - 4]], MID);
      line(g, hx - 8, hy, hx + 8, hy, GLINT);
      line(g, hx - 4, hy - 2, hx + 4, hy - 2, LOW);
    });
  }
  if (man) {
    if (!scattering) swordsman(s, man, t, { rim: GLINT });
  }
  if (kid) child(s, kid, t);
  drawTransformation(s, t);
  petalFall(s, t, 60);
  // A farewell glint as the crane meets the light.
  if (t > 31450 && t < 32050) {
    const c = craneAt(t);
    const k = Math.sin(span(t, 31450, 32050) * Math.PI) * 9;
    line(s, c.x - k, c.y, c.x + k, c.y, GLINT);
    line(s, c.x, c.y - k, c.x, c.y + k, GLINT);
  }
}

export const bloomRadius = (t) => (t < B.bloom ? 0 : easeIO(span(t, B.bloom, B.spring)) * 185);
const ORIGIN = { x: 72, y: 36 };

// The last cut. A line of light, and spring pours out of it.
function drawCut(s, t) {
  const radius = bloomRadius(t);
  drawSpring(s, t);
  const winter = surface(other);
  drawSummit(winter, B.cut - 1);
  drawGiant(winter, B.cut - 1);
  drawSnowfield(winter);
  drawTree(winter, B.cut - 1, 0);
  swordsman(winter, oldManAt(t), t, { rim: GLINT });
  child(winter, childAt(t), t);
  snow(winter, t, 0.7);
  // The giant parts along the line of the stroke.
  const part = Math.round(ease(t, B.cut + 60, B.bloom + 500) * 5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (Math.hypot(x - ORIGIN.x, (y - ORIGIN.y) * 1.35) <= radius) continue;
    const upper = y < 58 - x * 0.55;
    const from = Math.max(0, Math.min(W - 1, x + (upper ? part : -part)));
    s.buf[y * W + x] = other[y * W + from];
  }
  const flash = pulse(t, B.cut, 420);
  if (flash > 0) {
    const half = flash * 5;
    for (let x = 0; x < W; x++) {
      const y = 58 - x * 0.55;
      box(s, x, y - half, 1, half * 2 + 1, GLINT);
    }
  }
  if (radius > 0 && radius < 180) {
    ring(s, ORIGIN.x, ORIGIN.y, radius, radius / 1.35, GLINT);
    ring(s, ORIGIN.x, ORIGIN.y, radius - 2, (radius - 2) / 1.35, HOT, (i) => i % 2 === 0);
    // Snow turning to blossom on the front.
    for (let i = 0; i < 150; i++) {
      const a = noise(i, 134) * TAU;
      const r = radius + (noise(i, 135) - 0.5) * 17;
      petal(s, ORIGIN.x + Math.cos(a) * r, ORIGIN.y + (Math.sin(a) * r) / 1.35, (i + Math.floor(t / 90)) % 3);
    }
  }
}

// ---- staging ------------------------------------------------------------

export const irisAt = (t) => {
  if (t < 900) return easeIO(t / 900) * 175;
  if (t < B.iris) return Infinity;
  return (1 - easeIO(span(t, B.iris, B.dark - 350))) * 175;
};

// The iris is a brushed circle, and its last stroke lingers on the dark.
function drawIris(s, t) {
  const r = irisAt(t);
  const closing = t >= B.iris;
  const cx = closing ? 62 : 70;
  const cy = closing ? 39 : 34;
  if (r < 150) {
    const floor = closing ? 24 : 0;
    const radius = Math.max(r, floor);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (radius <= 0.5 || Math.hypot(x - cx, y - cy) > radius) s.buf[y * W + x] = BG;
    if (!closing && radius > 3) ring(s, cx, cy, radius, radius, SOFT);
  }
  if (!closing) return;
  const shut = ease(t, B.dark - 620, B.dark - 260);
  if (shut > 0) {
    const radius = Math.max(0, 24 * (1 - shut));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (radius <= 0.5 || Math.hypot(x - cx, y - cy) > radius) s.buf[y * W + x] = BG;
  }
  // One circle, painted around the end of the story, then let go.
  const paint = ease(t, B.iris + 450, B.dark - 350);
  const fade = span(t, B.dark - 200, D - 20);
  if (paint > 0 && fade < 1) {
    layer.fill(-1);
    brush(surface(layer), 80, 32, 27, 27, paint, 4);
    for (let i = 0; i < layer.length; i++) if (layer[i] >= 0 && noise(i, 136) >= fade) s.buf[i] = fade > 0.5 ? SOFT : layer[i];
  }
}

export const actAt = (t) => (t < B.summit ? 'climb' : t < B.closeUp ? 'winter' : t < B.memory ? 'blade'
  : t < B.cut ? 'memory' : t < B.spring ? 'cut' : 'spring');

const ACTS = { climb: drawClimb, winter: drawWinter, blade: drawBladeCloseUp, memory: drawMemory, cut: drawCut, spring: drawSpring };

function shakeAt(t) {
  const hits = [[B.giant + 700, 500], [B.swipe + 150, 520], [B.rain + 330, 140], [B.leap + 420, 140], [B.merge + 400, 200], [B.cut, 520]];
  if (!hits.some(([at, len]) => t >= at && t < at + len)) return null;
  const n = Math.floor(t / 55);
  return [(n % 3) - 1, n % 2];
}

function drawSamurai3(ctx, state, time) {
  const t = ((time % D) + D) % D;
  const s = surface(screen);
  screen.fill(BG);
  ACTS[actAt(t)](s, t);
  const shake = shakeAt(t);
  if (shake) {
    other.set(screen);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) screen[y * W + x] = other[Math.max(0, Math.min(H - 1, y - shake[1])) * W + Math.max(0, Math.min(W - 1, x - shake[0]))];
  }
  // Snow whites out the two largest changes of place.
  for (const at of [B.summit, B.closeUp, B.memory]) {
    const p = Math.max(pulse(t, at, 260), t < at ? span(t, at - 200, at) : 0);
    if (p > 0) for (let i = 0; i < screen.length; i++) if (noise(i, 137) < p * p) screen[i] = at === B.summit ? (noise(i, 138) > 0.6 ? MID : SOFT) : BG;
  }
  drawIris(s, t);
  flush(ctx, screen);
}

export const SAMURAI_3_SCENE = {
  name: 'samurai-3',
  label: 'The Samurai 3',
  durationMs: SAMURAI_3_DURATION_MS,
  stillAtMs: 28750,
  fade: 0.92,
  draw: drawSamurai3,
};
