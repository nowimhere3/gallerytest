// Record Player: "Side A, Past Midnight".
//
// A quiet room, a record already on the deck, and a cat asleep on a speaker. A
// hand sets the platter turning and lowers the needle. Down at the groove the
// diamond touches vinyl, crackles, and the first note jumps out. A stave pours
// across the room and wakes the cat. On the label two dancers waltz, riding the
// spin. The grooves throw up a whole city that moves with the beat. The cat puts
// on headphones and takes the record for a ride. Then the run-out groove ticks,
// the hand lifts the needle, the platter coasts to rest and the cat goes back to
// bed exactly where it began.
//
// Every frame is a pure function of loop time. The scene composes into its own
// 160x64 index buffer and flushes it as plain integer fillRect runs. It is
// silent: the music is only seen.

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

export const RECORD_PLAYER_DURATION_MS = 36000;
const D = RECORD_PLAYER_DURATION_MS;
export const BEAT_MS = 600; // 100 beats a minute

export const RECORD_PLAYER_BEATS = Object.freeze({
  reach: 800, grab: 1700, spinUp: 2100, swing: 2400, over: 3500, macro: 4000,
  drop: 5300, firstNote: 6100, stave: 7200, wake: 8600, ballroom: 13200,
  city: 19200, ride: 24000, runout: 28800, quiet: 30400, take: 31000,
  lift: 31400, home: 32800, hop: 32900, landed: 33700, spunDown: 34400,
});
const B = RECORD_PLAYER_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
// Whole cycles per loop keep ambient motion continuous across the seam.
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

// ---- the music, as numbers ----------------------------------------------

export const levelAt = (t) => path([
  [B.drop, 0], [B.firstNote, 0.25], [B.stave + 800, 0.5], [B.ballroom, 0.55], [B.city, 0.85],
  [B.ride, 1], [B.runout, 0.9], [B.quiet, 0],
], t);

// A sharp knock on every beat, scaled by how loud the record is.
export const beatAt = (t) => Math.exp(-frac(t / BEAT_MS) * 5) * levelAt(t);

// Platter angle: spin up, hold at thirty-three and a third, coast down. It makes
// a whole number of turns, so the label ends the loop exactly where it began.
const TURNS = 17;
const spun = (t) => {
  const up = B.over - B.spinUp;
  const flat = B.lift + 600 - B.over;
  const down = B.spunDown - (B.lift + 600);
  const a = clamp01((t - B.spinUp) / up);
  const c = clamp01((t - B.lift - 600) / down);
  const travelled = (up * a * a) / 2 + Math.max(0, Math.min(t - B.over, flat)) + down * (c - (c * c) / 2);
  return travelled / (up / 2 + flat + down / 2);
};
export const spinAt = (t) => spun(t) * TURNS * TAU;

// ---- pixel buffer -------------------------------------------------------

const screen = new Uint8Array(W * H);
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
  const n = Math.min(560, Math.max(14, Math.round(Math.max(rx, ry) * 7)));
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

// Paint on a separate sheet, then lay it down inside a keyline.
function cutout(s, paint, { edge = BG, rim = null } = {}) {
  layer.fill(-1);
  paint(surface(layer));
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
      if (v >= 0) s.buf[i] = rim !== null && y > 0 && layer[i - W] < 0 && v >= LOW ? rim : v;
      else if ((x > 0 && layer[i - 1] >= 0) || (x < W - 1 && layer[i + 1] >= 0) || (y > 0 && layer[i - W] >= 0) || (y < H - 1 && layer[i + W] >= 0)) s.buf[i] = edge;
    }
  }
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

function spark(s, x, y, age, size = 1) {
  if (age < 0 || age > 360) return;
  const p = age / 360;
  const r = 2 + easeOut(p) * 8 * size;
  if (p < 0.3) oval(s, x, y, 2 * size, 2 * size, GLINT);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + x;
    const reach = r * (i % 2 ? 1 : 0.65);
    line(s, x + Math.cos(a) * reach * 0.55, y + Math.sin(a) * reach * 0.55, x + Math.cos(a) * reach, y + Math.sin(a) * reach, p < 0.45 ? GLINT : p < 0.75 ? HOT : MID);
  }
}

// ---- musical symbols ----------------------------------------------------

// kind 0: quaver, 1: beamed pair, 2: crotchet, 3: sharp.
function note(s, x, y, kind, ink = GLINT, k = 1) {
  cutout(s, (g) => {
    if (kind === 3) {
      line(g, x - k, y - 4 * k, x - k, y + 2 * k, ink); line(g, x + k, y - 5 * k, x + k, y + k, ink);
      line(g, x - 3 * k, y - 2 * k, x + 3 * k, y - 3 * k, ink); line(g, x - 3 * k, y + k, x + 3 * k, y, ink);
      return;
    }
    const head = (hx, hy) => { oval(g, hx, hy, 1.7 * k, 1.2 * k, ink); line(g, hx + 1.5 * k, hy, hx + 1.5 * k, hy - 6 * k, ink); };
    head(x, y);
    if (kind === 1) { head(x + 6 * k, y - k); line(g, x + 1.5 * k, y - 6 * k, x + 7.5 * k, y - 7 * k, ink, 2); }
    if (kind === 0) { line(g, x + 1.5 * k, y - 6 * k, x + 4 * k, y - 4 * k, ink); line(g, x + 4 * k, y - 4 * k, x + 3.5 * k, y - 2 * k, ink); }
  });
}

const CLEF = [
  '.....##..', '....#..#.', '....#..#.', '....#.#..', '....##...', '...##....', '..#.#....', '.#..#....',
  '#...###..', '#..##..#.', '#.#.#...#', '#.#..#..#', '.#...#.#.', '..###.#..', '......#..', '...#..#..', '...##.#..', '....##...',
];

