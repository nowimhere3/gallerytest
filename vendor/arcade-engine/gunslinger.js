// The Gunslinger: "Noon Won't End". The first of the Gunslinger series.
//
// A dead town where it is always noon. A gunslinger walks in from the left. A
// tall stranger condenses out of the heat shimmer on the right: Noon itself,
// two small suns for eyes. The clock tower tolls, the minute hand creeps to
// twelve, and they draw in slow motion. Every bullet the gunslinger lands
// drags the sun down an hour - the shadows lengthen, the clock turns - and
// twice Noon answers with a lance of light that the gunslinger has to duck.
// The sixth chamber is empty. He does not need it. The sun finally sets, the
// stranger is only a tired man on a crate, and they tip their hats. A moon
// shaped like a revolver cylinder rises, five holes dark and one still
// glowing, and a title card says what this was the first of. Time then spins
// through the night and lands on noon again, as a tiny figure on a far ridge
// walks off to the left, into the frame where the next gunslinger will walk in.
//
// Begun by AntiGravity (Claude Sonnet 5.5) and finished by Claude Code.
//
// Every frame is a pure function of loop time. The scene paints into its own
// 160x64 index buffer and flushes it as plain integer fillRect runs. It is
// silent: the bell is only seen.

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

export const GUNSLINGER_DURATION_MS = 36000;
const D = GUNSLINGER_DURATION_MS;

const SHOTS = Object.freeze([14800, 16700, 18600, 20500, 22400]);
const BEAMS = Object.freeze([[15500, 15900], [17400, 17800]]);
const FLIGHT = 200;

export const GUNSLINGER_BEATS = Object.freeze({
  walked: 4600, form: 4800, toll1: 7600, eyes: 8400, hand: 9500, clock: 10600, suns: 11600,
  toll2: 12600, shots: SHOTS, beams: BEAMS, flight: FLIGHT, click: 24000, toll3: 24800, spin: 25000, holster: 26000,
  moon: 27000, leave: 27400, title: 30600, lapse: 31000, noon: 35400,
});
const B = GUNSLINGER_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - (1 - p) * (1 - p);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const smooth = (a, b, v) => { const p = clamp01((v - a) / (b - a)); return p * p * (3 - 2 * p); };

function track(points, t) {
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

// ---- the sky clock: hours of daylight dragged off the sun -----------------

const HOUR_KEYS = [
  [0, 0], [14800, 0], [15000, 0], [15350, 1.2], [15900, 1.2], [16250, 0.5], [16900, 0.5],
  [17250, 1.6], [17400, 1.6], [17750, 1.0], [18800, 1.0], [19150, 2.2], [20700, 2.2],
  [21050, 3.2], [22600, 3.2], [22950, 4.4], [24500, 4.4], [26000, 6.0], [31000, 6.4],
];
// 0 is noon, 6 is sunset, 24 is the next noon.
export function hourAt(t) {
  if (t < B.lapse) return track(HOUR_KEYS, t);
  return lerp(6.4, 24, easeIO(span(t, B.lapse, B.noon)));
}

// ---- pixel buffer -----------------------------------------------------------

const buf = new Uint8Array(W * H);
const tmp = new Uint8Array(W * H).fill(255);
let tgt = buf;
let bx0 = W;
let by0 = H;
let bx1 = -1;
let by1 = -1;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const thr = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

function px(x, y, c) {
  const a = Math.round(x);
  const b = Math.round(y);
  if (a < 0 || b < 0 || a >= W || b >= H) return;
  tgt[b * W + a] = c;
  if (tgt === tmp) {
    if (a < bx0) bx0 = a;
    if (a > bx1) bx1 = a;
    if (b < by0) by0 = b;
    if (b > by1) by1 = b;
  }
}
function pxMax(x, y, c) {
  const a = Math.round(x);
  const b = Math.round(y);
  if (a < 0 || b < 0 || a >= W || b >= H) return;
  if (tgt[b * W + a] < c) tgt[b * W + a] = c;
}

function rect(x, y, w, h, c) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = x0 + Math.round(w);
  const y1 = y0 + Math.round(h);
  for (let j = Math.max(0, y0); j < Math.min(H, y1); j++) {
    for (let i = Math.max(0, x0); i < Math.min(W, x1); i++) px(i, j, c);
  }
}

function line(x0, y0, x1, y1, c, thick = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    const y = lerp(y0, y1, i / n);
    for (let k = 0; k < thick; k++) px(x + (steep ? k : 0), y + (steep ? 0 : k), c);
  }
}

function disc(cx, cy, r, c) {
  if (r < 0.6) { px(cx, cy, c); return; }
  for (let dy = -Math.floor(r); dy <= Math.floor(r); dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy + 0.3)));
    for (let dx = -half; dx <= half; dx++) px(cx + dx, cy + dy, c);
  }
}

function oval(cx, cy, rx, ry, c) {
  if (rx < 0.5 || ry < 0.4) { px(cx, cy, c); return; }
  for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
    const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) * (y - cy)) / (ry * ry + 0.5)));
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) px(x, y, c);
  }
}

function ring(cx, cy, r, c, step = 1, ry = r) {
  const n = Math.max(10, Math.round(Math.max(r, ry) * 6.5));
  for (let i = 0; i < n; i += step) px(cx + Math.cos((i * TAU) / n) * r, cy + Math.sin((i * TAU) / n) * ry, c);
}

// A soft glow: brighter toward the middle, dithered between palette steps.
function glow(cx, cy, r, peak) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      const level = peak * (1 - d) * (1 - d);
      pxMax(x, y, Math.floor(level + thr(x, y)));
    }
  }
}

function composite({ halo = true, ink = BG, shear = 0, phase = 0, amount = 1 } = {}) {
  if (bx1 < 0) return;
  const x0 = Math.max(0, bx0);
  const x1 = Math.min(W - 1, bx1);
  const y0 = Math.max(0, by0);
  const y1 = Math.min(H - 1, by1);
  if (halo) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (tmp[y * W + x] === 255) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H && tmp[ny * W + nx] === 255) buf[ny * W + nx] = ink;
        }
      }
    }
  }
  for (let y = y0; y <= y1; y++) {
    const dx = shear ? Math.round(Math.sin(y * 0.85 + phase) * shear) : 0;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      const c = tmp[i];
      if (c === 255) continue;
      tmp[i] = 255;
      if (amount < 1 && thr(x, y) >= amount) continue;
      const xx = x + dx;
      if (xx >= 0 && xx < W) buf[y * W + xx] = c;
    }
  }
  bx0 = W; by0 = H; bx1 = -1; by1 = -1;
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

// ---- tiny type ------------------------------------------------------------

