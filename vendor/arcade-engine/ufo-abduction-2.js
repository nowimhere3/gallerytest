// UFO Abduction 2: "Marguerite's Turn".
//
// Commander Zib has a photograph, a chalkboard and three new plans.
// Plan A, disguise: a cardboard cow that says MOOP. Marguerite eats it.
// Plan B, magnet: her bell is brass. Everything else on the farm is not.
// Plan C, shrink ray: it works. A thimble-sized Marguerite is beamed aboard
// and there is a party, until the ray wears off inside a very small saucer.
// She comes out wearing it round her middle, and she can steer. Then it is her
// turn: she beams up the Commander, and gives him the gold star. He cries.
//
// Same universe and cast as UFO Abduction; the cow and crew routines are this
// module's own copies, so the first episode is untouched. Every frame is a pure
// function of loop time, flushed as plain integer fillRect runs. It is silent.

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

export const UFO2_DURATION_MS = 36000;
const D = UFO2_DURATION_MS;

export const UFO2_BEATS = Object.freeze({
  tapA: 1300, tapB: 2300, slam: 3250,
  cardA: 4100, planA: 4900, moop: 6700, stare: 7600, chomp: 8800, bite: 9250, flee: 9750,
  cardB: 10600, planB: 11400, hum: 12100, bucket: 12700, vane: 13300, fork: 13900, tractor: 14500, krunk: 15600, crash: 16350,
  cardC: 17100, planC: 17900, charge: 18400, zap: 19350, shrunk: 20150, take: 20450, aboard: 21400,
  party: 21500, uhoh: 23100, grow: 23700, boom: 24550,
  flight: 24900, loop: 26200, close: 28700, home: 30350,
  reward: 31000, lift: 31500, held: 32500, star: 32750, touched: 33100, finale: 34100, wink: 34950, shut: 35600,
});
const B = UFO2_BEATS;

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
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', K: '101101110101101',
  L: '100100100100111', M: '1000111011101011000110001', N: '1000111001101011001110001', O: '010101101101010', P: '110101110100100',
  R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', Y: '101101010010010',
  W: '1000110001101011101110001', Z: '111001010100111', 2: '110001010100111', '!': '010010010000010', '?': '110001010000010',
  '.': '000000000000010',
};
// Most letters are three wide; M, N and W need the elbow room.
const glyphWidth = (ch) => (GLYPHS[ch] ? GLYPHS[ch].length / 5 : 3);
function text(str, x, y, c, scale = 1) {
  let at = x;
  for (const ch of str) {
    const g = GLYPHS[ch];
    const w = glyphWidth(ch);
    if (g) {
      for (let r = 0; r < 5; r++) {
        for (let q = 0; q < w; q++) if (g[r * w + q] === '1') rect(at + q * scale, y + r * scale, scale, scale, c);
      }
    }
    at += (w + 1) * scale;
  }
}
const textWidth = (str, scale = 1) => ([...str].reduce((sum, ch) => sum + glyphWidth(ch) + 1, 0) - 1) * scale;
function shout(str, x, y, scale = 1, c = GLINT) {
  stamp(() => text(str, Math.round(x), Math.round(y), c, scale));
}
function bubble(str, x, y, tailX, tailY) {
  const w = textWidth(str) + 6;
  stamp(() => {
    rect(x, y, w, 9, GLINT);
    rect(x - 1, y + 1, w + 2, 7, GLINT);
    poly([[x + w / 2 - 3, y + 8], [x + w / 2 + 3, y + 8], [tailX, tailY]], GLINT);
    text(str, x + 3, y + 2, BG);
  });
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
    C([ex - 2, ey + 0.5], [ex, ey - 1], 0.4, GLINT);
    C([ex, ey - 1], [ex + 2, ey + 0.5], 0.4, GLINT);
  } else if (mood === 'wink') {
    C([ex - 2, ey], [ex + 2, ey], 0.4, GLINT);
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

// ---- who is where -------------------------------------------------------------

export function actAt(t) {
  if (t < B.cardA) return 'brief';
  if (t < B.planA) return 'card';
  if (t >= B.stare && t < B.chomp) return 'stare';
  if (t < B.cardB) return 'disguise';
  if (t < B.planB) return 'card';
  if (t < B.cardC) return 'magnet';
  if (t < B.planC) return 'card';
  if (t < B.party) return 'shrink';
  if (t < B.flight) return 'party';
  if (t < B.reward) return 'flight';
  if (t >= B.touched && t < B.finale) return 'touched';
  return 'reward';
}

const HOME = { x: 86, y: 43 };

// How big Marguerite currently is.
export function sizeAt(t) {
  if (t < B.zap + 100 || t >= B.flight) return 1;
  if (t < B.party) {
    const p = span(t, B.zap + 100, B.shrunk);
    // Down in jerks, like a bad connection.
    return clamp01(lerp(1, 0.27, easeOut(p)) + Math.sin(p * 22) * 0.12 * (1 - p));
  }
  if (t < B.grow) return 0.46;
  return lerp(0.46, 3.1, ease(t, B.grow, B.boom) ** 1) + Math.sin(t / 35) * 0.07 * span(t, B.grow, B.boom);
}

// Marguerite in the pasture.
export function cowAt(t) {
  const s = sizeAt(t);
  const o = { x: HOME.x, y: HOME.y + 13 * (1 - s), rot: 0, s, mood: 'calm', up: 0, aloft: false, flick: 0, munch: 0 };
  if (t >= B.planA && t < B.cardB) {
    if (t >= B.moop - 500 && t < B.stare) { o.mood = 'curious'; o.up = ease(t, B.moop - 500, B.moop); }
    if (t >= B.chomp && t < B.flee) {
      const lunge = bump(t, B.chomp, B.bite + 150);
      o.x += lunge * 9;
      o.mood = 'content';
    }
    if (t >= B.flee) o.mood = 'content';
    if (t >= B.bite) o.munch = Math.abs(Math.sin(t / 75));
  } else if (t >= B.planB && t < B.cardC) {
    if (t >= B.hum && t < B.bucket) o.mood = 'curious';
    if (t >= B.krunk && t < B.crash + 300) o.mood = 'annoyed';
    if (t >= B.crash + 300) o.mood = 'content';
  } else if (t >= B.planC && t < B.party) {
    if (t >= B.charge && t < B.zap) o.mood = 'annoyed';
    if (t >= B.zap) o.mood = 'startled';
    if (t >= B.take) {
      const p = ease(t, B.take, B.aboard);
      o.x = lerp(HOME.x, 134, p);
      o.y = lerp(HOME.y + 13 * (1 - s), 24, p);
      o.rot = Math.sin(p * 9) * 0.5;
      o.aloft = true;
    }
  } else if (t >= B.reward) {
    o.y = 29 + wave(t, 22) * 1.4;
    o.x = 82;
    o.aloft = true;
    o.mood = t >= B.wink ? 'wink' : t >= B.finale ? 'curious' : t >= B.star ? 'happy' : t >= B.lift ? 'content' : 'curious';
  }
  o.chew = o.munch || (o.mood === 'calm' || o.mood === 'content' || o.mood === 'annoyed' ? Math.max(0, wave(t, 66)) : 0);
  return o;
}

// The cardboard cow, with somebody under it.
export function disguiseAt(t) {
  if (t < B.planA || t >= B.cardB) return null;
  const [x] = keys([[B.planA, 196], [B.moop - 100, 140], [B.chomp, 140], [B.bite, 137]], t);
  const eaten = span(t, B.bite, B.flee);
  const hop = t < B.moop - 100 ? Math.abs(Math.sin(t / 170)) * 2 : 0;
  const flee = easeIO(span(t, B.flee + 100, B.cardB - 100));
  return { x: x + flee * 56, y: 42 - hop - flee * 52, eaten, exposed: t >= B.flee - 80 };
}

// Plan B's saucer, its magnet, and the farm that answers.
export function magnetShipAt(t) {
  if (t < B.planB || t >= B.cardC) return null;
  if (t < B.krunk) {
    const [x, y] = keys([[B.planB, 190, 2], [B.hum, 110, 10], [B.krunk, 110, 11]], t);
    const load = [B.bucket + 600, B.vane + 600, B.fork + 600].filter((v) => t >= v).length;
    return { x: x + Math.sin(t / 40) * load * 0.5, y: y + load * 1.2, rot: Math.sin(t / 220) * 0.08 * (1 + load) };
  }
  const p = span(t, B.krunk + 150, B.crash);
  return { x: lerp(110, 22, easeIO(p)), y: lerp(15, 56, p * p), rot: p * 7 };
}

const JUNK = [
  { kind: 'bucket', at: B.bucket, from: [152, 54], to: [-9, 11] },
  { kind: 'vane', at: B.vane, from: [18, 16], to: [10, -4] },
  { kind: 'fork', at: B.fork, from: [48, 52], to: [-4, -8] },
  { kind: 'tractor', at: B.tractor, from: [24, 70], to: [4, 16] },
];

export function junkAt(t) {
  const ship = magnetShipAt(t);
  if (!ship) return [];
  return JUNK.map((j, i) => {
    const arrive = j.at + (j.kind === 'tractor' ? 1100 : 650);
    const target = [ship.x + j.to[0], ship.y + j.to[1]];
    if (t < j.at) return { kind: j.kind, x: j.from[0], y: j.from[1], rot: 0, moving: false, stuck: false };
    if (t < arrive) {
      const p = span(t, j.at, arrive);
      const q = p * p;
      return {
        kind: j.kind, x: lerp(j.from[0], target[0], q), y: lerp(j.from[1], target[1], q) - Math.sin(Math.PI * p) * (j.kind === 'tractor' ? 12 : 6),
        rot: j.kind === 'tractor' ? -p * 0.7 : p * (5 + i), moving: true, stuck: false,
      };
    }
    return { kind: j.kind, x: target[0], y: target[1], rot: (j.kind === 'tractor' ? -0.7 : 5 + i) + ship.rot, moving: true, stuck: true };
  });
}

// Marguerite in the air, wearing a saucer.
export function flightAt(t) {
  const [x, y, s] = keys([
    [B.flight, 40, 84, 1], [25500, 44, 30, 1], [B.loop, 66, 42, 1], [27700, 96, 38, 1], [B.close, 118, 22, 0.8],
    [29500, 76, 34, 1.55], [29950, 72, 33, 1.55], [B.home, 40, 20, 0.85], [B.reward, 82, 29, 1],
  ], t);
  const lp = span(t, B.loop, 27700);
  const around = easeIO(lp) * TAU;
  // A full loop-the-loop, because she can.
  return {
    x: x + Math.sin(around) * 14,
    y: y - (1 - Math.cos(around)) * 11 + Math.sin(t / 150) * 1.2,
    s,
    rot: t >= B.loop && t < 27700 ? -around : Math.sin(t / 260) * 0.14,
  };
}

// The Commander, being collected.
export function zibLiftAt(t) {
  if (t < B.reward) return null;
  const p = ease(t, B.lift, B.held);
  const dazed = Math.sin(p * Math.PI);
  return { x: lerp(130, 128, p) + Math.sin(p * 11) * dazed * 4, y: lerp(51, 25, p), rot: dazed * Math.sin(t / 130) * 0.7, p };
}

// The iris that opens each loop and closes on her wink.
export function irisAt(t) {
  if (t < 600) return { r: easeIO(span(t, 80, 600)) * 180, x: 80, y: 32 };
  if (t < B.finale + 500) return { r: 180, x: 106, y: 21 };
  const r = keys([[B.finale + 500, 180], [B.wink - 50, 18], [B.shut - 250, 18], [B.shut, 0]], t)[0];
  return { r, x: 104, y: 22 };
}

// ---- small things ---------------------------------------------------------------

function miniZib(x, y, rot, o = {}) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + lx * c - ly * n, y + lx * n + ly * c];
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r, ink);
  stamp(() => {
    const wave2 = o.wave ?? 0;
    C([-1, 3], [-2, 6], 0.6, SOFT);
    C([1, 3], [2, 6], 0.6, SOFT);
    C([0, 1], [0, 3], 1.7, SOFT);
    C([-1, 1], [-4, 2 - wave2 * 5], 0.5, MID);
    C([1, 1], [4, 2 - wave2 * 5], 0.5, MID);
    oval(...P(0, -3), 4, 3.2, MID, rot);
    for (const d of [-1.7, 1.7]) {
      C([d, -3], [d, -2.6], 0.9, GLINT);
      px(...P(d, -2.6), BG);
    }
    C([-4, -5.5], [4, -5.5], 0.5, HOT);
    C([-2, -7], [2, -7], 0.7, SOFT);
    C([-3, -7], [-5, -10], 0.2, HOT);
    C([3, -7], [5, -10], 0.2, HOT);
    px(...P(-5, -10), GLINT);
    px(...P(5, -10), GLINT);
    if (o.star) sparkle(...P(0, -8), 2);
  });
}