function clef(s, x, y, ink = GLINT) {
  cutout(s, (g) => CLEF.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') g.set(x + i, y + j, ink); }));
}

// Notes that rise out of a point and drift away, born on the beat.
function noteSpray(s, t, x, y, { since = B.firstNote, until = B.quiet, spread = 70, rise = 30, every = BEAT_MS, life = 2400, lean = -1 } = {}) {
  const first = Math.ceil(since / every);
  for (let n = Math.max(first, Math.floor((t - life) / every)); n * every <= Math.min(t, until); n++) {
    const p = (t - n * every) / life;
    if (p < 0 || p >= 1) continue;
    const nx = x + lean * p * spread * (0.4 + noise(n, 3)) + Math.sin(p * 7 + n) * 4;
    const ny = y - easeOut(p) * rise * (0.6 + noise(n, 4) * 0.6) - 2;
    note(s, nx, ny, n % 7 === 3 ? 3 : n % 3, p < 0.45 ? GLINT : p < 0.75 ? HOT : MID);
  }
}

// ---- the room -----------------------------------------------------------

export const lampAt = (t) => ease(t, B.reach, B.grab) * (1 - ease(t, B.landed, B.spunDown + 600));

function drawRoom(s, t, { dim = 0 } = {}) {
  const lamp = lampAt(t);
  const beat = beatAt(t);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Panelled wall, warmed by the lamp.
    let ink = x % 16 === 0 ? BG : DEEP;
    const d = Math.hypot((x - 37) / 1.25, y - 13);
    if (lamp > 0) {
      if (d < 13 * lamp) ink = Math.max(ink, SHADE);
      else if (d < 21 * lamp && (x + y) % 2 === 0) ink = Math.max(ink, SHADE);
    }
    s.buf[y * W + x] = Math.max(BG, ink - dim);
  }
  // A window on the sleeping city, with rain.
  box(s, 69, 0, 44, 19, LOW);
  box(s, 71, 0, 40, 17, BG);
  oval(s, 100, 5, 4, 4, MID);
  oval(s, 102, 4, 3.4, 3.4, BG);
  for (let i = 0; i < 9; i++) {
    const bx = 71 + i * 4.5;
    const h = 3 + Math.floor(noise(i, 7) * 7);
    box(s, bx, 17 - h, 4, h, DEEP);
    for (let k = 0; k < 3; k++) if (noise(i * 7 + k, 8) > 0.45) s.set(bx + 1 + (k % 2), 16 - k * 2 - (i % 2), wave(t, 3 + i, k * 0.3) > 0.6 ? HOT : SOFT);
  }
  for (let i = 0; i < 16; i++) {
    const q = frac(noise(i, 9) + (t / D) * (60 + (i % 5) * 4));
    const rx = 72 + noise(i, 10) * 37;
    const ry = q * 20 - 2;
    if (ry >= 0 && ry < 15) line(s, rx, ry, rx - 1, ry + 2, SHADE);
  }
  box(s, 91, 0, 1, 17, LOW);
  box(s, 68, 18, 46, 2, SOFT);
  // A shelf of well-loved sleeves.
  box(s, 116, 15, 44, 2, LOW);
  let sx = 118;
  for (let i = 0; sx < 150; i++) {
    const w = 2 + Math.floor(noise(i, 11) * 2);
    const h = 9 + Math.floor(noise(i, 12) * 4);
    box(s, sx, 15 - h, w, h, [SHADE, LOW, SOFT, LOW][i % 4]);
    box(s, sx, 15 - h + 2, w, 1, i % 3 ? MID : SOFT);
    sx += w + 1;
  }
  line(s, 151, 14, 156, 3, SOFT, 3);
  // The standard lamp.
  cutout(s, (g) => {
    poly(g, [[31, 5], [43, 5], [47, 13], [27, 13]], lamp > 0.5 ? HOT : LOW);
    line(g, 29, 13, 45, 13, lamp > 0.5 ? GLINT : SOFT);
    line(g, 37, 14, 37, 30, SOFT);
    line(g, 33, 4, 41, 4, MID);
  });
  // A framed picture of a small whale.
  box(s, 49, 3, 15, 11, LOW);
  box(s, 50, 4, 13, 9, BG);
  oval(s, 56, 9, 4, 2.4, SOFT);
  line(s, 60, 8, 62, 6, SOFT); line(s, 60, 9, 62, 10, SOFT); s.set(54, 8, GLINT);
  speaker(s, t, 11, beat);
  speaker(s, t, 148, beat);
}

function speaker(s, t, x, beat) {
  const thump = Math.round(beat * 1.6);
  cutout(s, (g) => {
    box(g, x - 10, 31, 21, 33, SHADE);
    box(g, x - 10, 31, 21, 1, MID);
    box(g, x - 10, 31, 1, 33, LOW);
    for (const [cy, r] of [[39, 4], [53, 7]]) {
      oval(g, x, cy, r + 1.4 + thump * 0.5, r + 1.4 + thump * 0.5, LOW);
      oval(g, x, cy, r + thump * 0.5, r + thump * 0.5, BG);
      ring(g, x, cy, r - 2 + thump, r - 2 + thump, beat > 0.35 ? HOT : SOFT);
      oval(g, x, cy, 1 + thump * 0.6, 1 + thump * 0.6, beat > 0.35 ? GLINT : MID);
    }
  });
  if (beat > 0.28) {
    const age = frac(t / BEAT_MS);
    const side = x < 80 ? 1 : -1;
    for (let n = 0; n < 2; n++) ring(s, x, 53, 12 + age * 16 + n * 4, 12 + age * 12 + n * 3, n ? LOW : SOFT, (i, a) => Math.cos(a) * side > 0.72);
  }
}

// ---- the record and the deck --------------------------------------------

// Black vinyl seen at an angle: fixed glints, turning label and dust.
function record(s, cx, cy, rx, ry, spin, { shimmer = 0, labelOnly = false } = {}) {
  for (let y = Math.max(0, Math.ceil(cy - ry)); y <= Math.min(H - 1, Math.floor(cy + ry)); y++) {
    for (let x = Math.max(0, Math.ceil(cx - rx)); x <= Math.min(W - 1, Math.floor(cx + rx)); x++) {
      const u = (x - cx) / rx;
      const v = (y - cy) / ry;
      const r = Math.hypot(u, v);
      if (r > 1) continue;
      const a = Math.atan2(v, u);
      let ink;
      if (r < 0.34) {
        const turn = frac((a - spin) / TAU);
        if (r < 0.04) ink = GLINT;
        else if (r > 0.3) ink = SOFT;
        else if (turn < 0.16 && r > 0.12) ink = GLINT;
        else if (turn > 0.5 && turn < 0.78 && r > 0.19 && r < 0.25) ink = LOW;
        else ink = turn < 0.5 ? HOT : MID;
      } else if (r > 0.965) ink = SOFT;
      else if (r < 0.4) ink = BG;
      else {
        if (labelOnly) continue;
        const groove = Math.floor(r * 34);
        const gap = groove === 19 || groove === 26;
        ink = gap ? SHADE : groove % 2 ? DEEP : BG;
        // Two wedges of lamplight that stay put while the grooves run under them.
        const glint = Math.max(Math.cos(2 * (a - 0.7)), 0) ** 6;
        const flicker = Math.sin(groove * 2.3 + Math.sin((a - spin) * 3) * 1.4);
        if (glint > 0.25 && flicker > 0.1 - shimmer) ink = glint > 0.75 ? (flicker > 0.75 ? MID : LOW) : SHADE;
        // Dust that travels round with the disc.
        if (frac((a - spin) / TAU * 7 + groove * 0.37) < 0.035 && groove % 5 === 1) ink = SOFT;
      }
      s.buf[y * W + x] = ink;
    }
  }
}