const GLYPHS = {
  T: '111010010010010', H: '101101111101101', E: '111100110100111', G: '111100101101111',
  U: '101101101101111', N: '111101101101101', S: '111100111001111', L: '100100100100111',
  I: '111010010010111', R: '110101110101101', A: '010101111101101', B: '110101110101110',
  C: '111100100100111', K: '101101110101101',
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111',
  4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001',
  8: '111101111101111', 9: '111101111001111',
};
function glyph(ch, x, y, c, scale = 1) {
  const g = GLYPHS[ch];
  if (!g) return;
  for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === '1') rect(x + q * scale, y + r * scale, scale, scale, c);
}
function text(str, x, y, c, shadow = null, scale = 1, gap = 1) {
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === ' ') continue;
    const gx = x + i * (3 * scale + gap);
    if (shadow !== null) glyph(ch, gx + 1, y + 1, shadow, scale);
    glyph(ch, gx, y, c, scale);
  }
}
const textWidth = (str, scale = 1, gap = 1) => str.length * (3 * scale + gap) - gap;

// ---- the sun, the sky and the ground ----------------------------------------

const GROUND_Y = 36;
const FEET_Y = 54;

export function sunAt(t) {
  return sunState(t);
}

function sunState(t) {
  const hour = hourAt(t);
  const theta = (hour * 15 * Math.PI) / 180;
  const elev = Math.cos(theta);
  return {
    hour, theta, elev, side: Math.sin(theta),
    day: smooth(-0.2, 0.5, elev),
    x: 80 + Math.sin(theta) * 18,
    // Cubed so that each hour the bullets drag away reads as a real drop.
    // Past sunset it goes under quickly, so that night is really night.
    y: elev >= 0 ? 30 - elev ** 3 * 23 : 30 - elev * 140,
  };
}

function drawSky(s) {
  const horizon = Math.max(0, 1 - Math.abs(s.elev) * 3);
  for (let y = 0; y < GROUND_Y; y++) {
    const hy = y / (GROUND_Y - 1);
    const level = s.day * (1.7 + 1.4 * hy) + 0.3 * hy + horizon * 3.2 * hy * hy * hy * (s.elev > -0.3 ? 1 : 0);
    const clamped = Math.min(4.6, level);
    for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(clamped + thr(x, y));
  }
}

function drawStars(s, t) {
  const alpha = 1 - s.day * 2.4;
  if (alpha <= 0.05) return;
  const rot = s.hour * 0.1;
  for (let i = 0; i < 48; i++) {
    if (noise(i, 50) > alpha) continue;
    const a0 = noise(i, 51) * TAU;
    const r = 28 + noise(i, 52) * 70;
    const x = 80 + Math.cos(a0 + rot) * r;
    const y = 74 + Math.sin(a0 + rot) * r * 0.8;
    if (y < 1 || y > GROUND_Y - 3 || x < 0 || x >= W) continue;
    const tw = Math.sin(TAU * ((t * (3 + (i % 4))) / D) + i);
    px(x, y, tw > 0.55 ? HOT : tw > -0.2 ? SOFT : LOW);
  }
}

function drawSun(s, t) {
  if (s.elev < -0.12) return;
  const noon = clamp01(s.elev);
  const r = 6.3 + 3.2 * (1 - clamp01(s.elev * 1.5));
  // While a bullet is dragging it, the sun leaves ghosts of where it was.
  if (t < B.lapse && hourAt(t) - hourAt(t - 130) > 0.12) {
    for (const [back, ink] of [[260, LOW], [140, MID]]) {
      const was = sunState(t - back);
      ring(was.x, was.y, 6, ink, 2);
    }
  }
  if (s.y < 40) glow(s.x, s.y, r + 10, 3.4);
  if (s.y < 34) for (let k = 0; k < 3; k++) ring(s.x, s.y, r + 3 + k * 4 + Math.sin(TAU * (t * 6 / D) + k) * 0.8, k === 0 ? MID : LOW, 2);
  disc(s.x, s.y, r, HOT);
  disc(s.x, s.y, r - 1.3, GLINT);
  if (r > 7.6) for (const dy of [-1, 2, 4]) rect(s.x - r, s.y + dy, r * 2 + 1, 1, dy < 0 ? HOT : MID);
  if (noon > 0.9) for (let k = 0; k < 12; k++) {
    const a = (k * TAU) / 12 + (t / D) * TAU * 2;
    line(s.x + Math.cos(a) * 8, s.y + Math.sin(a) * 8, s.x + Math.cos(a) * 11, s.y + Math.sin(a) * 11, MID);
  }
}

function drawMoon(s, t) {
  if (s.day > 0.3 || t < B.leave + 200) return;
  const rising = ease(t, B.leave + 200, 29900);
  const cross = span(s.hour, 8, 18);
  const mx = lerp(88, 152, cross);
  const my = lerp(44, 12, rising) + 30 * cross * cross;
  glow(mx, my, 17, 2.2 * (1 - s.day * 3));
  disc(mx, my, 9.4, SOFT);
  disc(mx, my, 8.5, MID);
  // A revolver cylinder: five chambers spent, one still loaded.
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6 + s.hour * 0.45 + 0.3;
    const hx = mx + Math.cos(a) * 5.3;
    const hy = my + Math.sin(a) * 5.3;
    disc(hx, hy, 1.7, BG);
    if (k === 0) disc(hx, hy, 1.1, Math.sin(TAU * ((t * 40) / D)) > -0.3 ? GLINT : HOT);
  }
  disc(mx, my, 1.4, SHADE);
  ring(mx, my, 9.8, GLINT, 3);
}

function ridgeHeight(x) {
  let h = 4 + 3 * Math.sin(x / 13) + 2 * Math.sin(x / 5.3 + 1);
  if (x > 18 && x < 34) h += 5;
  if (x > 136 && x < 152) h += 4;
  // The pass where the sun goes down.
  if (x > 76 && x < 120) h -= 4 * Math.sin(((x - 76) / 44) * Math.PI);
  return Math.max(2, Math.round(h));
}

function drawRidge(s) {
  const ink = s.day > 0.5 ? SHADE : DEEP;
  for (let x = 0; x < W; x++) {
    const h = ridgeHeight(x);
    rect(x, GROUND_Y - h, 1, h + 1, ink);
    px(x, GROUND_Y - h, s.day > 0.3 ? LOW : SHADE);
  }
}

// Far off, somebody walks the ridge toward the side of the frame where the
// story begins, and passes behind the store.
function drawFarWalker(t) {
  if (t < B.title - 200 || t > 35200) return;
  const x = Math.round(lerp(101, 48, span(t, B.title - 200, 35000)));
  const gy = GROUND_Y - ridgeHeight(x) - 1;
  const step = Math.sin(x * 1.3) > 0 ? 1 : 0;
  tgt = tmp;
  rect(x - 2, gy - 6, 5, 1, HOT);
  rect(x - 1, gy - 7, 3, 1, HOT);
  px(x, gy - 5, MID);
  rect(x - 1, gy - 4, 3, 2, HOT);
  rect(x - 1, gy - 2, 4, 1, MID);
  px(x - step, gy - 1, MID);
  px(x - step, gy, MID);
  px(x + 1 + step, gy - 1, MID);
  px(x + 1 + step, gy, MID);
  tgt = buf;
  composite({ halo: true });
}

