// Pirate 3: "The Highest Hat".
//
// The end of the first Pirate trilogy. The hat went to the octopus, then to a
// whale. On a quiet night on the whale's back the captain tiptoes up, takes it,
// and holds it aloft just long enough for the crescent moon to hook it away.
// This means war. Captain and octopus ride the whale's spout into the sky, the
// octopus rowing with an oar in every arm, cut their way through a crab made of
// stars and come face to face with a very smug moon. The answer is in the chest
// the octopus took long ago: hats. Hats for everyone. The moon gives the old one
// back, the captain puts it on at last, and a small crab who has been waiting
// since the cove takes it off him.
//
// Every frame is a pure function of loop time. The scene composes into its own
// 160x64 index buffer and flushes it as plain integer fillRect runs. The cast's
// drawing routines are this module's own copies, so the earlier films stay as
// they were.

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

export const PIRATE_3_DURATION_MS = 34000;
const D = PIRATE_3_DURATION_MS;

export const PIRATE_3_BEATS = Object.freeze({
  creep: 1200, grab: 3000, cheer: 3450, moonDrop: 3600, snag: 4500,
  closeUp: 6300, goggles: 7150, nod: 7650, inhale: 8700, blow: 9800, sail: 11900,
  stars: 15700, snap: 18100, leap: 18900, slash: 19850, moon: 21600, sip: 22900,
  wink: 23550, chest: 24100, shower: 24900, toss: 27300, don: 28150, crab: 28800,
  snip: 29900, finale: 30900, iris: 32500, dark: 33750,
});
const B = PIRATE_3_BEATS;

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

// ---- pixel buffer -------------------------------------------------------

const screen = new Uint8Array(W * H);
const layer = new Int8Array(W * H);
const scratch = new Uint8Array(W * H);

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
  const n = Math.min(480, Math.max(14, Math.round(Math.max(rx, ry) * 7)));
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

// Paint a character on its own sheet, then lay it down inside a keyline.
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

// ---- seabirds -----------------------------------------------------------

function gull(s, x, y, t, f = 1, ink = BG) {
  const flap = Math.round(Math.sin(t / 95 + x * 0.05) * 3);
  line(s, x - 5, y - flap, x - 2, y - 1, ink);
  line(s, x - 2, y - 1, x, y, ink);
  line(s, x, y, x + 2, y - 1, ink);
  line(s, x + 2, y - 1, x + 5, y - flap, ink);
  box(s, x - 1, y, 3, 2, ink);
  s.set(x + 2 * f, y, ink);
}

// ---- the hat ------------------------------------------------------------

// A tricorn with a gold band and a very small skull. `turn` foreshortens it.
function hat(s, x, y, k = 1, turn = 1, tilt = 0) {
  const w = Math.max(0.18, Math.abs(turn));
  const pt = (dx, dy) => [x + dx * k * w, y + dy * k + dx * k * w * tilt];
  poly(s, [pt(-9, -1), pt(-5, -3), pt(-4, -6), pt(0, -8), pt(4, -6), pt(5, -3), pt(9, -1), pt(5, 1), pt(-5, 1)], BG);
  line(s, ...pt(-9, -1), ...pt(-5, 1), HOT);
  line(s, ...pt(-5, 1), ...pt(5, 1), HOT);
  line(s, ...pt(5, 1), ...pt(9, -1), HOT);
  line(s, ...pt(-4, -6), ...pt(0, -8), SOFT);
  line(s, ...pt(0, -8), ...pt(4, -6), SOFT);
  line(s, ...pt(-5, -2), ...pt(5, -2), MID);
  if (w > 0.45) {
    const [sx, sy] = pt(0, -4.5);
    oval(s, sx, sy, 1.4 * k * w, 1.1 * k, GLINT);
    if (k >= 1.4) { s.set(sx - 1, sy, BG); s.set(sx + 1, sy, BG); box(s, sx - 1, sy + 2 * k - 1, 3, 1, GLINT); }
  }
  // A long plume.
  let [px, py] = pt(-5, -5);
  for (let i = 1; i <= 6; i++) {
    const nx = x + (-5 - i * 1.5) * k * w;
    const ny = y + (-5 - Math.sin(i * 0.6) * 2.4 + i * 0.2) * k + (-5 - i) * k * w * tilt;
    line(s, px, py, nx, ny, i < 4 ? GLINT : HOT);
    px = nx;
    py = ny;
  }
}

// ---- the captain --------------------------------------------------------

// Drawn from the soles of his boots. Hands are offsets from the shoulders.
function captain(s, x, y, o = {}) {
  const { k = 1, f = 1, lean = 0, step = 0, hand = [5, 4], off = [-4, 5], sword = null, face = 'grim', sit = false, hatOn = false, t = 0, extra = null, rim = HOT } = o;
  const X = (dx) => x + dx * k * f;
  const Y = (dy) => y + dy * k;
  const L = (a, b, c, d, ink, th = 1) => line(s, X(a), Y(b), X(c), Y(d), ink, Math.max(1, Math.round(th * k)));
  const P = (pts, ink) => poly(s, pts.map(([a, b]) => [X(a), Y(b)]), ink);
  cutout(s, (g) => {
    s = g;
    const hip = sit ? -3 : -6;
    const neck = hip - 7;
    const sx = lean;
    // Boots and breeches.
    if (sit) {
      L(-1, hip, 5, hip + 1, SOFT, 2); L(5, hip + 1, 7, 0, LOW, 2); box(g, X(f > 0 ? 6 : 8), Y(-1), 3 * k, 1.4 * k, MID);
    } else {
      L(-1, hip, -3 - step, 0, LOW, 2); L(1, hip, 3 + step, 0, SOFT, 2);
      P([[-5 - step, -1], [-2 - step, -1], [-2 - step, 0], [-5 - step, 0]], MID);
      P([[2 + step, -1], [6 + step, -1], [6 + step, 0], [2 + step, 0]], MID);
    }
    // Long coat with flaring tails, belt and buckle.
    P([[sx - 3, neck], [sx + 3, neck], [4, hip + 2], [1, hip], [-5 - step * 0.5, hip + 3], [-3, hip]], SOFT);
    L(sx, neck, 1, hip - 1, MID);
    L(-3, hip - 1, 3, hip - 1, BG);
    g.set(X(1), Y(hip - 1), GLINT);
    // Rear arm.
    L(sx - 1, neck + 1, sx + off[0], neck + 1 + off[1], LOW, 1.6);
    g.set(X(sx + off[0]), Y(neck + 1 + off[1]), HOT);
    // The head: bald as an egg and twice as shiny, over a great beard.
    const hx = sx + 1;
    const hy = neck - 4;
    oval(g, X(hx), Y(hy), 3.2 * k, 3.4 * k, HOT);
    oval(g, X(hx - 1), Y(hy - 1.6), 1.2 * k, 0.9 * k, GLINT);
    P([[hx - 2, hy + 1], [hx + 4, hy + 1], [hx + 3, hy + 4], [hx + 1, hy + 6], [hx - 1, hy + 3]], LOW);
    L(hx, hy + 1, hx + 4, hy + 1, SHADE);
    if (face === 'shock') { oval(g, X(hx + 2), Y(hy - 0.5), 1 * k, 1 * k, GLINT); g.set(X(hx + 2), Y(hy - 0.5), BG); oval(g, X(hx + 2.5), Y(hy + 3), 1 * k, 1.2 * k, BG); }
    else { g.set(X(hx + 2), Y(hy - 0.4), BG); L(hx + 1, hy - 1.6, hx + 3, hy - 0.9, BG); if (face === 'grin') L(hx + 1, hy + 2.4, hx + 3, hy + 2, GLINT); }
    // Gold hoop.
    g.set(X(hx - 2), Y(hy + 1), GLINT);
    if (hatOn) hat(g, X(hx), Y(hy - 2.5), k * 0.55);
    // Sword arm.
    const ax = sx + hand[0];
    const ay = neck + 1 + hand[1];
    L(sx + 1, neck + 1, ax, ay, MID, 1.6);
    box(g, X(ax) - (k > 1.3 ? 1 : 0), Y(ay) - (k > 1.3 ? 1 : 0), k > 1.3 ? 3 : 2, k > 1.3 ? 3 : 2, HOT);
    if (sword !== null) cutlass(g, X(ax), Y(ay), Math.atan2(Math.sin(sword), Math.cos(sword) * f), 9 * k);
    if (extra) extra(g, X, Y, ax, ay, neck, hx, hy);
  }, { rim });
}

