// UFO Abduction: "Specimen One". The first of a possible UFO series.
//
// A quiet pasture and one cow, Marguerite. A light grows in the sky into an
// enormous saucer. It arrives beside her nose, and it is about the size of her
// ear. Commander Zib (two eyes) and Cadet Mo (one) lock on, pull the lever, and
// manage to lift her tail. She swats them into the barn. The Commander calls
// for everybody. Eight saucers together get her off the ground, and the cow
// jumps over the moon, with help. Then somebody's battery runs out. They drop
// her home, the Commander awards her a star, and they leave. Alone again, she
// rises an inch off the grass all by herself, winks, and settles.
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

export const UFO_DURATION_MS = 36000;
const D = UFO_DURATION_MS;

export const UFO_BEATS = Object.freeze({
  spark: 1500, notice: 2900, approach: 4000, eye: 7200, reveal: 8700, arrive: 10000, cockpit: 11400,
  aim: 13600, beam: 14400, swat: 16300, bonk: 16750, fury: 17400, swarm: 19300, formed: 21800, all: 22300,
  lift: 22900, moon: 25100, flat: 30000, drop: 30900, thud: 31850, award: 33100, star: 33450, leave: 34050,
  gone: 34900, float: 34850, wink: 35300,
});
const B = UFO_BEATS;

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

// Draw on a separate layer, then lay it down with a one-pixel keyline.
function stamp(draw, keyline = BG) {
  tgt = layer;
  draw();
  tgt = buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (layer[i] < 0) continue;
      if (x > 0 && layer[i - 1] < 0) buf[i - 1] = keyline;
      if (x < W - 1 && layer[i + 1] < 0) buf[i + 1] = keyline;
      if (y > 0 && layer[i - W] < 0) buf[i - W] = keyline;
      if (y < H - 1 && layer[i + W] < 0) buf[i + W] = keyline;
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
  M: '101111111101101', O: '010101101101010', B: '110101110101110', N: '110101101101101', K: '101101110101101',
  E: '111100110100111', F: '111100110100100', '!': '010010010000010', '?': '110001010000010',
};
function text(str, x, y, c, scale = 1) {
  for (let i = 0; i < str.length; i++) {
    const g = GLYPHS[str[i]];
    if (!g) continue;
    for (let r = 0; r < 5; r++) {
      for (let q = 0; q < 3; q++) if (g[r * 3 + q] === '1') rect(x + (i * 4 + q) * scale, y + r * scale, scale, scale, c);
    }
  }
}
function shout(str, x, y, scale = 1) {
  stamp(() => text(str, Math.round(x), Math.round(y), GLINT, scale));
}
function sparkle(x, y, size, c = GLINT) {
  px(x, y, c);
  for (let k = 1; k <= size; k++) {
    const ink = k === size ? MID : c === GLINT ? HOT : c;
    px(x + k, y, ink);
    px(x - k, y, ink);
    px(x, y + k, ink);
    px(x, y - k, ink);
  }
}

// ---- who is where ---------------------------------------------------------------

export function actAt(t) {
  if (t >= B.approach && t < B.eye) return 'mothership';
  if (t >= B.eye && t < B.reveal) return 'eye';
  if (t >= B.cockpit && t < B.aim) return 'cockpit';
  if (t >= B.fury && t < B.swarm) return 'fury';
  if (t >= B.moon && t < B.flat) return 'moon';
  if (t >= B.flat && t < B.drop) return 'gauge';
  return 'pasture';
}

const HOME = { x: 86, y: 43 };

// Marguerite in the pasture.
export function cowAt(t) {
  let y = HOME.y;
  let x = HOME.x;
  let rot = 0;
  let aloft = false;
  if (t >= B.lift && t < B.moon + 200) {
    const p = span(t, B.lift, B.moon);
    y = HOME.y - 72 * p * p - Math.sin(p * Math.PI) * 3;
    x += Math.sin(p * 9) * 2 * p;
    rot = Math.sin(p * 7) * 0.08 - 0.1 * p;
    aloft = p > 0.02;
  } else if (t >= B.moon + 200 && t < B.drop) {
    y = -40;
    aloft = true;
  } else if (t >= B.drop && t < B.thud) {
    const p = span(t, B.drop, B.thud);
    y = lerp(-26, HOME.y, p * p);
    rot = Math.sin(p * Math.PI) * 0.22;
    aloft = true;
  } else if (t >= B.float) {
    // Residual weightlessness. She seems to enjoy it.
    const lift = ease(t, B.float, 35300) * (1 - ease(t, 35550, 35900));
    y -= lift * 6;
    rot = -0.05 * lift;
    aloft = lift > 0.05;
  }
  const squash = bump(t, B.thud, B.thud + 420) + bump(t, B.lift - 350, B.lift) * 0.3;
  let mood = 'calm';
  if (t >= B.notice && t < B.eye) mood = 'curious';
  if (t >= B.reveal && t < B.aim) mood = 'cross';
  if (t >= B.aim && t < B.swat - 500) mood = 'calm';
  if (t >= B.swat - 500 && t < B.fury) mood = 'annoyed';
  if (t >= B.swarm && t < B.lift) mood = 'curious';
  if (t >= B.lift && t < B.moon + 200) mood = t < B.lift + 900 ? 'startled' : 'happy';
  if (t >= B.drop && t < B.thud) mood = 'startled';
  if (t >= B.thud && t < B.award) mood = 'dazed';
  if (t >= B.award && t < B.gone) mood = t > B.star ? 'happy' : 'cross';
  if (t >= B.float) mood = t >= B.wink && t < B.wink + 350 ? 'wink' : 'content';
  const up = ease(t, B.notice, B.notice + 600) * (1 - ease(t, B.aim, B.aim + 400))
    + ease(t, B.swarm + 700, B.swarm + 1300) * (1 - ease(t, B.lift + 500, B.lift + 900));
  const tail = ease(t, B.beam + 350, B.swat - 450) * (1 - ease(t, B.swat - 200, B.swat))
;
  const flick = bump(t, B.swat - 200, B.swat + 350);
  const chewing = mood === 'calm' || mood === 'content' || mood === 'annoyed';
  return { x, y, rot, aloft, squash, mood, up: clamp01(up), tail, flick, chew: chewing ? Math.max(0, wave(t, 66)) : 0 };
}