function drawGround(s) {
  const horizon = Math.max(0, 1 - Math.abs(s.elev) * 3);
  for (let y = GROUND_Y; y < H; y++) {
    const gy = (y - GROUND_Y) / (H - GROUND_Y);
    const base = 0.5 + 1.25 * s.day * (0.55 + 0.45 * gy) + horizon * 0.6;
    for (let x = 0; x < W; x++) {
      let level = base;
      if (noise(x * 3 + y * 17, 61) > 0.94) level += 0.9;
      buf[y * W + x] = Math.floor(level + thr(x, y));
    }
  }
  // Cart ruts running toward the horizon.
  for (let y = GROUND_Y + 3; y < H; y += 1) {
    const gy = (y - GROUND_Y) / (H - GROUND_Y);
    px(58 + gy * 14, y, s.day > 0.3 ? SHADE : DEEP);
    px(100 + gy * 30, y, s.day > 0.3 ? SHADE : DEEP);
  }
}

// ---- the town -----------------------------------------------------------------

function building(x0, w, top, lit, kind) {
  rect(x0, top, w, 41 - top, DEEP);
  for (let y = top + 3; y < 41; y += 4) rect(x0, y, w, 1, BG);
  rect(x0, top, w, 1, LOW);
  rect(x0 - 1, top - 1, w + 2, 1, SOFT);
  const window = (wx, wy, ww, wh) => {
    rect(wx - 1, wy - 1, ww + 2, wh + 2, SHADE);
    rect(wx, wy, ww, wh, lit ? (Math.floor(wx * 7) % 3 === 0 && lit > 0.7 ? MID : HOT) : BG);
    if (lit) rect(wx, wy + wh - 1, ww, 1, MID);
  };
  if (kind === 'saloon') {
    window(7, top + 6, 6, 5);
    window(27, top + 6, 6, 5);
    rect(14, top + 1, 12, 4, DEEP);
    text('BAR', 15, top + 1, SOFT);
    rect(3, 30, 34, 1, LOW);
    for (let i = 0; i < 17; i++) rect(3 + i * 2, 31, 1, 3, i % 2 ? SOFT : LOW);
    rect(17, 31, 3, 9, LOW);
    rect(21, 31, 3, 9, LOW);
    if (lit) rect(19, 33, 3, 5, HOT);
    window(7, 33, 6, 5);
    window(28, 33, 6, 5);
  } else if (kind === 'store') {
    window(44, 30, 7, 7);
    rect(54, 31, 4, 10, LOW);
    rect(41, 28, 18, 1, MID);
    for (let i = 0; i < 9; i++) rect(41 + i * 2, 29, 1, 1, i % 2 ? LOW : SOFT);
  } else if (kind === 'house') {
    window(146, 28, 5, 6);
    rect(154, 30, 4, 11, LOW);
  }
}

function drawClockTower(s, t, lit) {
  rect(125, 10, 18, 31, DEEP);
  for (let y = 13; y < 41; y += 4) rect(125, y, 18, 1, BG);
  rect(125, 10, 1, 31, LOW);
  rect(125, 10, 18, 1, LOW);
  // Roof.
  for (let k = 0; k < 8; k++) rect(134 - (8 - k) + 0, 2 + k, (8 - k) * 2 + 2, 1, k === 0 ? SOFT : LOW);
  rect(133, 0, 2, 3, MID);
  rect(124, 40, 20, 1, LOW);
  // Face.
  disc(134, 20, 6.3, MID);
  disc(134, 20, 5.2, s.day > 0.35 || lit < 0.5 ? SOFT : HOT);
  for (let k = 0; k < 12; k++) {
    const a = (k * TAU) / 12;
    px(134 + Math.cos(a) * 4.4, 20 + Math.sin(a) * 4.4, BG);
  }
  const hour = s.hour;
  const hh = (hour * 30 * Math.PI) / 180 - Math.PI / 2;
  const mm = hour * TAU - Math.PI / 2 - (t < B.toll2 ? 0.0 : 0);
  line(134, 20, 134 + Math.cos(hh) * 3, 20 + Math.sin(hh) * 3, BG);
  line(134, 20, 134 + Math.cos(mm) * 4.5, 20 + Math.sin(mm) * 4.5, BG);
  px(134, 20, BG);
  // Windows glow at dusk.
  rect(131, 28, 6, 5, BG);
  if (lit) rect(131, 28, 6, 5, MID);
}

function drawTown(s, t) {
  const lit = smooth(0.35, 0.05, s.day);
  const lamp = lit > 0.15 ? lit : 0;
  building(2, 38, 14, lamp, 'saloon');
  building(40, 22, 22, lamp, 'store');
  building(142, 20, 22, lamp, 'house');
  drawClockTower(s, t, lamp);
  // Hitching rail, trough, crate, cactus.
  rect(64, 46, 1, 6, LOW);
  rect(74, 46, 1, 6, LOW);
  rect(63, 46, 13, 1, SOFT);
  rect(63, 48, 13, 1, LOW);
  rect(88, 50, 12, 4, LOW);
  rect(89, 51, 10, 1, SHADE);
  rect(104, 47, 12, 7, LOW);
  rect(104, 47, 12, 1, SOFT);
  for (let i = 0; i < 3; i++) rect(105, 49 + i * 2, 10, 1, SHADE);
  rect(150, 40, 3, 14, SOFT);
  rect(147, 44, 3, 1, SOFT);
  rect(147, 42, 1, 3, SOFT);
  rect(153, 46, 3, 1, SOFT);
  rect(155, 44, 1, 3, SOFT);
  px(151, 40, HOT);
  // Bleached skull by the rail.
  rect(79, 53, 3, 2, MID);
  px(79, 54, BG);
  px(81, 54, BG);
}

function drawTumbleweed(s, t) {
  const x = frac(t / 9000) * 200 - 20;
  const y = 57 - Math.abs(Math.sin(x * 0.18)) * 3;
  const a = x * 0.4;
  ring(x, y, 3.2, s.day > 0.3 ? SOFT : LOW, 1);
  for (let k = 0; k < 4; k++) {
    const q = a + k * 0.8;
    line(x - Math.cos(q) * 3, y - Math.sin(q) * 3, x + Math.cos(q) * 3, y + Math.sin(q) * 3, s.day > 0.3 ? LOW : DEEP);
  }
}