function miniMo(x, y, rot, o = {}) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + lx * c - ly * n, y + lx * n + ly * c];
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r, ink);
  stamp(() => {
    const wave2 = o.wave ?? 0;
    C([-1, 3], [-2, 6], 0.6, LOW);
    C([1, 3], [2, 6], 0.6, LOW);
    C([0, 1], [0, 3], 1.4, LOW);
    C([-1, 1], [-4, 2 - wave2 * 5], 0.5, HOT);
    C([1, 1], [4, 2 - wave2 * 5], 0.5, HOT);
    oval(...P(0, -3), 3.4, 3.6, HOT, rot);
    C([0, -3], [0, -3], 1.8, GLINT);
    px(...P(0.4, -3), BG);
    C([0, -7], [0, -9], 0.2, HOT);
    px(...P(0, -10), MID);
  });
}

// Marguerite's new outfit: a whole saucer, worn about the middle.
function tutu(x, y, s, rot, front, t) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (lx, ly) => [x + (lx * c - ly * n) * s, y + (lx * n + ly * c) * s];
  stamp(() => {
    for (let a = 0; a < 64; a++) {
      const th = (a / 64) * Math.PI + (front ? 0 : Math.PI);
      const at = P(Math.cos(th) * 25 - 2, Math.sin(th) * 6.5 + 4);
      cap(...at, ...at, 2.1 * s, front ? HOT : SHADE);
      if (front) px(...P(Math.cos(th) * 25 - 2, Math.sin(th) * 6.5 + 2.6), GLINT);
    }
    if (!front) return;
    for (let k = 1; k < 8; k++) {
      const th = (k / 8) * Math.PI;
      const on = (Math.floor(t / 100) + k) % 3 === 0;
      cap(...P(Math.cos(th) * 25 - 2, Math.sin(th) * 6.5 + 5), ...P(Math.cos(th) * 25 - 2, Math.sin(th) * 6.5 + 5), (on ? 1.1 : 0.6) * s, on ? GLINT : BG);
    }
  });
}