export const DECK = Object.freeze({ cx: 72, cy: 40, rx: 41, ry: 15 });
const PIVOT = { x: 119, y: 29 };
const REST = { x: 121, y: 49 };
const LEAD_IN = { x: 108, y: 42 };
const RUN_OUT = { x: 91, y: 42 };

// Where the stylus is, and how far it is lifted above whatever is under it.
export function armAt(t) {
  const lift = path([[B.grab, 0], [B.grab + 400, 6], [B.drop - 500, 6], [B.drop, 0], [B.lift, 0], [B.lift + 350, 7], [B.home, 7], [B.home + 300, 0]], t);
  const play = lerp(0, 1, span(t, B.drop, B.lift));
  const px = lerp(LEAD_IN.x, RUN_OUT.x, play);
  if (t < B.swing) return { x: REST.x, y: REST.y, lift };
  if (t < B.over) { const p = ease(t, B.swing, B.over); return { x: lerp(REST.x, LEAD_IN.x, p), y: lerp(REST.y, LEAD_IN.y, p), lift }; }
  if (t < B.lift + 350) return { x: px, y: LEAD_IN.y, lift };
  const p = ease(t, B.lift + 350, B.home);
  return { x: lerp(RUN_OUT.x, REST.x, p), y: lerp(LEAD_IN.y, REST.y, p), lift };
}

function drawDeck(s, t) {
  const { cx, cy, rx, ry } = DECK;
  const beat = beatAt(t);
  cutout(s, (g) => {
    poly(g, [[28, 22], [134, 22], [138, 56], [22, 56]], LOW);
    line(g, 28, 22, 134, 22, MID);
    for (let i = 0; i < 5; i++) line(g, 29 - i, 25 + i * 7, 133 + i, 25 + i * 7, SHADE);
    poly(g, [[22, 56], [138, 56], [136, 63], [24, 63]], SHADE);
    line(g, 22, 56, 138, 56, HOT);
    // Front panel: speed switch, level meter, power lamp.
    for (let i = 0; i < 17; i++) {
      const lit = i < levelAt(t) * 10 + beat * 8;
      box(g, 56 + i * 3, 59, 2, 2, lit ? (i > 12 ? GLINT : HOT) : DEEP);
    }
    oval(g, 32, 59.5, 2.2, 2.2, MID); line(g, 32, 59, spinAt(t) > 0 && t < B.spunDown ? 34 : 30, 58, GLINT);
    box(g, 39, 59, 3, 2, BG); box(g, 45, 59, 3, 2, BG);
    box(g, 126, 59, 3, 2, t >= B.spinUp && t < B.spunDown ? GLINT : DEEP);
  });
  // Platter rim with its strobe dots.
  oval(s, cx, cy + 2, rx + 4, ry + 3, BG);
  oval(s, cx, cy + 1, rx + 3, ry + 2, SHADE);
  oval(s, cx, cy, rx + 3, ry + 2, SOFT);
  const spin = spinAt(t);
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * TAU + spin;
    if (Math.sin(a) > -0.25) s.set(cx + Math.cos(a) * (rx + 2), cy + Math.sin(a) * (ry + 1.4), i % 2 ? GLINT : BG);
  }
  record(s, cx, cy, rx, ry, spin, { shimmer: beat * 0.7 });
  box(s, cx, cy - 3, 1, 3, GLINT);
}

function drawArm(s, t) {
  const a = armAt(t);
  const wobble = t > B.drop && t < B.lift ? Math.sin(spinAt(t)) * 0.5 : 0;
  const hx = a.x;
  const hy = a.y - a.lift + wobble;
  // Its shadow on whatever is below.
  line(s, hx - 3, a.y + 2, hx + 3, a.y + 2, BG);
  if (a.lift > 1) line(s, PIVOT.x, PIVOT.y + 5, hx, a.y + 2, BG);
  // The rest it parks on.
  box(s, 124, 43, 4, 6, SHADE); box(s, 123, 42, 6, 1, MID);
  cutout(s, (g) => {
    oval(g, PIVOT.x, PIVOT.y + 2, 7, 3.4, SOFT);
    oval(g, PIVOT.x, PIVOT.y, 4.5, 2.6, MID);
    // Counterweight, then the S-bent wand.
    const back = Math.atan2(hy - PIVOT.y, hx - PIVOT.x);
    line(g, PIVOT.x, PIVOT.y - 2, PIVOT.x - Math.cos(back) * 8, PIVOT.y - 2 - Math.sin(back) * 6, MID, 2);
    oval(g, PIVOT.x - Math.cos(back) * 9, PIVOT.y - 2 - Math.sin(back) * 7, 3, 2.6, HOT);
    const ex = lerp(PIVOT.x, hx, 0.62) + 5;
    const ey = lerp(PIVOT.y - 2, hy - 3, 0.62) - 1;
    line(g, PIVOT.x, PIVOT.y - 2, ex, ey, GLINT, 2);
    line(g, ex, ey, hx + 2, hy - 3, GLINT, 2);
    poly(g, [[hx - 2, hy - 4], [hx + 4, hy - 3], [hx + 2, hy], [hx - 4, hy - 1]], HOT);
    g.set(hx - 2, hy + 1, GLINT);
    line(g, hx + 3, hy - 4, hx + 6, hy - 6, SOFT);
  });
  if (t > B.drop && t < B.quiet && frac(t / 150) < 0.5) s.set(hx - 3, hy + 2, GLINT);
}

