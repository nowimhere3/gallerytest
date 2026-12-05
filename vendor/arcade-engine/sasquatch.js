// Sasquatch: "The Good Side".
//
// A small man with a large camera goes into the woods after proof. The proof
// follows him, step for step, being a pine tree or a boulder whenever he looks.
// Then it eats his sandwich, and he gets his shot, and it comes out blurry.
// Sasquatch has never been so insulted. Grooming. Posing. Still blurry. So
// Sasquatch sets the self-timer and takes the picture properly: one gorgeous,
// pin-sharp Sasquatch, and a wriggling smear of a man. Home goes the photo, to
// a tree covered in blurry people, under a sign. PEOPLE ARE REAL.
//
// Every frame is a pure function of loop time, painted into a private 160x64
// index buffer and flushed as plain integer fillRect runs. It is silent.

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

export const SQUATCH_DURATION_MS = 36000;
const D = SQUATCH_DURATION_MS;

export const SQUATCH_BEATS = Object.freeze({
  enter: 400, print: 2300,
  stalk: 4200, halt: 5500, turnA: 5900, backA: 7300, halt2: 8000, turnB: 8350, bird: 9300, backB: 10400,
  snack: 11200, bite: 11800, reach: 12300, taken: 12800, notice: 13300,
  face: 13900, freeze: 15000,
  snap: 15800, blur: 16350, develop: 17300, offended: 18100,
  primp: 19400, comb: 19600, tooth: 20900,
  flex: 22000, lounge: 23000, stride: 24000, despair: 24750,
  timer: 25400, set: 25900, grab: 26700, three: 26800, two: 27250, one: 27700, flash: 28150,
  result: 28400, caption: 29500,
  walk: 31100, album: 32700, pin: 33500, sign: 33900, shush: 34400, dark: 35300,
});
const B = SQUATCH_BEATS;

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

// ---- lettering ------------------------------------------------------------------

const GLYPHS = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111',
  M: '1000111011101011000110001', N: '1000111001101011001110001', W: '1000110001101011101110001',
  O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  '!': '010010010000010', '?': '110001010000010', '.': '000000000000010',
};
const glyphWidth = (ch) => (GLYPHS[ch] ? GLYPHS[ch].length / 5 : 2);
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
function dim(amount, c = BG) {
  if (amount <= 0) return;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < amount) buf[y * W + x] = c;
}

// ---- who is where ---------------------------------------------------------------

export function actAt(t) {
  if (t < B.stalk) return 'woods';
  if (t < B.snack) return 'stalk';
  if (t < B.face) return 'snack';
  if (t < B.snap) return 'face';
  if (t < B.blur) return 'snap';
  if (t < B.primp) return 'blur';
  if (t < B.flex) return 'primp';
  if (t < B.timer) return 'poses';
  if (t < B.result) return 'timer';
  if (t < B.walk) return 'result';
  if (t < B.album) return 'walk';
  return 'album';
}

const GROUND = 57;

// The man with the camera.
export function manAt(t) {
  const o = { x: -12, y: GROUND, face: 1, walk: null, pose: 'hold', visible: t < B.face || (t >= B.timer && t < B.result) };
  if (t < B.stalk) {
    o.x = keys([[B.enter, -12], [B.print, 54]], t)[0];
    if (t > B.enter && t < B.print - 150) o.walk = t / 105;
    if (t >= B.print + 250) o.pose = 'stoop';
    if (t >= B.stalk - 400) o.pose = 'hold';
  } else if (t < B.snack) {
    o.x = keys([[B.stalk, 54], [B.halt, 84], [B.backA + 100, 84], [B.halt2, 96], [B.backB + 100, 96], [B.snack, 108]], t)[0];
    if (t < B.halt - 100 || (t > B.backA + 100 && t < B.halt2 - 80) || t > B.backB + 150) o.walk = t / 105;
    if ((t >= B.turnA && t < B.backA) || (t >= B.turnB && t < B.backB)) {
      o.face = -1;
      o.pose = 'raise';
    }
  } else if (t < B.face) {
    o.x = 94;
    o.pose = t < B.taken ? 'eat' : t < B.notice ? 'empty' : 'lookup';
  } else if (t >= B.timer && t < B.result) {
    const p = ease(t, B.grab - 250, B.grab + 100);
    const wriggle = t >= B.grab ? 1 : 0;
    o.x = lerp(112, 82, p) + wriggle * Math.sin(t / 31) * 2.4;
    o.y = GROUND - p * 17 + wriggle * Math.cos(t / 43) * 1.8;
    o.pose = wriggle ? 'flail' : 'raise';
    o.face = wriggle ? 1 : -1;
  }
  return o;
}

// The one he came to find.
export function squatchAt(t) {
  const o = { x: -30, y: GROUND, face: 1, walk: null, pose: 'creep', mood: 'calm', visible: false };
  if (t >= B.stalk && t < B.snack) {
    o.visible = true;
    o.x = keys([[B.stalk, -22], [B.halt, 49], [B.backA, 49], [B.halt2, 66], [B.backB, 66], [B.snack, 78]], t)[0];
    if (t < B.halt - 100 || (t > B.backA && t < B.halt2 - 80) || t > B.backB) o.walk = t / 210;
    if (t >= B.turnA - 130 && t < B.backA) {
      o.pose = 'tree';
      o.mood = 'shifty';
      o.walk = null;
    } else if (t >= B.turnB - 130 && t < B.backB) {
      o.pose = 'rock';
      o.mood = t > B.bird + 300 ? 'cross' : 'shifty';
      o.walk = null;
    }
  } else if (t >= B.primp && t < B.timer) {
    o.visible = true;
    o.x = 62;
    o.mood = 'smug';
    if (t < B.tooth) o.pose = 'comb';
    else if (t < B.flex) {
      o.pose = 'tooth';
      o.mood = 'grin';
    } else if (t < B.lounge) {
      o.pose = 'flex';
      o.mood = 'grin';
    } else if (t < B.stride) o.pose = 'lounge';
    else if (t < B.despair) {
      o.pose = 'stride';
      o.walk = 0.9;
    } else {
      o.pose = 'palm';
      o.mood = 'shut';
    }
  } else if (t >= B.timer && t < B.result) {
    o.visible = true;
    o.x = keys([[B.timer, 124], [B.set, 124], [B.grab - 150, 68]], t)[0];
    o.face = t < B.set ? 1 : -1;
    if (t > B.set && t < B.grab - 200) o.walk = t / 85;
    o.pose = t < B.set ? 'setup' : t < B.grab - 150 ? 'creep' : 'hug';
    if (t >= B.grab - 150) {
      o.face = 1;
      o.mood = 'grin';
    }
  } else if (t >= B.walk && t < B.album) {
    o.visible = true;
    o.x = keys([[B.walk, 26], [B.album, 116]], t)[0];
    o.walk = t / 190;
    o.pose = 'stride';
    o.mood = t > B.walk + 520 && t < B.album - 350 ? 'look' : 'smug';
  } else if (t >= B.album) {
    o.visible = true;
    o.x = keys([[B.album, 170], [B.pin - 100, 132], [B.sign, 132], [B.shush, 136]], t)[0];
    o.face = -1;
    if (t < B.pin - 150) o.walk = t / 160;
    o.pose = t < B.pin - 150 ? 'creep' : t < B.sign ? 'pin' : t < B.shush ? 'creep' : 'shush';
    o.mood = t >= B.shush + 450 ? 'wink' : t >= B.shush ? 'calm' : 'smug';
  }
  return o;
}