function drawHawk(s, t) {
  const noon = s.elev > 0.9 ? 1 : 0;
  if (!noon) return;
  const a = TAU * ((t * 10) / D);
  const x = 80 + Math.cos(a) * 34;
  const y = 7 + Math.sin(a) * 3;
  const flap = Math.sin(TAU * ((t * 150) / D)) > 0 ? 1 : 0;
  px(x, y, MID);
  px(x - 1, y - flap, MID);
  px(x + 1, y - flap, MID);
  px(x - 2, y - flap + 1, SOFT);
  px(x + 2, y - flap + 1, SOFT);
}

function heatShimmer(s, t) {
  const amp = 1.25 * s.day * Math.max(0, s.elev);
  if (amp < 0.35) return;
  const row = new Uint8Array(W);
  for (let y = 26; y < 44; y++) {
    const dx = Math.round(Math.sin(y * 0.9 + TAU * ((t * 240) / D)) * amp);
    if (!dx) continue;
    for (let x = 0; x < W; x++) row[x] = buf[y * W + Math.min(W - 1, Math.max(0, x - dx))];
    buf.set(row, y * W);
  }
}

function drawShadow(x, s, scale = 1) {
  if (s.elev < 0.04) return;
  const dir = x < s.x ? -1 : 1;
  const len = Math.min(70, (5 + 30 * Math.min(2.4, Math.abs(Math.tan(s.theta)))) * scale);
  for (let k = -3; k < len; k++) {
    const xx = Math.round(x + dir * k);
    if (xx < 0 || xx >= W) continue;
    const far = k / len;
    for (let j = 0; j < 2; j++) if (thr(xx, FEET_Y + j) > far - 0.45) px(xx, FEET_Y + j, BG);
  }
}

// ---- figures ----------------------------------------------------------------------

function figure(o) {
  const s = o.s ?? 1;
  const d = o.dir ?? 1;
  const X = (dx) => o.x + d * dx * s;
  const Y = (dy) => o.y + dy * s;
  const cr = o.crouch ?? 0;
  const lean = o.lean ?? 0;
  const pal = o.pal ?? { coat: MID, rim: HOT, skin: HOT, hat: MID, band: LOW, boot: SOFT };
  const hip = [lean * 0.3, -9 + 4.6 * cr];
  const sh = [lean, -17 + 6.2 * cr];

  const arm = (hand, back) => {
    const sx = sh[0] + 0.3;
    const sy = sh[1] + 0.8;
    const ex = (sx + hand[0]) / 2 - 1;
    const ey = (sy + hand[1]) / 2 + 1.3;
    line(X(sx), Y(sy), X(ex), Y(ey), back ? pal.band : pal.coat, 2);
    line(X(ex), Y(ey), X(hand[0]), Y(hand[1]), back ? pal.band : pal.coat, 2);
    disc(X(hand[0]), Y(hand[1]), 1, pal.skin);
  };
  const leg = (k) => {
    let fx;
    let fy;
    let knee;
    if (o.sit) {
      knee = [hip[0] + (k ? 4 : 5.5), hip[1] + 0.5];
      fx = hip[0] + (k ? 4.5 : 6);
      fy = 0;
    } else {
      if (o.walk != null) {
        const ph = o.walk + k * Math.PI;
        fx = Math.sin(ph) * 4.5;
        fy = -Math.max(0, Math.cos(ph)) * 2.5;
      } else {
        fx = (k ? -1 : 1) * (1.8 + 2.2 * cr);
        fy = 0;
      }
      knee = [(hip[0] + fx) / 2 + 1.2 + 1.3 * cr, (hip[1] + fy) / 2];
    }
    const c = k ? pal.band : pal.coat;
    line(X(hip[0]), Y(hip[1]), X(knee[0]), Y(knee[1]), c, 2);
    line(X(knee[0]), Y(knee[1]), X(fx), Y(fy - 1), c, 2);
    rect(Math.min(X(fx), X(fx + 2)), Y(fy - 1), 3, 1, pal.boot);
    px(X(fx + 2), Y(fy - 1), pal.boot);
  };

  arm(o.back ?? [-1.5, -9], true);
  leg(1);
  // Coat.
  const top = sh[1];
  const bottom = Math.min(-3, hip[1] + 5);
  for (let yy = Math.round(top); yy <= bottom; yy++) {
    const q = (yy - top) / Math.max(1, bottom - top);
    const hw = (2.3 + q * 2.5 * (o.flare ?? 1)) * 1;
    const cx = lean * (1 - q) - (o.sway ?? 0) * q;
    const xa = X(cx - hw);
    const xb = X(cx + hw);
    // Taller figures need some rows doubled, or the coat comes out in slats.
    const rows = Math.max(1, Math.round(Y(yy + 1)) - Math.round(Y(yy)));
    rect(Math.min(xa, xb), Y(yy), Math.abs(xb - xa) + 1, rows, pal.coat);
    rect(Math.max(xa, xb), Y(yy), 1, rows, pal.rim);
    if (yy === Math.round(top)) rect(Math.min(xa, xb), Y(yy), Math.abs(xb - xa) + 1, 1, pal.rim);
  }
  rect(Math.min(X(-3), X(3)), Y(hip[1]), 7 * s, 1, pal.band);
  if (o.medal) disc(X(0.5), Y(hip[1]), 1.3, o.medal);
  leg(0);
  // Head and hat.
  const hy = sh[1] - 3.3;
  disc(X(sh[0] + 0.5), Y(hy), 1.9 * s, pal.skin);
  rect(Math.min(X(sh[0] - 1), X(sh[0] + 2)), Y(sh[1] - 1.2), 3, 1, pal.band);
  if (o.eyes) {
    px(X(sh[0] + 1.6), Y(hy - 0.2), o.eyes);
    px(X(sh[0] + 2.4), Y(hy - 0.2), o.eyes);
  }
  const tip = o.tip ?? 0;
  const brimY = Y(hy - 1.7 - tip * 0.8);
  const bw = (o.brim ?? 4.5) * s;
  rect(Math.min(X(sh[0] - bw), X(sh[0] + bw)) + 0, brimY, bw * 2 * 1 + 1, 1, pal.hat);
  const crown = Math.round((o.crown ?? 2.6) * s);
  rect(Math.min(X(sh[0] - 2.2), X(sh[0] + 2.2)), brimY - crown, Math.round(4.4 * s) + 1, crown, pal.hat);
  rect(Math.min(X(sh[0] - 2.2), X(sh[0] + 2.2)), brimY - 1, Math.round(4.4 * s) + 1, 1, pal.band);
  px(X(sh[0] + bw), brimY, pal.rim);
  px(X(sh[0] - bw), brimY, pal.rim);
  if (o.scarf != null) {
    for (let k = 1; k <= 5; k++) px(X(sh[0] - 1 - k), Y(sh[1] - 1 + Math.sin(o.scarf - k * 0.9) * k * 0.28), k < 4 ? HOT : MID);
  }
  // Front arm and gun last.
  const front = o.front ?? [2.5, -9];
  arm(front, false);
  if (o.gun) {
    const g = o.gun;
    const hx = X(front[0]);
    const hyy = Y(front[1]);
    const ex = hx + d * Math.cos(g.ang) * 4.6;
    const ey = hyy + Math.sin(g.ang) * 4.6;
    line(hx, hyy, ex, ey, SOFT, 1);
    px(hx - d * Math.sin(g.ang) * 0 + 0, hyy + 1, LOW);
    px(hx, hyy + 1, pal.band);
    px(ex, ey, GLINT);
    if (g.flash > 0) {
      const f = g.flash;
      disc(ex + d * 1, ey, 1.2 + f * 1.6, GLINT);
      for (let k = 0; k < 5; k++) {
        const a = (k - 2) * 0.55;
        line(ex, ey, ex + d * Math.cos(a) * (3 + 5 * f), ey + Math.sin(a) * (3 + 5 * f), HOT);
      }
    }
  }
}