// A shirt-sleeved hand that comes up from below and right to work the arm.
export function handAt(t) {
  const a = armAt(t);
  const grip = { x: a.x + 6, y: a.y - a.lift - 6 };
  const away = { x: 150, y: 90 };
  let p = 0;
  if (t >= B.reach && t < B.macro) p = ease(t, B.reach, B.grab);
  else if (t >= B.take && t < B.landed) p = ease(t, B.take, B.lift) * (1 - ease(t, B.home + 250, B.landed));
  if (p <= 0) return null;
  return { x: lerp(away.x, grip.x, p), y: lerp(away.y, grip.y, p) };
}

function drawHand(s, t) {
  const h = handAt(t);
  if (!h) return;
  const { x, y } = h;
  cutout(s, (g) => {
    line(g, x + 30, y + 34, x + 10, y + 9, SOFT, 11);
    line(g, x + 16, y + 11, x + 11, y + 16, GLINT, 5);
    oval(g, x + 9, y + 5, 5.5, 4.5, HOT);
    // Thumb and finger pinching the little lift tab.
    line(g, x + 8, y + 2, x + 1, y - 1, HOT, 3);
    line(g, x + 7, y + 8, x + 1, y + 3, HOT, 2);
    for (let i = 0; i < 3; i++) line(g, x + 10 + i * 2, y + 1 + i * 2, x + 5 + i * 3, y - 3 + i * 3, MID, 2);
  }, { rim: GLINT });
}

// ---- the cat ------------------------------------------------------------

// A loaf, asleep or otherwise.
function loafCat(s, x, y, t, { open = 0, bob = 0, yawn = 0 } = {}) {
  const breathe = open > 0 ? 0 : Math.round(wave(t, 14) * 0.6 + 0.3);
  const tap = open > 0.5 ? Math.round(beatAt(t) * 3) : 0;
  cutout(s, (g) => {
    oval(g, x + 3, y - 4 - breathe * 0.5, 9, 4 + breathe * 0.5, MID);
    // Tail curled round the front, tapping when it approves.
    line(g, x + 11, y - 3, x + 12, y, MID, 2);
    line(g, x + 12, y, x + 2, y - tap, MID, 2);
    g.set(x + 2, y - tap, GLINT);
    const hx = x - 6;
    const hy = y - 6 - Math.round(bob) - yawn;
    oval(g, hx, hy, 5, 4.2, HOT);
    poly(g, [[hx - 5, hy - 1], [hx - 5, hy - 7], [hx - 1, hy - 4]], HOT);
    poly(g, [[hx + 5, hy - 1], [hx + 5, hy - 7], [hx + 1, hy - 4]], HOT);
    g.set(hx - 4, hy - 4, SOFT); g.set(hx + 4, hy - 4, SOFT);
    for (const side of [-1, 1]) {
      if (open > 0.5 && yawn === 0) { box(g, hx + side * 2 - 1, hy - 1, 2, 2, GLINT); g.set(hx + side * 2, hy, BG); }
      else line(g, hx + side * 2 - 1, hy, hx + side * 2 + 1, hy, BG);
      line(g, hx + side * 4, hy + 2, hx + side * 8, hy + 1, SOFT);
    }
    g.set(hx, hy + 1, BG);
    if (yawn) { oval(g, hx, hy + 2.5, 1.8, 1.8, BG); g.set(hx, hy + 3, SOFT); }
  }, { rim: GLINT });
}

function zees(s, t, x, y, strength) {
  if (strength <= 0) return;
  for (let i = 0; i < 3; i++) {
    const q = frac((t / D) * 18 + i / 3);
    if (q > strength) continue;
    const zx = x - q * 9 + Math.sin(q * 6) * 2;
    const zy = y - q * 14;
    const r = 1 + Math.round(q * 1.4);
    const ink = q < 0.6 ? HOT : SOFT;
    line(s, zx - r, zy - r, zx + r, zy - r, ink); line(s, zx + r, zy - r, zx - r, zy + r, ink); line(s, zx - r, zy + r, zx + r, zy + r, ink);
  }
}

const PERCH = { x: 147, y: 30 };
const SEAT = { x: 66, y: 36 };

// The cat's whereabouts in the room shots.
export function catAt(t) {
  if (t >= B.runout && t < B.hop) {
    // Still aboard, riding round the middle of the record.
    const a = spinAt(t);
    return { x: SEAT.x + Math.cos(a) * 4, y: SEAT.y + Math.sin(a) * 2, where: 'record' };
  }
  if (t >= B.hop && t < B.landed) {
    const p = span(t, B.hop, B.landed);
    const a = spinAt(B.hop);
    return { x: lerp(SEAT.x + Math.cos(a) * 4, PERCH.x, p), y: lerp(SEAT.y + Math.sin(a) * 2, PERCH.y, p) - Math.sin(p * Math.PI) * 18, where: 'air' };
  }
  return { x: PERCH.x, y: PERCH.y, where: 'speaker' };
}

function roomCat(s, t) {
  const c = catAt(t);
  if (c.where === 'speaker') {
    const open = t >= B.wake && t < B.runout ? span(t, B.wake, B.wake + 120) : 0;
    loafCat(s, c.x, c.y, t, { open, bob: open ? beatAt(t) * 3 : 0 });
    if (t >= B.wake && t < B.wake + 500) { box(s, c.x - 14, c.y - 16, 2, 5, GLINT); box(s, c.x - 14, c.y - 10, 2, 2, GLINT); }
    zees(s, t, c.x - 9, c.y - 11, t < B.wake ? 1 - span(t, B.drop, B.wake - 600) : ease(t, B.landed + 300, B.landed + 1500));
  } else if (c.where === 'record') {
    const yawn = t > B.quiet && t < B.quiet + 900 ? 1 : 0;
    loafCat(s, c.x, c.y, t, { open: t < B.quiet ? 1 : 0, bob: beatAt(t) * 3, yawn });
  } else loafCat(s, c.x, c.y, t, { open: 1 });
}

// ---- act: the room ------------------------------------------------------

function drawQuiet(s, t) {
  drawRoom(s, t);
  drawDeck(s, t);
  if (catAt(t).where === 'record') roomCat(s, t);
  drawArm(s, t);
  drawHand(s, t);
  if (catAt(t).where !== 'record') roomCat(s, t);
  if (t >= B.runout) {
    const a = armAt(t);
    noteSpray(s, t, a.x - 4, a.y - 8, { until: B.quiet, since: B.runout - 1800, rise: 30 });
    // The run-out groove: tick, tick.
    if (t > B.quiet - 300 && t < B.lift) {
      const age = frac(t / 900) * 900;
      spark(s, a.x - 4, a.y + 1, age, 0.35);
      if (age < 260) { line(s, a.x - 13, a.y - 6, a.x - 9, a.y - 4, HOT); line(s, a.x - 14, a.y, a.x - 10, a.y, HOT); }
    }
    // One last note, in no hurry at all.
    const q = span(t, B.lift + 200, B.spunDown + 900);
    if (q > 0 && q < 1) note(s, lerp(86, 143, q) + Math.sin(q * 12) * 5, lerp(34, 12, q), 0, q < 0.7 ? GLINT : SOFT);
  }
}