// Fade in from black at the top of the loop, out again at the bottom.
export function fadeAt(t) {
  return Math.max(1 - span(t, 60, 650), span(t, B.dark, D - 150));
}

// ---- the man --------------------------------------------------------------------

function man(x, y, t, o = {}) {
  const f = o.face ?? 1;
  const s = o.s ?? 1;
  const X = (v) => x + v * f * s;
  const Y = (v) => y + v * s;
  const C = (a, b, c, d, r, ink) => cap(X(a), Y(b), X(c), Y(d), r * s, ink);
  const O = (a, b, rx, ry, ink) => oval(X(a), Y(b), rx * s, ry * s, ink);
  const swing = o.walk == null ? 0 : Math.sin(o.walk);
  const sit = o.pose === 'eat' || o.pose === 'empty' || o.pose === 'lookup';
  const stoop = o.pose === 'stoop' ? 1 : 0;
  const kick = o.pose === 'flail' ? Math.sin(t / 38) * 4 : 0;
  const lean = stoop * 4;
  const drop = sit ? 3 : stoop * 2;
  stamp(() => {
    if (sit) {
      C(0, -6, 5, -6, 1.3, SOFT);
      C(5, -6, 6, -1, 1.1, SOFT);
    } else {
      C(-1, -7, -2 + swing * 3 + kick, -1, 1.2, SOFT);
      C(1, -7, 2 - swing * 3 - kick, -1, 1.2, SOFT);
    }
    for (const [bx] of sit ? [[7]] : [[-1 + swing * 3 + kick], [3 - swing * 3 - kick]]) C(bx - 1, 0, bx + 1, 0, 0.7, MID);
    C(0, -8 + drop, lean, -13 + drop, 2.8, HOT);
    C(0, -8 + drop, lean, -12 + drop, 0.4, SOFT);
    // Head, spectacles, helmet.
    const hx = lean * 1.6 + 0.5;
    const hy = -18.5 + drop + stoop * 3 + (o.pose === 'lookup' ? -0.5 : 0);
    O(hx, hy, 3.6, 3.4, MID);
    O(hx + 2.2, hy - 0.4, 1.6, 1.6, GLINT);
    px(X(hx + (o.pose === 'lookup' ? 1.8 : 2.6)), Y(hy - (o.pose === 'lookup' ? 1.2 : 0.2)), BG);
    if (o.pose === 'lookup' || o.pose === 'flail') O(hx + 2.6, hy + 2.6, 0.9, 1.1, BG);
    else px(X(hx + 2.5), Y(hy + 2), BG);
    C(hx - 5, hy - 2.6, hx + 5, hy - 2.6, 0.6, GLINT);
    O(hx, hy - 4.4, 3.6, 2.2, HOT);
    px(X(hx), Y(hy - 7), GLINT);
    // Arms and equipment.
    const ay = -12 + drop;
    if (o.pose === 'eat' || o.pose === 'empty') {
      const hand = o.pose === 'eat' ? [6, -12 - bump(t, B.bite - 300, B.bite + 200) * 3] : [7, -9];
      C(lean, ay, hand[0], hand[1], 0.8, MID);
      if (o.pose === 'eat' && t < B.taken) sandwich(X(hand[0] + 2), Y(hand[1] - 1), t >= B.bite);
    } else if (o.pose === 'flail') {
      C(0, ay, 7, -17 + Math.sin(t / 29) * 5, 0.8, MID);
      C(0, ay, -7, -15 - Math.cos(t / 35) * 5, 0.8, MID);
    } else if (o.pose === 'raise' || o.pose === 'lookup') {
      const up = o.pose === 'raise' ? -17 : -9;
      C(lean, ay, 4, up + 1, 0.8, MID);
      camera(X(6.5), Y(up), s);
    } else if (o.pose === 'stoop') {
      C(lean, ay, 9, -4, 0.8, MID);
      C(9, -4, 13, -4, 0.3, GLINT);
      camera(X(1), Y(-8), s * 0.8);
    } else {
      C(lean, ay, 4, -10, 0.8, MID);
      camera(X(5), Y(-10.5), s);
    }
  });
}

function camera(x, y, s = 1) {
  rect(x - 3 * s, y - 2 * s, Math.max(2, Math.round(7 * s)), Math.max(2, Math.round(5 * s)), SHADE);
  rect(x - 1 * s, y - 3 * s, Math.max(1, Math.round(3 * s)), 1, MID);
  disc(x + 0.5, y, 1.7 * s, GLINT);
  px(x + 0.5, y, BG);
}

function sandwich(x, y, bitten) {
  poly([[x - 3, y - 2], [x + 3, y - 2], [x + (bitten ? 0 : 3), y + 2], [x - 3, y + 2]], GLINT);
  line(x - 3, y, x + (bitten ? 1 : 3), y, SOFT);
}

// ---- the legend -----------------------------------------------------------------