// ---- performers -------------------------------------------------------------------

const GX = 36;
const SX = 110;

const decay = (t, at, tau) => (t >= at ? Math.exp(-(t - at) / tau) : 0);
const beamAmount = (t) => {
  let best = 0;
  for (const [a, b] of BEAMS) best = Math.max(best, ease(t, a - 250, a - 80) * (1 - ease(t, b, b + 250)));
  return best;
};

export function gunslingerAt(t) {
  // Position and gait.
  let x;
  let walking = false;
  if (t < B.walked + 100) {
    x = lerp(-10, GX, easeOut(span(t, 0, B.walked)));
    walking = t < B.walked;
  } else if (t < B.leave) x = GX;
  else {
    const u = t - B.leave;
    x = GX + 0.0475 * (u < 500 ? (u * u) / 1000 : u - 250);
    walking = true;
  }
  const visible = x < 176;
  const phase = x * 0.55;
  const swing = walking ? Math.sin(phase + Math.PI) : 0;

  let front = [2.5 + swing * 2.5, -8.8];
  let back = [-1.5 - swing * 2.5, -8.8];
  let gun = null;
  let tip = 0;
  let lean = 0;
  let crouch = 0;

  if (!walking && t >= B.walked && t < B.toll2) {
    // The standoff: a hand that cannot decide to stay still.
    const nerve = t > B.eyes ? Math.sin(t / 55) * 0.35 * ease(t, B.eyes, B.toll2) : 0;
    front = [2.4 + nerve * 0.3, -9.6 + nerve];
    back = [-2, -9];
  } else if (t >= B.toll2 && t < SHOTS[0]) {
    const p = easeIO(span(t, B.toll2, SHOTS[0]));
    const to = p < 0.55 ? [3, -8.2] : [lerp(3, 11, (p - 0.55) / 0.45), lerp(-8.2, -16, (p - 0.55) / 0.45)];
    front = p < 0.55 ? [lerp(2.4, 3, p / 0.55), lerp(-9.6, -8.2, p / 0.55)] : to;
    gun = { ang: lerp(1.35, 0, p), flash: 0 };
    lean = -p * 0.6;
    back = [-2.5 - p * 1.5, -9.5];
  } else if (t >= SHOTS[0] && t < B.click) {
    let kick = 0;
    let flash = 0;
    for (const s of SHOTS) {
      kick += decay(t, s, 130);
      if (t >= s && t < s + 110) flash = 1 - (t - s) / 110;
    }
    const duck = beamAmount(t);
    front = [11 - 1.8 * kick, -16 + duck * 4.5 + 0.6 * kick];
    gun = { ang: -0.38 * kick, flash };
    lean = -0.6 - 0.9 * kick;
    crouch = 0.75 * duck;
    back = [-3.5, -9.5 + duck * 3];
  } else if (t >= B.click && t < B.spin) {
    // Six chambers, five bullets: a click, and the gun comes down.
    const p = ease(t, B.click + 300, B.spin);
    front = [lerp(11, 5.5, p), lerp(-16, -11, p)];
    const click = t >= B.click && t < B.click + 240 ? 1 : 0;
    gun = { ang: lerp(0, 0.7, p) + (click ? -0.2 : 0), flash: 0 };
    back = [-2.5, -9.5];
    lean = -0.6 * (1 - p);
  } else if (t >= B.spin && t < B.holster) {
    const p = span(t, B.spin, B.holster);
    const turn = p < 0.7 ? easeIO(p / 0.7) * TAU * 2.5 : TAU * 2.5;
    front = [lerp(5.5, 3.2, p), lerp(-11, -9.8, p)];
    gun = p < 0.96 ? { ang: 0.7 + turn - lerp(0, 0.4, p), flash: 0 } : null;
    back = [-2, -9];
  } else if (t >= B.holster && t < B.leave) {
    front = [2.4, -9.6];
    back = [-2, -9];
    const q = ease(t, 26700, 27000) * (1 - ease(t, 27100, 27400));
    if (q > 0) { front = [lerp(2.4, 3.8, q), lerp(-9.6, -23.5, q)]; tip = q; }
  }
  if (walking && x > 90 && x < 128) {
    const q = ease(t, 28800, 29050) * (1 - ease(t, 29250, 29500));
    if (q > 0) { front = [lerp(front[0], 3.8, q), lerp(front[1], -23.5, q)]; tip = q; }
  }
  let sway = 0.25 * Math.sin(t / 700) + 0.3;
  for (const [, b] of BEAMS) sway += 1.6 * Math.max(0, 1 - Math.abs(t - (b + 200)) / 450);
  if (walking) sway = 0.9;
  return {
    x, y: FEET_Y, dir: 1, walk: walking ? phase : null, front, back, gun, tip, lean, crouch, sway, visible,
  };
}

const strangerFormed = (t) => ease(t, B.form, B.eyes);

export function strangerAt(t) {
  let kick = 0;
  for (const s of SHOTS) kick += decay(t, s + FLIGHT, 160);
  const hour = hourAt(t);
  const man = hour > 5.4;
  const arm = (() => {
    let best = 0;
    for (const [a, b] of BEAMS) best = Math.max(best, ease(t, a - 220, a - 60) * (1 - ease(t, b + 40, b + 260)));
    return best;
  })();
  const kneel = ease(t, 22600, 23500);
  const sit = ease(t, B.toll3, 25400);
  const tip = ease(t, 29150, 29400) * (1 - ease(t, 29650, 29900));
  const front = [lerp(lerp(1.5, 12, arm), 3.6, tip), lerp(lerp(-10, -19, arm), -17, tip)];
  // At dawn the tired man goes back into the heat he came out of.
  const gone = ease(t, 33400, 34900);
  return {
    x: SX + 1.6 * kick + 0 * kneel, y: FEET_Y - 7 * sit, dir: -1, s: 1.22,
    crouch: Math.max(0.85 * kneel, sit), sit: sit > 0.5 ? 1 : 0, lean: -0.5 * kick, front, back: [-2, -10],
    man, tip, gone, form: t < B.form ? 0 : strangerFormed(t) * (1 - gone), arm, hand: front, flash: SHOTS.reduce((m, s) => Math.max(m, t >= s + FLIGHT ? Math.exp(-(t - s - FLIGHT) / 80) : 0), 0),
    visible: t >= B.form && t < 34900,
  };
}