// The Commander's saucer, in the pasture.
export function scoutAt(t) {
  if (t < B.reveal || (t >= B.fury && t < B.swarm) || (t >= B.moon + 200 && t < B.drop) || t >= B.gone) {
    return { x: 0, y: 0, rot: 0, visible: false };
  }
  if (t < B.fury) {
    const [x, y, rot] = keys([
      [B.reveal, 172, -8, -0.4], [B.reveal + 500, 168, 4, -0.4], [B.arrive, 129, 31, 0.15], [B.arrive + 350, 131, 33, 0],
      [B.aim, 131, 33, 0], [B.beam - 100, 47, 22, 0], [B.swat, 50, 23, 0.08], [B.bonk, 20, 26, -3.6],
      [B.bonk + 200, 29, 23, -5.4], [B.fury, 36, 55, -TAU - 0.5],
    ], t);
    const strain = t > B.beam + 300 && t < B.swat ? Math.sin(t / 28) * 1.1 * span(t, B.beam + 300, B.swat - 300) : 0;
    return { x: x + strain, y: y + Math.sin(t / 260) * (t < B.swat ? 1 : 0), rot, visible: true };
  }
  if (t < B.moon + 200) {
    const [x, y] = keys([[B.swarm, 36, 58], [B.swarm + 500, 34, 40], [B.swarm + 1700, 124, 8], [B.formed, 88, 8], [B.lift, 88, 8]], t);
    const c = cowAt(t);
    const rise = c.y - HOME.y;
    return { x, y: y + rise * 1.04 + Math.sin(t / 210), rot: Math.sin(t / 300) * 0.1, visible: true };
  }
  const [x, y, rot] = keys([
    [B.drop, 66, -14, 0.5], [B.thud, 60, 8, -0.4], [32500, 96, 6, 0.25], [B.award, 111, 18, 0], [B.leave, 111, 18, 0],
    [34350, 118, 8, -0.3], [B.gone, 152, -9, -0.5],
  ], t);
  return { x, y: y + (t < B.award ? Math.sin(t / 90) * 1.5 : 0), rot, visible: true };
}

const SLOTS = [[44, 15], [58, 5], [73, 15], [104, 16], [118, 6], [132, 17], [147, 8]];
const ENTRIES = [[-14, 30], [-14, -4], [30, -14], [175, 36], [130, -14], [176, 18], [176, -6]];

// The reinforcements.
export function fleetAt(t) {
  return SLOTS.map(([sx, sy], i) => {
    if (t >= B.swarm + 150 + i * 120 && t < B.moon + 200) {
      const start = B.swarm + 150 + i * 120;
      const p = easeIO(span(t, start, start + 1700));
      const [ex, ey] = ENTRIES[i];
      const swirl = Math.sin(p * Math.PI) * (i % 2 ? 22 : -22);
      const c = cowAt(t);
      return {
        x: lerp(ex, sx, p) + Math.sin(p * Math.PI * 2) * swirl * 0.4,
        y: lerp(ey, sy, p) + Math.sin(p * Math.PI) * swirl * 0.5 + (c.y - HOME.y) * 1.04 + Math.sin(t / 190 + i * 2) * 1.2,
        rot: Math.sin(p * Math.PI) * (i % 2 ? 0.5 : -0.5), visible: true,
      };
    }
    if (t >= B.drop && t < B.gone) {
      const gather = ease(t, B.drop, B.drop + 1300 + i * 80);
      const away = ease(t, B.leave + i * 40, B.gone - 60);
      const x = lerp(sx * 0.9 + 10, sx, gather);
      const y = lerp(-16 - i * 3, sy - 1, gather) + Math.sin(t / 150 + i * 2.3) * 1.5;
      return {
        x: lerp(x, 152, away), y: lerp(y, -9, away),
        rot: Math.sin(t / 130 + i) * 0.35 * (1 - span(t, B.award, B.leave)), visible: true,
      };
    }
    return { x: 0, y: 0, rot: 0, visible: false };
  });
}

// The jump itself: an arc from one side of the moon to the other.
export function moonCowAt(t) {
  const p = span(t, B.moon, B.flat);
  // Linger over the middle of the moon.
  const q = p + Math.sin(p * TAU) * 0.11;
  return {
    x: lerp(-20, 180, q), y: 46 - Math.sin(Math.PI * clamp01(q)) * 14 + Math.sin(t / 240) * 0.8,
    rot: lerp(-0.34, 0.34, q), p,
  };
}

// ---- the cow --------------------------------------------------------------------