function squatchFace(x, y, s, f, o, t) {
  const X = (v) => x + v * f * s;
  const Y = (v) => y + v * s;
  const C = (a, b, c, d, r, ink) => cap(X(a), Y(b), X(c), Y(d), r * s, ink);
  const O = (a, b, rx, ry, ink) => oval(X(a), Y(b), rx * s, ry * s, ink);
  const mood = o.mood ?? 'calm';
  const front = mood === 'look' || mood === 'wink';
  const fx = front ? 0 : 1.8;
  O(0, 0, 6.2, 6, SOFT);
  poly([[X(-4.5), Y(-3)], [X(-0.5), Y(-9.5)], [X(3.5), Y(-5)]], SOFT);
  C(-1, -8.5, -3, -10, 0.3, SOFT);
  C(-0.5, -9, 1.5, -10.5, 0.3, MID);
  O(fx, 1.2, 4.2, 4.2, MID);
  C(fx - 3.5, -2.4, fx + 3.8, -2.4, 0.7, LOW);
  const eyes = [fx - 1.6, fx + 2.2];
  eyes.forEach((ex, i) => {
    if (mood === 'shut' || (mood === 'wink' && i === 1)) C(ex - 0.8, -0.4, ex + 0.8, -0.4, 0.2, GLINT);
    else {
      O(ex, -0.4, 0.9, 0.9, GLINT);
      const shift = mood === 'shifty' ? (t % 900 < 450 ? -0.5 : 0.6) : 0.2;
      px(X(ex + shift), Y(-0.4), BG);
    }
  });
  C(fx + 0.2, 1.4, fx + 1.2, 1.4, 0.7, LOW);
  if (mood === 'grin') {
    O(fx + 0.4, 3.6, 2.8, 1.2, BG);
    C(fx - 1.6, 3.2, fx + 2.4, 3.2, 0.35, GLINT);
  } else if (mood === 'cross') C(fx - 1.6, 4.2, fx + 2.4, 3.4, 0.25, BG);
  else if (mood === 'smug' || mood === 'wink' || mood === 'look') {
    C(fx - 1.6, 3.4, fx + 0.8, 3.9, 0.25, BG);
    C(fx + 0.8, 3.9, fx + 2.6, 2.8, 0.25, BG);
  } else C(fx - 1.4, 3.6, fx + 2, 3.6, 0.25, BG);
}

// Ragged fur: little tufts around a blob.
function tufts(x, y, rx, ry, n, seed, ink) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + noise(i, seed) * 0.4;
    const ex = x + Math.cos(a) * rx;
    const ey = y + Math.sin(a) * ry;
    line(ex, ey, ex + Math.cos(a) * 1.6 - 0.6, ey + Math.sin(a) * 1.4 + 1.2, ink);
  }
}

function pineBranch(x, y, len, lean) {
  line(x, y, x + lean * len, y - len, LOW);
  for (let k = 0; k < len; k += 2) {
    const px0 = x + lean * k;
    const w = (len - k) * 0.55 + 1;
    line(px0, y - k, px0 - w, y - k + 2.5, k % 4 ? LOW : SOFT);
    line(px0, y - k, px0 + w, y - k + 2.5, k % 4 ? SOFT : LOW);
  }
}