// ---- act: at the groove -------------------------------------------------

export const stylusAt = (t) => ({ x: 68, y: 44 - path([[B.macro, 17], [B.macro + 500, 14], [B.drop, 0]], t) });

function drawMacro(s, t) {
  const touch = t >= B.drop;
  const level = levelAt(t);
  const quake = touch ? Math.round(pulse(t, B.drop, 220) * 2) : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) s.buf[y * W + x] = y < 20 && (x + y) % 2 === 0 && y > 11 ? DEEP : BG;
  // The lamp, far out of focus.
  for (const [x, y, r] of [[22, 7, 9], [44, 13, 4], [124, 5, 6], [150, 15, 3], [96, 14, 2]]) { ring(s, x, y, r, r, SHADE); oval(s, x, y, r - 2, r - 2, DEEP); }
  // Vinyl as a ploughed field: grooves widening toward us, running right to left.
  const run = spinAt(t) * 60;
  box(s, 0, 21, W, 1, SOFT);
  for (let y = 22; y < H; y++) box(s, 0, y, W, 1, y < 30 ? DEEP : BG);
  let gy = 23;
  for (let g = 0; gy < H + 4; g++) {
    const depth = (gy - 21) / 43;
    const amp = (0.35 + level * 2.8) * (0.3 + depth);
    for (let x = 0; x < W; x++) {
      const u = (x + run * (0.35 + depth)) / (1.5 + depth * 3);
      const y = gy + ((x - 80) / 80) ** 2 * 3 + (Math.sin(u + g * 1.7) * 0.6 + Math.sin(u * 0.43 + g) * 0.4) * amp;
      const shine = Math.abs(x - 68 - (gy - 44) * 1.6);
      const ink = shine < 12 ? (depth > 0.4 ? MID : SOFT) : shine < 36 ? LOW : SHADE;
      s.set(x, y, ink);
      if (depth > 0.45) s.set(x, y + 1, ink > LOW ? LOW : DEEP);
    }
    gy += 2.2 + depth * 4.2;
  }
  const p = stylusAt(t);
  const y = p.y + quake + (touch ? Math.round(Math.sin(t / 35) * level) : 0);
  // Shadow rushing up to meet the point.
  const gap = clamp01((44 - p.y) / 17);
  oval(s, p.x + gap * 20 + 6, 49 + gap * 3, 12 - gap * 5, 2, BG);
  // Cartridge and cantilever, enormous.
  cutout(s, (g) => {
    poly(g, [[96, y - 40], [170, y - 62], [170, y - 30], [112, y - 14], [96, y - 22]], SOFT);
    line(g, 96, y - 40, 170, y - 62, GLINT);
    poly(g, [[84, y - 26], [112, y - 30], [114, y - 13], [92, y - 9]], MID);
    box(g, 90, y - 23, 18, 2, HOT);
    for (let i = 0; i < 3; i++) line(g, 114 + i * 9, y - 31 - i * 3, 116 + i * 9, y - 17 - i * 3, LOW, 2);
    line(g, 93, y - 13, p.x + 3, y - 5, HOT, 3);
    poly(g, [[p.x, y - 8], [p.x + 5, y - 5], [p.x + 1, y], [p.x - 3, y - 5]], GLINT);
    line(g, 120, y - 36, 160, y - 70, LOW);
  });
  if (!touch) return;
  const age = t - B.drop;
  spark(s, p.x + 1, 45, age, 1.8);
  for (let n = 0; n < 4; n++) {
    const r = frac(age / 700 + n / 4) * 74;
    if (age > n * 170) ring(s, p.x + 1, 45, r, r * 0.36, r < 22 ? HOT : r < 46 ? SOFT : LOW, (i, a) => i % 2 === 0 && Math.sin(a) > -0.55);
  }
  // Crackle.
  const frame = Math.floor(t / 70);
  for (let i = 0; i < 9; i++) if (noise(frame + i, 21) > 0.5) {
    const cx = p.x + (noise(frame + i, 22) - 0.5) * 46;
    const cy = 44 - noise(frame + i, 23) * 18;
    s.set(cx, cy, GLINT); s.set(cx + 1, cy - 1, HOT);
  }
  // And then, music.
  const q = span(t, B.firstNote, B.stave);
  if (q > 0) {
    const jump = easeOut(clamp01(q * 1.5));
    note(s, lerp(p.x - 4, 30, jump), 42 - Math.sin(jump * Math.PI * 0.7) * 24, 1, GLINT, 1 + jump);
    spark(s, p.x - 6, 40, t - B.firstNote, 1);
    noteSpray(s, t, p.x - 2, 40, { since: B.firstNote + 200, every: 220, life: 1100, spread: 56, rise: 28 });
  }
}

// ---- act: the stave -----------------------------------------------------

// Height of the middle line of the ribbon at a given place and time.
export function staveY(x, t) {
  const reach = clamp01((92 - x) / 92);
  return lerp(37, 17, reach) + Math.sin(x / 17 + t / 330) * (2 + reach * 6) + Math.sin(x / 41 - t / 610) * 3 * reach;
}

export const staveFrontAt = (t) => lerp(96, -4, ease(t, B.stave, B.stave + 1900));