function cutlass(s, x, y, a, len) {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const nx = -dy;
  const ny = dx;
  line(s, x - dx * 3, y - dy * 3, x, y, LOW);
  line(s, x + nx * 2, y + ny * 2, x - nx * 2, y - ny * 2, MID);
  let px = x + dx;
  let py = y + dy;
  for (let i = 1; i <= 5; i++) {
    const q = i / 5;
    const curve = q * q * len * 0.16;
    const qx = x + dx * len * q + nx * curve;
    const qy = y + dy * len * q + ny * curve;
    line(s, px, py, qx, qy, GLINT);
    if (len > 13 && i < 5) line(s, px + nx, py + ny, qx + nx, qy + ny, HOT);
    px = qx;
    py = qy;
  }
}

// ---- the octopus --------------------------------------------------------

// A tapering limb along a curve, with suckers underneath.
function tentacle(s, a, b, c, thick, ink = MID) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]));
  for (let i = 0; i <= n; i++) {
    const p = i / Math.max(1, n);
    const x = (1 - p) * (1 - p) * a[0] + 2 * (1 - p) * p * b[0] + p * p * c[0];
    const y = (1 - p) * (1 - p) * a[1] + 2 * (1 - p) * p * b[1] + p * p * c[1];
    const r = Math.max(0.5, thick * (1 - p * 0.82));
    oval(s, x, y, r, r, ink);
    if (i % 3 === 1 && r > 1) s.set(x, y + r * 0.5, GLINT);
  }
}

// mood: calm, smug, wink, glare, wide, happy
function octoHead(s, x, y, k, mood, t) {
  oval(s, x, y - 5 * k, 9 * k, 9.5 * k, MID);
  oval(s, x - 1.4 * k, y - 6.4 * k, 6.8 * k, 7 * k, HOT);
  oval(s, x - 4 * k, y - 10 * k, 1.8 * k, 1.3 * k, GLINT);
  for (const [dx, dy] of [[4, -11], [6, -8], [1, -12.4], [7, -4]]) oval(s, x + dx * k, y + dy * k, 0.8 * k, 0.7 * k, SOFT);
  oval(s, x, y + 2 * k, 8 * k, 4 * k, MID);
  const blink = frac(t / 2300) > 0.95;
  for (const side of [-1, 1]) {
    const ex = x + side * 3.6 * k;
    const ey = y - 2 * k;
    const shut = blink || mood === 'happy' || (mood === 'wink' && side > 0);
    if (shut) {
      line(s, ex - 2 * k, ey + (mood === 'happy' ? 0.6 * k : 0), ex, ey - 0.6 * k, BG);
      line(s, ex, ey - 0.6 * k, ex + 2 * k, ey + (mood === 'happy' ? 0.6 * k : 0), BG);
      continue;
    }
    const big = mood === 'wide' ? 1.3 : 1;
    oval(s, ex, ey, 2.4 * k * big, 2.3 * k * big, GLINT);
    oval(s, ex + (mood === 'wide' ? 0 : -0.5 * k), ey + 0.3 * k, (mood === 'wide' ? 0.7 : 1.1) * k, (mood === 'wide' ? 0.8 : 1.3) * k, BG);
    if (mood === 'smug' || mood === 'wink') box(s, ex - 2.6 * k, ey - 2.8 * k, 5.6 * k, 2.2 * k, SOFT);
    if (mood === 'glare') line(s, ex - side * 3 * k, ey - 1.4 * k, ex + side * 3 * k, ey - 3.8 * k, BG, Math.max(1, Math.round(k)));
  }
  const my = y + 2.4 * k;
  if (mood === 'wide') oval(s, x, my + 0.4 * k, 1.3 * k, 1.6 * k, BG);
  else if (mood === 'glare') line(s, x - 2 * k, my + k, x + 2 * k, my + k, BG);
  else { line(s, x - 2.4 * k, my, x, my + 1.2 * k, BG); line(s, x, my + 1.2 * k, x + 2.4 * k, my, BG); }
}

function teacup(s, x, y, k = 1, steam = true, t = 0) {
  poly(s, [[x - 3 * k, y - 2 * k], [x + 3 * k, y - 2 * k], [x + 2 * k, y + 2 * k], [x - 2 * k, y + 2 * k]], GLINT);
  line(s, x - 3 * k, y - 2 * k, x + 3 * k, y - 2 * k, SOFT);
  ring(s, x + 4 * k, y, 1.4 * k, 1.4 * k, GLINT, (i, a) => Math.cos(a) > -0.3);
  box(s, x - 4 * k, y + 2 * k + 1, 8 * k, 1, HOT);
  if (steam) for (let i = 1; i < 7; i++) s.set(x + Math.sin(i * 1.1 - t / 180) * 1.4, y - 2 * k - i * k * 0.8, i < 4 ? HOT : SOFT);
}

// Idle limbs: six curls spreading from under the head.
function skirt(s, x, y, k, t, count = 6, spread = 1) {
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * 2 - 1;
    const sway = Math.sin(t / 330 + i * 1.7) * 2.4 * k;
    tentacle(s, [x + u * 6 * k, y + 2 * k], [x + u * 15 * k * spread, y + 10 * k + sway], [x + u * 20 * k * spread + sway, y + 4 * k - Math.abs(sway)], 2.6 * k, i % 2 ? SOFT : MID);
  }
}

// ---- ships --------------------------------------------------------------

// Hull sits with its waterline at y. `f` is the way the bow points.
function ship(s, x, y, k, f, t, { flag = 'skull', holes = 0, sails = true, keyline = BG, canvas = SOFT } = {}) {
  cutout(s, (g) => {
    const X = (dx) => x + dx * k * f;
    const Y = (dy) => y + dy * k;
    const L = (a, b, c, d, ink, th = 1) => line(g, X(a), Y(b), X(c), Y(d), ink, th);
    const P = (pts, ink) => poly(g, pts.map(([a, b]) => [X(a), Y(b)]), ink);
    // Masts and yards.
    for (const [mx, top] of [[-9, -34], [9, -29]]) {
      L(mx, -8, mx, top, LOW, k > 0.7 ? 2 : 1);
      if (!sails) continue;
      for (const [dy, half, tall] of [[top + 4, 8, 8], [top + 14, 11, 9]]) {
        const belly = 2 + wave(t, 33, mx * 0.03 + dy * 0.02) * 1.2;
        P([[mx - half, dy], [mx + half, dy], [mx + half - 1 + belly, dy + tall * 0.55], [mx + half - 2, dy + tall], [mx - half + 2, dy + tall], [mx - half + 1 + belly, dy + tall * 0.55]], canvas);
        L(mx - half + 3, dy + 1, mx - half + 3 + belly, dy + tall - 1, canvas + 1);
        L(mx + 2 + belly * 0.6, dy + 1, mx + 2 + belly * 0.6, dy + tall - 1, canvas - 1);
        L(mx - half - 1, dy, mx + half + 1, dy, canvas + 1);
        for (let h = 0; h < holes; h++) {
          if ((h + (mx > 0 ? 1 : 0) + (tall % 2)) % 2) continue;
          oval(g, X(mx - 4 + h * 4), Y(dy + 4), 2 * k, 2 * k, BG);
        }
      }
    }
    // Rigging and bowsprit.
    L(-9, -33, -23, -9, SHADE); L(9, -28, 27, -13, SHADE); L(-9, -33, 9, -28, SHADE);
    L(19, -8, 29, -14, LOW);
    // Hull with a high stern castle.
    P([[-24, -14], [-15, -14], [-14, -9], [14, -9], [24, -11], [19, -1], [14, 2], [-16, 2], [-22, -3]], LOW);
    P([[-21, -4], [20, -4], [15, 1], [-17, 1]], SHADE);
    L(-24, -14, -15, -14, HOT); L(-14, -9, 14, -9, HOT); L(14, -9, 24, -11, HOT);
    L(-22, -6, 21, -6, MID);
    for (const px of [-11, -3, 5, 13]) { box(g, X(px) - 1, Y(-4), Math.max(1, 3 * k), Math.max(1, 2.4 * k), BG); g.set(X(px), Y(-3), MID); }
    for (const px of [-21, -18]) box(g, X(px), Y(-12), Math.max(1, 2 * k), Math.max(1, 2 * k), wave(t, 41, px * 0.1) > -0.5 ? GLINT : HOT);
    // Flag on the mainmast.
    const wag = (i) => Math.sin(i * 0.8 - t / 110) * (i / 6);
    for (let i = 0; i < 11; i++) L(-9 - i, -41 + wag(i), -9 - i, -35 + wag(i), BG);
    for (let i = 0; i < 11; i++) { g.set(X(-9 - i), Y(-41 + wag(i)), MID); g.set(X(-9 - i), Y(-35 + wag(i)), MID); }
    L(-9, -41, -9, -34, LOW);
    const fx = X(-14);
    const fy = Y(-38 + wag(5));
    if (flag === 'octo') {
      oval(g, fx, fy - 0.5, 2 * k, 1.8 * k, GLINT);
      for (const u of [-2, 0, 2]) line(g, fx + u * k, fy + k, fx + u * 1.5 * k, fy + 3 * k, GLINT);
    } else {
      oval(g, fx, fy - 1, 1.6 * k, 1.4 * k, GLINT);
      line(g, fx - 3 * k, fy + 2 * k, fx + 3 * k, fy + k, GLINT);
      line(g, fx - 3 * k, fy + k, fx + 3 * k, fy + 2 * k, GLINT);
    }
  }, { edge: keyline });
}