function squatch(x, y, t, o = {}) {
  const f = o.face ?? 1;
  const s = o.s ?? 1;
  const X = (v) => x + v * f * s;
  const Y = (v) => y + v * s;
  const C = (a, b, c, d, r, ink) => cap(X(a), Y(b), X(c), Y(d), r * s, ink);
  const O = (a, b, rx, ry, ink) => oval(X(a), Y(b), rx * s, ry * s, ink);
  const pose = o.pose ?? 'creep';
  const swing = o.walk == null ? 0 : Math.sin(o.walk);
  const bob = o.walk == null ? Math.sin(t / 420) * 0.4 : -Math.abs(Math.cos(o.walk)) * 1.6;

  if (pose === 'rock') {
    // The Boulder. Very convincing, apart from the toes.
    stamp(() => {
      O(0, -10, 15, 11, SOFT);
      O(-5, -6, 9, 7, SOFT);
      tufts(X(0), Y(-10), 15 * s, 11 * s, 40, 3, SOFT);
      C(-8, -17, 2, -19, 0.8, MID);
      C(-11, -13, -7, -15, 0.8, MID);
      C(9, -1, 15, -1, 1.8, MID);
      for (let k = 0; k < 3; k++) px(X(17), Y(-3 + k * 1.5), GLINT);
      O(8, -9, 4, 2.4, MID);
      for (const ex of [6.5, 10]) {
        O(ex, -9.5, 0.9, 0.9, GLINT);
        px(X(ex + (t % 900 < 450 ? -0.5 : 0.5)), Y(-9.5), BG);
      }
      if (o.mood === 'cross') C(4, -12, 12, -11, 0.5, BG);
    });
    return;
  }

  if (pose === 'lounge') {
    stamp(() => {
      C(-6, -5, -22, -5, 3.4, SOFT);
      C(-22, -5, -27, -3, 2.2, MID);
      C(-4, -6, -14, -13, 3, SOFT);
      C(-14, -13, -20, -5, 2.6, SOFT);
      O(2, -9, 11, 7.5, SOFT);
      tufts(X(2), Y(-9), 11 * s, 7.5 * s, 28, 5, SOFT);
      C(10, -13, 17, -2, 3, SOFT);
      C(17, -2, 14, -14, 2.4, SOFT);
      C(0, -14, -7, -13, 2.6, MID);
      squatchFace(X(11), Y(-19), s, f, o, t);
    });
    return;
  }

  const stride = pose === 'stride' ? 7 : 5;
  const lean = pose === 'stride' ? 3 : pose === 'creep' && o.walk != null ? 4 : pose === 'setup' || pose === 'pin' ? 3 : 0;
  const b = bob;
  const shoulderF = [7 + lean, -30 + b];
  const shoulderB = [-6 + lean, -30 + b];
  const reach = {
    creep: [[10 + lean - swing * 6, -18], [9 + lean + swing * 4, -13], [-9 + swing * 6, -20], [-9 - swing * 4, -13]],
    stride: [[9 + lean - swing * 7, -21], [10 + lean - swing * 10, -12], [-9 + swing * 7, -21], [-9 + swing * 10, -12]],
    tree: [[17, -35], [18, -45], [-17, -35], [-18, -45]],
    comb: [[16, -34], [7 + Math.sin(t / 90) * 4, -50], [-11, -22], [-10, -13]],
    tooth: [[16, -29], [9, -35 + Math.sin(t / 60)], [-11, -22], [-3, -20]],
    flex: [[18, -31], [13, -43 - Math.sin(t / 110)], [-18, -31], [-13, -43 - Math.sin(t / 110)]],
    palm: [[15, -28], [6, -39], [-11, -20], [-11, -11]],
    setup: [[15, -24], [22, -22], [4, -20], [18, -17]],
    hug: [[18, -23], [23, -34], [-13, -22], [-12, -13]],
    pin: [[17, -30], [25, -33], [-10, -22], [-10, -13]],
    shush: [[15, -24], [6, -35], [-11, -22], [-10, -13]],
  }[pose] ?? [[12, -22], [10, -13], [-11, -22], [-10, -13]];
  const [elbowF, handF, elbowB, handB] = reach.map(([a, c]) => [a, c + b]);

  stamp(() => {
    // Far limbs, a shade darker.
    C(shoulderB[0], shoulderB[1], elbowB[0], elbowB[1], 3, LOW);
    C(elbowB[0], elbowB[1], handB[0], handB[1], 2.5, LOW);
    O(handB[0], handB[1] + 1, 2.8, 2.8, SOFT);
    C(-3 + lean * 0.5, -17 + b, -4 - swing * stride * 0.6, -9, 3.4, LOW);
    C(-4 - swing * stride * 0.6, -9, -5 - swing * stride, -2, 2.8, LOW);
    C(-6 - swing * stride, -1, -1 - swing * stride, -1, 1.6, SOFT);
    // Near leg.
    C(3 + lean * 0.5, -17 + b, 4 + swing * stride * 0.6 + lean, -9, 3.6, SOFT);
    C(4 + swing * stride * 0.6 + lean, -9, 3 + swing * stride, -2, 3, SOFT);
    C(2 + swing * stride, -1, 9 + swing * stride, -1, 1.7, MID);
    // Trunk.
    O(lean * 0.5, -21 + b, 8.5, 9, SOFT);
    O(1 + lean, -29 + b, 11, 8, SOFT);
    tufts(X(1 + lean), Y(-29 + b), 11 * s, 8 * s, 30, 11, SOFT);
    tufts(X(lean * 0.5), Y(-20 + b), 8.5 * s, 9 * s, 20, 12, SOFT);
    C(-7 + lean, -33 + b, -1 + lean, -36 + b, 0.8, MID);
    for (let i = 0; i < 16; i++) {
      const fx = -7 + noise(i, 21) * 15 + lean * 0.7;
      const fy = -33 + noise(i, 22) * 17 + b;
      C(fx, fy, fx - 0.8, fy + 2, 0.2, i % 3 ? LOW : MID);
    }
    O(4 + lean, -26 + b, 4.5, 5, MID);
    for (let i = 0; i < 7; i++) px(X(2 + lean + noise(i, 23) * 5), Y(-29 + noise(i, 24) * 8 + b), SOFT);
    squatchFace(X(3 + lean * 1.3), Y(-40 + b), s, f, o, t);
  });
  stamp(() => {
    // Near arm goes over everything.
    C(shoulderF[0], shoulderF[1], elbowF[0], elbowF[1], 3.2, SOFT);
    C(elbowF[0], elbowF[1], handF[0], handF[1], 2.7, SOFT);
    C(shoulderF[0], shoulderF[1] - 2, elbowF[0], elbowF[1] - 2, 0.4, MID);
    O(handF[0], handF[1] + (pose === 'creep' || pose === 'stride' ? 1 : 0), 3, 3, MID);
    if (pose === 'shush') C(handF[0], handF[1], handF[0] - 0.5, handF[1] - 5, 0.8, HOT);
  });
  if (pose === 'tree') {
    stamp(() => {
      pineBranch(X(handF[0]), Y(handF[1] + 3), 20 * s, 0.12 * f);
      pineBranch(X(handB[0]), Y(handB[1] + 3), 20 * s, -0.12 * f);
      pineBranch(X(2), Y(-47), 12 * s, 0);
      pineBranch(X(0), Y(-13), 11 * s, 0.05);
    }, DEEP);
  }
  if (pose === 'comb') {
    stamp(() => {
      oval(X(handF[0] - 2), Y(handF[1] - 1), 2.6, 3.6, LOW);
      for (let k = -2; k <= 2; k += 2) line(X(handF[0] - 5), Y(handF[1] - 1 + k), X(handF[0] + 1), Y(handF[1] + k), HOT);
    });
  }
  if (pose === 'tooth') {
    line(X(handF[0]), Y(handF[1]), X(6), Y(-37 + b), GLINT);
    if (t % 640 < 320) sparkle(X(7), Y(-36 + b), 3);
  }
}

// ---- the woods ------------------------------------------------------------------

function pine(x, base, h, w, ink, edge) {
  rect(x - 1, base - h * 0.25, 3, h * 0.25 + 1, ink);
  const tiers = 5;
  for (let k = 0; k < tiers; k++) {
    const top = base - h + (k * h * 0.78) / tiers;
    const bottom = top + h * 0.3;
    const half = (w / 2) * (0.35 + (0.65 * (k + 1)) / tiers);
    poly([[x, top], [x + half, bottom], [x + half * 0.35, bottom - 1.5], [x - half * 0.35, bottom - 1.5], [x - half, bottom]], ink);
    if (edge !== undefined) line(x, top, x - half, bottom, edge);
  }
}

function drawForest(t, drift = 0, seed = 1) {
  // Dawn mist, brightest between the trunks.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const glow = Math.max(0, 1 - Math.hypot((x - 108) / 90, (y - 30) / 40));
      const ray = Math.max(0, Math.sin((x + y * 0.9) / 8.5 + wave(t, 2) * 0.6)) * (y < 50 ? 0.55 : 0);
      buf[y * W + x] = Math.floor(1 + glow * 1.9 + ray * glow * 1.3 + thr(x, y) * 0.75);
    }
  }
  for (let i = 0; i < 18; i++) {
    const x = ((i * 11 + noise(i, seed) * 8 - drift * 0.3) % 190 + 190) % 190 - 15;
    pine(x, 49 + noise(i, seed + 1) * 3, 20 + noise(i, seed + 2) * 20, 11, SHADE);
  }
  for (let y = 36; y < 52; y++) {
    for (let x = 0; x < W; x++) {
      const m = Math.sin(x / 19 + wave(t, 3) + y / 5) * 0.2 + 0.35 - Math.abs(y - 45) / 22;
      if (m > thr(x, y)) buf[y * W + x] = LOW;
    }
  }
  for (const [bx, h, w] of [[8, 74, 30], [150, 78, 34], [36, 40, 17], [122, 46, 19]]) {
    const x = ((bx - drift + 30) % 220 + 220) % 220 - 30;
    pine(x, 56, h, w, DEEP, SHADE);
  }
  for (let y = 52; y < H; y++) {
    for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor((y < 58 ? 2.2 : 1.2) + thr(x, y) * 0.8);
  }
  for (let i = 0; i < 40; i++) {
    const x = ((noise(i, 31) * 200 - drift) % 170 + 170) % 170 - 5;
    const y = 55 + noise(i, 32) * 9;
    line(x, y, x - 1, y - 2, i % 3 ? LOW : SOFT);
    line(x, y, x + 2, y - 3, LOW);
  }
  // Fireflies that stayed up late.
  for (let i = 0; i < 7; i++) {
    const x = noise(i, 41) * W + wave(t, 3 + (i % 3), i) * 9;
    const y = 18 + noise(i, 42) * 30 + wave(t, 4, i * 2) * 4;
    if (wave(t, 11, i * 1.7) > 0.25) sparkle(x, y, 1, HOT);
  }
}