function drawGunslinger(t, s) {
  const g = gunslingerAt(t);
  if (!g.visible) return;
  drawShadow(g.x, s);
  // Dust at the heels while he walks.
  if (g.walk != null) for (let k = 0; k < 3; k++) px(g.x - 3 - k * 2.5, FEET_Y - 1 - k * 0.8, k ? DEEP : LOW);
  tgt = tmp;
  figure({
    x: g.x, y: g.y, dir: 1, walk: g.walk, front: g.front, back: g.back, gun: g.gun, tip: g.tip, lean: g.lean, crouch: g.crouch,
    sway: g.sway, brim: 5, scarf: TAU * ((t * 90) / D),
    pal: { coat: MID, rim: HOT, skin: HOT, hat: MID, band: LOW, boot: SOFT },
  });
  tgt = buf;
  composite({ halo: true });
}

function drawStranger(t, s) {
  const st = strangerAt(t);
  if (!st.visible) return;
  if (!st.sit) drawShadow(st.x, s, 1.2);
  const flash = st.flash > 0.25;
  // Noon is a hole cut in the day with a burning edge. Afterwards, just a man.
  const pal = st.man
    ? { coat: LOW, rim: SOFT, skin: SOFT, hat: LOW, band: SHADE, boot: SHADE }
    : flash ? { coat: HOT, rim: GLINT, skin: GLINT, hat: HOT, band: MID, boot: MID }
      : { coat: BG, rim: DEEP, skin: BG, hat: BG, band: DEEP, boot: BG };
  const outline = st.man ? BG : flash ? GLINT : HOT;
  tgt = tmp;
  figure({
    x: st.x, y: st.y, dir: -1, s: st.s, crouch: st.crouch, sit: st.sit, lean: st.lean, front: st.front, back: st.back,
    brim: 6.2, crown: st.man ? 2.8 : 4.2, tip: st.tip, sway: 0.6, flare: 1.15, pal, medal: st.man ? 0 : HOT,
    eyes: st.man ? 0 : GLINT,
  });
  // Cracks of light where the bullets went in.
  if (!st.man) {
    const n = SHOTS.filter((v) => t >= v + FLIGHT).length;
    for (let k = 0; k < n; k++) {
      const cx = st.x + 1 + ((k * 3) % 5) - 2;
      const cy = st.y - 11 - ((k * 5) % 7);
      line(cx, cy, cx - 2, cy + 3, GLINT);
      line(cx - 2, cy + 3, cx, cy + 5, HOT);
    }
  }
  tgt = buf;
  const form = st.form;
  const shear = st.gone > 0 ? st.gone * 3.5 : st.man ? 0 : lerp(2.6, 0.55, form);
  composite({
    halo: form > 0.5, ink: outline, shear, phase: TAU * ((t * 300) / D), amount: form < 1 ? 0.05 + 0.95 * form : 1,
  });
  // The old man's smoke, a coal that breathes.
  if (st.man && st.gone === 0 && t > B.holster) {
    px(st.x - 6, st.y - 13, Math.sin(TAU * ((t * 24) / D)) > 0.2 ? GLINT : MID);
    for (let k = 1; k < 4; k++) {
      const p = frac((t * 18) / D + k / 3);
      px(st.x - 6 - Math.sin(p * 6) * 1.5, st.y - 14 - p * 12, p < 0.5 ? SOFT : LOW);
    }
  }
  if (st.gone > 0) for (let i = 0; i < 18; i++) {
    const p = clamp01(st.gone * 1.4 - noise(i, 95) * 0.4);
    if (p > 0 && p < 1) px(st.x - 8 + noise(i, 96) * 16, st.y - 4 - noise(i, 97) * 14 - p * 22, p < 0.5 ? HOT : SOFT);
  }
}

// ---- effects ---------------------------------------------------------------------

function burst(x, y, age, big = false) {
  const life = big ? 620 : 420;
  if (age < 0 || age > life) return;
  const p = age / life;
  const r = (big ? 12 : 7) * easeOut(p);
  if (p < 0.25) disc(x, y, r * 0.6, GLINT);
  ring(x, y, r, p < 0.4 ? GLINT : p < 0.7 ? HOT : MID);
  for (let i = 0; i < 9; i++) {
    const a = noise(i, 71) * TAU;
    const d = (0.5 + noise(i, 72)) * r * 1.2;
    px(x + Math.cos(a) * d, y + Math.sin(a) * d, p < 0.5 ? HOT : SOFT);
  }
}

function drawBullets(t) {
  SHOTS.forEach((s, i) => {
    const age = t - s;
    if (age < 0 || age > FLIGHT + 380) return;
    const g = gunslingerAt(s);
    const st = strangerAt(s + FLIGHT);
    const mx = g.x + 15.5;
    const my = g.y - 16;
    const tx = st.x - 3;
    const ty = FEET_Y - 17;
    if (age < FLIGHT) {
      const p = age / FLIGHT;
      const x = lerp(mx, tx, p);
      const y = lerp(my, ty, p);
      for (let k = 1; k <= 7; k++) px(lerp(mx, tx, Math.max(0, p - k * 0.025)), lerp(my, ty, Math.max(0, p - k * 0.025)), k < 3 ? GLINT : k < 5 ? HOT : MID);
      rect(x - 1, y, 3, 1, GLINT);
    } else burst(tx, ty, age - FLIGHT, i === 4);
  });
}

function drawBeams(t, s) {
  BEAMS.forEach(([a, b]) => {
    if (t < a || t > b + 100) return;
    const st = strangerAt(a + 60);
    const hx = st.x - 12 * st.s;
    const hy = st.y - 19 * st.s;
    const ex = 0;
    const ey = FEET_Y - 26;
    const reach = easeOut(span(t, a, a + 100));
    const fade = 1 - span(t, b, b + 100);
    const endX = lerp(hx, ex, reach);
    for (let x = Math.round(endX); x <= hx; x++) {
      const y = lerp(hy, ey, (hx - x) / (hx - ex));
      const flick = (x + Math.floor(t / 40)) % 5 === 0 ? 1 : 0;
      if (fade < 0.6 && (x & 1)) continue;
      px(x, y, GLINT);
      px(x, y - 1, HOT);
      px(x, y + 1, HOT);
      if (!flick && thr(x, Math.round(y)) < 0.35 + 0.65 * (x / hx)) { px(x, y - 2, MID); px(x, y + 2, MID); }
    }
    disc(hx, hy, 2 + Math.sin(t / 30), GLINT);
    if (reach >= 1) burst(4, ey, t - a - 100, false);
  });
}