// ---- effects ------------------------------------------------------------

function spark(s, x, y, age, size = 1) {
  if (age < 0 || age > 340) return;
  const p = age / 340;
  const r = 3 + easeOut(p) * 9 * size;
  if (p < 0.3) oval(s, x, y, 2.4 * size, 2.4 * size, GLINT);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + x;
    const reach = r * (i % 2 ? 1 : 0.65);
    line(s, x + Math.cos(a) * reach * 0.55, y + Math.sin(a) * reach * 0.55, x + Math.cos(a) * reach, y + Math.sin(a) * reach, p < 0.45 ? GLINT : p < 0.75 ? HOT : MID);
  }
}

// ---- the moon -------------------------------------------------------------

// The crescent that started the trouble.
function crescent(s, x, y, r, { face = null } = {}) {
  ring(s, x, y, r + 4, r + 4, SHADE, (i) => i % 3 === 0);
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      if (i * i + j * j > r * r + r * 0.6) continue;
      if ((i - r * 0.55) ** 2 + (j + r * 0.2) ** 2 < r * r * 0.78) continue;
      s.set(x + i, y + j, i < -r * 0.62 ? GLINT : HOT);
    }
  }
  if (face) {
    const ex = x - r * 0.58;
    if (face === 'wink') line(s, ex - 2, y - 1, ex + 1, y, BG);
    else box(s, ex - 1, y - 2, 2, 3, BG);
    line(s, ex - 2, y + r * 0.35, ex + 1, y + r * 0.48, BG);
  }
}

// The crescent comes down fishing, and goes home with a catch.
export function hookAt(t) {
  const drop = ease(t, B.moonDrop, B.snag);
  const x = path([[B.moonDrop, 134], [B.snag, 85], [B.snag + 300, 85], [B.closeUp - 150, 142]], t);
  const y = path([[B.moonDrop, 9], [B.snag, 8], [B.snag + 300, 8], [B.closeUp - 150, -28]], t);
  return { x, y, drop };
}

export const heldHatAt = (t) => (t < B.grab ? 'whale' : t < B.snag ? 'captain' : 'moon');

// ---- the little crab ------------------------------------------------------

function crab(s, x, y, k, t, { wearing = false, up = false, blink = false } = {}) {
  cutout(s, (g) => {
    const scuttle = Math.sin(t / 55);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const lift = Math.round(scuttle * (i % 2 ? 1 : -1) * side);
        line(g, x + side * 4 * k, y - k + i * k, x + side * (8 + i) * k, y + (i - 1) * k + lift, MID);
        line(g, x + side * (8 + i) * k, y + (i - 1) * k + lift, x + side * (9 + i) * k, y + (i + 2) * k + lift, MID);
      }
      const raised = up && side > 0;
      const cx = x + side * 10 * k;
      const cy = y - (raised ? 10 + scuttle : 4) * k;
      line(g, x + side * 5 * k, y - 2 * k, cx, cy, HOT, 2);
      oval(g, cx + side * k, cy - k, 2.8 * k, 2.4 * k, HOT);
      line(g, cx + side * k, cy - k, cx + side * 3 * k, cy - 3.5 * k, BG, Math.max(1, Math.round(k * 0.8)));
    }
    oval(g, x, y, 6.5 * k, 3.8 * k, HOT);
    oval(g, x, y + 1.4 * k, 5 * k, 2 * k, MID);
    oval(g, x - 2.5 * k, y - 1.6 * k, 1.6 * k, 0.9 * k, GLINT);
    for (const side of [-1, 1]) {
      const ex = x + side * 2.6 * k;
      line(g, ex, y - 3 * k, ex, y - 5 * k, MID, Math.max(1, Math.round(k * 0.7)));
      if (blink && side > 0) line(g, ex - 1.4 * k, y - 5.5 * k, ex + 1.4 * k, y - 5.5 * k, GLINT);
      else { oval(g, ex, y - 5.8 * k, 1.7 * k, 1.7 * k, GLINT); g.set(ex, y - 5.8 * k, BG); if (k > 1.5) g.set(ex + 1, y - 5.8 * k, BG); }
    }
    line(g, x - 2 * k, y + 0.5 * k, x, y + 1.6 * k, BG);
    line(g, x, y + 1.6 * k, x + 2 * k, y + 0.5 * k, BG);
    if (wearing) hat(g, x, y - 8.4 * k, 0.7 * k, 1, -0.1);
  }, { rim: GLINT });
}

// ---- night sea and the whale ----------------------------------------------