function shadow(x, half) {
  for (let i = -half; i <= half; i++) {
    for (let j = -1; j <= 1; j++) if ((i / half) ** 2 + (j / 1.6) ** 2 < 1) px(x + i, GROUND + 1 + j, DEEP);
  }
}

function footprint(x, y) {
  oval(x, y, 9, 2.6, BG);
  oval(x - 6, y + 0.5, 4, 2.2, BG);
  for (let k = 0; k < 4; k++) oval(x + 11 + (k === 0 || k === 3 ? -1 : 1), y - 3 + k * 2, 1.2, 0.8, BG);
  ring(x, y, 11, 4, SOFT, 3);
}

function bird(x, y, t, chirp) {
  stamp(() => {
    oval(x, y, 3, 2.4, GLINT);
    disc(x + 2.5, y - 2.2, 1.6, GLINT);
    px(x + 3, y - 2.5, BG);
    line(x + 4, y - 2, x + (chirp && t % 260 < 130 ? 6 : 5), y - (chirp && t % 260 < 130 ? 3 : 2), HOT);
    line(x - 3, y, x - 6, y - 2, HOT);
    line(x, y, x - 2, y - (t % 300 < 150 ? 2 : 0), MID);
  });
}

function drawWoods(t) {
  drawForest(t, 0);
  footprint(80, 59);
  const m = manAt(t);
  man(m.x, m.y, t, m);
  if (t >= B.print + 500 && t < B.print + 1500) shout('!', 66, 24, 2);
  if (t >= B.print + 900) {
    // The camera strap is shorter than the toe.
    for (let x = 70; x <= 93; x += 2) px(x, 52, GLINT);
    line(70, 50, 70, 54, GLINT);
    line(93, 50, 93, 54, GLINT);
  }
  // Somebody is already watching.
  if (t > 3300 && t < 4100 && !(t > 3700 && t < 3800)) {
    for (const x of [20, 26]) {
      rect(x, 23, 3, 2, GLINT);
    }
  }
}

function drawStalk(t) {
  drawForest(t, 0, 5);
  const m = manAt(t);
  const q = squatchAt(t);
  shadow(q.x, 14);
  squatch(q.x, q.y, t, q);
  shadow(m.x, 5);
  man(m.x, m.y, t, m);
  if (t >= B.turnA + 200 && t < B.backA - 150) shout('?', m.x - 2, 22, 2);
  if (t >= B.turnB + 150) {
    const land = easeOut(span(t, B.turnB + 150, B.bird));
    const leave = span(t, B.backB - 100, B.backB + 700);
    bird(lerp(150, q.x - 3, land) - leave * 60, lerp(4, 33, land) - Math.sin(land * Math.PI) * 8 - leave * 40, t, t > B.bird);
    if (t > B.bird + 80 && t < B.backB - 100) shout('TWEET', q.x + 5, 20);
  }
  if (t >= B.turnB + 650 && t < B.backB - 200) shout('.', m.x, 28, 2);
}

function drawSnack(t) {
  drawForest(t, 36, 9);
  const m = manAt(t);
  // The sofa he thinks is a tree trunk.
  const grab = ease(t, B.reach, B.taken);
  const away = ease(t, B.taken, B.notice - 100);
  shadow(68, 15);
  squatch(66, GROUND, t, { face: 1, pose: 'creep', mood: t > B.taken + 200 ? 'grin' : 'smug' });
  stamp(() => {
    cap(86, 56, 106, 56, 3.6, LOW);
    oval(106, 56, 2.2, 3.6, SOFT);
    px(106, 56, LOW);
  });
  man(m.x, m.y - 1, t, m);
  if (t >= B.reach) {
    const hx = lerp(lerp(76, 103, grab), 76, away);
    const hy = lerp(lerp(24, 44, grab), 20, away);
    stamp(() => {
      cap(73, 28, lerp(80, 90, grab * (1 - away)), 26, 3.2, SOFT);
      cap(lerp(80, 90, grab * (1 - away)), 26, hx, hy, 2.6, SOFT);
      disc(hx, hy, 3.4, MID);
      if (t >= B.taken) sandwich(hx + 2, hy - 3, true);
    });
  }
  if (t > B.bite && t < B.bite + 450) shout('MUNCH', 107, 34);
  if (t > B.taken + 150 && t < B.notice + 100) shout('?', 100, 25, 2);
  if (t >= B.notice + 150) {
    shout('!!', 106, 22, 2);
  }
}

// Face to enormous face.
function bigFace(x, y, s, t, o = {}) {
  const X = (v) => x + v * s;
  const Y = (v) => y + v * s;
  const C = (a, b, c, d, r, ink) => cap(X(a), Y(b), X(c), Y(d), r * s, ink);
  const O = (a, b, rx, ry, ink) => oval(X(a), Y(b), rx * s, ry * s, ink);
  const chew = o.chew ?? 0;
  stamp(() => {
    O(0, 2, 30, 31, SOFT);
    poly([[X(-22), Y(-18)], [X(-2), Y(-41)], [X(20), Y(-20)]], SOFT);
    tufts(X(0), Y(2), 30 * s, 31 * s, 64, 51, SOFT);
    for (let i = 0; i < 70; i++) {
      const a = noise(i, 52) * TAU;
      const r = 19 + noise(i, 53) * 10;
      C(Math.cos(a) * r, 2 + Math.sin(a) * r, Math.cos(a) * (r + 3) - 1, 4 + Math.sin(a) * (r + 3), 0.25, i % 3 ? LOW : MID);
    }
    O(0, 5, 20, 20, MID);
    O(0, 15, 14, 10, MID);
    const brow = o.brow ?? 0;
    C(-19, -9 - brow, -3, -7 + brow * 1.4, 2.8, LOW);
    C(19, -9 - brow, 3, -7 + brow * 1.4, 2.8, LOW);
    for (const d of [-1, 1]) {
      O(d * 9, -1, 5, o.wide ? 5 : 3.8, GLINT);
      O(d * 9 + (o.lookX ?? 0), -1 + (o.lookY ?? 0), 2.2, 2.4, BG);
      px(X(d * 9 + 1 + (o.lookX ?? 0)), Y(-2 + (o.lookY ?? 0)), GLINT);
      O(d * 4, 9, 2, 1.7, LOW);
    }
    C(-4, 5, 4, 5, 2.4, SOFT);
    if (o.frown) {
      C(-10, 20, -4, 16, 0.8, BG);
      C(-4, 16, 4, 16, 0.8, BG);
      C(4, 16, 10, 20, 0.8, BG);
    } else {
      const jaw = Math.sin(chew) * 2.4;
      C(-10 + jaw, 16, 10 + jaw, 16, 0.9 + Math.abs(jaw) * 0.4, BG);
      C(-5 + jaw, 15, 5 + jaw, 15, 0.5, GLINT);
    }
  });
}