function drawCow(t, c, extra = {}) {
  let brow = null;
  stamp(() => {
    brow = cow(c.x, c.y, c.rot, { s: c.s, t, mood: c.mood, up: c.up, chew: c.chew, aloft: c.aloft, flick: c.flick, ...extra });
  });
  return brow;
}

// The cardboard cow, drawn by somebody who has seen one once.
function drawDisguise(t, d) {
  const gone = d.eaten;
  if (d.exposed) {
    saucer(d.x, d.y + 3, Math.sin(t / 90) * 0.15, { t, leader: true, bent: true, s: 1.15 });
    return;
  }
  // The ship, hardly hidden at all.
  saucer(d.x + 3, d.y + 14, 0, { t, leader: true, s: 1.05 });
  stamp(() => {
    const x = d.x;
    const y = d.y;
    rect(x - 11, y - 8, 27, 15, MID);
    rect(x - 6, y - 6, 7, 6, SHADE);
    rect(x + 7, y - 1, 6, 7, SHADE);
    for (const lx of [-9, -4, 8, 13]) rect(x + lx, y + 7, 2, lx % 2 ? 6 : 8, SOFT);
    line(x + 16, y - 6, x + 20, y + 2, SOFT);
    // Head, facing her, one eye higher than the other.
    rect(x - 23, y - 16, 14, 14, MID);
    rect(x - 26, y - 6, 10, 7, SOFT);
    line(x - 21, y - 16, x - 24, y - 21, GLINT);
    line(x - 13, y - 16, x - 9, y - 22, GLINT);
    // Zib's own eyes, peering through the holes.
    rect(x - 22, y - 13, 4, 4, BG);
    rect(x - 15, y - 11, 4, 4, BG);
    px(x - 21 + (t % 1400 < 700 ? 0 : 1), y - 12, GLINT);
    px(x - 14 + (t % 1400 < 700 ? 0 : 1), y - 10, GLINT);
    line(x - 24, y - 3, x - 20, y - 2, BG);
    line(x - 20, y - 2, x - 18, y - 4, BG);
    // Sticky tape.
    line(x - 12, y - 9, x - 7, y - 5, GLINT);
    line(x - 11, y - 10, x - 6, y - 6, GLINT);
    line(x + 4, y + 8, x + 11, y + 5, GLINT);
    // Antennae nobody thought about.
    line(x - 18, y - 17, x - 18, y - 23, HOT);
    disc(x - 18, y - 24, 1, GLINT);
  });
  if (gone > 0) {
    // Great semicircular bites out of the cardboard.
    const bites = [[-27, -4, 8], [-22, -16, 7], [-13, -6, 9], [-6, 4, 9], [3, -7, 10], [10, 6, 10]];
    bites.forEach(([bx, by, r], i) => {
      if (gone * bites.length < i) return;
      for (let yy = -r; yy <= r; yy++) {
        for (let xx = -r; xx <= r; xx++) {
          const X = Math.round(d.x + bx + xx);
          const Y = Math.round(d.y + by + yy);
          if (X >= 0 && Y >= 0 && X < W && Y < H && Math.hypot(xx, yy) < r && Y < d.y + 10) buf[Y * W + X] = Y < 49 ? DEEP : SHADE;
        }
      }
    });
    for (let i = 0; i < 16; i++) {
      const p = frac(t / 420 + noise(i, 70));
      rect(d.x - 20 + noise(i, 71) * 24 - p * 8, d.y - 4 + p * p * 20, 2, 1, p < 0.5 ? HOT : MID);
    }
    saucer(d.x + 3, d.y + 14 - gone * 11, 0, { t, leader: true, s: 1.05 });
  }
}