function drawRings(t, s) {
  // Bell tolls: rings roll out of the clock tower.
  for (const at of [B.toll1, B.toll2, B.toll3]) {
    const age = t - at;
    if (age < 0 || age > 1500) continue;
    const r = age / 11;
    ring(134, 20, r, age < 350 ? HOT : age < 800 ? SOFT : LOW, 2, r * 0.8);
    if (age < 200) { ring(134, 20, 7, GLINT); ring(134, 20, 8, HOT); }
  }
  // The sun being pushed back up.
  for (const [, b] of BEAMS) {
    const age = t - b;
    if (age < 0 || age > 700) continue;
    const sun = sunState(b + 80);
    ring(sun.x, sun.y, age / 5, age < 300 ? HOT : MID, 2);
    ring(sun.x, sun.y, age / 5 + 3, SOFT, 3);
  }
}

function drawSpeedLines(t) {
  const p = span(t, 13400, SHOTS[0]);
  if (p <= 0 || t >= SHOTS[0]) return;
  for (let i = 0; i < 12; i++) {
    const y = 10 + noise(i, 81) * 45;
    const x = frac(noise(i, 82) + t / 700) * 180 - 10;
    rect(x, y, 6 + noise(i, 83) * 12, 1, LOW);
  }
}

function drawTitle(t) {
  if (t < B.title || t > 34100) return;
  const amount = span(t, B.title, 31300) * (1 - span(t, 33200, 34100));
  for (let y = 46; y < H; y++) {
    const depth = amount * clamp01((y - 45) / 4);
    for (let x = 0; x < W; x++) if (thr(x, y) < depth) buf[y * W + x] = BG;
  }
  const words = 'THE GUNSLINGER';
  const w = textWidth(words, 1, 1);
  const x = Math.round((W - w) / 2);
  tgt = tmp;
  text(words, x, 51, GLINT, SOFT);
  text('I', Math.round((W - 3) / 2), 58, HOT);
  rect(x, 59, w / 2 - 5, 1, LOW);
  rect(x + w / 2 + 5, 59, w / 2 - 5, 1, LOW);
  tgt = buf;
  composite({ halo: false, amount });
}

function drawClick(t) {
  const age = t - B.click;
  if (age < 0 || age > 750) return;
  const y = 25 - Math.round(easeOut(clamp01(age / 750)) * 4);
  tgt = tmp;
  text('CLICK', 53, y, GLINT);
  tgt = buf;
  composite({ halo: true, amount: 1 - span(age, 550, 750) });
}

// ---- close-ups -------------------------------------------------------------------

function bars() {
  rect(0, 0, W, 7, BG);
  rect(0, 57, W, 7, BG);
}

// A rounded limb with a dark edge, for the large shapes in the close-ups.
function limb(x0, y0, x1, y1, r, c, lit = null) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  for (const [grow, ink, lift] of [[1.1, BG, 0], [0, c, 0], [-1.6, lit, -1.2]]) {
    if (ink === null || r + grow < 0.5) continue;
    for (let i = 0; i <= n; i++) disc(lerp(x0, x1, i / n), lerp(y0, y1, i / n) + lift, r + grow, ink);
  }
}

function cuEyes(t) {
  const p = span(t, B.eyes, B.hand);
  // Skin, lit from above and a little from the right.
  for (let y = 7; y < 57; y++) {
    for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(2.2 + (x / W) * 1.1 - Math.abs(y - 36) / 26 + thr(x, y));
  }
  const open = lerp(5, 2.4, ease(t, B.eyes, B.eyes + 700)) + Math.sin(t / 90) * 0.15;
  const look = Math.round(Math.sin(t / 380) * 1.2);
  for (const [ex, d] of [[47, 1], [113, -1]]) {
    for (let dx = -16; dx <= 16; dx++) {
      const half = open * (1 - (dx / 16) ** 2);
      const top = Math.round(37 - half);
      const bottom = Math.round(37 + half * 0.75);
      for (let y = top; y <= bottom; y++) {
        const dist = Math.hypot(dx - look, y - 37);
        px(ex + dx, y, dist < 2.2 ? BG : dist < 5.2 ? SHADE : HOT);
      }
      rect(ex + dx, top - 2, 1, 2, BG);
      px(ex + dx, bottom + 1, DEEP);
      px(ex + dx, bottom + 4, SOFT);
    }
    px(ex + look + 2, 36, GLINT);
    px(ex + look + 3, 36, GLINT);
    // A frowning brow, and the creases of a long squint.
    limb(ex - d * 18, 27, ex + d * 15, 31, 1.7, SHADE);
    line(ex - d * 18, 37, ex - d * 24, 34, SHADE);
    line(ex - d * 18, 39, ex - d * 25, 40, SHADE);
  }
  // Nose.
  line(77, 31, 75, 45, SHADE, 2);
  line(82, 31, 85, 45, SOFT);
  // The hat brim and its shadow.
  for (let x = 0; x < W; x++) {
    const edge = Math.round(21 + ((x - 80) / 80) ** 2 * 6);
    rect(x, 7, 1, edge - 7, BG);
    px(x, edge - 1, SOFT);
    px(x, edge, HOT);
    for (let y = edge + 1; y < edge + 7; y++) if (thr(x, y) > (y - edge - 1) / 6) px(x, y, DEEP);
  }
  rect(30, 12, 100, 2, SHADE);
  // Bandana.
  for (let x = 0; x < W; x++) {
    const top = Math.round(47 + ((x - 80) / 80) ** 2 * 5);
    rect(x, top, 1, 57 - top, SHADE);
    px(x, top, MID);
    px(x, top - 1, BG);
    if (x % 9 === 4) px(x, top + 4, SOFT);
    if (x % 9 === 0) px(x, top + 7, SOFT);
  }
  line(80, 47, 66, 56, DEEP);
  // A bead of sweat sliding past one eye.
  const sy = 25 + easeIO(p) * 20;
  disc(134, sy, 1, GLINT);
  px(134, sy - 2, HOT);
  bars();
}