function drawFaceUp(t) {
  drawForest(t, 70, 13);
  dim(0.35, DEEP);
  const frozen = t >= B.freeze;
  const rise = easeOut(span(t, B.face, B.face + 350));
  bigFace(80, 34 + (1 - rise) * 18, 0.94, t, {
    chew: frozen ? 0 : t / 105, wide: frozen, brow: frozen ? -2 : 1, lookY: frozen ? 0 : 1, lookX: frozen ? 0 : Math.sin(t / 300) * 1.4,
  });
  if (!frozen) {
    // A crumb of evidence.
    stamp(() => sandwich(96 + Math.sin(t / 105) * 2, 51, true));
    shout('MUNCH', 6, 12 + Math.round(Math.sin(t / 105)));
    shout('MUNCH', 130, 40 - Math.round(Math.sin(t / 105)));
  } else shout('...', 132, 12, 2);
}

function drawSnap(t) {
  const p = span(t, B.snap, B.blur);
  drawForest(t, 70, 13);
  bigFace(80, 34, 0.94, t, { wide: true, brow: -3 });
  dim(1 - p * p, GLINT);
  if (p < 0.85) shout('CLICK!', 80 - textWidth('CLICK!', 3) / 2, 24, 3, SOFT);
}

// ---- photographs ----------------------------------------------------------------

function frameCard(x, y, w, h) {
  rect(x, y, w, h, GLINT);
  rect(x + 3, y + 3, w - 6, h - 12, SHADE);
}

// A famous kind of photograph.
function smear(cx, cy, s, t, seed, amount = 1) {
  const ghosts = [[-9, 2, LOW], [8, -1, LOW], [-4, -1, SOFT], [4, 1, SOFT], [0, 0, MID]];
  ghosts.forEach(([gx, gy, ink], g) => {
    const ox = gx * s * amount;
    const parts = [[0, -9, 4, 4.5], [0, 1, 7, 8], [-3, 11, 3, 5], [4, 11, 3, 5], [8, 1, 2.5, 6]];
    for (const [px0, py0, rx, ry] of parts) {
      const X = cx + (px0 + noise(g, seed) * 3) * s + ox;
      const Y = cy + (py0 + gy) * s;
      for (let y = Math.floor(Y - ry * s); y <= Y + ry * s; y++) {
        for (let x = Math.floor(X - rx * s * 1.5); x <= X + rx * s * 1.5; x++) {
          if (((x - X) / (rx * s * 1.5)) ** 2 + ((y - Y) / (ry * s)) ** 2 < 1 && thr(x + g, y) < (g === 4 ? 0.8 : 0.5)) px(x, y, ink);
        }
      }
    }
  });
}

// The same famous kind, of the other species: a man in a helmet, three times.
function humanSmear(cx, cy, s, spread, t) {
  const shapes = [[-spread, 1, LOW, 0.5], [spread * 0.8, -1, SOFT, 0.45], [0, 0, HOT, 0.2]];
  shapes.forEach(([dx, dy, ink, lost], g) => {
    const x = cx + dx + Math.sin(t / 47 + g * 2) * s;
    const y = cy + dy * s;
    const before = tgt.slice();
    cap(x, y, x + s, y + 6 * s, 3.4 * s, ink);
    cap(x, y + 8 * s, x - 5 * s, y + 14 * s, 1.1 * s, ink);
    cap(x + s, y + 8 * s, x + 7 * s, y + 13 * s, 1.1 * s, ink);
    cap(x, y + s, x - 9 * s, y - 3 * s, 0.9 * s, ink);
    cap(x, y + s, x + 9 * s, y - 5 * s, 0.9 * s, ink);
    disc(x, y - 7 * s, 4 * s, ink);
    cap(x - 6 * s, y - 10 * s, x + 6 * s, y - 10 * s, 0.7 * s, g === 2 ? GLINT : ink);
    oval(x, y - 12 * s, 4 * s, 2.2 * s, ink);
    if (g === 2 && s > 0.7) {
      disc(x - 2 * s, y - 7 * s, 1.3 * s, GLINT);
      disc(x + 3 * s, y - 7 * s, 1.3 * s, GLINT);
      oval(x + s, y - 3.5 * s, 1.5 * s, s, BG);
    }
    for (let i = 0; i < tgt.length; i++) if (tgt[i] !== before[i] && thr((i % W) + g, Math.floor(i / W)) < lost) tgt[i] = before[i];
  });
}

function clip(x, y, w, h, draw) {
  const before = buf.slice();
  draw();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i < x || i >= x + w || j < y || j >= y + h) buf[j * W + i] = before[j * W + i];
}