function junk(j) {
  const c = Math.cos(j.rot);
  const n = Math.sin(j.rot);
  const P = (lx, ly) => [j.x + lx * c - ly * n, j.y + lx * n + ly * c];
  const C = (a, b, r, ink) => cap(...P(...a), ...P(...b), r, ink);
  const Q = (pts, ink) => poly(pts.map((p) => P(...p)), ink);
  stamp(() => {
    if (j.kind === 'bucket') {
      Q([[-4, -3], [4, -3], [3, 4], [-3, 4]], SOFT);
      C([-4, -3], [4, -3], 0.6, GLINT);
      C([-4, -3], [0, -7], 0.3, MID);
      C([0, -7], [4, -3], 0.3, MID);
    } else if (j.kind === 'vane') {
      C([0, -4], [0, 5], 0.4, MID);
      C([-6, 0], [6, 0], 0.6, HOT);
      Q([[6, -3], [10, 0], [6, 3]], HOT);
      Q([[-8, -3], [-4, 0], [-8, 3]], HOT);
      C([0, -5], [0, -5], 1.2, GLINT);
    } else if (j.kind === 'fork') {
      C([0, -2], [0, 11], 0.6, SOFT);
      C([-4, -2], [4, -2], 0.5, HOT);
      for (const k of [-4, 0, 4]) C([k, -2], [k, -8], 0.3, GLINT);
    } else {
      Q([[-12, -3], [4, -3], [4, -11], [13, -11], [13, 3], [-12, 3]], MID);
      Q([[5, -10], [12, -10], [12, -4], [5, -4]], BG);
      C([-12, -3], [4, -3], 0.5, GLINT);
      C([-7, -3], [-7, -10], 0.9, SOFT);
      C([9, 4], [9, 4], 5.5, SOFT);
      C([9, 4], [9, 4], 2, BG);
      C([-9, 5], [-9, 5], 3.5, SOFT);
      C([-9, 5], [-9, 5], 1, BG);
    }
  });
}

function drawMagnet(x, y, t) {
  stamp(() => {
    for (let a = 0; a <= 20; a++) {
      const th = Math.PI + (a / 20) * Math.PI;
      disc(x + Math.cos(th) * 6, y + Math.sin(th) * 6, 1.8, HOT);
    }
    for (const d of [-6, 6]) {
      rect(x + d - 2, y, 4, 5, HOT);
      rect(x + d - 2, y + 5, 4, 3, GLINT);
    }
  });
  // The field, reaching out hopefully.
  for (let i = 0; i < 3; i++) {
    const r = 5 + frac(t / 480 + i / 3) * 15;
    for (let a = 0.5; a <= 2.65; a += 0.09) px(x + Math.cos(a) * r, y + 6 + Math.sin(a) * r, r < 13 ? GLINT : SOFT);
  }
}

// ---- the pasture ----------------------------------------------------------------