// Local coordinates are centred on her body; she faces right.
function cow(x, y, rot, o = {}) {
  const s = o.s ?? 1;
  const t = o.t ?? 0;
  const sq = o.squash ?? 0;
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s * (1 + sq * 0.12), y + (lx * n + ly * c) * s * (1 - sq * 0.25) + sq * 3.5];
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r * s, ink);
  const O = (lx, ly, rx, ry, ink, r = 0) => oval(...P(lx, ly), rx * s, ry * s, ink, rot + r);
  const Q = (pts, ink) => poly(pts.map((p) => P(...p)), ink);
  const sil = o.silhouette;
  const hide = sil ? BG : HOT;
  // Even against the moon her patches show faintly, so nobody mistakes her.
  const spot = sil ? LOW : SHADE;
  const far = sil ? BG : SOFT;
  const soft = sil ? BG : MID;
  // Legs: standing, dangling, or flung out in a proper leap.
  const dangle = (k) => Math.sin(t / 170 + k) * 1.6;
  const legs = o.leap ? [[[-13, 4], [-20, 12], [-29, 12]], [[-8, 6], [-11, 16], [-19, 20]], [[8, 6], [13, 15], [22, 17]], [[13, 3], [23, 9], [31, 6]]]
    : o.aloft ? [[[-12, 4], [-13 + dangle(0), 10], [-14 + dangle(0) * 1.6, 15]], [[-7, 5], [-6 + dangle(2), 11], [-7 + dangle(2) * 1.6, 15]],
      [[7, 5], [8 + dangle(4), 11], [7 + dangle(4) * 1.6, 15]], [[12, 4], [14 + dangle(1), 10], [14 + dangle(1) * 1.6, 15]]]
      : [[[-12, 4], [-13, 9], [-13, 13]], [[-7, 5], [-7, 10], [-7, 13]], [[7, 5], [7, 10], [7, 13]], [[12, 4], [12, 9], [13, 13]]];
  legs.forEach(([a, b, d], i) => {
    const ink = i % 2 ? far : hide;
    C(a, b, o.leap ? 2.2 : 1.8, ink);
    C(b, d, o.leap ? 1.5 : 1.3, ink);
    C(d, [d[0] + 0.6, d[1]], 1.3, sil ? BG : LOW);
  });
  // Tail: hanging, held up by the beam, or flicking.
  const lift = Math.max(o.tail ?? 0, o.flick ?? 0);
  const sway = Math.sin(t / 420) * 1.5 * (1 - lift);
  const tip = [lerp(-20 + sway, -29, lift), lerp(9, -19, lift)];
  const knee = [lerp(-20, -25, lift) - (o.flick ?? 0) * 6, lerp(0, -6, lift)];
  C([-16, -4], knee, 0.7, hide);
  C(knee, tip, 0.6, hide);
  C(tip, [tip[0] - 0.5, tip[1] + (lift > 0.5 ? -2 : 2)], o.leap ? 2.6 : 1.7, soft);
  // Udder and body.
  O(o.leap ? -3 : -4, 9, o.leap ? 6 : 4.5, o.leap ? 3.8 : 2.6, soft);
  for (const k of o.leap ? [-6, -3, 0] : [-6, -3]) C([k, 10], [k, o.leap ? 15 : 12], o.leap ? 0.7 : 0.5, soft);
  O(-1, 0, 17, o.leap ? 8.5 : 9.5, hide);
  C([-14, o.leap ? -4 : -6], [10, o.leap ? -5 : -7], 2.4, hide);
  O(-9, -2, sil ? 4.5 : 5.5, sil ? 3.5 : 4.5, spot, 0.4);
  O(3, sil ? 2 : 3, sil ? 3.4 : 4, sil ? 2.8 : 3.4, spot, -0.3);
  if (!sil) {
    O(-12, 2, 3, 3, spot);
    O(6, -6, 3.5, 2.4, spot);
    C([-13, 7], [9, 8], 0.4, MID);
  }
  // Neck and head. `up` raises the head; chewing works the jaw.
  const up = o.up ?? 0;
  const hx = 20 - up * 1.5 + (o.leap ? 6 : 0);
  const hy = -7 - up * 5 - (o.leap ? 2 : 0);
  Q([[7, o.leap ? -5 : -7], [hx - 3, hy - 4], [hx + 1, hy + 5], [12, 5]], hide);
  const mood = o.mood ?? 'calm';
  // Ears and horns.
  C([hx - 4, hy - 4], [hx - 9, hy - 5 + (mood === 'annoyed' ? 3 : 0)], 1.5, soft);
  C([hx + 3, hy - 5], [hx + 7, hy - 7], 1.1, soft);
  // Short horns: anything longer reads as a moose in silhouette.
  C([hx - 2, hy - 6], [hx - 4, hy - (o.leap ? 8 : 10)], o.leap ? 0.9 : 0.6, sil ? BG : GLINT);
  C([hx + 2, hy - 6], [hx + 3, hy - (o.leap ? 8 : 10)], o.leap ? 0.9 : 0.6, sil ? BG : GLINT);
  O(hx, hy, 5.8, 6, hide);
  if (!sil) O(hx - 3, hy - 3, 2.6, 2.6, spot);
  const jaw = (o.chew ?? 0) * 1.4;
  O(hx + 5, hy + 3.5, 5, 3.6, soft);
  C([hx + 2, hy + 6 + jaw], [hx + 7, hy + 6.3 + jaw * 0.6], 1.1, soft);
  if (mood === 'startled') O(hx + 5, hy + 7, 2.2, 1.8, BG);
  else C([hx + 2.5, hy + 5.4 + jaw * 0.5], [hx + 8, hy + 5.3], 0.3, BG);
  C([hx + 7, hy + 2], [hx + 7, hy + 2], 0.7, BG);
  // The eye says everything.
  const ex = hx + 0.5;
  const ey = hy - 1.5;
  if (sil) {
    C([ex, ey], [ex, ey], 0.6, GLINT);
  } else if (mood === 'content' || mood === 'happy') {
    C([ex - 2, ey + 0.5], [ex, ey - 1], 0.4, BG);
    C([ex, ey - 1], [ex + 2, ey + 0.5], 0.4, BG);
  } else if (mood === 'wink') {
    C([ex - 2, ey], [ex + 2, ey], 0.4, BG);
  } else if (mood === 'dazed') {
    for (let i = 0; i < 12; i++) {
      const a = i * 0.8 + t / 90;
      px(...P(ex + Math.cos(a) * (i / 5), ey + Math.sin(a) * (i / 5)), BG);
    }
  } else {
    const big = mood === 'startled' || mood === 'curious' ? 3 : 2.4;
    O(ex, ey, big, big, GLINT);
    const look = mood === 'cross' ? [1.4, 0.8] : mood === 'curious' ? [0.4, -1] : mood === 'annoyed' ? [-1.2, 0] : [0.4, 0.3];
    C([ex + look[0], ey + look[1]], [ex + look[0], ey + look[1]], mood === 'startled' ? 0.4 : 1, BG);
    if (mood === 'calm' || mood === 'annoyed') C([ex - 2.6, ey - 1.8], [ex + 2.6, ey - (mood === 'annoyed' ? 0.4 : 1.8)], 0.8, hide);
    if (mood === 'annoyed') C([ex - 3, ey - 3.2], [ex + 2.5, ey - 1.4], 0.4, BG);
  }
  // Bell.
  const ring2 = Math.sin(t / 150) * (o.aloft || o.leap ? 1.6 : 0.2);
  C([10, 4], [hx - 2, hy + 6], 0.5, sil ? BG : LOW);
  // The bell catches the moonlight even when nothing else does.
  Q([[13, 6], [16, 6], [17.5 + ring2, 10.5], [11.5 + ring2, 10.5]], GLINT);
  return P(hx, hy - 7);
}