function drawBlur(t) {
  drawForest(t, 70, 13);
  dim(0.5, BG);
  const shake = t > B.offended ? Math.sin(t / 26) * 1.2 * (1 - span(t, B.offended, B.offended + 900)) : 0;
  const developed = span(t, B.blur + 150, B.develop);
  const slide = easeOut(span(t, B.blur, B.blur + 350));
  const cx = Math.round(8 - (1 - slide) * 70 + shake);
  stamp(() => {
    frameCard(cx, 3, 66, 58);
    clip(cx + 3, 6, 60, 46, () => {
      const was = tgt;
      tgt = layer;
      for (let k = 0; k < 7; k++) pine(cx + 6 + k * 10, 52, 30 + (k % 3) * 8, 9, LOW);
      smear(cx + 33, 29, 1.25, t, 61);
      for (const ex of [28, 39]) rect(cx + ex, 18, 3, 1, GLINT);
      for (let y = 6; y < 52; y++) for (let x = cx + 3; x < cx + 63; x++) if (thr(x + 1, y + 2) > developed) px(x, y, SHADE);
      tgt = was;
    });
    text('SASQUATCH?', cx + 33 - textWidth('SASQUATCH?') / 2, 54, DEEP);
    // His thumb, on the corner.
    cap(cx - 4, 63, cx + 6, 52, 3.4, MID);
  });
  const mad = t >= B.offended;
  bigFace(121, 35, 0.8, t, {
    lookX: -3.5, lookY: mad ? 0 : 0.6, brow: mad ? 3 : -1, frown: mad, wide: !mad && developed > 0.9,
  });
  if (t >= B.offended + 100) shout('?!', 76, 4, 3);
  if (t >= B.offended + 600) shout('NO.', 81, 50, 2);
}

function drawPrimp(t) {
  drawForest(t, 100, 17);
  const q = squatchAt(t);
  shadow(q.x, 15);
  squatch(q.x, q.y, t, q);
  // The man, conscripted, with the camera.
  man(130, GROUND, t, { face: -1, pose: 'raise' });
  if (t < B.tooth) {
    for (let i = 0; i < 5; i++) {
      const p = frac(t / 520 + i / 5);
      sparkle(q.x - 6 + noise(i, 71) * 22, 4 + noise(i, 72) * 14 + p * 5, p < 0.5 ? 1 : 0);
    }
  }
}

const POSES = [B.flex, B.lounge, B.stride];

function drawPoses(t) {
  drawForest(t, 100, 17);
  const q = squatchAt(t);
  shadow(q.x, q.pose === 'lounge' ? 24 : 15);
  squatch(q.x, q.y, t, q);
  man(130, GROUND, t, { face: -1, pose: 'raise' });
  // Each masterpiece goes on the pile.
  POSES.forEach((at, i) => {
    const snapAt = at + 450;
    if (t < snapAt) return;
    const p = easeOut(span(t, snapAt, snapAt + 300));
    const x = Math.round(lerp(124, 88 + i * 3, p));
    const y = Math.round(lerp(40, 2 + i * 12, p));
    const X = x + (i === 1 ? 24 : i === 2 ? 46 : 0);
    const Y = 3 + Math.round((y - (2 + i * 12)) * 1);
    stamp(() => {
      frameCard(X, Y, 22, 24);
      smear(X + 11, Y + 9, 0.45, t, 80 + i);
    });
  });
  POSES.forEach((at, i) => {
    const flash = t >= at + 450 && t < at + 620 ? 1 - span(t, at + 450, at + 620) : 0;
    dim(flash * 0.8, GLINT);
    if (flash > 0) shout('CLICK', 132, 28 + i * 2);
  });
  if (t >= B.despair + 100) shout('...', 44, 4, 2);
}

function stump(x) {
  stamp(() => {
    rect(x - 5, 47, 11, 11, LOW);
    oval(x, 47, 5.4, 2, SOFT);
    line(x - 2, 50, x - 2, 57, SHADE);
    line(x + 3, 49, x + 3, 56, SHADE);
  });
}

function drawTimer(t) {
  drawForest(t, 130, 21);
  stump(142);
  const q = squatchAt(t);
  const m = manAt(t);
  stamp(() => camera(142, t < B.set - 200 ? 36 + ease(t, B.timer, B.set - 200) * 6 : 42, 1.15));
  if (t > B.set - 200 && t % 300 < 150) sparkle(139, 37, 2);
  shadow(q.x, 15);
  squatch(q.x, q.y, t, q);
  if (t < B.grab - 150) {
    shadow(m.x, 5);
    man(m.x, m.y, t, m);
  } else {
    man(m.x + 4, m.y, t, m);
    if (q.pose === 'hug') {
      stamp(() => {
        cap(q.x + 7, 27, q.x + 20, 40, 3.2, SOFT);
        cap(q.x + 20, 40, q.x + 10, 36, 2.6, SOFT);
        disc(q.x + 10, 36, 3, MID);
      });
    }
    // Wriggle lines.
    for (let i = 0; i < 6; i++) {
      const y = 22 + i * 5 + (Math.floor(t / 60) % 3);
      line(m.x + 14 + (i % 2) * 3, y, m.x + 21 + (i % 2) * 3, y, HOT);
    }
  }
  const count = t >= B.one ? '1' : t >= B.two ? '2' : t >= B.three ? '3' : null;
  if (count && t < B.flash) {
    const at = count === '1' ? B.one : count === '2' ? B.two : B.three;
    const scale = t - at < 90 ? 5 : 4;
    shout(count, 122 - scale, 6, scale);
  }
  if (t >= B.flash) {
    dim(span(t, B.flash, B.flash + 90), GLINT);
  }
}

// The finished article.
function portrait(t) {
  clip(34, 4, 92, 46, () => {
    for (let y = 4; y < 50; y++) for (let x = 34; x < 126; x++) buf[y * W + x] = Math.floor(2.6 - Math.hypot(x - 66, y - 24) / 50 + thr(x, y) * 0.7);
    for (let k = 0; k < 8; k++) pine(38 + k * 13, 50, 24 + (k % 3) * 9, 10, DEEP);
    squatch(64, 60, 0, { pose: 'hug', mood: 'grin', s: 1.12 });
    // Everything about the man is moving.
    humanSmear(100, 29, 1.15, 8, t);
    for (let i = 0; i < 9; i++) line(82 + noise(i, 91) * 8, 14 + i * 3.6, 108 + noise(i, 92) * 15, 14 + i * 3.6, i % 2 ? SOFT : MID);
    stamp(() => {
      cap(72, 26, 90, 40, 3.4, SOFT);
      cap(90, 40, 80, 38, 2.8, SOFT);
      disc(80, 38, 3.2, MID);
    });
  });
}

function drawResult(t) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = Math.atan2(y - 30, x - 80);
      buf[y * W + x] = Math.floor((Math.sin(a * 14 + t / 240) > 0.3 ? 2 : 1) + thr(x, y) * 0.6);
    }
  }
  rect(30, 1, 100, 62, BG);
  rect(31, 1, 98, 61, GLINT);
  portrait(t);
  if (t >= B.caption) {
    const typed = 'NAILED IT.'.slice(0, 1 + Math.floor((t - B.caption) / 70));
    text(typed, 80 - textWidth('NAILED IT.') / 2, 54, DEEP);
  }
  for (const [x, y, k] of [[47, 10, 0], [84, 9, 1], [41, 36, 2]]) if (Math.floor(t / 190 + k) % 3 === 0) sparkle(x, y, 3);
  if (t >= B.caption + 300) {
    shout('!', 12, 24, 3);
    sparkle(144, 16, 2 + (Math.floor(t / 150) % 2));
    sparkle(147, 46, 1 + (Math.floor(t / 210) % 2));
  }
  dim(1 - span(t, B.result, B.result + 450), GLINT);
}