function drawPasture(t) {
  drawNightSky(t, 46);
  drawStars(t, 70, 40);
  moon(139, 14, 8);
  for (let x = 0; x < W; x++) {
    const far = Math.round(41 - 4 * Math.sin(x / 31 + 2) - 2 * Math.sin(x / 11));
    rect(x, far, 1, H - far, DEEP);
    px(x, far, LOW);
  }
  const wrecked = t >= B.crash && t < B.cardC;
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
    rect(15, 27, 6, 4, wrecked ? GLINT : BG);
    line(18, 17, 18, 21, LOW);
    if (!(t >= B.vane && t < B.cardC)) {
      line(14, 16, 22, 16, SOFT);
      px(22, 15, HOT);
    }
  });
  for (let y = 49; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const level = 1.1 + (y - 49) / 18 + (noise(x + y * 31, 9) > 0.9 ? 0.9 : 0);
      buf[y * W + x] = Math.floor(level + thr(x, y) * 0.7);
    }
  }
  const jump = bump(t, B.crash, B.crash + 400) * 3;
  for (let x = 0; x < W; x += 13) {
    const h = jump * (x % 2 ? 1 : 0.4) * Math.max(0, 1 - Math.abs(x - 22) / 90);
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

function shadow(x, y, half, thin) {
  for (let i = -Math.round(half); i <= half; i++) {
    for (let j = -1; j <= 1; j++) {
      if ((i / half) ** 2 + (j / 1.6) ** 2 < 1 && thr(Math.round(x + i), y + j) > thin) px(x + i, y + j, BG);
    }
  }
}

function drawDisguiseAct(t) {
  drawPasture(t);
  const c = cowAt(t);
  const d = disguiseAt(t);
  shadow(c.x + 3, 56, 20, 0);
  if (d && !d.exposed) shadow(d.x - 2, 57, 20, 0.2);
  drawCow(t, c);
  if (d) drawDisguise(t, d);
  if (t >= B.moop && t < B.stare) bubble('MOOP.', 124, 3, 118, 21);
  if (t >= B.bite && t < B.flee + 300) shout('CRUNCH', 62, 10 + Math.round(Math.sin(t / 40)));
  if (t >= B.flee && t < B.flee + 450 && d) shout('!', d.x - 1, d.y - 20, 2);
}

function drawMagnetAct(t) {
  drawPasture(t);
  const c = cowAt(t);
  shadow(c.x + 3, 56, 20, 0);
  const ship = magnetShipAt(t);
  const stuff = junkAt(t);
  drawCow(t, c);
  stuff.filter((j) => !j.stuck && (j.moving || j.kind !== 'tractor') && j.kind !== 'vane').forEach(junk);
  stuff.filter((j) => !j.stuck && j.moving && j.kind === 'vane').forEach(junk);
  if (t < B.krunk) {
    const mx = ship.x + Math.sin(t / 330) * 2;
    const reel = ease(t, B.planB + 500, B.hum);
    const my = ship.y + 6 + reel * 9;
    line(ship.x, ship.y + 3, mx, my - 6, HOT);
    if (t >= B.hum) drawMagnet(mx, my, t);
    else drawMagnet(mx, my, 0);
  }
  if (t < B.crash) {
    saucer(ship.x, ship.y, ship.rot, { t, leader: true, bent: t >= B.vane, s: 1.35 });
    stuff.filter((j) => j.stuck).forEach(junk);
  }
  // The bell, resolutely brass.
  if (t >= B.hum + 150 && t < B.bucket) {
    shout('...', 117, 45);
    sparkle(99, 52, 2 + (Math.floor(t / 120) % 2));
  }
  if (t >= B.bucket + 650 && t < B.bucket + 1000) shout('CLANK', 72, 3);
  if (t >= B.vane + 650 && t < B.vane + 1000) shout('CLANG', 127, 24);
  if (t >= B.fork + 650 && t < B.fork + 950) shout('PANG', 70, 20);
  if (t >= B.tractor + 300 && t < B.krunk) shout('?!', 136, 6, 2);
  if (t >= B.krunk && t < B.krunk + 420) shout('KRUNK', 44, 2, 2);
  if (t >= B.crash) {
    const age = t - B.crash;
    const p = clamp01(age / 750);
    // Behind the barn, a great deal happens.
    for (let i = 0; i < 22; i++) {
      const a = -noise(i, 80) * Math.PI;
      const r = easeOut(p) * (10 + noise(i, 81) * 32);
      const x = 22 + Math.cos(a) * r;
      const y = 40 + Math.sin(a) * r * 0.8 + p * p * 14;
      if (i % 4 === 0) junk({ kind: i % 8 ? 'bucket' : 'fork', x, y, rot: p * 9 + i });
      else disc(x, y, (1 - p) * 3 + 0.5, p < 0.25 ? GLINT : p < 0.6 ? SOFT : LOW);
    }
    if (age < 600) shout('BOOM!', 46, 8, 2);
  }
}

function drawShrinkAct(t) {
  drawPasture(t);
  const c = cowAt(t);
  const ship = { x: keys([[B.planC, 190], [B.charge, 134]], t)[0], y: 22 + Math.sin(t / 240) };
  if (t < B.take) shadow(c.x + 3 * c.s, 56, 20 * c.s, 0);
  if (t >= B.take && t < B.aboard) beam(ship.x, ship.y + 3, c.x, c.y, 8, ease(t, B.take, B.take + 200), t);
  if (c.s > 0 && t < B.aboard - 40) drawCow(t, c);
  saucer(ship.x, ship.y, Math.sin(t / 300) * 0.06, { t, leader: true, bent: true, s: 1.4 });
  // A sticking plaster from Plan B.
  line(ship.x + 3, ship.y - 1, ship.x + 8, ship.y + 2, GLINT);
  if (t < B.take) {
    const kick = t >= B.zap ? Math.exp(-(t - B.zap) / 120) * 5 : 0;
    const g = [ship.x - 12 + kick, ship.y + 7 - kick * 0.4];
    stamp(() => {
      cap(ship.x - 4, ship.y + 4, g[0], g[1], 1.8, MID);
      for (let k = 0; k < 3; k++) disc(lerp(ship.x - 5, g[0], k / 2.4), lerp(ship.y + 4, g[1], k / 2.4), 2.6 - k * 0.3, k % 2 ? SOFT : HOT);
      disc(g[0] - 2, g[1] + 1, 2, GLINT);
    });
    const charge = span(t, B.charge, B.zap);
    if (charge > 0 && t < B.zap) {
      disc(g[0] - 4, g[1] + 2, charge * 3.5, GLINT);
      for (let i = 0; i < 10; i++) {
        const p = frac(t / 340 + i / 10);
        const a = noise(i, 90) * TAU;
        px(g[0] - 4 + Math.cos(a) * (1 - p) * 16, g[1] + 2 + Math.sin(a) * (1 - p) * 12, p > 0.6 ? GLINT : HOT);
      }
    }
    if (t >= B.zap && t < B.zap + 300) {
      // The bolt finds the bell and has nowhere else to go.
      let prev = [g[0] - 4, g[1] + 2];
      for (let k = 1; k <= 7; k++) {
        const now = [lerp(g[0] - 4, 100, k / 7), lerp(g[1] + 2, 51, k / 7) + (k < 7 ? (noise(k, Math.floor(t / 40)) - 0.5) * 11 : 0)];
        cap(prev[0], prev[1], now[0], now[1], 0.9, GLINT);
        prev = now;
      }
      sparkle(100, 51, 7);
    }
  }
  if (t >= B.zap + 80 && t < B.shrunk) {
    for (let i = 0; i < 3; i++) {
      const p = frac((t - B.zap) / 330 + i / 3);
      ring(86, 46, (1 - p) * 34 + 3, (1 - p) * 17 + 2, p > 0.6 ? GLINT : HOT, 2);
    }
    shout('ZWIP', 60, 6);
  }
  if (t >= B.shrunk && t < B.take) bubble('MOO', 62, 30, 82, 49);
}

// ---- the set pieces -------------------------------------------------------------

function cabin(t) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(1 + (y / H) + thr(x, y) * 0.8);
  for (let x = 6; x < W; x += 22) line(x, 0, 80 + (x - 80) * 0.5, 40, SHADE);
}