// ---- saucers and their crews ----------------------------------------------------

function saucer(x, y, rot, o = {}) {
  const s = o.s ?? 1;
  const t = o.t ?? 0;
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s, y + (lx * n + ly * c) * s];
  const O = (lx, ly, rx, ry, ink) => oval(...P(lx, ly), rx * s, ry * s, ink, rot);
  stamp(() => {
    // Glass dome with somebody inside it.
    O(0, -2.4, 3.6, 3.6, MID);
    O(0.3, -2, 1.9, 1.9, o.leader ? GLINT : HOT);
    if (o.leader) {
      px(...P(-0.6, -2.3), BG);
      px(...P(1.3, -2.3), BG);
      cap(...P(0, -5.5), ...P(o.bent ? 3 : 0, o.bent ? -6.5 : -8), 0.3, HOT);
      px(...P(o.bent ? 3 : 0, o.bent ? -7 : -8.5), GLINT);
    } else px(...P(0.4, -2.2), BG);
    px(...P(-2.2, -3.8), GLINT);
    O(0, 0.4, 7.4, 2.2, o.leader ? HOT : SOFT);
    O(0, -0.4, 6, 0.9, o.leader ? GLINT : MID);
    O(0, 2.4, 3.4, 1, LOW);
    for (let k = -2; k <= 2; k++) {
      const on = (Math.floor(t / 110) + k + 8 + (o.id ?? 0)) % 3 === 0;
      px(...P(k * 2.9, 0.9), on ? GLINT : BG);
    }
  });
}

// A tractor beam: a widening shaft of dithered light with rings sliding up it.
function beam(x0, y0, x1, y1, w1, power, t) {
  if (power <= 0.02) return;
  const dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, dy)));
  for (let i = 3; i <= n; i++) {
    const p = i / n;
    const cx = lerp(x0, x1, p);
    const cy = lerp(y0, y1, p);
    const half = lerp(1.5, w1, p);
    const band = frac(p * 3.4 + t / 260) < 0.2;
    for (let k = -Math.round(half); k <= Math.round(half); k++) {
      const a = Math.round(cx + (dy >= 0 ? k : 0));
      const b = Math.round(cy);
      if (a < 0 || a >= W || b < 0 || b >= H) continue;
      const edge = Math.abs(k) >= Math.round(half) - 0.5;
      const here = buf[b * W + a];
      if (edge && thr(a, b) < power * 0.8) px(a, b, HOT);
      else if (band && thr(a, b) < power * 0.7) px(a, b, HOT);
      else if (thr(a, b) < power * 0.5) px(a, b, Math.min(HOT, here + 2));
    }
  }
}

// Commander Zib: two eyes, a cap, and no patience.
function zib(x, y, s, o = {}) {
  const t = o.t ?? 0;
  stamp(() => {
    cap(x, y + 14 * s, x, y + 24 * s, 7 * s, SOFT);
    cap(x - 5 * s, y + 13 * s, x + 5 * s, y + 13 * s, 1.2 * s, GLINT);
    oval(x, y, 13 * s, 11 * s, MID);
    oval(x, y + 5 * s, 7 * s, 5 * s, MID);
    for (const d of [-1, 1]) {
      oval(x + d * 5.5 * s, y + 0.5 * s, 4 * s, (o.angry ? 3 : 3.8) * s, GLINT);
      disc(x + d * 5.5 * s + (o.look ?? 0) * s, y + 1 * s, 1.7 * s, BG);
      cap(x + d * 10 * s, y - (o.angry ? 6 : 5) * s, x + d * 2 * s, y - (o.angry ? 2.5 : 5.5) * s, 0.9 * s, BG);
    }
    if (o.shout) oval(x, y + 7.5 * s, 3.5 * s, (1.2 + Math.abs(Math.sin(t / 80)) * 2) * s, BG);
    else cap(x - 2.5 * s, y + 7 * s, x + 2.5 * s, y + 7 * s, 0.5 * s, BG);
    // Cap and badge.
    poly([[x - 11 * s, y - 7 * s], [x - 8 * s, y - 13 * s], [x + 8 * s, y - 13 * s], [x + 11 * s, y - 7 * s]], SOFT);
    cap(x - 12 * s, y - 7 * s, x + 12 * s, y - 7 * s, 0.9 * s, HOT);
    disc(x, y - 10.5 * s, 1.5 * s, GLINT);
    for (const d of [-1, 1]) {
      const bent = o.angry && d > 0;
      const mid = [x + d * 9 * s, y - 14 * s];
      const end = [x + d * (bent ? 16 : 12) * s, y - (bent ? 11 : 18) * s + Math.sin(t / 100 + d) * s];
      cap(x + d * 7 * s, y - 11 * s, ...mid, 0.4 * s, HOT);
      cap(...mid, ...end, 0.4 * s, HOT);
      disc(...end, 1.7 * s, GLINT);
    }
  });
}

// Cadet Mo: one eye, big heart.
function mo(x, y, s, o = {}) {
  const t = o.t ?? 0;
  stamp(() => {
    cap(x, y + 11 * s, x, y + 22 * s, 5 * s, LOW);
    oval(x, y, 10 * s, 10.5 * s, HOT);
    disc(x, y - 1 * s, 5.5 * s, GLINT);
    if (o.blink) cap(x - 5 * s, y - 1 * s, x + 5 * s, y - 1 * s, 0.8 * s, BG);
    else {
      disc(x + (o.look ?? 0) * s, y - 1 * s, 2.6 * s, BG);
      disc(x + ((o.look ?? 0) + 1) * s, y - 2 * s, 0.7 * s, GLINT);
    }
    if (o.gape) oval(x, y + 7 * s, 2 * s, 2.2 * s, BG);
    else cap(x - 2 * s, y + 7 * s, x + 2 * s, y + 6.5 * s, 0.4 * s, BG);
    const sway = Math.sin(t / 160) * 2;
    cap(x, y - 10 * s, x + sway * s, y - 16 * s, 0.4 * s, HOT);
    disc(x + sway * s, y - 17 * s, 1.6 * s, MID);
  });
}

// ---- the pasture ----------------------------------------------------------------