function nightSky(s, t, scroll = 0) {
  const bands = [[0, BG], [20, DEEP], [40, SHADE], [55, LOW]];
  for (let y = 0; y < H; y++) {
    let b = 0;
    while (b + 1 < bands.length && y >= bands[b + 1][0]) b++;
    const next = bands[b + 1];
    for (let x = 0; x < W; x++) s.buf[y * W + x] = next && y >= next[0] - 2 && (x + y) % 2 === 0 ? next[1] : bands[b][1];
  }
  for (let i = 0; i < 70; i++) {
    const y = ((noise(i, 3) * H + scroll * (0.25 + (i % 3) * 0.12)) % H + H) % H;
    if (wave(t, 13 + (i % 9), noise(i, 4)) > -0.35) {
      s.set(noise(i, 2) * W, y, i % 6 === 0 ? GLINT : i % 2 ? MID : SOFT);
      if (i % 17 === 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.set(noise(i, 2) * W + dx, y + dy, SOFT);
    }
  }
}

function cloud(s, x, y, w, ink = SHADE) {
  oval(s, x, y, w, w * 0.18, ink);
  oval(s, x - w * 0.35, y - w * 0.12, w * 0.4, w * 0.2, ink);
  oval(s, x + w * 0.2, y - w * 0.18, w * 0.45, w * 0.22, ink);
  line(s, x - w * 0.65, y - w * 0.28, x - w * 0.15, y - w * 0.32, ink + 1);
  line(s, x + w * 0.02, y - w * 0.39, x + w * 0.4, y - w * 0.38, ink + 1);
}

export const whaleTop = (x) => 44 - 7 * Math.exp(-(((x - 106) / 50) ** 2)) + 8 * Math.exp(-(((x - 8) / 26) ** 2));

function whale(s, t, dy, swell = 0, shut = false) {
  cutout(s, (g) => {
    const fy = Math.round(wave(t, 17) * 2);
    poly(g, [[8, 55 + dy], [4, 37 + dy + fy], [-6, 29 + dy + fy], [9, 33 + dy + fy], [14, 39 + dy + fy], [17, 32 + dy + fy], [28, 28 + dy + fy], [20, 39 + dy + fy], [18, 55 + dy]], LOW);
    for (let x = 6; x < 157; x++) {
      const nose = x > 138 ? ((x - 138) / 19) ** 2 * 18 : 0;
      const top = Math.round(whaleTop(x) + nose - swell * 7 * Math.exp(-(((x - 100) / 50) ** 2))) + dy;
      for (let y = Math.max(0, top); y < H; y++) {
        const d = y - top;
        const groove = y - dy - (59 - Math.round(((x - 124) / 36) ** 2 * 4));
        g.set(x, y, d === 0 ? HOT : d < 2 ? MID : d < 6 ? LOW : x > 82 && x < 148 && groove > 1 && groove % 3 === 0 ? SOFT : SHADE);
      }
    }
    for (let i = 0; i < 20; i++) {
      const x = 20 + noise(i, 81) * 100;
      g.set(x, whaleTop(x) + 4 + noise(i, 82) * 11 + dy, i % 3 ? SOFT : MID);
    }
    for (let x = 90; x < 154; x++) g.set(x, 60 - Math.round(((x - 124) / 36) ** 2 * 4) + dy - (x > 146 ? x - 146 : 0), BG);
  });
  const ex = 134;
  const ey = 51 + dy;
  oval(s, ex, ey, 6, 5, LOW);
  if (shut) { line(s, ex - 4, ey, ex, ey + 2, GLINT); line(s, ex, ey + 2, ex + 4, ey, GLINT); }
  else { oval(s, ex, ey, 4, 3.4, GLINT); oval(s, ex + 1, ey - 0.6, 1.8, 2, BG); }
  line(s, ex - 7, ey - 6, ex + 5, ey - 7, MID);
}

function waterline(s, t, y) {
  box(s, 0, y, W, H - y, DEEP);
  for (let x = 0; x < W; x++) {
    const crest = y + Math.round(wave(t, 23, x * 0.031));
    box(s, x, crest, 1, 2, SOFT);
    if (wave(t, 41, x * 0.083) + wave(t, 19, x * 0.19) > 0.8) s.set(x, crest - 1, HOT);
  }
}

// ---- act 1: a quiet night, briefly ----------------------------------------

export function creeperAt(t) {
  const x = path([[B.creep, 40], [2000, 56], [2200, 56], [B.grab - 150, 68]], t);
  const hop = t >= B.cheer && t < B.snag ? Math.abs(Math.sin((t - B.cheer) / 150)) * 3 : 0;
  return { x, y: Math.round(whaleTop(x)) + 1 - hop };
}

function drawWhaleNight(s, t) {
  nightSky(s, t);
  const h = hookAt(t);
  const snagged = t >= B.snag;
  crescent(s, h.x, h.y, 11, { face: snagged && t < B.snag + 600 ? 'wink' : 'smug' });
  cloud(s, 24 + wave(t, 3) * 6, 12, 20, DEEP);
  whale(s, t, 0, 0, t < B.snag + 350);
  waterline(s, t, 62);
  const c = creeperAt(t);
  // The hat, resting on the highest part of a sleeping whale.
  const nap = heldHatAt(t);
  if (nap === 'whale') cutout(s, (g) => hat(g, 90, whaleTop(90) - 1, 1.15), { edge: GLINT });
  // The octopus dozes beside the teapot, then does not.
  const ox = 122;
  const oy = Math.round(whaleTop(ox)) - 5;
  cutout(s, (g) => {
    skirt(g, ox, oy, 0.55, t, 4, 0.8);
    octoHead(g, ox, oy - 2, 0.86, t < B.grab + 200 ? 'happy' : snagged ? 'glare' : 'wide', t);
    oval(g, 142, Math.round(whaleTop(138)) - 1, 3.4, 2.8, GLINT);
    line(g, 145, whaleTop(138) - 1, 148, whaleTop(138) - 4, GLINT);
  }, { rim: GLINT });
  if (t < B.grab) for (let i = 0; i < 3; i++) {
    const q = frac(t / 1500 + i / 3);
    const zx = ox + 10 + q * 14;
    const zy = oy - 14 - q * 14;
    const r = 1 + Math.round(q * 1.5);
    line(s, zx - r, zy - r, zx + r, zy - r, HOT); line(s, zx + r, zy - r, zx - r, zy + r, HOT); line(s, zx - r, zy + r, zx + r, zy + r, HOT);
  }
  const lifting = ease(t, B.grab - 200, B.cheer);
  const sneaking = t > B.creep && t < B.grab - 200;
  captain(s, c.x, c.y, {
    k: 1.3, rim: GLINT, lean: sneaking ? 3 : 1, step: sneaking ? Math.round(Math.sin(t / 90) * 2) : 1,
    hand: snagged ? [7, -2] : [lerp(6, 5, lifting), lerp(2, -8, lifting)],
    off: sneaking ? [6, 1] : t >= B.cheer && !snagged ? [-6, -5] : [-4, 5],
    face: snagged ? 'shock' : t >= B.cheer ? 'grin' : 'grim', t,
  });
  if (nap === 'captain') {
    const p = ease(t, B.grab, B.cheer);
    const hy = lerp(whaleTop(90) - 1, c.y - 27, p);
    cutout(s, (g) => hat(g, lerp(90, 82, p), hy, 1.15), { edge: GLINT });
    if (t > B.cheer) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t / 500;
      line(s, 82 + Math.cos(a) * 14, hy - 4 + Math.sin(a) * 10, 82 + Math.cos(a) * 19, hy - 4 + Math.sin(a) * 14, HOT);
    }
  }
  if (nap === 'moon') {
    // Horn, line and catch.
    const hx = h.x + 2 + Math.sin((t - B.snag) / 170) * 3;
    const hy = h.y + 22;
    line(s, h.x + 2, h.y + 9, hx, hy - 7, MID);
    cutout(s, (g) => hat(g, hx, hy, 1.15, 1, Math.sin((t - B.snag) / 170) * 0.25), { edge: GLINT });
  } else if (t > B.moonDrop) {
    line(s, h.x + 2, h.y + 9, h.x + 2, h.y + 9 + h.drop * 7, MID);
    ring(s, h.x + 1, h.y + 11 + h.drop * 7, 2, 2, HOT, (i, a) => Math.sin(a) > -0.2);
  }
  spark(s, 85, 25, t - B.snag, 1);
  if (t >= B.snag + 150 && t < B.snag + 800) { box(s, c.x - 16, c.y - 24, 2, 5, GLINT); box(s, c.x - 16, c.y - 18, 2, 2, GLINT); }
}

// ---- act 2: an understanding ----------------------------------------------

export const nodAt = (t) => (t > B.nod && t < B.nod + 550 ? Math.sin(span(t, B.nod, B.nod + 550) * TAU) * 2.5 : 0);

function drawResolve(s, t) {
  s.buf.fill(BG);
  const slideA = easeOut(span(t, B.closeUp, B.closeUp + 280));
  const slideB = easeOut(span(t, B.closeUp + 380, B.closeUp + 660));
  // Speed lines behind each of them, running opposite ways.
  for (let i = 0; i < 44; i++) {
    const y = noise(i, 11) * H;
    const x = ((noise(i, 12) * 220 + (t / 4) * (i % 2 ? 1 : -1)) % 220 + 220) % 220 - 30;
    box(s, x, y, 8 + noise(i, 14) * 20, 1, i % 3 ? DEEP : SHADE);
  }
  const cx = Math.round(lerp(-60, 36, slideA));
  const cy = 27 + Math.round(nodAt(t));
  cutout(s, (g) => {
    oval(g, cx - 30, cy + 7, 5, 7, MID);
    oval(g, cx, cy, 30, 28, MID);
    oval(g, cx - 2, cy - 2, 27, 25, HOT);
    oval(g, cx - 12, cy - 19, 8, 3.5, GLINT);
    ring(g, cx - 31, cy + 16, 3, 3, GLINT);
    poly(g, [[cx - 28, cy + 15], [cx, cy + 19], [cx + 28, cy + 15], [cx + 22, cy + 42], [cx - 22, cy + 42]], LOW);
    for (let i = -24; i <= 24; i += 4) line(g, cx + i, cy + 24 + Math.abs(i) / 6, cx + i, cy + 38, SHADE);
    line(g, cx - 16, cy + 20, cx - 2, cy + 17, SOFT, 2);
    line(g, cx + 2, cy + 17, cx + 16, cy + 20, SOFT, 2);
    oval(g, cx, cy + 13, 4, 4, MID);
  });
  // In each eye, the moon, wearing it.
  for (const side of [-1, 1]) {
    const ex = cx + side * 13;
    oval(s, ex, cy + 3, 10, 7, GLINT);
    oval(s, ex, cy + 3, 6.5, 6, BG);
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 10 && (i - 2) ** 2 + (j + 1) ** 2 > 7) s.set(ex - 1 + i, cy + 5 + j, HOT);
    box(s, ex - 4, cy, 6, 1, GLINT); box(s, ex - 2, cy - 2, 3, 2, GLINT); s.set(ex - 5, cy - 1, GLINT);
    line(s, ex - side * 11, cy - 2, ex + side * 10, cy - 11, BG, 3);
  }
  const ox = Math.round(lerp(220, 121, slideB));
  const oy = 43 + Math.round(nodAt(t - 280));
  cutout(s, (g) => {
    octoHead(g, ox, oy, 2.7, t < B.nod + 750 ? 'glare' : 'wink', t);
    // Flying goggles, snapped down.
    const down = ease(t, B.goggles, B.goggles + 220);
    const gy = lerp(oy - 38, oy - 6, down);
    line(g, ox - 25, gy, ox + 25, gy, LOW, 3);
    for (const side of [-1, 1]) {
      ring(g, ox + side * 10, gy, 9, 8, SOFT);
      ring(g, ox + side * 10, gy, 8, 7, GLINT);
      line(g, ox + side * 10 - 5, gy - 2, ox + side * 10 - 2, gy - 5, GLINT);
    }
  }, { rim: GLINT });
  // The torn seam between the two panels.
  for (let y = 0; y < H; y++) {
    const x = 80 + Math.round((32 - y) * 0.2) + (y % 7 < 3 ? 1 : -1);
    box(s, x - 1, y, 4, 1, BG);
    box(s, x, y, 2, 1, slideB > 0.9 ? GLINT : LOW);
  }
  if (t >= B.goggles + 220 && t < B.goggles + 560) spark(s, 138, 31, t - B.goggles - 220, 0.8);
}