// Mission briefing, with evidence from last time.
function drawBrief(t) {
  cabin(t);
  const jolt = t >= B.slam ? Math.round(Math.sin(t / 22) * 2.5 * Math.exp(-(t - B.slam) / 180)) : 0;
  const Y = jolt;
  rect(38, 3 + Y, 80, 47, SOFT);
  rect(40, 5 + Y, 76, 43, DEEP);
  text('UFO 2', 61, 8 + Y, GLINT, 2);
  // The photograph: a cow, a moon, and the shame of it.
  rect(44, 22 + Y, 26, 23, GLINT);
  rect(46, 24 + Y, 22, 16, BG);
  disc(57, 32 + Y, 7.6, GLINT);
  disc(60, 34 + Y, 1.5, HOT);
  stamp(() => cow(56, 30 + Y, -0.25, { s: 0.23, t, leap: true, silhouette: true, up: 0.8 }), GLINT);
  disc(57, 22 + Y, 1.5, MID);
  // The target, in chalk.
  stamp(() => cow(90, 34 + Y, 0, { s: 0.62, t: 0, mood: 'calm' }), DEEP);
  const circled = span(t, B.tapA, B.tapA + 500);
  for (let i = 0; i < 44 * circled; i++) px(90 + Math.cos(i / 7) * 20, 33 + Y + Math.sin(i / 7) * 12, GLINT);
  if (t >= B.tapB) {
    line(108, 19 + Y, 100, 25 + Y, GLINT);
    line(100, 25 + Y, 104, 25 + Y, GLINT);
    line(100, 25 + Y, 101, 21 + Y, GLINT);
  }
  if (t >= B.slam) {
    line(74, 24 + Y, 108, 45 + Y, GLINT);
    line(74, 45 + Y, 108, 24 + Y, GLINT);
  }
  zib(18, 30, 0.82, { t, angry: t > B.tapB, look: 1.2, shout: t > B.slam && t < B.slam + 600 });
  // The pointer.
  const [px2, py2] = keys([[0, 40, 30], [B.tapA - 250, 40, 30], [B.tapA, 76, 34], [B.tapB - 250, 62, 31], [B.tapB, 102, 27], [B.slam - 300, 44, 10], [B.slam, 90, 34]], t);
  stamp(() => {
    cap(24, 51, 32, 44, 2, MID);
    cap(32, 44, px2, py2 + Y, 0.4, GLINT);
    disc(32, 44, 2.4, HOT);
  });
  mo(141, 31, 0.82, { t, look: -2.6, gape: t > B.slam, blink: (t > 700 && t < 820) || (t > 2700 && t < 2820) });
  rect(0, 54, W, 10, SHADE);
  rect(0, 54, W, 1, SOFT);
  for (let i = 0; i < 22; i++) rect(6 + i * 7, 57 + (i % 2) * 3, 3, 2, (i * 5 + Math.floor(t / 170)) % 6 === 0 ? GLINT : LOW);
}

function drawCard(t) {
  const plan = t < B.planA ? ['PLAN A', 'DISGUISE', B.cardA] : t < B.planB ? ['PLAN B', 'MAGNET', B.cardB] : ['PLAN C', 'SHRINK RAY', B.cardC];
  const local = t - plan[2];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = Math.atan2(y - 32, x - 80);
      buf[y * W + x] = Math.floor((Math.sin(a * 16 + t / 190) > 0.2 ? 2.1 : 1) + thr(x, y) * 0.6);
    }
  }
  const slam = easeOut(span(local, 0, 200));
  shout(plan[0], 80 - textWidth(plan[0], 4) / 2, Math.round(lerp(-22, 9, slam)), 4);
  if (local > 240) {
    const x = Math.round(80 - textWidth(plan[1], 2) / 2);
    stamp(() => {
      rect(x - 5, 38, textWidth(plan[1], 2) + 10, 17, SHADE);
      rect(x - 5, 38, textWidth(plan[1], 2) + 10, 1, HOT);
      rect(x - 5, 54, textWidth(plan[1], 2) + 10, 1, HOT);
      text(plan[1], x, 42, GLINT, 2);
    });
  }
}

// Marguerite considers the cardboard.
function drawStare(t) {
  const p = span(t, B.stare, B.chomp);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(4.2 - Math.abs(y - 30) / 30 + thr(x, y) * 0.8);
  for (const [sx, sy, rx, ry] of [[6, 6, 28, 15], [154, 60, 34, 18], [80, 66, 16, 8]]) oval(sx, sy, rx, ry, SHADE, 0.3);
  // Two enormous, completely unconvinced eyes.
  const blink = bump(t, B.stare + 650, B.stare + 1000);
  const lid = lerp(0.42, 0.52, p) + blink * 0.5;
  for (const ex of [44, 116]) {
    stamp(() => {
      oval(ex, 31, 25, 17, GLINT);
      disc(ex + 7, 34, 7.5, BG);
      disc(ex + 9, 31.5, 1.8, GLINT);
      const edge = Math.round(14 + 35 * Math.min(0.98, lid));
      for (let y = 12; y < edge; y++) for (let x = ex - 26; x <= ex + 26; x++) if (((x - ex) / 26) ** 2 + ((y - 31) / 18) ** 2 <= 1) px(x, y, MID);
      line(ex - 23, edge, ex + 23, edge, BG);
      line(ex - 23, edge + 1, ex + 23, edge + 1, BG);
      for (let k = -2; k <= 2; k++) line(ex + k * 9, edge, ex + k * 11, edge + 5, BG);
    });
  }
  bars();
}