function drawNightSky(t, horizon, lift = 0) {
  for (let y = 0; y < H; y++) {
    const level = 0.1 + 2.2 * clamp01(y / horizon) ** 2 + lift;
    for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(level + thr(x, y) * 0.85);
  }
}

function drawStars(t, count, floor, seed = 0) {
  for (let i = 0; i < count; i++) {
    const x = noise(i, 3 + seed) * W;
    const y = noise(i, 4 + seed) * floor;
    const tw = wave(t, 8 + (i % 13), i * 2.1);
    px(x, y, tw > 0.8 ? GLINT : tw > -0.2 ? SOFT : LOW);
    if (i % 17 === 0 && tw > 0.6) sparkle(x, y, 1, HOT);
  }
}

function moon(x, y, r) {
  for (let yy = Math.floor(y - r * 1.9); yy <= y + r * 1.9; yy++) {
    for (let xx = Math.floor(x - r * 1.9); xx <= x + r * 1.9; xx++) {
      const d = Math.hypot(xx - x, yy - y);
      if (d > r && d < r * 1.9 && xx >= 0 && yy >= 0 && xx < W && yy < H && thr(xx, yy) < (1 - (d - r) / (r * 0.9)) * 0.75) {
        px(xx, yy, Math.min(HOT, buf[yy * W + xx] + 2));
      }
    }
  }
  disc(x, y, r, HOT);
  disc(x - r * 0.1, y - r * 0.1, r * 0.86, GLINT);
  for (const [cx, cy, cr] of [[-0.45, -0.2, 0.2], [0.35, 0.3, 0.26], [0.2, -0.5, 0.12], [-0.2, 0.52, 0.13], [0.55, -0.15, 0.09]]) {
    disc(x + cx * r, y + cy * r, cr * r, HOT);
    if (cr * r > 2) disc(x + cx * r + 0.5, y + cy * r + 0.5, cr * r * 0.55, MID);
  }
}

const SCOUT_STAR = [152, 4];

function drawPasture(t) {
  drawNightSky(t, 46);
  drawStars(t, 70, 40);
  moon(139, 14, 8);
  // Rolling hills.
  for (let x = 0; x < W; x++) {
    const far = Math.round(41 - 4 * Math.sin(x / 31 + 2) - 2 * Math.sin(x / 11));
    rect(x, far, 1, H - far, DEEP);
    px(x, far, LOW);
  }
  // Barn and silo.
  stamp(() => {
    rect(36, 27, 7, 22, SHADE);
    oval(39, 27, 3.4, 3, LOW);
    for (let y = 31; y < 48; y += 4) rect(36, y, 7, 1, DEEP);
    rect(4, 32, 28, 17, SHADE);
    poly([[2, 33], [8, 24], [18, 21], [28, 24], [34, 33]], LOW);
    line(2, 33, 8, 24, SOFT);
    line(8, 24, 18, 21, SOFT);
    line(18, 21, 28, 24, SOFT);
    line(28, 24, 34, 33, SOFT);
    for (let x = 6; x < 31; x += 4) rect(x, 34, 1, 15, DEEP);
    rect(13, 38, 11, 11, DEEP);
    line(13, 38, 23, 48, LOW);
    line(23, 38, 13, 48, LOW);
    rect(15, 27, 6, 4, t >= B.all + 200 && t < B.gone ? GLINT : BG);
    // Weathervane, which spins when somebody hits the barn.
    line(18, 15, 18, 21, LOW);
    const a = t >= B.bonk ? 14 * (1 - Math.exp(-(t - B.bonk) / 900)) : 0;
    line(18 - Math.cos(a) * 4, 16, 18 + Math.cos(a) * 4, 16, SOFT);
    px(18 + Math.cos(a) * 4, 15, HOT);
  });
  // Pasture.
  for (let y = 49; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const level = 1.1 + (y - 49) / 18 + (noise(x + y * 31, 9) > 0.9 ? 0.9 : 0);
      buf[y * W + x] = Math.floor(level + thr(x, y) * 0.7);
    }
  }
  const jump = bump(t, B.thud, B.thud + 350) * 3;
  for (let x = 0; x < W; x += 13) {
    const h = jump * (x % 2 ? 1 : 0.4) * Math.max(0, 1 - Math.abs(x - 86) / 80);
    rect(x + 3, 43 - h, 2, 9, LOW);
    px(x + 3, 42 - h, SOFT);
    line(x + 4, 45 - h, x + 17, 45 - h, LOW);
    line(x + 4, 48 - h, x + 17, 48 - h, SHADE);
  }
  for (let i = 0; i < 46; i++) {
    const x = noise(i, 30) * W;
    const y = 53 + noise(i, 31) * 11;
    const bend = wave(t, 11, x / 20);
    line(x, y, x + bend, y - 2 - (i % 2), i % 5 ? LOW : SOFT);
  }
}

// The approaching light, seen from the pasture.
function drawSpark(t) {
  if (t < B.spark || t >= B.approach) return;
  const p = span(t, B.spark, B.approach);
  const x = lerp(152, 118, p * p);
  const y = lerp(4, 13, p * p);
  sparkle(x, y, 1 + Math.floor(p * 4) + (Math.floor(t / 90) % 2), GLINT);
  if (p > 0.45) ring(x, y, 3 + p * 6, 1 + p * 2, HOT, 2);
}

function dust(t) {
  const age = t - B.thud;
  if (age < 0 || age > 1100) return;
  const p = age / 1100;
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 86 + side * (14 + noise(i, 40) * 40 * easeOut(p));
    const y = 56 - noise(i, 41) * 14 * Math.sin(Math.PI * Math.min(1, p * 1.2));
    disc(x, y, (1 - p) * (0.5 + noise(i, 42) * 2), p < 0.4 ? SOFT : LOW);
  }
}