// ---- act 3: going up -------------------------------------------------------

export function liftAt(t) {
  const swell = ease(t, B.inhale, B.blow - 80) * (1 - span(t, B.blow, B.blow + 160));
  const p = span(t, B.blow, B.sail);
  return { swell, alt: p * p * (3 - 2 * p) };
}

export function launchShipAt(t) {
  const x = 76 + (t >= B.blow ? Math.sin((t - B.blow) / 130) * 2 : 0);
  const y = path([[B.inhale, whaleTop(76) - 1], [B.blow - 120, whaleTop(76) - 8], [B.blow, whaleTop(76) - 8], [B.blow + 700, 40], [B.sail, 34]], t);
  return { x, y };
}

function drawLaunch(s, t) {
  const { swell, alt } = liftAt(t);
  nightSky(s, t, alt * 190);
  const dy = Math.round(alt * 130);
  crescent(s, 138, 14, 7);
  cutout(s, (g) => hat(g, 138, 7 + wave(t, 40) * 1.2, 0.45), { edge: GLINT });
  if (dy < 40) { whale(s, t, dy, swell, swell > 0.3); waterline(s, t, 62 + dy); }
  for (let i = 0; i < 11; i++) {
    const y = noise(i, 21) * -190 - 5 + alt * 270;
    if (y > -14 && y < 80) cloud(s, noise(i, 22) * W, y, 12 + noise(i, 23) * 18, i % 2 ? SHADE : LOW);
  }
  const rising = t >= B.blow;
  const p = launchShipAt(t);
  if (rising) {
    // The spout: a column a whole ship can ride.
    const root = Math.round(whaleTop(78)) + dy - 4;
    for (let i = 0; i < 240; i++) {
      const q = frac(noise(i, 25) + t / 330);
      const u = noise(i, 26) * 2 - 1;
      const y = lerp(root, p.y, q);
      const spread = 5 + (1 - q) * 4 + (q > 0.85 ? (q - 0.85) * 150 : 0);
      if (y < H) line(s, p.x + u * spread, y, p.x + u * spread, y + 3, Math.abs(u) < 0.3 ? GLINT : i % 2 ? HOT : MID);
    }
  }
  ship(s, p.x, p.y, 0.85, 1, t);
  captain(s, p.x + 15, p.y - 9, { k: 0.85, rim: GLINT, hand: [6, rising ? -5 : 3], sword: rising ? -1.1 : null, face: rising ? 'grin' : 'grim', t });
  cutout(s, (g) => { skirt(g, p.x - 14, p.y - 14, 0.42, t, 4); octoHead(g, p.x - 14, p.y - 15, 0.62, rising ? 'wide' : 'calm', t); }, { rim: GLINT });
  if (alt > 0.1 && alt < 0.92) for (let i = 0; i < 24; i++) {
    const x = noise(i, 27) * W;
    if (Math.abs(x - p.x) < 32) continue;
    const y = frac(noise(i, 28) + t / 260) * 90 - 20;
    line(s, x, y, x, y + 7 + noise(i, 29) * 9, i % 3 ? LOW : MID);
  }
}

// ---- act 4: rowing the sky -------------------------------------------------

export function skyShipAt(t) {
  return {
    x: path([[B.sail, 76], [B.sail + 1300, 64], [B.stars, 70], [B.stars + 1100, 34]], t),
    y: path([[B.sail, 34], [B.sail + 800, 38], [B.stars, 38], [B.stars + 1100, 43]], t) + wave(t, 21) * 2,
  };
}

// The ship, with an oar in every available arm.
function skyShip(s, t, x, y, { speed = 1, passenger = true, mood = 'calm', dim = false } = {}) {
  // Three oars a side, each gripped over the rail and swept in turn.
  const oar = (i, behind) => {
    const phase = (t / 150) * speed + i * 1.9 + (behind ? 1 : 0);
    const root = x - 11 + i * 13 + (behind ? 5 : 0);
    const gx = root + Math.cos(phase) * 2;
    const gy = y - 5 + Math.sin(phase);
    const bx = root - 5 - Math.cos(phase) * 8;
    const by = y + 11 + Math.max(-3, Math.sin(phase) * 3);
    cutout(s, (g) => {
      line(g, gx + 2, gy - 3, bx, by, behind ? SOFT : GLINT);
      oval(g, bx - 1, by + 1, 3, 1.6, behind ? MID : HOT);
      if (!behind) tentacle(g, [x - 13 + i * 3, y - 10], [(x - 13 + gx) / 2, y - 14 + i * 3], [gx, gy], 1.4, MID);
    });
  };
  for (let i = 0; i < 3; i++) oar(i, true);
  ship(s, x, y, 0.85, 1, t, { canvas: dim ? LOW : SOFT, sails: !dim });
  for (let i = 0; i < 3; i++) oar(i, false);
  cutout(s, (g) => octoHead(g, x - 15, y - 14, 0.68, mood, t), { rim: GLINT });
  if (passenger) captain(s, x + 15, y - 9, { k: 0.85, rim: GLINT, hand: [6, -1], sword: -0.5, face: 'grim', t });
}

function skyway(s, t, travel) {
  nightSky(s, t);
  for (let i = 0; i < 12; i++) {
    const depth = i % 3;
    const x = (((noise(i, 31) * 260 - travel * (0.03 + depth * 0.035)) % 240) + 240) % 240 - 40;
    const y = depth === 2 ? 61 + noise(i, 32) * 7 : 28 + noise(i, 32) * 30;
    cloud(s, x, y, 12 + depth * 7, depth === 0 ? DEEP : depth === 1 ? SHADE : LOW);
  }
}

function drawSail(s, t) {
  skyway(s, t, t - B.sail);
  const near = span(t, B.sail, B.stars);
  const r = Math.round(7 + near * 5);
  crescent(s, 140, 18, r, { face: 'smug' });
  cutout(s, (g) => hat(g, 140, 18 - r - 1, 0.45 + near * 0.3), { edge: GLINT });
  const p = skyShipAt(t);
  skyShip(s, t, p.x, p.y);
  // The gull, who has opinions, flies alongside.
  gull(s, p.x + 52 + Math.sin(t / 420) * 7, 31 + Math.sin(t / 260) * 4, t, 1, GLINT);
  // Flying fish leap between the clouds.
  for (let i = 0; i < 3; i++) {
    const q = span(t, B.sail + 500 + i * 900, B.sail + 1900 + i * 900);
    if (q <= 0 || q >= 1) continue;
    const x = 172 - q * 195;
    const y = 70 - Math.sin(q * Math.PI) * (28 + i * 8);
    const tilt = Math.cos(q * Math.PI) * 3;
    cutout(s, (g) => {
      oval(g, x, y, 5, 2.2, HOT);
      poly(g, [[x + 4, y], [x + 9, y - 3 + tilt], [x + 9, y + 3 + tilt]], MID);
      poly(g, [[x - 1, y - 1], [x + 4, y - 7], [x + 3, y - 1]], GLINT);
      g.set(x - 3, y - 1, BG);
    });
  }
  for (let i = 0; i < 14; i++) {
    const x = (((noise(i, 33) * 220 - (t - B.sail) * 0.16) % 200) + 200) % 200 - 20;
    box(s, x, noise(i, 34) * 60, 5 + noise(i, 35) * 9, 1, i % 3 ? LOW : SOFT);
  }
}