function drawStave(s, t) {
  drawRoom(s, t);
  drawDeck(s, t);
  drawArm(s, t);
  roomCat(s, t);
  const head = armAt(t);
  const front = staveFrontAt(t);
  const gone = ease(t, B.ballroom - 500, B.ballroom);
  const edge = Math.round(head.x - 5);
  for (let x = Math.max(0, Math.round(front)); x < edge; x++) {
    const join = clamp01((edge - x) / 26);
    const mid = lerp(head.y - 2, staveY(x, t), easeOut(join));
    const gapPx = 0.6 + join * 2.4;
    for (let k = -2; k <= 2; k++) {
      const y = mid + k * gapPx;
      s.set(x, y + 1, BG);
      s.set(x, y, x < front + 6 ? GLINT : k === 0 ? MID : SOFT);
    }
  }
  if (front < 14) clef(s, 5, Math.round(staveY(9, t)) - 10);
  // Notes riding the ribbon from the needle out into the room.
  for (let n = 0; n < 11; n++) {
    const q = frac((t - B.stave) / 4400 + n / 11);
    const x = lerp(96, 12, q);
    if (x < front + 2 || t < B.stave + 200) continue;
    const row = Math.floor(noise(n, 25) * 6) - 3;
    const join = clamp01((edge - x) / 26);
    const hop = Math.abs(Math.sin((t / BEAT_MS + n * 0.5) * Math.PI)) * 3;
    note(s, x, lerp(head.y - 2, staveY(x, t), easeOut(join)) + row * (0.4 + join * 1.2) - hop, n % 4 === 3 ? 1 : n % 3 === 0 ? 2 : 0, n % 2 ? GLINT : HOT);
  }
  if (gone > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - DECK.cx, (y - DECK.cy) * 2.6) < gone * 18) s.buf[y * W + x] = x % 3 ? HOT : MID;
}

// ---- act: the label ballroom --------------------------------------------

export function waltzAt(t) {
  const a = ((t - B.ballroom) / 3600) * TAU;
  return { x: 80 + Math.sin(a) * 25, y: 49 + Math.cos(a) * 4, face: Math.cos(((t - B.ballroom) / 900) * Math.PI) };
}

// Two very small, very good dancers.
function couple(s, x, y, face, t, k = 1) {
  const f = face >= 0 ? 1 : -1;
  const w = 0.45 + Math.abs(face) * 0.55;
  const lift = Math.round(Math.abs(Math.sin(((t - B.ballroom) / BEAT_MS) * Math.PI)) * 1.5);
  const X = (dx) => x + dx * k * f * w;
  const Y = (dy) => y + (dy - lift) * k;
  cutout(s, (g) => {
    const P = (pts, ink) => poly(g, pts.map(([a, b]) => [X(a), Y(b)]), ink);
    const L = (a, b, c, d, ink, th = 1) => line(g, X(a), Y(b), X(c), Y(d), ink, th);
    // He: tailcoat, trailing.
    L(-6, -8, -7, 0, SOFT, 2); L(-4, -8, -2, 0, SOFT, 2);
    P([[-8, -17], [-2, -17], [-3, -8], [-7, -8], [-11 - (1 - w) * 2, -3], [-8, -9]], MID);
    L(-4, -16, -4, -11, GLINT);
    oval(g, X(-5), Y(-21), 2.8 * k, 2.8 * k, HOT);
    L(-8, -23, -3, -23, SOFT, 2);
    // She: a gown that flares as they turn.
    const flare = 8 + Math.abs(Math.sin(((t - B.ballroom) / 900) * Math.PI)) * 4;
    P([[3, -13], [7, -13], [5 + flare, 0], [5, -2], [5 - flare * 0.7, 0]], GLINT);
    for (let i = -1; i <= 1; i++) L(5, -11, 5 + i * flare * 0.6, -1, HOT);
    P([[3, -17], [7, -17], [6, -13], [4, -13]], HOT);
    oval(g, X(5), Y(-21), 2.8 * k, 2.8 * k, HOT);
    oval(g, X(6.5), Y(-23), 2.4 * k, 1.8 * k, MID);
    g.set(X(4), Y(-21), BG);
    // Holding on.
    L(-3, -15, 4, -14, HOT);
    L(-7, -16, -9, -21, MID); L(-9, -21, 1, -23, MID); L(1, -23, 3, -16, HOT);
  }, { rim: GLINT });
}

function drawBallroom(s, t) {
  const since = t - B.ballroom;
  const spin = spinAt(t);
  const beat = beatAt(t);
  s.buf.fill(BG);
  // A great hall of sleeve-coloured curtains.
  for (let x = 0; x < W; x++) {
    const fold = Math.sin(x / 3.3 + Math.sin(x / 11));
    const drop = Math.round(26 - 20 * Math.exp(-(((x - 80) / 52) ** 4)));
    for (let y = 0; y < Math.max(4, drop); y++) s.set(x, y, fold > 0.5 ? LOW : fold > -0.3 ? SHADE : DEEP);
    s.set(x, Math.max(4, drop), x % 3 ? SOFT : MID);
  }
  for (let i = 0; i < 40; i++) if (wave(t, 31 + (i % 9), noise(i, 31)) > 0.55) s.set(24 + noise(i, 32) * 112, 5 + noise(i, 33) * 28, i % 3 ? SOFT : MID);
  // The floor is the record, seen from just above, label in the middle.
  record(s, 80, 59, 112, 27, spin, { shimmer: 0.2 + beat });
  const d = waltzAt(t);
  // Spotlight.
  for (let y = 0; y < Math.round(d.y); y++) {
    const half = 3 + y * 0.28;
    for (let x = Math.round(d.x - half); x <= d.x + half; x++) {
      if (x < 0 || x >= W) continue;
      if ((x + y) % 2 === 0) s.buf[y * W + x] = Math.min(SOFT, s.buf[y * W + x] + 2);
    }
  }
  ring(s, d.x, d.y + 1, 18, 4, HOT, (i) => i % 2 === 0);
  // A mirror ball, naturally made of notes.
  line(s, 80, 0, 80, 3, SOFT);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + since / 1500;
    const x = 80 + Math.cos(a) * 54;
    const y = 13 + Math.sin(a) * 6;
    if (Math.sin(a) < 0.1) note(s, x, y + Math.round(beat * 2), i % 3, i % 2 ? HOT : MID);
  }
  couple(s, d.x, d.y + 2, d.face, t, 1.35);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + since / 1500;
    if (Math.sin(a) >= 0.1) note(s, 80 + Math.cos(a) * 70, 13 + Math.sin(a) * 7 + Math.round(beat * 2), i % 3, GLINT);
  }
  // The stylus passes through, tall as a lamppost.
  const sx = lerp(168, 128, ease(t, B.ballroom + 300, B.ballroom + 1400)) - span(t, B.ballroom + 1400, B.city) * 9;
  cutout(s, (g) => {
    line(g, sx + 34, 4, sx + 3, 42, SOFT, 5);
    poly(g, [[sx - 4, 41], [sx + 9, 39], [sx + 7, 49], [sx - 3, 49]], MID);
    poly(g, [[sx - 1, 49], [sx + 4, 49], [sx + 1, 55]], GLINT);
  });
  if (frac(t / 130) < 0.6) spark(s, sx + 1, 56, 130, 0.45);
  // Arrival: the label's light opens out into the hall.
  const open = ease(t, B.ballroom, B.ballroom + 450);
  if (open < 1) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - 80, (y - 40) * 1.8) > open * 130) s.buf[y * W + x] = x % 3 ? HOT : MID;
}