function bars() {
  rect(0, 0, W, 5, BG);
  rect(0, 59, W, 5, BG);
}

// Success. Briefly.
function drawParty(t) {
  cabin(t);
  const joy = t < B.uhoh;
  const hop = joy ? Math.abs(Math.sin(t / 130)) * 5 : 0;
  rect(0, 47, W, 17, SHADE);
  rect(0, 47, W, 1, SOFT);
  for (let i = 0; i < 22; i++) rect(6 + i * 7, 52 + (i % 3) * 3, 3, 2, (i * 7 + Math.floor(t / 120)) % 5 === 0 ? GLINT : LOW);
  // Bunting.
  for (let i = 0; i < 16; i++) poly([[i * 10 + 1, 2 + (i % 2)], [i * 10 + 9, 2 + (i % 2)], [i * 10 + 5, 8]], i % 2 ? MID : HOT);
  line(0, 2, 159, 2, SOFT);
  const s = sizeAt(t);
  const grow = t >= B.grow;
  const zx = grow ? lerp(29, 17, ease(t, B.grow, B.boom)) : 29;
  zib(zx, 29 - hop, 0.78, { t, look: joy ? 1 : 0.2, shout: true, angry: false });
  mo(134, 30 - (joy ? Math.abs(Math.sin(t / 130 + 1.5)) * 5 : 0), 0.78, { t, look: -2.4, gape: !joy });
  // Party hats.
  stamp(() => {
    poly([[zx - 5, 17 - hop], [zx, 5 - hop], [zx + 5, 17 - hop]], GLINT);
    line(zx - 3, 13 - hop, zx + 3, 13 - hop, SOFT);
  });
  const c = { x: 80, y: 47 - 13 * s, rot: grow ? Math.sin(t / 45) * 0.05 : 0, s, mood: t < B.uhoh ? 'annoyed' : grow ? 'happy' : 'curious', up: 0, chew: Math.max(0, wave(t, 66)) };
  if (grow) c.y = lerp(47 - 13 * 0.46, 36, ease(t, B.grow, B.boom));
  if (!grow) stamp(() => rect(66, 45, 30, 3, MID));
  drawCow(t, c);
  if (joy) {
    shout('YAY!', 52, 12 + Math.round(Math.sin(t / 110) * 2));
    for (let i = 0; i < 46; i++) {
      const p = frac(t / 1300 + noise(i, 100));
      const x = noise(i, 101) * W + Math.sin(p * 12 + i) * 3;
      rect(x, p * 62, 1 + (i % 2), 1, i % 3 === 0 ? GLINT : i % 3 === 1 ? HOT : MID);
    }
  } else if (t < B.grow) {
    shout('?', 100, 18, 2);
    for (let i = 0; i < 3; i++) sparkle(66 + i * 15, 28 + (i % 2) * 9, Math.floor(t / 70 + i) % 3);
  } else {
    shout('UH OH', 4, 56);
  }
  const f = span(t, B.boom - 200, B.boom);
  if (f > 0) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < f) buf[y * W + x] = GLINT;
    if (t >= B.boom) shout('POOMF!', 80 - textWidth('POOMF!', 3) / 2, 24, 3, HOT);
  }
}

// The cow, now fully equipped.
function drawFlight(t) {
  drawNightSky(t, 64, 0.15);
  drawStars(t, 90, 56, 40);
  moon(132, 18, 13);
  for (let x = 0; x < W; x++) {
    const top = Math.round(55 - 2.5 * Math.sin(x / 23 + 1) - Math.sin(x / 7));
    rect(x, top, 1, H - top, BG);
    px(x, top, LOW);
  }
  stamp(() => {
    rect(14, 50, 14, 8, SHADE);
    poly([[12, 51], [21, 44], [30, 51]], LOW);
    rect(19, 52, 3, 3, GLINT);
  });
  if (t >= 25400 && t < 26300) shout('?', 24, 36);
  const f = flightAt(t);
  const c = Math.cos(f.rot);
  const n = Math.sin(f.rot);
  const at = (lx, ly) => [f.x + (lx * c - ly * n) * f.s, f.y + (lx * n + ly * c) * f.s];
  // Her wake.
  for (let k = 30; k > 0; k--) {
    const back = flightAt(Math.max(B.flight, t - k * 22));
    if (k % 2 === 0) sparkle(back.x - 24 * back.s, back.y + 7 + Math.sin(k + t / 90) * 3, k < 8 ? 1 : 0, k < 14 ? GLINT : SOFT);
    else px(back.x - 18 * back.s, back.y + 2 + Math.cos(k * 2) * 7, k < 14 ? HOT : LOW);
  }
  const flick = 0.4 + Math.sin(t / 120) * 0.15;
  tutu(f.x, f.y, f.s, f.rot, false, t);
  stamp(() => cow(f.x, f.y, f.rot, { s: f.s, t, leap: true, up: 0.8, mood: 'happy', flick }));
  tutu(f.x, f.y, f.s, f.rot, true, t);
  // The crew, along for the ride whether they like it or not.
  const tail = at(lerp(-20, -29, flick), lerp(9, -19, flick));
  const swing = f.rot - 1.35 + Math.sin(t / 90) * 0.3;
  // Hands on the tuft, boots in the slipstream.
  miniZib(tail[0] + Math.sin(swing) * 6 - 1, tail[1] - Math.cos(swing) * 1.5 + 1, swing, { wave: 1 });
  const head = at(24, -21);
  miniMo(head[0], head[1], f.rot + Math.sin(t / 140) * 0.2, { wave: Math.abs(Math.sin(t / 150)) });
  if (t >= 25500 && t < 26200) shout('WHEE', 92, 6);
  if (t >= 28950 && t < 30050) shout('MOOHOO!', 98, 52);
  const flash = 1 - span(t, B.flight, B.flight + 380);
  if (flash > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < flash) buf[y * W + x] = GLINT;
}