// ---- act 5: the crab in the stars ------------------------------------------

// Points of the constellation, around its own centre. Its claws reach left.
const STAR_POINTS = [
  [-11, 0], [-6, -8], [6, -9], [15, -3], [15, 5], [6, 10], [-6, 8],
  [-6, -15], [-11, -19], [6, -16], [11, -20],
  [-20, -5], [-27, -14], [-35, -11], [-37, -22], [-25, -23],
  [-21, 9], [-29, 15], [-38, 11], [-37, 23], [-25, 22],
  [24, -11], [33, -5], [26, 0], [37, 7], [25, 11], [31, 21], [10, 17], [14, 26],
];
const STAR_LINES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [1, 7], [2, 9], [7, 8], [9, 10],
  [0, 11], [11, 12], [12, 13], [13, 14], [15, 12],
  [0, 16], [16, 17], [17, 18], [18, 19], [20, 17],
  [3, 21], [21, 22], [3, 23], [23, 24], [4, 25], [25, 26], [5, 27], [27, 28],
];

export const constellationAt = (t) => ({
  form: span(t, B.stars + 150, B.stars + 1700),
  burst: span(t, B.slash, B.slash + 1100),
  x: path([[B.stars, 114], [B.snap - 350, 114], [B.snap, 94], [B.snap + 400, 114]], t),
  y: 31 + wave(t, 26) * 2,
});

function drawConstellation(s, t) {
  const c = constellationAt(t);
  if (c.form <= 0 || c.burst >= 1) return;
  const snapping = t >= B.snap - 600 && t < B.slash;
  const at = (i) => {
    const [px, py] = STAR_POINTS[i];
    let x = c.x + px;
    let y = c.y + py;
    // Claws open and shut.
    const gape = snapping ? Math.abs(Math.sin(t / 90)) * 5 : Math.sin(t / 240) * 1.5;
    if (i === 14 || i === 19) y += i === 14 ? -gape : gape;
    if (i === 15 || i === 20) y += i === 15 ? gape * 0.4 : -gape * 0.4;
    if (c.burst > 0) {
      const a = Math.atan2(py, px) + (noise(i, 41) - 0.5);
      const d = easeOut(c.burst) * (35 + noise(i, 42) * 70);
      x += Math.cos(a) * d;
      y += Math.sin(a) * d * 0.7 + c.burst * c.burst * 16;
    }
    return [x, y];
  };
  const drawn = c.form * STAR_LINES.length;
  if (c.burst < 0.12) STAR_LINES.forEach(([a, b], n) => {
    const p = clamp01(drawn - n);
    if (p <= 0) return;
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    line(s, ax, ay, lerp(ax, bx, p), lerp(ay, by, p), c.form >= 1 ? MID : HOT);
  });
  STAR_POINTS.forEach((_, i) => {
    if (c.form * STAR_POINTS.length * 1.3 < i) return;
    const [x, y] = at(i);
    if (c.burst > 0) {
      const a = Math.atan2(y - c.y, x - c.x);
      for (let k = 1; k < 10; k++) s.set(x - Math.cos(a) * k, y - Math.sin(a) * k, k < 3 ? HOT : k < 6 ? SOFT : LOW);
    }
    oval(s, x, y, 1, 1, GLINT);
    const flare = wave(t, 37 + (i % 7), noise(i, 43)) > 0.65 ? 3 : 2;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.set(x + dx * flare, y + dy * flare, HOT);
  });
  // Two furious eyes on stalks light once it is whole.
  if (c.form >= 1 && c.burst === 0) for (const side of [-1, 1]) {
    const ex = c.x + side * 8.5;
    const ey = c.y - 19.5;
    oval(s, ex, ey, 3.4, 3, GLINT);
    box(s, ex - 2, ey, 2, 2, BG);
    line(s, ex - side * 4, ey - 1, ex + side * 3, ey - 5, MID);
  }
  if (c.form >= 1 && c.burst === 0) { line(s, c.x - 4, c.y + 3, c.x, c.y + 1, HOT); line(s, c.x, c.y + 1, c.x + 4, c.y + 3, HOT); }
}

export function leaperAt(t) {
  const x = path([[B.leap, 49], [B.slash - 300, 74], [B.slash + 130, 138], [B.slash + 700, 120], [B.moon - 100, 49]], t);
  const y = path([[B.leap, 34], [B.leap + 450, 24], [B.slash - 300, 34], [B.slash + 130, 48], [B.slash + 700, 26], [B.moon - 100, 34]], t);
  return { x, y };
}

function drawStars(s, t) {
  skyway(s, t, (B.stars - B.sail) + (t - B.stars) * 0.25);
  const p = skyShipAt(t);
  drawConstellation(s, t);
  const airborne = t >= B.leap && t < B.moon - 100;
  skyShip(s, t, p.x, p.y, { speed: 0.5, passenger: !airborne, mood: t < B.slash ? 'wide' : 'happy' });
  if (airborne) {
    const l = leaperAt(t);
    const cut = t >= B.slash - 300 && t < B.slash + 300;
    for (let k = 1; k <= 4; k++) { const g = leaperAt(Math.max(B.leap, t - k * 45)); oval(s, g.x, g.y - 8, 4 - k * 0.6, 6 - k, k < 3 ? SOFT : LOW); }
    captain(s, l.x, l.y, { k: 1.15, rim: GLINT, lean: 3, step: 3, hand: cut ? [8, 1] : [3, -6], off: [-6, 0], sword: cut ? 0.2 : -1.5, face: 'grin', t });
  }
  // One stroke right through the middle.
  const age = t - B.slash;
  if (age > -130 && age < 420) {
    const reach = span(t, B.slash - 130, B.slash + 40);
    const fade = span(t, B.slash + 140, B.slash + 420);
    line(s, 62 + fade * 90, 8 + fade * 40, 62 + reach * 90, 8 + reach * 40, GLINT, Math.max(1, Math.round((1 - fade) * 4)));
  }
  spark(s, 110, 30, age - 20, 1.8);
  spark(s, 128, 16, age - 220, 1);
  spark(s, 90, 46, age - 340, 1);
  if (t >= B.stars + 1800 && t < B.stars + 2300) { box(s, 54, 6, 2, 5, GLINT); box(s, 54, 12, 2, 2, GLINT); }
}

// ---- act 6: the moon, in person --------------------------------------------

export const moonMood = (t) => (t < B.sip ? 'smug' : t < B.wink ? 'sip' : t < B.chest ? 'wink' : t < B.shower + 500 ? 'curious' : t < B.toss ? 'delight' : 'happy');

export function bigMoonAt(t) {
  const arrive = easeOut(span(t, B.moon, B.moon + 800));
  return { x: Math.round(lerp(215, 118, arrive)), y: Math.round(39 + wave(t, 16) * 1.5), r: 28 };
}