// ---- act: the city in the grooves ---------------------------------------

const TOWERS = 22;
export function towerAt(i, t) {
  const rise = easeOut(span(t, B.city + 100 + Math.abs(i - 10.5) * 70, B.city + 900 + Math.abs(i - 10.5) * 70));
  const base = 6 + noise(i, 41) * 11;
  const kick = beatAt(t) * (i % 2 === Math.floor(t / BEAT_MS) % 2 ? 11 : 4);
  const sway = (Math.sin(t / 137 + i * 1.9) * 0.5 + 0.5) * 5 * levelAt(t);
  return rise * (base + kick + sway);
}

function drawCity(s, t) {
  const beat = beatAt(t);
  const spin = spinAt(t);
  for (let y = 0; y < H; y++) box(s, 0, y, W, 1, y < 16 ? BG : y < 30 ? DEEP : SHADE);
  for (let i = 0; i < 45; i++) if (wave(t, 23 + (i % 11), noise(i, 42)) > -0.2) s.set(noise(i, 43) * W, noise(i, 44) * 26, i % 4 ? SOFT : GLINT);
  // The moon over this town is a golden disc, still turning.
  const mr = 14 + beat * 2;
  ring(s, 80, 15, mr + 5 + beat * 5, mr + 5 + beat * 5, LOW, (i) => i % 2 === 0);
  record(s, 80, 15, mr, mr, spin);
  ring(s, 80, 15, mr, mr, HOT);
  // The middle of town keeps its head down so the moon can be seen.
  // Fireworks of notes on every other beat.
  for (let n = Math.floor((t - 1300) / (BEAT_MS * 2)); n <= Math.floor(t / (BEAT_MS * 2)); n++) {
    const born = n * BEAT_MS * 2;
    if (born < B.city + 600) continue;
    const p = (t - born) / 1300;
    if (p < 0 || p >= 1) continue;
    const fx = n % 2 ? 22 + noise(n, 45) * 26 : 112 + noise(n, 45) * 26;
    const fy = 12 + noise(n, 46) * 10;
    spark(s, fx, fy, t - born, 1.2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + n;
      const r = easeOut(p) * 22;
      note(s, fx + Math.cos(a) * r, fy + Math.sin(a) * r * 0.7 + p * p * 9, i % 3, p < 0.4 ? GLINT : p < 0.75 ? HOT : SOFT);
    }
  }
  // Skyline: every tower a band of the music.
  for (let i = 0; i < TOWERS; i++) {
    const x = i * 7 + 3;
    const h = Math.round(towerAt(i, t) * (1 - 0.45 * Math.exp(-(((x - 77) / 18) ** 2))));
    if (h < 1) continue;
    const top = 49 - h;
    cutout(s, (g) => {
      box(g, x, top, 6, h, i % 3 === 0 ? LOW : SHADE);
      box(g, x, top, 1, h, SOFT);
      box(g, x, top, 6, 1, GLINT);
      for (let wy = top + 3; wy < 47; wy += 3) for (const wx of [2, 4]) if (noise(i * 31 + wy + wx, 47) > 0.55 - beat * 0.35) g.set(x + wx, wy, noise(i + wy, 48) > 0.7 ? GLINT : MID);
      if (i % 5 === 2) line(g, x + 3, top - 4, x + 3, top, MID);
    });
    // Peak caps that hang a moment above each tower.
    const cap = Math.round(49 - Math.max(h, (towerAt(i, t - 110) * h) / Math.max(1, towerAt(i, t))) - 3);
    box(s, x + 1, cap, 4, 1, HOT);
  }
  // The streets are grooves.
  record(s, 80, 74, 150, 28, spin, { shimmer: beat });
  box(s, 0, 49, W, 1, MID);
  // A little band marches along the outer track.
  for (let i = 0; i < 5; i++) {
    const x = (((i * 36 + (t - B.city) * 0.022) % 180) + 180) % 180 - 10;
    const hop = Math.round(Math.abs(Math.sin((t / BEAT_MS + i * 0.5) * Math.PI)) * 3);
    const y = 61 - hop;
    cutout(s, (g) => {
      oval(g, x, y - 8, 2.4, 2.4, HOT);
      box(g, x - 2, y - 6, 5, 5, MID);
      line(g, x - 1, y - 1, x - 2 - (hop > 1 ? 1 : 0), y + 2, SOFT); line(g, x + 1, y - 1, x + 2 + (hop > 1 ? 1 : 0), y + 2, SOFT);
      box(g, x - 2, y - 12, 5, 2, SOFT);
      if (i % 2) { line(g, x + 2, y - 5, x + 8, y - 7, GLINT); oval(g, x + 9, y - 7, 1.4, 2.4, GLINT); }
      else { oval(g, x + 5, y - 4, 3.4, 3.4, GLINT); oval(g, x + 5, y - 4, 1.8, 1.8, SOFT); }
    }, { rim: GLINT });
  }
}

// ---- act: the cat takes it for a spin -----------------------------------

export function riderAt(t) {
  const since = t - B.ride;
  const arrive = span(t, B.ride, B.ride + 600);
  const jump = t > B.ride + 2900 && t < B.ride + 3800 ? Math.sin(span(t, B.ride + 2900, B.ride + 3800) * Math.PI) : 0;
  const x = lerp(180, 80, easeOut(arrive)) + Math.sin(since / 580) * 7 * arrive;
  const y = 50 - Math.sin(arrive * Math.PI) * 8 - Math.abs(Math.sin((t / BEAT_MS) * Math.PI)) * 2 - jump * 10;
  return { x, y, jump };
}