// Her turn.
function drawReward(t) {
  drawPasture(t);
  const c = cowAt(t);
  const z = zibLiftAt(t);
  shadow(c.x + 3, 56, 17, 0.45);
  const pull = ease(t, B.lift - 300, B.lift) * (1 - ease(t, B.held + 100, B.held + 500));
  if (pull > 0) {
    beam(c.x + 20, c.y + 10, z.x, z.y + 8, 8, pull, t);
  }
  tutu(c.x, c.y, 1, 0, false, t);
  const brow = drawCow(t, c, { up: 0 });
  tutu(c.x, c.y, 1, 0, true, t);
  if (t >= B.wink + 60 && t < B.shut - 200) sparkle(brow[0] + 9, brow[1] + 3, 2 + (Math.floor(t / 130) % 2));
  miniZib(z.x, z.y, z.rot, { wave: z.p > 0.05 && z.p < 0.98 ? 1 : 0, star: false });
  miniMo(147, 51 - (t >= B.star ? Math.abs(Math.sin(t / 130)) * 2.5 : 0), 0, { wave: t >= B.star ? Math.abs(Math.sin(t / 85)) : 0 });
  if (t >= B.reward + 150 && t < B.lift) {
    shout('?', z.x - 1, 31, 2);
  }
  if (t >= B.lift + 100 && t < B.held) shout('!!', 138, 14);
  // The gold star changes hands.
  if (t >= B.held + 50) {
    const p = easeIO(span(t, B.held + 50, B.star + 200));
    const x = lerp(brow[0] + 4, z.x, p);
    const y = lerp(brow[1] + 3, z.y - 9, p) - Math.sin(Math.PI * p) * 8;
    sparkle(x, y, p < 1 ? 3 : 2);
  }
}

// The Commander has feelings about this.
function drawTouched(t) {
  const local = t - B.touched;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 80, y - 34);
      const a = Math.atan2(y - 34, x - 80);
      buf[y * W + x] = Math.floor(3 - d / 55 + (Math.sin(a * 14 - t / 260) > 0.4 ? 0.8 : 0) + thr(x, y) * 0.7);
    }
  }
  const sob = local > 550 ? Math.sin(t / 38) * 0.7 : 0;
  zib(80 + sob, 38, 1.5, { t, look: 0, shout: local > 700 });
  for (const d of [-1, 1]) {
    const ex = 80 + sob + d * 8.2;
    // Shine welling up, then the floodgates.
    disc(ex - 2, 35, 1.5 + span(local, 0, 450), GLINT);
    px(ex + 2, 39, GLINT);
    if (local > 350) {
      const fall = span(local, 350, 750);
      cap(ex + d * 3, 41, ex + d * 4, 41 + fall * 20, 1.1, GLINT);
      for (let i = 0; i < 4; i++) {
        const p = frac(local / 330 + i / 4);
        disc(ex + d * (6 + p * 18), 42 - Math.sin(p * Math.PI) * 9 + p * 12, 0.9, local > 550 ? GLINT : HOT);
      }
    }
  }
  // The medal itself.
  const spin = Math.abs(Math.cos(t / 190));
  stamp(() => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * TAU) / 10;
      const r = i % 2 ? 3.4 : 8;
      pts.push([80 + sob + Math.cos(a) * r * (0.4 + 0.6 * spin), 10 + Math.sin(a) * r]);
    }
    poly(pts, GLINT);
  });
  for (let i = 0; i < 6; i++) sparkle(24 + i * 22 + (i > 2 ? 4 : 0), 10 + ((i * 17) % 22), Math.floor(t / 110 + i) % 3);
  mo(143, 46, 0.68, { t, look: -2.6, blink: local > 500 });
  if (local > 600) shout('SNIFF', 6, 48);
  bars();
}

function drawIris(t) {
  const i = irisAt(t);
  if (i.r >= 179) return;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - i.x, y - i.y);
      if (d >= i.r) buf[y * W + x] = BG;
      else if (d >= i.r - 1.3 && i.r > 2) buf[y * W + x] = SOFT;
    }
  }
}

// ---- the scene ------------------------------------------------------------------

function drawUfo2Scene(ctx, state, time) {
  const t = ((time % D) + D) % D;
  buf.fill(0);
  const act = actAt(t);
  if (act === 'brief') drawBrief(t);
  else if (act === 'card') drawCard(t);
  else if (act === 'disguise') drawDisguiseAct(t);
  else if (act === 'stare') drawStare(t);
  else if (act === 'magnet') drawMagnetAct(t);
  else if (act === 'shrink') drawShrinkAct(t);
  else if (act === 'party') drawParty(t);
  else if (act === 'flight') drawFlight(t);
  else if (act === 'touched') drawTouched(t);
  else drawReward(t);
  drawIris(t);
  flush(ctx);
}

export const UFO_ABDUCTION_2_SCENE = {
  name: 'ufo-abduction-2',
  label: 'UFO Abduction 2',
  durationMs: UFO2_DURATION_MS,
  stillAtMs: 30100,
  fade: 1,
  draw: drawUfo2Scene,
};