function moonFace(s, t) {
  const m = bigMoonAt(t);
  const mood = moonMood(t);
  const { x, y, r } = m;
  ring(s, x, y, r + 9, r + 9, DEEP, (i) => i % 2 === 0);
  ring(s, x, y, r + 5, r + 5, SHADE, (i) => i % 3 !== 0);
  cutout(s, (g) => {
    oval(g, x, y, r, r, MID);
    oval(g, x - 2, y - 2, r - 3, r - 3, HOT);
    oval(g, x - 13, y - 14, 7, 4, GLINT);
    for (const [dx, dy, rr] of [[17, -9, 4], [-20, 9, 3], [12, 19, 5], [-6, 22, 2], [21, 7, 2]]) { oval(g, x + dx, y + dy, rr, rr * 0.75, MID); line(g, x + dx - rr + 1, y + dy + rr * 0.5, x + dx + rr - 1, y + dy + rr * 0.5, GLINT); }
    for (const side of [-1, 1]) {
      const ex = x + side * 10 - 3;
      const ey = y - 5;
      const shut = mood === 'sip' || mood === 'happy' || (mood === 'wink' && side > 0);
      if (shut) {
        line(g, ex - 5, ey + 1, ex, ey - 2, BG, 2);
        line(g, ex, ey - 2, ex + 5, ey + 1, BG, 2);
      } else {
        const big = mood === 'delight' || mood === 'curious' ? 1.2 : 1;
        oval(g, ex, ey, 5.5 * big, 4.5 * big, GLINT);
        oval(g, ex - 2, ey + 0.5, 2.2, 2.6, BG);
        g.set(ex - 3, ey - 1, GLINT);
        if (mood === 'smug' || mood === 'wink') { box(g, ex - 7, ey - 6, 15, 4, MID); line(g, ex - 6, ey - 2, ex + 6, ey - 2, BG); }
        if (mood === 'curious' && side < 0) line(g, ex - 5, ey - 9, ex + 5, ey - 7, BG);
      }
    }
    line(g, x - 2, y - 3, x - 7, y + 5, MID, 2);
    line(g, x - 7, y + 6, x - 2, y + 6, MID);
    const my = y + 13;
    if (mood === 'delight') { oval(g, x - 4, my + 1, 9, 6, BG); oval(g, x - 4, my + 4, 5, 2.4, SOFT); box(g, x - 11, my - 4, 15, 2, HOT); }
    else if (mood === 'curious') oval(g, x - 5, my, 3, 3, BG);
    else { line(g, x - 14, my - 1, x - 7, my + 3, BG, 2); line(g, x - 7, my + 3, x + 7, my - 3, BG, 2); }
    if (mood === 'happy' || mood === 'delight') for (const side of [-1, 1]) for (let i = 0; i < 4; i++) line(g, x - 3 + side * 18 + i * 2, y + 4, x - 5 + side * 18 + i * 2, y + 7, SOFT);
  }, { edge: BG });
  return m;
}

const CROWN = { x: 48, y: 17 };

// Where the old tricorn is during the visit.
export function tricornAt(t) {
  if (t >= B.snip) return null;
  const m = bigMoonAt(t);
  const home = { x: m.x - 5, y: m.y - m.r + 3, k: 1.35 };
  if (t < B.toss) return { ...home, spin: 0, owner: 'moon' };
  if (t >= B.don) return { ...CROWN, k: 1.15, spin: 0, owner: 'captain' };
  const p = span(t, B.toss, B.don);
  return { x: lerp(home.x, CROWN.x, easeIO(p)), y: lerp(home.y, CROWN.y, p) - Math.sin(p * Math.PI) * 14, k: lerp(home.k, 1.15, p), spin: p, owner: 'air' };
}

// A parade of spare headgear.
function spareHat(s, x, y, kind, k = 1, tilt = 0) {
  cutout(s, (g) => {
    const P = (pts, ink) => poly(g, pts.map(([a, b]) => [x + a * k, y + b * k + a * k * tilt]), ink);
    const L = (a, b, c, d, ink) => line(g, x + a * k, y + b * k + a * k * tilt, x + c * k, y + d * k + c * k * tilt, ink);
    if (kind === 0) { P([[-4, -9], [4, -9], [4, 0], [-4, 0]], LOW); L(-4, -9, 4, -9, GLINT); L(-4, -2, 4, -2, HOT); L(-7, 0, 7, 0, GLINT); L(-7, 1, 7, 1, MID); }
    else if (kind === 1) { P([[0, -10], [4, 0], [-4, 0]], HOT); L(-2, -4, 2, -3, BG); L(-3, -1, 3, -1, BG); oval(g, x, y - 11 * k, 1.5 * k, 1.5 * k, GLINT); }
    else if (kind === 2) { P([[-6, 0], [-4, -4], [0, -5], [4, -4], [6, 0]], MID); L(-9, 0, 9, 0, GLINT); L(-4, -2, 4, -2, BG); }
    else if (kind === 3) { P([[-5, 0], [-6, -7], [-2, -3], [0, -8], [2, -3], [6, -7], [5, 0]], GLINT); L(-5, -1, 5, -1, SOFT); }
    else { oval(g, x, y - 2 * k, 5 * k, 3.4 * k, SOFT); L(-6, 0, 6, 0, GLINT); L(0, -5, 0, -8, MID); L(-4, -8, 4, -8, HOT); }
  }, { edge: BG });
}

// Each spare hat flies from the chest to a head that needs it:
// [x, y, kind, size, tilt]. The first goes on top of the moon's own.
export const HAT_TARGETS = [
  [128, 9, 0, 1.15, 0.2], [9, 11, 1, 0.8, -0.2], [74, 9, 3, 0.75, 0.15], [82, 27, 4, 0.75, -0.1],
  [154, 13, 2, 0.7, 0.2], [93, 10, 2, 0.6, -0.15], [153, 51, 3, 0.65, 0.15],
];
const CHEST = { x: 72, y: 54 };

export function spareHatAt(i, t) {
  const start = B.shower + i * 170;
  if (t < start) return null;
  const [tx, ty] = HAT_TARGETS[i];
  const p = span(t, start, start + 800);
  return {
    x: lerp(CHEST.x, tx, easeOut(p)),
    y: lerp(CHEST.y - 8, ty, p) - Math.sin(p * Math.PI) * (16 + noise(i, 51) * 10),
    p,
  };
}

function chest(s, x, y, open) {
  cutout(s, (g) => {
    if (open > 0) {
      poly(g, [[x - 9, y - 6], [x + 9, y - 6], [x + 9 + open * 2, y - 6 - open * 8], [x - 9 + open * 2, y - 6 - open * 8]], LOW);
      line(g, x - 9 + open * 2, y - 6 - open * 8, x + 9 + open * 2, y - 6 - open * 8, HOT);
      box(g, x - 8, y - 7, 17, 2, GLINT);
    }
    box(g, x - 9, y - 5, 19, 8, SOFT);
    box(g, x - 9, y - 5, 19, 1, HOT);
    for (const dx of [-6, 6]) box(g, x + dx, y - 5, 1, 8, GLINT);
    box(g, x - 1, y - 3, 3, 3, GLINT);
    g.set(x, y - 2, BG);
    if (open <= 0) { poly(g, [[x - 9, y - 6], [x - 6, y - 9], [x + 6, y - 9], [x + 9, y - 6]], MID); line(g, x - 6, y - 9, x + 6, y - 9, HOT); }
  }, { rim: GLINT });
}

export const visitShipAt = (t) => ({
  x: path([[B.moon, -30], [B.moon + 900, 33]], t),
  y: 49 + wave(t, 21) * 1.5,
});