// Upright, headphones on, front paws conducting.
function dancingCat(s, t, x, y, jump) {
  const beat = Math.floor(t / BEAT_MS) % 2 ? 1 : -1;
  const swing = Math.sin((t / BEAT_MS) * Math.PI);
  const flip = jump > 0.05 ? Math.cos(span(t, B.ride + 2900, B.ride + 3800) * TAU) : 1;
  const w = Math.max(0.5, Math.abs(flip));
  const X = (dx) => x + dx * w;
  cutout(s, (g) => {
    const L = (a, b, c, d, ink, th = 1) => line(g, X(a), y + b, X(c), y + d, ink, th);
    // Tail.
    L(7, -5, 15, -9, MID, 3); L(15, -9, 17 + swing * 3, -19, MID, 2); g.set(X(17 + swing * 3), y - 20, GLINT);
    oval(g, X(0), y - 9, 8 * w, 9, MID);
    oval(g, X(0), y - 8, 4.5 * w, 6, HOT);
    // Feet.
    oval(g, X(-5), y, 3.6 * w, 1.8, HOT); oval(g, X(5), y, 3.6 * w, 1.8, HOT);
    // Paws in the air.
    const up = jump > 0.05 ? 1 : 0;
    L(-6, -13, -13, -17 - (up ? 6 : swing * 5), HOT, 3);
    L(6, -13, 13, -17 - (up ? 6 : -swing * 5), HOT, 3);
    const hx = beat * 1.5;
    const hy = -23;
    oval(g, X(hx), y + hy, 9 * w, 7.4, HOT);
    poly(g, [[X(hx - 9), y + hy - 2], [X(hx - 8), y + hy - 12], [X(hx - 2), y + hy - 7]], HOT);
    poly(g, [[X(hx + 9), y + hy - 2], [X(hx + 8), y + hy - 12], [X(hx + 2), y + hy - 7]], HOT);
    L(hx - 7, hy - 8, hx - 5, hy - 7, SOFT); L(hx + 7, hy - 8, hx + 5, hy - 7, SOFT);
    for (const side of [-1, 1]) {
      // Eyes shut in bliss.
      L(hx + side * 4 - 2, hy, hx + side * 4, hy - 2, BG);
      L(hx + side * 4, hy - 2, hx + side * 4 + 2, hy, BG);
      L(hx + side * 6, hy + 3, hx + side * 13, hy + 2, GLINT);
    }
    g.set(X(hx), y + hy + 1, BG);
    oval(g, X(hx), y + hy + 4, 2.4 * w, 1.4 + beatAt(t) * 1.6, BG);
    // Headphones.
    ring(g, X(hx), y + hy - 1, 11 * w, 10, GLINT, (i, a) => Math.sin(a) < -0.45);
    for (const side of [-1, 1]) { oval(g, X(hx + side * 10), y + hy + 1, 2.8 * w, 4, LOW); oval(g, X(hx + side * 10), y + hy + 1, 1.4 * w, 2.4, GLINT); }
  }, { rim: GLINT });
}

function drawRide(s, t) {
  const beat = beatAt(t);
  const spin = spinAt(t);
  const since = t - B.ride;
  s.buf.fill(BG);
  // Light beams wheeling round in time.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = Math.atan2((y - 36) * 1.7, x - 80);
    const band = frac((a / TAU) * 11 + since / 2600);
    const r = Math.hypot(x - 80, (y - 36) * 1.7);
    if (band < 0.5 && r > 18) s.buf[y * W + x] = r < 46 + beat * 22 ? LOW : band < 0.25 ? SHADE : DEEP;
    else s.buf[y * W + x] = beat > 0.6 && (x + y) % 2 === 0 ? DEEP : BG;
  }
  speaker(s, t, 11, beat);
  speaker(s, t, 148, beat);
  oval(s, 80, 53, 66, 17, BG);
  oval(s, 80, 52, 64, 16, SOFT);
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU + spin; if (Math.sin(a) > -0.2) s.set(80 + Math.cos(a) * 63, 52 + Math.sin(a) * 15, i % 2 ? GLINT : BG); }
  record(s, 80, 51, 61, 14, spin, { shimmer: 0.3 + beat });
  // A ring of notes circling the pair of them.
  const orbit = (back) => {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + since / 900;
      if ((Math.sin(a) < 0) !== back) continue;
      const open = easeOut(span(t, B.ride + 200, B.ride + 1100));
      note(s, 80 + Math.cos(a) * 52 * open, 33 + Math.sin(a) * 17 * open - beat * 3, i % 3, back ? MID : GLINT);
    }
  };
  orbit(true);
  const r = riderAt(t);
  oval(s, r.x, 50, 12 - r.jump * 5, 2.4, BG);
  dancingCat(s, t, r.x, r.y, r.jump);
  orbit(false);
  if (r.jump > 0.9) spark(s, r.x - 24, 18, t - B.ride - 3250, 1.2);
  spark(s, 80, 50, t - B.ride - 3800, 1.4);
  // Confetti.
  const count = Math.round(60 * ease(t, B.ride + 900, B.ride + 2200));
  for (let i = 0; i < count; i++) {
    const q = frac(noise(i, 51) + since / (1700 + (i % 5) * 260));
    const x = noise(i, 52) * W + Math.sin(q * 13 + i) * 4;
    box(s, x, q * 70 - 4, (i + Math.floor(t / 90)) % 2 ? 2 : 1, 1, i % 4 === 0 ? GLINT : i % 2 ? HOT : MID);
  }
}

// ---- staging ------------------------------------------------------------

export const actAt = (t) => (t < B.macro ? 'cue' : t < B.stave ? 'groove' : t < B.ballroom ? 'stave'
  : t < B.city ? 'ballroom' : t < B.ride ? 'city' : t < B.runout ? 'ride' : 'runout');

const ACTS = { cue: drawQuiet, groove: drawMacro, stave: drawStave, ballroom: drawBallroom, city: drawCity, ride: drawRide, runout: drawQuiet };

function drawRecordPlayer(ctx, state, time) {
  const t = ((time % D) + D) % D;
  const s = surface(screen);
  screen.fill(BG);
  ACTS[actAt(t)](s, t);
  // A dithered wipe knits the cuts together.
  for (const at of [B.macro, B.stave, B.city, B.ride, B.runout]) {
    const p = Math.max(pulse(t, at, 200), t < at ? span(t, at - 130, at) : 0);
    if (p > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (noise(x * 3 + y * 7, 61) < p * p) s.buf[y * W + x] = BG;
  }
  flush(ctx, screen);
}

export const RECORD_PLAYER_SCENE = {
  name: 'record-player',
  label: 'Record Player',
  durationMs: RECORD_PLAYER_DURATION_MS,
  stillAtMs: 10900,
  fade: 0.92,
  draw: drawRecordPlayer,
};