function cuHand(t) {
  const local = t - B.hand;
  const shake = Math.sin(local / 45) * 0.7 * (local < 850 ? 1 : 0.2);
  for (let y = 7; y < 57; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(2.4 - (y - 7) / 40 + thr(x, y) * 0.8);
  // Hip and coat.
  for (let y = 38; y < 57; y++) rect(26 - Math.round((y - 38) * 0.7), y, 100 + (y - 38), 1, DEEP);
  line(26, 38, 13, 56, SOFT);
  // Gun belt with cartridges.
  rect(18, 43, 130, 7, SHADE);
  rect(18, 43, 130, 1, SOFT);
  for (let x = 22; x < 74; x += 6) {
    rect(x, 44, 3, 5, MID);
    rect(x, 44, 3, 2, GLINT);
  }
  // Holster, with the butt of the revolver standing out of it.
  for (let y = 41; y < 57; y++) rect(90 + Math.round((y - 41) * 0.45), y, 24 - Math.round((y - 41) * 0.5), 1, LOW);
  rect(89, 41, 26, 2, MID);
  limb(104, 40, 118, 33, 4.2, SOFT, MID);
  limb(96, 40, 105, 39, 2.4, MID, HOT);
  rect(98, 33, 3, 4, HOT);
  disc(112, 36, 1, GLINT);
  // The hand comes down from the left and hovers, fingers unable to rest.
  const hx = 70 + shake;
  const hy = 20 + ease(t, B.hand, B.hand + 600) * 3;
  limb(14, 2, hx - 12, hy - 4, 8, SHADE, LOW);
  limb(hx - 16, hy - 6, hx - 11, hy - 3, 6.5, SOFT, MID);
  limb(hx - 7, hy - 1, hx + 6, hy, 6, MID);
  for (let i = 0; i < 4; i++) {
    const curl = Math.max(0, Math.sin(local / 95 - i * 1.25)) * (local < 850 ? 3 : 0.6);
    const kx = hx + 15 - i * 3;
    const ky = hy - 5 + i * 3.4;
    limb(hx + 4 - i, hy - 4 + i * 2.6, kx, ky, 2.1, MID, HOT);
    limb(kx, ky, kx + 7 - curl * 0.5, ky + 5 - curl, 1.7, MID, HOT);
  }
  limb(hx - 4, hy + 4, hx + 2, hy + 13, 2.6, MID, HOT);
  limb(hx + 2, hy + 13, hx + 10, hy + 16, 2, MID);
  disc(hx - 2, hy - 3 + Math.min(18, local / 80), 1, GLINT);
  bars();
}

function cuClock(t) {
  const p = span(t, B.clock, B.suns);
  for (let y = 7; y < 57; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(1.1 + thr(x, y) * 0.9);
  disc(80, 32, 27, SOFT);
  disc(80, 32, 25, MID);
  disc(80, 32, 23, HOT);
  disc(80, 32, 22, GLINT);
  disc(80, 32, 20, SOFT);
  for (let k = 0; k < 12; k++) {
    const a = (k * TAU) / 12 - Math.PI / 2;
    line(80 + Math.cos(a) * 17, 32 + Math.sin(a) * 17, 80 + Math.cos(a) * 20, 32 + Math.sin(a) * 20, BG, k % 3 === 0 ? 2 : 1);
  }
  const hand = -Math.PI / 2 - lerp(0.36, 0.0, easeIO(p)) + Math.sin(t / 55) * 0.045 * (1 - p);
  line(80, 32, 80 + Math.cos(-Math.PI / 2) * 11, 32 + Math.sin(-Math.PI / 2) * 11, BG, 2);
  line(80, 32, 80 + Math.cos(hand) * 18, 32 + Math.sin(hand) * 18, BG, 2);
  disc(80, 32, 2, BG);
  px(80, 32, HOT);
  // A glint sliding over the glass.
  const g = (t / 12) % 90 - 25;
  for (let y = 9; y < 55; y++) {
    const x = g + (y - 9) * 0.6;
    if (Math.hypot(x - 80, y - 32) < 23) { px(x, y, GLINT); px(x + 1, y, HOT); }
  }
  bars();
}

function cuSuns(t) {
  const p = span(t, B.suns, B.toll2);
  for (let y = 7; y < 57; y++) for (let x = 0; x < W; x++) buf[y * W + x] = Math.floor(0.4 + thr(x, y) * 0.9);
  // His face: a hole in the day, rimmed with fire.
  oval(80, 36, 60, 28, HOT);
  oval(80, 35, 59, 27, SOFT);
  oval(80, 34, 58, 26, BG);
  for (let y = 40; y < 53; y++) for (let x = 56; x < 104; x++) if ((x + y) % 5 === 0) px(x, y, SHADE);
  for (let x = 0; x < W; x++) {
    const edge = Math.round(20 + ((x - 80) / 80) ** 2 * 5);
    rect(x, 7, 1, edge - 7, BG);
    px(x, edge, HOT);
    px(x, edge - 1, LOW);
  }
  line(28, 27, 62, 31, SHADE, 2);
  line(132, 27, 98, 31, SHADE, 2);
  const flare = 1 + 0.5 * ease(t, B.toll2 - 250, B.toll2);
  const beat = 1 + 0.15 * Math.sin(t / 110);
  for (const ex of [50, 110]) {
    glow(ex, 34, 17 * flare, 3.2);
    for (let k = 0; k < 14; k++) {
      const a = (k * TAU) / 14 + t / 900 * (ex < 80 ? 1 : -1);
      const r0 = 6;
      const r1 = (k % 2 ? 9 : 12) * flare;
      line(ex + Math.cos(a) * r0, 34 + Math.sin(a) * r0, ex + Math.cos(a) * r1, 34 + Math.sin(a) * r1, k % 2 ? MID : HOT);
    }
    disc(ex, 34, 5 * beat * flare, HOT);
    disc(ex, 34, 3.6 * beat * flare, GLINT);
  }
  bars();
}

// ---- the scene -------------------------------------------------------------------------

function drawWide(t) {
  const s = sunState(t);
  drawSky(s);
  drawStars(s, t);
  drawSun(s, t);
  drawMoon(s, t);
  drawRidge(s);
  drawFarWalker(t);
  drawGround(s);
  heatShimmer(s, t);
  drawTown(s, t);
  drawHawk(s, t);
  drawTumbleweed(s, t);
  drawSpeedLines(t);
  drawRings(t, s);
  drawStranger(t, s);
  drawGunslinger(t, s);
  drawBeams(t, s);
  drawBullets(t);
  if (t >= 25370 && t < 26000) burst(SX, 36, t - 25370, true);
  drawClick(t);
  drawTitle(t);
}

function drawGunslingerScene(ctx, state, time) {
  const t = ((time % D) + D) % D;
  buf.fill(0);
  if (t >= B.eyes && t < B.hand) cuEyes(t);
  else if (t >= B.hand && t < B.clock) cuHand(t);
  else if (t >= B.clock && t < B.suns) cuClock(t);
  else if (t >= B.suns && t < B.toll2) cuSuns(t);
  else drawWide(t);
  flush(ctx);
}

export const GUNSLINGER_SCENE = {
  name: 'the-gunslinger',
  label: 'The Gunslinger',
  durationMs: GUNSLINGER_DURATION_MS,
  stillAtMs: 23300,
  fade: 1,
  draw: drawGunslingerScene,
};