function drawMoonVisit(s, t) {
  nightSky(s, t);
  for (let i = 0; i < 7; i++) cloud(s, (((noise(i, 36) * 240 - (t - B.moon) * 0.008) % 220) + 220) % 220 - 30, 55 + noise(i, 37) * 10, 14 + noise(i, 38) * 14, i % 2 ? DEEP : SHADE);
  const m = bigMoonAt(t);
  if (t >= B.shower && t < B.snip) for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + t / 1100;
    const grow = ease(t, B.shower, B.shower + 600);
    for (let r = 40; r < 40 + grow * 80; r += 3) s.set(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r * 0.8, i % 2 ? SHADE : LOW);
  }
  moonFace(s, t);
  // The moon takes its tea.
  const sip = ease(t, B.sip - 350, B.sip) * (1 - ease(t, B.wink - 250, B.wink));
  if (sip > 0) teacup(s, lerp(90, 105, sip), lerp(76, 56, sip), 1.6, true, t);
  const p = visitShipAt(t);
  const jubilant = t >= B.shower + 400;
  const crowned = t >= B.don;
  const robbed = t >= B.snip;
  skyShip(s, t, p.x, p.y, { dim: true, speed: robbed ? 0.35 : 0.55, passenger: false, mood: robbed ? 'happy' : t < B.chest ? 'glare' : jubilant ? 'happy' : 'wink' });
  const bounce = crowned && !robbed ? Math.abs(Math.sin((t - B.don) / 130)) * 2.5 : 0;
  const cx = p.x + 14;
  const cy = Math.round(p.y - 9);
  captain(s, cx, cy - bounce, {
    k: 1.15, rim: GLINT,
    hand: t < B.chest ? [7, -3] : robbed ? [5, -7] : crowned ? [6, -7] : t >= B.toss ? [3, -9] : [6, 2],
    off: robbed ? [-5, -6] : crowned ? [-6, -6] : [-4, 5],
    sword: t < B.chest ? -0.35 : crowned && !robbed ? -1.35 : null,
    face: robbed ? 'shock' : t < B.chest ? 'grim' : t < B.shower + 300 ? 'shock' : 'grin', t,
  });
  // The chest the octopus took, a long time ago.
  if (t >= B.chest - 250) {
    const fetch = ease(t, B.chest - 250, B.chest + 300);
    const hx = lerp(18, CHEST.x, fetch);
    const hy = lerp(78, CHEST.y, fetch) - Math.sin(fetch * Math.PI) * 6;
    cutout(s, (g) => tentacle(g, [p.x + 6, p.y + 14], [(p.x + hx) / 2 + 6, 70], [hx - 4, hy + 5], 2.2, SOFT));
    chest(s, hx, hy, ease(t, B.shower - 250, B.shower));
    if (t >= B.shower && t < B.shower + 1900) for (let i = 0; i < 34; i++) {
      const q = frac(noise(i, 52) + t / 620);
      const a = -Math.PI / 2 + (noise(i, 53) - 0.5) * 2.2;
      s.set(hx + Math.cos(a) * q * 34, hy - 8 + Math.sin(a) * q * 28 + q * q * 12, i % 3 ? HOT : GLINT);
    }
    spark(s, hx, hy - 9, t - B.shower, 1.3);
  }
  // Hats. Hats for everyone.
  HAT_TARGETS.forEach(([tx, ty, kind, k, tilt], i) => {
    const h = spareHatAt(i, t);
    if (!h) return;
    const landed = h.p >= 1;
    const ride = i === 0 ? m.x - 118 : 0;
    const bob = landed && i > 0 ? Math.round(wave(t, 30, i * 0.13) * 1.4) : 0;
    if (landed && i > 0) {
      // Every bare head turns out to belong to a delighted little star.
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [-0.7, 0.7], [0.7, 0.7]]) line(s, tx + dx * 3, ty + 4 + bob + dy * 3, tx + dx * 6, ty + 4 + bob + dy * 6, HOT);
      oval(s, tx, ty + 4 + bob, 3, 3, GLINT);
      s.set(tx - 1, ty + 3 + bob, BG); s.set(tx + 1, ty + 3 + bob, BG); box(s, tx - 1, ty + 5 + bob, 3, 1, BG);
    }
    spareHat(s, h.x + ride, h.y + bob, kind, k, landed ? tilt : Math.sin(h.p * 14 + i) * 0.6);
    if (landed) spark(s, tx, ty - 3, t - B.shower - i * 170 - 800, 0.55);
  });
  if (t >= B.shower + 1500) spareHat(s, p.x - 15, p.y - 24, 4, 0.8, -0.1);
  const w = tricornAt(t);
  if (w) {
    const air = w.owner === 'air';
    cutout(s, (g) => hat(g, w.x + (w.owner === 'captain' ? p.x - 33 : 0), w.owner === 'captain' ? cy - 21 - bounce : w.y, w.k, air ? 0.75 + 0.25 * Math.cos(w.spin * TAU * 3) : 1, air ? Math.sin(w.spin * TAU * 2) * 0.5 : -0.05), { edge: GLINT });
  }
  // Glory, at last.
  if (crowned && !robbed) {
    spark(s, 48, 15, t - B.don, 1.6);
    for (let i = 0; i < 40; i++) {
      const q = frac(noise(i, 54) + (t - B.don) / 900);
      const a = noise(i, 55) * TAU;
      s.set(48 + Math.cos(a) * (13 + q * 34), 24 + Math.sin(a) * (10 + q * 22) + q * 6, i % 3 === 0 ? GLINT : i % 2 ? HOT : MID);
    }
  }
  // Someone small has been waiting for this since the cove, in a manner of speaking.
  const c = crabAt(t);
  if (c) crab(s, c.x, c.y, 0.9, t, { wearing: c.wearing, up: t > B.snip + 200 });
  spark(s, 48, 18, t - B.snip, 1);
}

// It has been in the chest the whole time.
export function crabAt(t) {
  if (t < B.crab || t >= B.finale) return null;
  const x = path([[B.crab, 72], [B.snip - 280, 72], [B.snip, 48], [B.snip + 150, 50], [B.finale, 112]], t);
  const y = path([[B.crab, 53], [B.crab + 450, 39], [B.snip - 280, 39], [B.snip, 24], [B.snip + 150, 24], [B.snip + 600, 53], [B.finale, 53]], t);
  return { x, y, wearing: t >= B.snip };
}

// ---- act 7: the rightful owner ---------------------------------------------

function drawFinale(s, t) {
  nightSky(s, t);
  const since = t - B.finale;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU + t / 1600;
    for (let r = 30 + (i % 2) * 6; r < 110; r += 3) s.set(80 + Math.cos(a) * r, 38 + Math.sin(a) * r * 0.65, i % 2 ? SHADE : LOW);
  }
  crescent(s, 142, 15, 9, { face: since > 700 ? 'wink' : 'smug' });
  spareHat(s, 139, 6, 0, 0.55, -0.15);
  for (let i = 0; i < 12; i++) {
    const x = noise(i, 62) * W;
    if (Math.abs(x - 80) < 34) continue;
    const q = frac(noise(i, 61) + t / 2600);
    spareHat(s, x, q * 90 - 12, i % 5, 0.5, Math.sin(q * 20 + i) * 0.5);
  }
  const rise = Math.round((1 - easeOut(span(t, B.finale, B.finale + 300))) * 30);
  const hop = since > 500 && since < 1100 ? Math.abs(Math.sin((since - 500) / 95)) * 3 : 0;
  oval(s, 80, 61, 32, 3, DEEP);
  crab(s, 80, 47 + rise - hop, 2.1, t, { wearing: true, up: since > 450, blink: since > 1000 && since < 1450 });
  if (since >= 1000 && since < 1340) spark(s, 101, 22, since - 1000, 0.9);
}

// ---- staging --------------------------------------------------------------

export function irisAt(t) {
  if (t < 900) return easeIO(t / 900) * 150;
  if (t < B.iris) return Infinity;
  return path([[B.iris, 100], [B.iris + 450, 28], [B.dark - 450, 28], [B.dark, 0]], t);
}

function drawIris(s, t) {
  const r = irisAt(t);
  if (r >= 145) return;
  const cx = t < 900 ? 88 : 80;
  const cy = t < 900 ? 34 : 36;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (r <= 0.5 || Math.hypot(x - cx, y - cy) > r) s.buf[y * W + x] = BG;
  if (r > 2) { ring(s, cx, cy, r, r, MID); ring(s, cx, cy, r + 2, r + 2, SHADE); }
}

export const actAt = (t) => (t < B.closeUp ? 'night' : t < B.inhale ? 'resolve' : t < B.sail ? 'launch'
  : t < B.stars ? 'sail' : t < B.moon ? 'stars' : t < B.finale ? 'moon' : 'finale');

const ACTS = { night: drawWhaleNight, resolve: drawResolve, launch: drawLaunch, sail: drawSail, stars: drawStars, moon: drawMoonVisit, finale: drawFinale };

function shakeAt(t) {
  const hits = [[B.snag, 220], [B.blow, 800], [B.snap, 260], [B.slash, 420], [B.shower, 300], [B.don, 260], [B.snip, 220]];
  if (!hits.some(([at, len]) => t >= at && t < at + len)) return null;
  const n = Math.floor(t / 55);
  return [(n % 3) - 1, n % 2];
}

function drawPirate3(ctx, state, time) {
  const t = ((time % D) + D) % D;
  const s = surface(screen);
  screen.fill(BG);
  ACTS[actAt(t)](s, t);
  const shake = shakeAt(t);
  if (shake) {
    scratch.set(screen);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) screen[y * W + x] = scratch[Math.max(0, Math.min(H - 1, y - shake[1])) * W + Math.max(0, Math.min(W - 1, x - shake[0]))];
  }
  // A dithered wipe knits the cuts together.
  for (const at of [B.closeUp, B.inhale, B.stars, B.moon, B.finale]) {
    const p = pulse(t, at, 170);
    if (p > 0) for (let y = 0; y < H; y++) for (let x = (y % 2) * 2; x < W; x += 4) if (noise(x, y) < p) box(s, x, y, 2, 1, BG);
  }
  drawIris(s, t);
  flush(ctx, screen);
}

export const PIRATE_3_SCENE = {
  name: 'pirate-3',
  label: 'Pirate 3',
  durationMs: PIRATE_3_DURATION_MS,
  stillAtMs: 28600,
  fade: 0.92,
  draw: drawPirate3,
};