function drawPastureAct(t) {
  drawPasture(t);
  drawSpark(t);
  const m = cowAt(t);
  const sc = scoutAt(t);
  const fleet = fleetAt(t);
  // Her shadow tells how far off the ground she is.
  if (m.y < 70) {
    const gap = clamp01((HOME.y - m.y) / 40);
    for (let x = -18; x <= 24; x++) {
      for (let y = 55; y <= 57; y++) {
        if (((x - 3) / (21 - gap * 12)) ** 2 + ((y - 56) / 1.6) ** 2 < 1 && thr(Math.round(m.x + x), y) > gap * 0.8) px(m.x + x, y, BG);
      }
    }
  }
  // Tail beam: all the Commander can manage alone.
  if (t >= B.beam && t < B.swat && sc.visible) {
    const power = ease(t, B.beam, B.beam + 300) * (t > B.swat - 700 ? 0.65 + 0.35 * Math.sin(t / 35) : 1);
    beam(sc.x, sc.y + 2, lerp(66, 58, m.tail), lerp(53, 27, m.tail), 6, power, t);
  }
  // A hopeful little test flash at her nose.
  if (t >= B.arrive + 500 && t < B.arrive + 1000) beam(sc.x - 3, sc.y + 2, 117, 43, 3, bump(t, B.arrive + 500, B.arrive + 1000), t);
  // Everybody at once.
  if (t >= B.all && t < B.moon + 200) {
    const power = ease(t, B.all, B.all + 400);
    [sc, ...fleet].forEach((f) => {
      if (f.visible) beam(f.x, f.y + 2, lerp(f.x, m.x, 0.72), m.y - 2, 5, power * 0.8, t);
    });
  }
  // The award.
  if (t >= B.award && t < B.star && sc.visible) beam(sc.x, sc.y + 2, 110, 34, 2, 0.9, t);
  let brow = null;
  if (m.y > -30) {
    stamp(() => {
      brow = cow(m.x, m.y, m.rot, {
        t, mood: m.mood, up: m.up, tail: m.tail, flick: m.flick, chew: m.chew, aloft: m.aloft, squash: m.squash,
      });
    });
  }
  // The gold star, which she keeps until she is sure they have gone.
  if (t >= B.star && t < 35700 && brow) {
    const settle = easeOut(span(t, B.star, B.star + 250));
    const x = brow[0] - 1;
    const y = lerp(brow[1] - 5, brow[1] + 4, settle);
    if (t < 35300 || Math.floor(t / 80) % 2) sparkle(x, y, t < B.star + 600 ? 3 : 2, GLINT);
  }
  fleet.forEach((f, i) => {
    if (f.visible) saucer(f.x, f.y, f.rot, { t, id: i, s: 0.9 });
  });
  if (sc.visible) {
    saucer(sc.x, sc.y, sc.rot, { t, leader: true, bent: t >= B.bonk, s: 1.05 });
    // Strain: the engine smokes.
    if (t > B.beam + 700 && t < B.swat) {
      for (let i = 0; i < 6; i++) {
        const p = frac(t / 500 + i / 6);
        disc(sc.x - 5 - p * 6 + Math.sin(i + p * 7), sc.y - 2 - p * 14, 0.5 + p * 1.5, p < 0.5 ? SOFT : LOW);
      }
    }
  }
  // Reactions.
  if (t >= B.arrive + 150 && t < B.arrive + 500) shout('!', 127, 18);
  if (t >= B.arrive + 900 && t < B.cockpit) shout('?', 91, 16);
  if (t >= B.swat && t < B.swat + 220) for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    line(55 + Math.cos(a) * 3, 24 + Math.sin(a) * 3, 55 + Math.cos(a) * 9, 24 + Math.sin(a) * 9, GLINT);
  }
  if (t >= B.bonk && t < B.fury) {
    shout('BONK!', 27, 6 - Math.round(span(t, B.bonk, B.fury) * 3), t < B.bonk + 180 ? 2 : 1);
    for (let i = 0; i < 12; i++) {
      const p = span(t, B.bonk, B.fury);
      const a = noise(i, 50) * TAU;
      px(22 + Math.cos(a) * p * 18, 27 + Math.sin(a) * p * 12 + p * p * 14, p < 0.4 ? GLINT : SOFT);
    }
  }
  if (t >= B.lift + 150 && t < B.lift + 1200) shout('MOO?', 124, Math.round(Math.max(18, m.y + 2)));
  dust(t);
  if (t >= B.thud && t < B.award) for (let i = 0; i < 3; i++) {
    const a = t / 100 + (i * TAU) / 3;
    sparkle(108 + Math.cos(a) * 11, m.y - 19 + Math.sin(a) * 3, 1);
  }
  // Where they came from, and where they go.
  if (t >= B.gone - 150 && t < B.gone + 450) sparkle(SCOUT_STAR[0], SCOUT_STAR[1], Math.ceil(6 * bump(t, B.gone - 150, B.gone + 450)), GLINT);
}

// ---- the set pieces -------------------------------------------------------------

// Seen against nothing but sky, it is colossal.
function drawMothership(t) {
  const p = span(t, B.approach, B.eye);
  drawNightSky(t, 70, p * 0.4);
  drawStars(t, 90, 63, 20);
  const g = lerp(0.2, 1.12, easeIO(p));
  const cx = 80 + Math.sin(t / 700) * 3 * (1 - p);
  const cy = lerp(14, 27, easeIO(p));
  // Light pouring from the underside.
  for (let y = Math.round(cy + 6 * g); y < H; y++) {
    const half = (18 + (y - cy) * 1.15) * g;
    for (let x = Math.max(0, Math.round(cx - half)); x <= Math.min(W - 1, cx + half); x++) {
      const ray = Math.sin(((x - cx) / (y - cy + 9)) * 11 + t / 330);
      if (thr(x, y) < (0.55 + ray * 0.35) * p) px(x, y, Math.min(5, buf[y * W + x] + 2));
    }
  }
  stamp(() => {
    oval(cx, cy - 10 * g, 22 * g, 13 * g, LOW);
    oval(cx - 5 * g, cy - 13 * g, 13 * g, 8 * g, SOFT);
    for (let k = -3; k <= 3; k++) disc(cx + k * 5.6 * g, cy - 11 * g, 1.3 * g, GLINT);
    oval(cx, cy, 76 * g, 11 * g, SOFT);
    oval(cx, cy - 3 * g, 66 * g, 6 * g, MID);
    oval(cx, cy - 6 * g, 42 * g, 3 * g, HOT);
    line(cx - 74 * g, cy, cx + 74 * g, cy, GLINT);
    oval(cx, cy + 6 * g, 54 * g, 7 * g, SHADE);
    for (let k = -8; k <= 8; k++) line(cx + k * 7 * g, cy + 2 * g, cx + k * 5.4 * g, cy + 10 * g, LOW);
    oval(cx, cy + 10 * g, 21 * g, 4 * g, MID);
    oval(cx, cy + 11 * g, 15 * g, 2.6 * g, GLINT);
  });
  // Running lights chase around the rim.
  for (let i = 0; i < 20; i++) {
    const a = i * (TAU / 20) + t / 900;
    if (Math.sin(a) < 0) continue;
    const x = cx + Math.cos(a) * 68 * g;
    const y = cy + 2 * g + Math.sin(a) * 4 * g;
    const on = (i + Math.floor(t / 100)) % 4 === 0;
    disc(x, y, (on ? 1.8 : 1) * g, on ? GLINT : HOT);
    if (on && p > 0.4) sparkle(x, y, Math.round(3 * g), GLINT);
  }
  // Treetops, far below, for a sense of scale that turns out to be wrong.
  for (let x = 0; x < W; x++) {
    const h = Math.round(3 + 2.5 * Math.abs(Math.sin(x / 3.7)) + 2 * Math.sin(x / 17));
    rect(x, H - h, 1, h, BG);
  }
}