function drawWalk(t) {
  const q = squatchAt(t);
  drawForest(t, 130 + (t - B.walk) * 0.016, 21);
  shadow(q.x, 15);
  squatch(q.x, q.y, t, q);
  // The prize.
  stamp(() => {
    const x = Math.round(q.x - 15);
    frameCard(x, 40, 10, 11);
    rect(x + 2, 42, 6, 6, SHADE);
    line(x + 3, 44, x + 6, 44, MID);
    px(x + 5, 43, HOT);
    line(x + 4, 45, x + 5, 47, SOFT);
  });
  if (t > B.walk + 750 && t < B.album - 450) {
    // The pose. You know the one.
    for (const [x, y] of [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]]) {
      const dx = x < 80 ? 1 : -1;
      const dy = y < 32 ? 1 : -1;
      line(x, y, x + dx * 8, y, GLINT);
      line(x, y, x, y + dy * 6, GLINT);
    }
  }
}

// Pocket-sized evidence: one small person, doubled by their own panic.
function littleMan(x, y, spread, tilt) {
  const figure = (dx, ink, lost) => {
    const before = tgt.slice();
    rect(x + dx - 3, y - 1, 7, 1, ink);
    rect(x + dx - 1, y - 2, 3, 1, ink);
    rect(x + dx - 1, y, 3, 2, ink);
    rect(x + dx - 1, y + 3, 3, 3, ink);
    line(x + dx - 1, y + 3, x + dx - 3, y + 3 - tilt * 2, ink);
    line(x + dx + 1, y + 3, x + dx + 3, y + 3 + tilt * 2, ink);
    px(x + dx - 2, y + 6, ink);
    px(x + dx + 2, y + 6, ink);
    for (let i = 0; i < tgt.length; i++) if (lost && tgt[i] !== before[i] && thr(i % W, Math.floor(i / W)) < lost) tgt[i] = before[i];
  };
  figure(-spread, LOW, 0.4);
  figure(spread, SOFT, 0.55);
  figure(0, HOT, 0);
}

const ALBUM = [[12, 18, 'a'], [31, 22, 'b'], [50, 17, 'c'], [69, 21, 'd'], [14, 40, 'e'], [33, 43, 'cow'], [52, 39, 'f']];

function snapshot(x, y, kind, t) {
  stamp(() => {
    frameCard(x, y, 16, 19);
    if (kind === 'cow') {
      // Somebody else's blurry photo, from a nearby farm.
      for (const d of [-2, 0, 2]) {
        oval(x + 8 + d, y + 7, 4, 1.4, d ? SOFT : MID);
        disc(x + 8 + d, y + 5, 1.6, d ? SOFT : MID);
      }
    } else {
      const k = kind.charCodeAt(0);
      littleMan(x + 8, y + 6, kind === 'new' ? 4 : 2 + (k % 2), k % 2 ? 1 : -1);
    }
    rect(x + 7, y, 3, 2, MID);
  });
}

function drawAlbum(t) {
  drawForest(t, 190, 25);
  dim(0.3, DEEP);
  // One very old, very wide tree.
  rect(4, 0, 98, 64, SHADE);
  for (let i = 0; i < 26; i++) {
    const x = 5 + noise(i, 101) * 94;
    const y = noise(i, 102) * 56;
    line(x, y, x + noise(i, 103) * 3 - 1, y + 5 + noise(i, 104) * 11, DEEP);
  }
  line(4, 0, 4, 63, LOW);
  line(101, 0, 101, 63, LOW);
  for (const [x, y, kind] of ALBUM) snapshot(x, y, kind, 0);
  const q = squatchAt(t);
  if (t >= B.pin) snapshot(74, 39, 'new', t);
  const lit = ease(t, B.sign, B.sign + 300);
  stamp(() => {
    rect(17, 2, 72, 11, LOW);
    rect(18, 3, 70, 9, DEEP);
    text('PEOPLE ARE REAL', 53 - textWidth('PEOPLE ARE REAL') / 2 + 0.5, 5, lit > 0.5 ? GLINT : SOFT);
  });
  if (lit > 0 && lit < 1) sparkle(17 + lit * 72, 7, 4);
  // String, as used by all serious investigators.
  if (t >= B.pin + 150) {
    line(20, 18, 39, 22, SOFT);
    line(39, 22, 82, 39, SOFT);
    line(58, 17, 82, 39, SOFT);
    ring(82, 49, 12, 13, GLINT, t < B.pin + 500 ? 3 : 1);
  }
  shadow(q.x, 15);
  squatch(q.x, q.y, t, q);
  if (t >= B.pin - 150 && t < B.pin) snapshot(q.x - 37 - 6 * (1 - span(t, B.pin - 150, B.pin)), 15, 'new', t);
  if (t >= B.shush + 100) shout('SHH.', 106, 4);
  if (t >= B.shush + 500) sparkle(q.x + 3, 16, 2 + (Math.floor(t / 120) % 2));
}

// ---- the scene ------------------------------------------------------------------

function drawSasquatchScene(ctx, state, time) {
  const t = ((time % D) + D) % D;
  buf.fill(0);
  const act = actAt(t);
  if (act === 'woods') drawWoods(t);
  else if (act === 'stalk') drawStalk(t);
  else if (act === 'snack') drawSnack(t);
  else if (act === 'face') drawFaceUp(t);
  else if (act === 'snap') drawSnap(t);
  else if (act === 'blur') drawBlur(t);
  else if (act === 'primp') drawPrimp(t);
  else if (act === 'poses') drawPoses(t);
  else if (act === 'timer') drawTimer(t);
  else if (act === 'result') drawResult(t);
  else if (act === 'walk') drawWalk(t);
  else drawAlbum(t);
  dim(fadeAt(t));
  flush(ctx);
}

export const SASQUATCH_SCENE = {
  name: 'sasquatch',
  label: 'Sasquatch',
  durationMs: SQUATCH_DURATION_MS,
  stillAtMs: 30400,
  fade: 1,
  draw: drawSasquatchScene,
};