function bars() {
  rect(0, 0, W, 5, BG);
  rect(0, 59, W, 5, BG);
}

// A very large eye with a very large ship in it.
function drawEye(t) {
  const p = span(t, B.eye, B.reveal);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(3.7 + 1.2 * (x / W) - Math.abs(y - 30) / 34 + thr(x, y) * 0.8);
  oval(10, 58, 40, 24, SHADE, 0.3);
  oval(158, 6, 30, 20, SHADE, -0.4);
  const open = lerp(0.8, 1.15, ease(t, B.eye + 150, B.eye + 500)) * (1 - 0.95 * bump(t, B.eye + 850, B.eye + 1050));
  stamp(() => {
    for (let dx = -44; dx <= 44; dx++) {
      const half = 21 * open * (1 - (dx / 45) ** 2);
      for (let y = Math.round(33 - half); y <= Math.round(33 + half * 0.75); y++) {
        const d = Math.hypot(dx, y - 33);
        px(80 + dx, y, d < 9.5 ? BG : d < 17 ? (Math.sin(Math.atan2(y - 33, dx) * 17) > 0.3 ? LOW : SHADE) : GLINT);
      }
      rect(80 + dx, Math.round(33 - half) - 3, 1, 3, BG);
      px(80 + dx, Math.round(33 + half * 0.75) + 1, SHADE);
    }
  });
  // Lashes.
  for (let k = -4; k <= 4; k++) {
    const dx = k * 10;
    const y = 33 - 21 * open * (1 - (dx / 45) ** 2) - 2;
    cap(80 + dx, y, 80 + dx * 1.28, y - 8 + Math.abs(k) * 0.5, 0.9, BG);
  }
  // The reflection grows.
  if (open > 0.4) {
    const s = lerp(0.35, 1, easeIO(p));
    saucer(80, 33, Math.sin(t / 200) * 0.08, { t, s });
    disc(70, 26, 3, GLINT);
    disc(88, 40, 1.2, GLINT);
  }
  // Chewing stops.
  if (p > 0.62) shout('!', 144, 22, 3);
  bars();
}

function drawCockpit(t) {
  const local = t - B.cockpit;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(1 + (y / H) + thr(x, y) * 0.8);
  // Ribbed hull.
  for (let x = 6; x < W; x += 22) line(x, 0, 80 + (x - 80) * 0.5, 40, SHADE);
  // The scanner. Their specimen will not fit on it.
  rect(52, 4, 58, 36, SOFT);
  rect(54, 6, 54, 32, BG);
  for (let x = 54; x < 108; x += 9) rect(x, 6, 1, 32, DEEP);
  for (let y = 6; y < 38; y += 8) rect(54, y, 54, 1, DEEP);
  const zoom = ease(t, B.cockpit + 100, B.cockpit + 900);
  const s = lerp(0.35, 1.45, zoom);
  const tmpX = 78 - zoom * 4;
  const keep = buf.slice();
  stamp(() => cow(tmpX, 24 + zoom * 3, 0, { s, t, mood: 'calm', chew: Math.max(0, Math.sin(t / 140)) }), BG);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < 54 || x >= 108 || y < 6 || y >= 38) buf[y * W + x] = keep[y * W + x];
  const warn = local > 900 && Math.floor(t / 130) % 2 === 0;
  ring(81, 22, 14, 14, warn ? GLINT : HOT, 2);
  line(62, 22, 72, 22, HOT);
  line(90, 22, 100, 22, HOT);
  line(81, 6, 81, 11, HOT);
  line(81, 33, 81, 37, HOT);
  const scan = 6 + (local / 22) % 32;
  rect(54, scan, 54, 1, MID);
  if (warn) shout('!', 100, 9, 2);
  zib(27, 27, 1, { t, angry: local > 1300, look: local < 900 ? 1.2 : -0.2, shout: local > 1550 });
  mo(133, 28, 1, { t, look: local < 1000 ? -2 : 0, gape: local > 750, blink: local > 480 && local < 600 });
  // Console and The Lever.
  rect(0, 49, W, 15, SHADE);
  rect(0, 49, W, 1, SOFT);
  for (let i = 0; i < 22; i++) {
    const on = (i * 7 + Math.floor(t / 160)) % 5 === 0;
    rect(6 + i * 7, 53 + (i % 3) * 3, 3, 2, on ? GLINT : LOW);
  }
  const pull = easeIO(span(t, B.cockpit + 1600, B.cockpit + 1950));
  const knob = [lerp(60, 96, pull), 42 + Math.sin(pull * Math.PI) * -6];
  stamp(() => {
    cap(78, 57, knob[0], knob[1], 1.4, MID);
    disc(knob[0], knob[1], 3.8, GLINT);
    cap(36, 47, knob[0] - 2, knob[1] + 1, 2, MID);
    disc(knob[0] - 2, knob[1] + 2, 2.4, HOT);
  });
  if (pull >= 1) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < span(t, B.aim - 200, B.aim)) buf[y * W + x] = GLINT;
}

function drawFury(t) {
  const local = t - B.fury;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = Math.atan2(y - 30, x - 58);
      const burst = Math.sin(a * 18 + t / 130) > 0.3 && Math.hypot(x - 58, y - 30) > 26 ? 1 : 0;
      buf[y * W + x] = Math.floor(1.1 + burst * 1.2 + thr(x, y) * 0.7);
    }
  }
  const shake = Math.round(Math.sin(t / 30) * (local > 800 ? 1.2 : 0.4));
  zib(56 + shake, 30, 1.45, { t, angry: true, shout: local > 450, look: 1 });
  // The radio.
  stamp(() => {
    rect(88 + shake, 36, 9, 15, SOFT);
    for (let y = 38; y < 44; y += 2) rect(90 + shake, y, 5, 1, BG);
    rect(90 + shake, 46, 5, 2, GLINT);
    line(95 + shake, 36, 99 + shake, 26, HOT);
    disc(99 + shake, 25, 1.6, GLINT);
    cap(76 + shake, 56, 90 + shake, 48, 3, MID);
    disc(89 + shake, 47, 3.4, HOT);
  });
  if (local > 550) {
    for (let i = 0; i < 4; i++) {
      const r = frac(t / 650 + i / 4) * 66;
      for (let a = -1; a <= 0.5; a += 0.035) px(99 + Math.cos(a) * r, 25 + Math.sin(a) * r, r < 34 ? GLINT : MID);
    }
  }
  mo(143, 42, 0.8, { t, look: -2.5, gape: true });
  bars();
}

// The cow jumps over the moon.
function drawMoonAct(t) {
  drawNightSky(t, 62, 0.15);
  drawStars(t, 80, 52, 40);
  // A shooting star, for good measure.
  const sh = span(t, 26200, 26900);
  if (sh > 0 && sh < 1) for (let k = 0; k < 14; k++) px(4 + sh * 55 - k, 4 + sh * 16 - k * 0.3, k < 3 ? GLINT : k < 8 ? HOT : SOFT);
  moon(80, 30, 26);
  // The world, small and asleep.
  for (let x = 0; x < W; x++) {
    const top = Math.round(57 - 2.5 * Math.sin(x / 23 + 1) - Math.sin(x / 7));
    rect(x, top, 1, H - top, BG);
    px(x, top, LOW);
  }
  stamp(() => {
    rect(15, 52, 10, 6, SHADE);
    poly([[14, 53], [20, 48], [26, 53]], LOW);
    rect(19, 54, 2, 2, GLINT);
  });
  for (let x = 96; x < 150; x += 6) {
    rect(x, 55, 1, 4, LOW);
    line(x, 56, x + 6, 56, SHADE);
  }
  const m = moonCowAt(t);
  const c = Math.cos(m.rot);
  const n = Math.sin(m.rot);
  const at = (lx, ly) => [m.x + lx * c - ly * n, m.y + lx * n + ly * c];
  const crew = [[-30, -17], [-17, -23], [-3, -26], [11, -25], [30, -18], [-41, -10], [41, -14]].map(([lx, ly], i) => {
    const [x, y] = at(lx, ly);
    return [x + Math.sin(t / 180 + i * 2) * 1.2, y + Math.cos(t / 210 + i * 1.7) * 1.5];
  });
  crew.forEach(([x, y]) => {
    const [bx, by] = at((x - m.x) * 0.3, -4);
    line(x, y + 2, bx, by, SOFT);
    for (let k = 0; k < 4; k++) {
      const p = frac(k / 4 - t / 380);
      px(lerp(x, bx, p), lerp(y, by, p), HOT);
    }
  });
  // A trail of stardust off her heels.
  for (let i = 0; i < 26; i++) {
    const p = frac(t / 900 + noise(i, 60));
    const [x, y] = at(-20 - p * 34, 4 + (noise(i, 61) - 0.5) * 16 * p + p * 7);
    if (p < 0.4) sparkle(x, y, 1);
    else px(x, y, p < 0.7 ? HOT : SOFT);
  }
  stamp(() => cow(m.x, m.y, m.rot, { s: 0.74, t, leap: true, silhouette: true, up: 0.8, flick: 0.45 + Math.sin(t / 180) * 0.1, mood: 'happy' }), SOFT);
  crew.forEach(([x, y], i) => saucer(x, y, m.rot * 0.5 + Math.sin(t / 200 + i) * 0.12, { t, id: i, s: 0.72, leader: i === 4, bent: true }));
  if (t > 26900 && t < 28400) shout('MOOO!', 126, 7, 1);
}

// Somebody forgot to charge.
function drawGauge(t) {
  const local = t - B.flat;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(0.7 + (y / H) + thr(x, y) * 0.8);
  mo(34, 31, 1.2, { t, look: local < 280 ? 2.6 : 0, gape: local > 420 });
  rect(66, 14, 72, 34, SOFT);
  rect(69, 17, 66, 28, BG);
  rect(138, 24, 4, 14, SOFT);
  const left = Math.max(0, 3 - Math.floor(local / 140));
  for (let i = 0; i < left; i++) rect(73 + i * 20, 21, 17, 20, i === 0 ? MID : HOT);
  if (left === 0 && Math.floor(local / 120) % 2 === 0) {
    rect(73, 21, 3, 20, GLINT);
    shout('!', 97, 22, 3);
  }
  bars();
  if (local > 720) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < span(t, B.drop - 180, B.drop)) buf[y * W + x] = BG;
}

// ---- the scene ------------------------------------------------------------------

function drawUfoScene(ctx, state, time) {
  const t = ((time % D) + D) % D;
  buf.fill(0);
  const act = actAt(t);
  if (act === 'mothership') drawMothership(t);
  else if (act === 'eye') drawEye(t);
  else if (act === 'cockpit') drawCockpit(t);
  else if (act === 'fury') drawFury(t);
  else if (act === 'moon') drawMoonAct(t);
  else if (act === 'gauge') drawGauge(t);
  else drawPastureAct(t);
  flush(ctx);
}

export const UFO_ABDUCTION_SCENE = {
  name: 'ufo-abduction',
  label: 'UFO Abduction',
  durationMs: UFO_DURATION_MS,
  stillAtMs: 27500,
  fade: 1,
  draw: drawUfoScene,
};
