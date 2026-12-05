// Pirate 2: "The Hat Goes Higher".
//
// The sequel to "The Hat Toll". The captain has bought a sloop, grown a beard
// and not forgotten a thing. Through his spyglass: the octopus, aboard a ship
// of its own, wearing his hat and taking tea. Broadsides are answered by an
// octopus that juggles cannonballs. The captain swings across the face of the
// setting sun, meets eight cutlasses with one, and strips them away until the
// last arm is holding nothing but a teacup. The hat flies. A gull steals it and
// drops it in the sea, where something with an eye as wide as a ship has been
// waiting. The whole battle turns out to be sitting on its head. It wears the
// hat very well, and the two old rivals have tea.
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

export const PIRATE_2_DURATION_MS = 32000;
const D = PIRATE_2_DURATION_MS;

export const PIRATE_2_BEATS = Object.freeze({
  spot: 1900, spyglass: 3900, wink: 5900, rage: 6700, battle: 8200, volley: 8700,
  catch: 9900, throwBack: 11300, swing: 12400, duel: 14500, fan: 14900, clash: 16100,
  whirl: 17400, teacup: 18500, flick: 19100, hat: 19500, gull: 20800, splash: 21800,
  eye: 22700, rise: 23800, spout: 25900, tea: 27300, farewell: 30400, dark: 31750,
});
const B = PIRATE_2_BEATS;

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

// ---- sunset sea ---------------------------------------------------------

function sky(s, t, horizon, { sunX = 80, sunY = horizon - 4, r = 15, night = 0 } = {}) {
  const bands = [[0, DEEP], [0.34, SHADE], [0.66, LOW], [0.86, SOFT]];
  for (let y = 0; y < Math.min(H, horizon); y++) {
    const q = y / horizon;
    let b = 0;
    while (b + 1 < bands.length && q >= bands[b + 1][0]) b++;
    const next = bands[b + 1];
    for (let x = 0; x < W; x++) {
      let ink = bands[b][1];
      if (next && q > next[0] - 0.08 && (x + y) % 2 === 0) ink = next[1];
      s.buf[y * W + x] = Math.max(BG, ink - Math.round(night * (1 + (y % 2 ? 0.2 : -0.2))));
    }
  }
  if (night > 0.4) {
    for (let i = 0; i < 40; i++) {
      const y = noise(i, 3) * horizon * 0.75;
      if (wave(t, 15 + (i % 8), noise(i, 4)) > -0.2) s.set(noise(i, 2) * W, y, i % 5 === 0 ? GLINT : i % 2 ? MID : SOFT);
    }
  }
  // A fat setting sun, sliced by the evening.
  if (r > 0) {
    ring(s, sunX, sunY, r + 4, r + 4, SOFT, (i) => i % 3 === 0 && Math.sin((i / 3) * 1.7 + t / 500) > -0.4);
    for (let y = Math.ceil(sunY - r); y <= sunY + r; y++) {
      if (y >= horizon) break;
      const below = (y - (sunY - r)) / (2 * r);
      if (below > 0.45 && (y + Math.floor(t / 260)) % 4 < (below > 0.72 ? 2 : 1)) continue;
      const half = Math.sqrt(Math.max(0, r * r - (y - sunY) ** 2));
      box(s, sunX - half, y, half * 2, 1, below < 0.28 ? GLINT : below < 0.6 ? HOT : MID);
    }
  }
  // Long clouds drifting a whole number of laps.
  for (let i = 0; i < 9; i++) {
    const x = ((noise(i, 6) * 240 + (t / D) * 240 * (1 + (i % 2))) % 240) - 40;
    const y = 3 + noise(i, 7) * (horizon - 9);
    const len = 14 + noise(i, 8) * 26;
    box(s, x, y, len, 1, i % 3 === 0 ? LOW : SHADE);
    box(s, x + 4, y + 1, len * 0.6, 1, SHADE);
    box(s, x + 6, y - 1, len * 0.35, 1, i % 3 === 0 ? SOFT : LOW);
  }
}

function sea(s, t, horizon, { sunX = 80, night = 0, calm = 0 } = {}) {
  for (let y = Math.max(0, horizon); y < H; y++) {
    const depth = y - horizon;
    box(s, 0, y, W, 1, depth === 0 ? (night > 0.5 ? LOW : MID) : depth < 5 ? SHADE : DEEP);
  }
  for (let row = 1; row < H - horizon; row += 2) {
    const y = horizon + row;
    for (let i = 0; i < 9; i++) {
      const x = ((noise(i, row + 11) * 190 + (t / D) * 190 * (1 + (row % 4)) * (row % 2 ? 1 : -1)) % 190 + 190) % 190 - 15;
      const swell = Math.round(wave(t, 22 + (i % 5), noise(i, row)) * (1 - calm));
      box(s, x, y + swell, 3 + noise(i, row + 5) * (3 + row / 3), 1, row < 6 ? SOFT : row < 14 ? LOW : SHADE);
    }
    // The sun's road.
    const spread = 3 + row * 0.75;
    for (let k = 0; k < 3; k++) {
      if (wave(t, 26 + k * 9, noise(row * 3 + k, 14)) < 0) continue;
      const x = sunX + wave(t, 12 + k, noise(row, k + 15)) * spread;
      box(s, x - 2, y, 2 + (k + row) % 4, 1, night > 0.5 ? SOFT : row < 7 ? HOT : MID);
    }
  }
}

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

// A distant or toy-sized vessel, simplified so it stays legible.
function tinyShip(s, x, y, k, f, t, { flag = 'skull', holes = 0 } = {}) {
  cutout(s, (g) => {
    const X = (dx) => x + dx * k * f;
    const Y = (dy) => y + dy * k;
    const P = (pts, ink) => poly(g, pts.map(([a, b]) => [X(a), Y(b)]), ink);
    line(g, X(0), Y(-5), X(0), Y(-22), MID);
    const belly = 3 + wave(t, 33, x * 0.01);
    P([[-8, -19], [7, -19], [7 + belly, -13], [8, -8], [-9, -8], [-8 + belly, -13]], MID);
    line(g, X(-9), Y(-19), X(8), Y(-19), HOT);
    if (holes) { oval(g, X(-3), Y(-13), 1.8 * k, 1.8 * k, BG); oval(g, X(5), Y(-11), 1.2 * k, 1.2 * k, BG); }
    P([[-15, -8], [-9, -8], [-8, -5], [10, -5], [16, -7], [11, 1], [-11, 1]], LOW);
    line(g, X(-15), Y(-8), X(-9), Y(-8), HOT);
    line(g, X(-8), Y(-5), X(16), Y(-7), HOT);
    for (const px of [-6, 0, 6]) g.set(X(px), Y(-2), GLINT);
    P([[-1, -27], [-10, -26], [-10, -22], [-1, -22]], BG);
    line(g, X(-1), Y(-27), X(-10), Y(-26), SOFT);
    g.set(X(-5), Y(-24.5), GLINT); g.set(X(-6), Y(-24.5), GLINT);
    if (flag === 'octo') { g.set(X(-7), Y(-23), GLINT); g.set(X(-4), Y(-23), GLINT); }
  });
}

// Foam where a hull meets the sea.
function wake(s, x, y, w, t) {
  for (let i = 0; i < w; i += 1) {
    const q = wave(t, 52, i * 0.11);
    if (q > -0.3) s.set(x - w / 2 + i, y + (q > 0.7 ? -1 : 0), q > 0.4 ? HOT : SOFT);
  }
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

function smoke(s, x, y, age, drift = 1) {
  if (age < 0 || age > 1100) return;
  const p = age / 1100;
  for (let i = 0; i < 6; i++) {
    const cx = x + drift * (2 + i * 2.2) * easeOut(p) * 2;
    const cy = y + (noise(i, 21) - 0.6) * 11 * p - p * 3;
    const r = (1.5 + noise(i, 22) * 3) * (0.5 + p);
    if (p > 0.65 && i % 2) continue;
    oval(s, cx, cy, r, r * 0.8, p < 0.25 ? MID : p < 0.55 ? SOFT : LOW);
    if (p < 0.4) oval(s, cx - 1, cy - 1, r * 0.45, r * 0.4, p < 0.2 ? GLINT : MID);
  }
}

function splash(s, x, y, age, size = 1) {
  if (age < 0 || age > 800) return;
  const p = age / 800;
  for (let i = 0; i < 22; i++) {
    const u = noise(i, 31) * 2 - 1;
    const px = x + u * 15 * size * p;
    const py = y - Math.sin(Math.min(1, p * (1 + noise(i, 32) * 0.5)) * Math.PI) * (6 + (1 - Math.abs(u)) * 17) * size;
    line(s, px, py, px, py + 1 + (1 - p) * 2, i % 3 === 0 ? GLINT : p < 0.5 ? HOT : MID);
  }
  ring(s, x, y, 4 + p * 18 * size, 1 + p * 3 * size, p < 0.5 ? HOT : SOFT, (i) => i % 2 === 0);
}

function ball(s, x, y, r = 2) {
  oval(s, x, y, r + 1, r + 1, GLINT);
  oval(s, x, y, r, r, BG);
  s.set(x - r * 0.4, y - r * 0.4, MID);
}

// ---- act 1: the captain's quarterdeck -----------------------------------

export const spyingAt = (t) => ease(t, B.spot, B.spot + 700);

function drawQuarterdeck(s, t) {
  const bob = Math.round(wave(t, 11) * 1.2);
  sky(s, t, 38, { sunX: 112, r: 14 });
  sea(s, t, 38, { sunX: 112 });
  // A rival sail, tiny on the horizon.
  tinyShip(s, 138 - t / 900, 39, 0.5, -1, t, { flag: 'octo' });
  for (let i = 0; i < 3; i++) gull(s, ((noise(i, 41) * 200 + t / 55) % 200) - 20, 8 + i * 5, t + i * 300);
  // Foreground deck, rail and rigging.
  const dy = bob;
  box(s, 0, 56 + dy, W, 10, BG);
  box(s, 0, 56 + dy, W, 1, MID);
  for (let x = 0; x < W; x += 18) line(s, x, 58 + dy, x - 8, 63, SHADE);
  box(s, 74, 45 + dy, 86, 2, MID);
  box(s, 74, 47 + dy, 86, 1, SHADE);
  for (let x = 80; x < W; x += 13) { box(s, x, 47 + dy, 3, 9, LOW); box(s, x, 47 + dy, 1, 9, SOFT); }
  line(s, 3, 0, 19, 56 + dy, BG, 5);
  line(s, 4, 0, 20, 56 + dy, LOW);
  for (let y = 4; y < 54; y += 8) line(s, 5 + y * 0.28, y, 0, y + 6, SHADE);
  // A lantern swinging with the swell.
  const lx = 30 + wave(t, 13) * 3;
  line(s, 22, 0, lx, 14, SHADE);
  cutout(s, (g) => { box(g, lx - 3, 14, 7, 2, LOW); box(g, lx - 2, 16, 5, 6, HOT); box(g, lx - 1, 17, 3, 4, GLINT); box(g, lx - 3, 22, 7, 1, LOW); });
  // A barrel, and the captain.
  cutout(s, (g) => { oval(g, 142, 54 + dy, 8, 9, LOW); for (const y of [49, 54, 59]) box(g, 134, y + dy, 17, 1, MID); });
  const raise = spyingAt(t);
  const jolt = t >= 3350 ? Math.round(wave(t, 230) * 0.8) : 0;
  captain(s, 56 + jolt, 57 + dy, {
    k: 2.3, hand: [lerp(4, 8, raise), lerp(5, -3.4, raise)], off: [lerp(-4, 5, raise), lerp(5, -1.5, raise)],
    face: t > 3350 ? 'shock' : 'grim', t,
    extra: (g, X, Y, ax, ay, neck, hx, hy) => {
      // The spyglass, drawn out tube by tube.
      const grow = ease(t, B.spot + 250, B.spot + 800);
      const x0 = X(lerp(ax, hx + 4, raise));
      const y0 = Y(lerp(ay - 1, hy - 0.5, raise));
      const reach = 8 + grow * 15;
      line(g, x0, y0 - 1, x0 + reach * 0.45, y0 - 1, LOW, 4);
      line(g, x0 + reach * 0.45, y0 - 1, x0 + reach, y0 - 1, MID, 3);
      for (const q of [0.05, 0.45, 1]) box(g, x0 + reach * q - 1, y0 - 2, 2, 5, GLINT);
    },
  });
  if (t >= 3350 && t < B.spyglass) { box(s, 62, 4, 3, 9, GLINT); box(s, 62, 15, 3, 3, GLINT); }
  const glint = pulse(t, 2850, 420);
  if (glint > 0) spark(s, 122, 23 + dy, (1 - glint) * 340, 0.7);
}

// ---- act 2: through the glass -------------------------------------------

export const spyMood = (t) => (t < 5000 ? 'happy' : t < 5450 ? 'calm' : t < B.wink ? 'glare' : t < 6450 ? 'wink' : 'smug');

function drawSpyglass(s, t) {
  const sway = Math.round(wave(t, 29) * 2);
  const hunt = (1 - ease(t, B.spyglass, B.spyglass + 600)) * 30;
  const ox = sway + hunt;
  sky(s, t, 42, { sunX: 52 + ox, sunY: 34, r: 17 });
  sea(s, t, 42, { sunX: 52 + ox });
  // The octopus at leisure on its own quarterdeck.
  const x = 82 + ox;
  const y = 36 + Math.round(wave(t, 17));
  box(s, 0, 49, W, 15, BG);
  box(s, 0, 49, W, 1, HOT);
  for (let px = (Math.round(ox) % 11) - 11; px < W; px += 11) { box(s, px, 51, 2, 9, LOW); }
  box(s, 0, 59, W, 1, MID);
  const sip = ease(t, 4550, 4850) * (1 - ease(t, 5250, 5500));
  cutout(s, (g) => {
    skirt(g, x, y + 4, 1.15, t, 5, 0.85);
    octoHead(g, x, y, 1.3, spyMood(t), t);
    hat(g, x - 1, y - 17 + (spyMood(t) === 'wink' ? -1 : 0), 1.25, 1, -0.06);
    // One arm for the tea, one to polish the hat.
    const cx = lerp(x + 24, x + 11, sip);
    const cy = lerp(y + 2, y + 1, sip);
    tentacle(g, [x + 8, y + 3], [x + 24, y + 14], [cx + 2, cy + 3], 3, MID);
    teacup(g, cx, cy, 1, true, t);
    const rub = Math.sin(t / 90) * 4;
    tentacle(g, [x - 8, y + 1], [x - 27, y - 5], [x - 9 + rub, y - 24], 2.6, MID);
    box(g, x - 11 + rub, y - 27, 5, 3, GLINT);
  }, { rim: GLINT });
  // The lens: everything beyond it is the dark inside of the tube.
  const open = ease(t, B.spyglass, B.spyglass + 350);
  const r = 6 + open * 34;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const d = Math.hypot((px - 80) / 1.35, py - 32);
      if (d > r) s.buf[py * W + px] = BG;
    }
  }
  ring(s, 80, 32, r * 1.35, r, MID);
  ring(s, 80, 32, r * 1.35 + 2, r + 2, SOFT);
  ring(s, 80, 32, r * 1.35 + 5, r + 5, SHADE, (i) => i % 2 === 0);
  line(s, 80 - r * 1.35, 32, 80 - r * 1.35 + 9, 32, HOT);
  line(s, 80 + r * 1.35, 32, 80 + r * 1.35 - 9, 32, HOT);
  line(s, 48, 11, 57, 6, GLINT);
  if (t >= B.wink + 60 && t < B.wink + 420) spark(s, 92 + ox, 31, t - B.wink - 60, 0.7);
}

// ---- act 3: the captain takes it badly ----------------------------------

function drawRage(s, t) {
  const p = span(t, B.rage, B.battle);
  const quake = Math.round(Math.sin(t / 23) * p * 1.6);
  box(s, 0, 0, W, H, BG);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    const inner = 40 + noise(i, Math.floor(t / 80)) * 22;
    line(s, 80 + Math.cos(a) * inner * 1.5, 34 + Math.sin(a) * inner * 0.8, 80 + Math.cos(a) * 140, 34 + Math.sin(a) * 75, i % 3 === 0 ? LOW : SHADE);
  }
  const x = 80 + quake;
  const rise = Math.round((1 - ease(t, B.rage, B.rage + 220)) * 20);
  const y = 31 + rise;
  cutout(s, (g) => {
    // The pate, in all its glory.
    oval(g, x, y, 34, 31, MID);
    oval(g, x - 2, y - 2, 31, 28, HOT);
    oval(g, x - 15, y - 21, 9, 4, GLINT);
    oval(g, x + 4, y - 25, 2, 1, GLINT);
    // Throbbing vein.
    if (Math.floor(t / 150) % 2 === 0) { line(g, x + 14, y - 21, x + 18, y - 17, BG); line(g, x + 18, y - 17, x + 16, y - 13, BG); line(g, x + 18, y - 17, x + 23, y - 18, BG); }
    for (const side of [-1, 1]) {
      oval(g, x + side * 35, y + 6, 5, 7, MID);
      const twitch = side > 0 && Math.floor(t / 95) % 3 === 0 ? 1 : 0;
      oval(g, x + side * 13, y + 2, 8, 5 - twitch * 2, GLINT);
      oval(g, x + side * 11, y + 3, 2, 2, BG);
      line(g, x + side * 2, y + 1, x + side * 23, y - 9 - twitch, BG, 3);
    }
    ring(g, x - 35, y + 14, 3, 3, GLINT);
    oval(g, x, y + 10, 4, 5, MID);
    // Gritted teeth in a thicket of beard.
    poly(g, [[x - 31, y + 12], [x - 12, y + 15], [x + 12, y + 15], [x + 31, y + 12], [x + 27, y + 40], [x - 27, y + 40]], LOW);
    for (let i = -28; i <= 28; i += 4) line(g, x + i, y + 22 + Math.abs(i) / 5, x + i * 1.1, y + 36, SHADE);
    box(g, x - 13, y + 18, 27, 8, BG);
    box(g, x - 12, y + 19, 25, 6, GLINT);
    box(g, x - 12, y + 22, 25, 1, BG);
    for (let i = -8; i <= 8; i += 4) box(g, x + i, y + 19, 1, 6, BG);
    box(g, x + 4, y + 19, 4, 3, MID);
    line(g, x - 20, y + 17, x - 5, y + 14, SOFT, 2);
    line(g, x + 5, y + 14, x + 20, y + 17, SOFT, 2);
  });
  // The memory of a hat, glowing where it ought to be.
  if (t >= 7150 && t < 7800 && Math.floor(t / 90) % 3 !== 0) {
    for (let a = 0; a < TAU; a += 0.2) s.set(x + Math.cos(a) * 17, 6 + Math.sin(a) * 6, a > Math.PI ? SOFT : LOW);
    cutout(s, (g) => hat(g, x, 10, 1.5), { edge: GLINT });
  }
  // Steam from both ears.
  if (t > B.rage + 300) for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    const q = frac((t - B.rage) / 620 + i / 5 + (side > 0 ? 0.1 : 0));
    const px = x + side * (41 + q * 24 + Math.sin(q * 7 + i) * 2);
    const py = y + 5 - q * q * 30;
    const r = 1.5 + q * 4.5;
    if (q < 0.7) { oval(s, px, py, r, r * 0.85, q < 0.4 ? HOT : SOFT); oval(s, px - 1, py - 1, r * 0.5, r * 0.4, q < 0.4 ? GLINT : MID); }
    else ring(s, px, py, r, r * 0.85, LOW, (n) => n % 2 === 0);
  }
}

// ---- act 4: broadsides --------------------------------------------------

const SHOTS = [B.volley, B.volley + 380, B.volley + 760];
const CATCHES = [[116, 25], [137, 17], [104, 14]];

function octoAboard(s, t, x, y, mood, arms) {
  cutout(s, (g) => {
    skirt(g, x, y + 2, 0.62, t, 4, 0.8);
    octoHead(g, x, y, 0.78, mood, t);
    hat(g, x, y - 13, 0.75);
    for (const [from, to, bend] of arms) tentacle(g, [x + from, y + 1], bend, to, 1.9, MID);
  }, { rim: GLINT });
}

// Where each cannonball is: flying out, being juggled, then coming home.
export function cannonballAt(i, t) {
  const fired = SHOTS[i];
  const caught = B.catch + i * 230;
  const flung = B.throwBack + i * 210;
  const [cx, cy] = CATCHES[i];
  if (t < fired) return null;
  if (t < caught) {
    const p = span(t, fired, caught);
    return { x: lerp(52, cx, p), y: lerp(45, cy, p) - Math.sin(p * Math.PI) * (20 - i * 3), state: 'out' };
  }
  const orbit = (time) => {
    const a = (time - B.catch) / 150 + (i * TAU) / 3;
    return { x: 121 + Math.cos(a) * 17, y: 14 + Math.sin(a) * 9 };
  };
  if (t < flung) {
    const q = ease(t, caught, caught + 260);
    const o = orbit(t);
    return { x: lerp(cx, o.x, q), y: lerp(cy, o.y, q), state: 'juggle' };
  }
  const end = flung + 560;
  if (t > end) return null;
  const from = orbit(flung);
  const p = span(t, flung, end);
  const to = [[40, 20], [20, 52], [33, 30]][i];
  return { x: lerp(from.x, to[0], p), y: lerp(from.y, to[1], p) - Math.sin(p * Math.PI) * 12, state: 'back' };
}

function drawBattle(s, t) {
  sky(s, t, 40, { sunX: 80, r: 15 });
  sea(s, t, 40);
  const recoil = SHOTS.reduce((v, at) => v + pulse(t, at, 260), 0);
  const struck = pulse(t, B.throwBack + 560, 450) + pulse(t, B.throwBack + 980, 400);
  const lx = 30 - recoil * 3 + Math.round(Math.sin(t / 37) * struck * 2);
  const ly = 52 + Math.round(wave(t, 19) * 1.2);
  const ry = 52 + Math.round(wave(t, 19, 0.45) * 1.2);
  const holes = t >= B.throwBack + 980 ? 3 : t >= B.throwBack + 560 ? 1 : 0;
  ship(s, lx, ly, 1, 1, t, { holes, canvas: LOW });
  ship(s, 130, ry, 1, -1, t, { flag: 'octo', canvas: LOW });
  wake(s, lx, ly + 3, 46, t);
  wake(s, 130, ry + 3, 46, t);
  const catching = t >= B.catch - 250;
  const juggling = t >= B.catch && t < B.throwBack + 500;
  const live = [0, 1, 2].map((i) => cannonballAt(i, t));
  const arms = catching ? live.map((b, i) => {
    const reach = b && b.state !== 'back' ? [b.x + 2, b.y + 3] : [[104, 30], [146, 30], [112, 24]][i];
    return [[-6, 6, -2][i], reach, [[102, 40], [150, 36], [122, 30]][i]];
  }) : [[-6, [104, 28 + Math.sin(t / 200) * 3], [108, 42]]];
  octoAboard(s, t, 124, ry - 17, t < B.volley ? 'smug' : t < B.catch ? 'calm' : juggling ? 'happy' : 'smug', arms);
  captain(s, lx + 4, ly - 9, {
    k: 1.05, rim: GLINT, hand: t < B.throwBack ? [6, -3] : [3, -6], off: [-5, t < B.throwBack ? 3 : -5],
    sword: t < B.throwBack ? -0.5 : -1.9, face: t >= B.catch + 300 ? 'shock' : 'grim', t,
  });
  SHOTS.forEach((at) => {
    const gx = lx + 19;
    if (t >= at && t < at + 120) spark(s, gx + 4, ly - 3, (t - at) * 1.2, 0.9);
    smoke(s, gx + 2, ly - 4, t - at, 1);
  });
  live.forEach((b, i) => {
    if (!b) return;
    if (b.state !== 'juggle') for (let k = 1; k < 5; k++) { const was = cannonballAt(i, t - k * 32); if (was) s.set(was.x, was.y, k < 3 ? HOT : SOFT); }
    ball(s, b.x, b.y, 2);
  });
  [0, 1, 2].forEach((i) => spark(s, CATCHES[i][0], CATCHES[i][1], t - B.catch - i * 230, 0.6));
  smoke(s, 38, 20, t - B.throwBack - 560, -0.6);
  splash(s, 20, 54, t - B.throwBack - 770, 1);
  smoke(s, 33, 30, t - B.throwBack - 980, -0.6);
}

// ---- act 5: across the sun ----------------------------------------------

export function swingAt(t) {
  const p = span(t, B.swing + 150, B.duel - 150);
  const q = lerp(p, easeIO(p), 0.55);
  const a = lerp(1.08, -1.08, q);
  return { x: 80 + Math.sin(-a) * 68, y: 17 + Math.cos(a) * 30, a, p: q };
}

function drawSwing(s, t) {
  sky(s, t, 46, { sunX: 80, sunY: 36, r: 27 });
  sea(s, t, 46);
  // The two mastheads frame the leap.
  for (const [x, f] of [[7, 1], [153, -1]]) {
    line(s, x, 10, x, 64, BG, 4);
    for (const y of [18, 37]) {
      poly(s, [[x - 11, y + 2], [x + 11, y + 2], [x + 9 + f * 4, y + 9], [x + 10, y + 15], [x - 10, y + 15], [x - 9 + f * 4, y + 9]], SHADE);
      line(s, x - 11 + 5, y + 3, x - 6 + f * 4, y + 14, LOW);
      line(s, x + 3, y + 3, x + 3 + f * 3, y + 14, DEEP);
      line(s, x - 13, y, x + 13, y, BG, 2);
      line(s, x - 13, y - 1, x + 13, y - 1, MID);
      line(s, x - 10, y + 15, x + 10, y + 15, SOFT);
    }
  }
  const c = swingAt(t);
  line(s, 80, -30, c.x, c.y - 17, BG, 2);
  line(s, 81, -30, c.x + 1, c.y - 17, SOFT);
  // Afterimages along the arc.
  for (let k = 3; k >= 1; k--) {
    const g = swingAt(t - k * 90);
    oval(s, g.x, g.y - 7, 4 - k, 6 - k, k === 1 ? LOW : SHADE);
  }
  captain(s, c.x, c.y, {
    k: 1.45, lean: 1, step: 1 + Math.round(Math.sin(c.p * Math.PI) * 2), hand: [3, -7], off: [-7, 0], sword: null,
    face: 'grin', t,
    extra: (g, X, Y, ax, ay, neck) => cutlass(g, X(-6), Y(neck + 1), Math.PI - 0.5 - c.a * 0.4, 14),
  });
  if (c.p > 0.1 && c.p < 0.9) for (let i = 0; i < 9; i++) box(s, c.x - 14 - noise(i, 51) * 34, c.y - 20 + i * 3, 5 + noise(i, 52) * 12, 1, i % 2 ? HOT : SOFT);
  for (let i = 0; i < 4; i++) gull(s, 30 + i * 31 + wave(t, 40, i * 0.3) * 5, 10 + (i % 2) * 7 - span(t, B.swing + 900, B.duel) * (14 + i * 3), t + i * 170);
}

// ---- act 6: one blade against eight -------------------------------------

const OCTO = { x: 112, y: 36 };
// Resting fan positions for the eight blades: hand position and blade angle.
const FAN = Array.from({ length: 8 }, (_, i) => {
  const a = Math.PI * (0.86 + (i / 7) * 1.28);
  return { x: OCTO.x + Math.cos(a) * 29, y: OCTO.y - 5 + Math.sin(a) * 23, a };
});
const ORDER = [3, 4, 2, 5, 1, 6, 0, 7];
const STRIKES = [[B.clash, 0], [B.clash + 340, 1], [B.clash + 660, 2], [B.clash + 940, 0]];
// When each sword is knocked away during the whirlwind; the cup arm keeps its own.
const LOST = [B.whirl + 90, B.whirl + 210, B.whirl + 330, B.whirl + 440, B.whirl + 540, B.whirl + 640, B.whirl + 730, B.whirl + 820];

export function swordsHeld(t) {
  if (t < B.fan) return 0;
  return ORDER.filter((i, n) => t >= B.fan + n * 100 && t < LOST[i]).length;
}

export function duelCaptainAt(t) {
  const x = path([[B.duel, 20], [B.fan, 38], [15900, 36], [B.clash, 62], [B.clash + 200, 56], [B.clash + 340, 64], [B.clash + 500, 55], [B.clash + 660, 66], [B.clash + 830, 57], [B.clash + 940, 68], [B.whirl, 60], [B.whirl + 460, 78], [B.teacup, 56], [B.flick, 80], [B.hat, 74]], t);
  const hop = t < B.fan ? Math.sin(span(t, B.duel, B.fan) * Math.PI) * 18 : t >= B.whirl && t < B.whirl + 900 ? Math.abs(Math.sin(span(t, B.whirl, B.whirl + 900) * Math.PI * 2)) * 9 : 0;
  return { x, y: 57 - hop };
}

function drawDeckDuel(s, t) {
  sky(s, t, 42, { sunX: 58, sunY: 36, r: 20 });
  sea(s, t, 42, { sunX: 58 });
  tinyShip(s, 22, 43, 0.75, 1, t, { holes: 3 });
  // The octopus's deck.
  box(s, 0, 52, W, 12, BG);
  box(s, 0, 52, W, 1, MID);
  for (let x = 4; x < W; x += 20) line(s, x, 54, x - 9, 63, SHADE);
  box(s, 0, 58, W, 1, SHADE);
  box(s, 0, 44, W, 1, LOW);
  for (let x = 6; x < W; x += 14) box(s, x, 45, 2, 7, LOW);
  line(s, 149, 0, 149, 52, BG, 5);
  line(s, 149, 0, 149, 52, LOW);

  const c = duelCaptainAt(t);
  const mood = t < B.fan ? 'wide' : t < B.clash ? 'smug' : t < B.whirl ? 'glare' : t < B.flick ? (t < B.teacup ? 'wide' : 'calm') : 'wide';
  const bob = Math.round(Math.sin(t / 210));
  const oy = OCTO.y + bob;
  const whirling = t >= B.whirl && t < B.whirl + 900;
  cutout(s, (g) => {
    skirt(g, OCTO.x, oy + 7, 0.9, t, 4, 0.95);
    // Eight arms, each drawing a blade in turn.
    ORDER.forEach((i, n) => {
      const draw = ease(t, B.fan + n * 100, B.fan + n * 100 + 260);
      if (draw <= 0 || (i === 0 && t >= B.teacup - 200)) return;
      const lost = t >= LOST[i];
      const rest = FAN[i];
      let hx = lerp(OCTO.x, rest.x, draw) + Math.sin(t / 170 + i) * 1.6;
      let hy = lerp(oy + 6, rest.y, draw) + Math.cos(t / 190 + i * 2) * 1.6;
      let a = rest.a + Math.sin(t / 260 + i) * 0.18;
      for (const [at, k] of STRIKES) {
        if (i !== [2, 0, 6][k]) continue;
        const q = Math.sin(span(t, at - 190, at + 170) * Math.PI);
        hx = lerp(hx, c.x + 24, q);
        hy = lerp(hy, 38 + k * 3, q);
        a = lerp(a, Math.PI + (k - 1) * 0.5, q);
      }
      if (lost) {
        const droop = ease(t, LOST[i], LOST[i] + 260);
        hx = lerp(hx, OCTO.x + (i - 3.5) * 8, droop);
        hy = lerp(hy, oy + 14, droop);
      }
      const side = rest.x < OCTO.x ? -1 : 1;
      tentacle(g, [OCTO.x + side * 7, oy + 1], [(OCTO.x + hx) / 2 + side * 7, (oy + hy) / 2 + 7], [hx, hy], 2.5, i % 2 ? SOFT : MID);
      if (!lost) cutlass(g, hx, hy, a, 12);
    });
    octoHead(g, OCTO.x, oy, 1.15, mood, t);
    if (t < B.flick) hat(g, OCTO.x, oy - 17, 1.05, 1, whirling ? Math.sin(t / 60) * 0.12 : 0);
    // The last arm turns out to be holding the tea.
    if (t >= B.teacup - 200) {
      const lift = ease(t, B.teacup - 200, B.teacup + 150);
      const tx = lerp(OCTO.x - 12, OCTO.x - 31, lift);
      const ty = lerp(oy + 12, oy - 3, lift);
      tentacle(g, [OCTO.x - 8, oy + 3], [OCTO.x - 25, oy + 15], [tx, ty + 3], 3, MID);
      teacup(g, tx, ty, 1, true, t);
    }
  }, { rim: GLINT });

  // Swords sent spinning.
  LOST.forEach((at, i) => {
    const age = t - at;
    if (age < 0 || age > 900) return;
    const p = age / 900;
    const side = i < 4 ? -1 : 1;
    const x = FAN[i].x + side * p * (30 + i * 3);
    const y = FAN[i].y - Math.sin(p * Math.PI * 0.8) * 24 + p * p * 34;
    cutlass(s, x, y, FAN[i].a + p * 13 * side, 11);
    spark(s, FAN[i].x, FAN[i].y, age, 0.65);
  });

  const striking = STRIKES.some(([at]) => Math.abs(t - at) < 130);
  const spin = whirling ? ((t - B.whirl) / 150) % 1 : 0;
  const flick = ease(t, B.flick - 120, B.flick + 60);
  captain(s, c.x, c.y, {
    k: 1.55,
    f: whirling && Math.floor((t - B.whirl) / 150) % 2 ? -1 : 1,
    lean: striking ? 3 : t >= B.flick - 100 ? 2 : 1,
    step: striking ? 3 : 1,
    hand: t >= B.flick - 120 ? [lerp(5, 7, flick), lerp(5, -6, flick)] : striking ? [8, 0] : [6, 2],
    off: [-6, -2 + Math.sin(t / 140) * 2],
    sword: whirling ? spin * TAU : t >= B.flick - 120 ? lerp(0.8, -1.2, flick) : striking ? -0.15 : -0.75 + Math.sin(t / 190) * 0.2,
    face: t >= B.teacup && t < B.flick - 150 ? 'shock' : 'grin', t,
  });
  if (whirling) ring(s, c.x + 2, c.y - 17, 22, 13, HOT, (i) => (i + Math.floor(t / 35)) % 5 < 2);
  for (const [at, k] of STRIKES) spark(s, c.x + 20, 37 + k * 3, t - at, 1);
  // A small, dreadful silence before the flick.
  if (t >= B.teacup + 180 && t < B.flick - 150) { box(s, 80, 8, 2, 2, GLINT); box(s, 85, 8, 2, 2, GLINT); box(s, 90, 8, 2, 2, GLINT); }
}

// ---- act 7: the hat in flight -------------------------------------------

export function hatInAirAt(t) {
  if (t < B.hat || t >= B.splash + 500) return null;
  if (t < B.gull) {
    const p = span(t, B.hat, B.gull);
    return { x: lerp(100, 80, p), y: 54 - easeOut(p) * 30, turn: 0.82 + 0.18 * Math.cos(p * 11), carried: false };
  }
  if (t < B.gull + 650) {
    const p = span(t, B.gull, B.gull + 650);
    return { x: lerp(80, 142, p), y: 24 - Math.sin(p * Math.PI * 0.7) * 14, turn: 1, carried: true };
  }
  const p = span(t, B.gull + 650, B.splash + 500);
  return { x: lerp(142, 80, p), y: lerp(24 - Math.sin(Math.PI * 0.7) * 14, 45, p * p), turn: 0.82 + 0.18 * Math.cos(p * 9 * (1 - p)), carried: false };
}

function drawHatFlight(s, t) {
  const h = hatInAirAt(t);
  sky(s, t, 66, { sunX: 80, sunY: 38, r: 25 });
  const slow = span(t, B.hat, B.gull);
  // Slow motion: rays wheel behind the hat.
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + t / 1900;
    for (let r = 30 + (i % 2) * 5; r < 100; r += 3) s.set(80 + Math.cos(a) * r, 38 + Math.sin(a) * r * 0.7, r < 52 ? SOFT : LOW);
  }
  // Two claimants reach up from below.
  const reach = ease(t, B.hat + 150, B.gull - 100);
  const slump = ease(t, B.gull + 100, B.gull + 600);
  cutout(s, (g) => {
    const hx = lerp(-4, 55, reach) - slump * 8;
    const hy = lerp(78, 36, reach) + slump * 26;
    line(g, -8, 74, hx - 9, hy + 8, SOFT, 11);
    line(g, hx - 13, hy + 10, hx - 8, hy + 6, GLINT, 8);
    oval(g, hx - 3, hy + 4, 5, 5, HOT);
    for (let f = 0; f < 4; f++) line(g, hx - 4 + f * 2, hy + 1 + f, hx + 5 + (f % 2), hy - 4 + f * 2.4, HOT, 2);
    line(g, hx - 5, hy, hx - 1, hy - 6, HOT, 2);
  });
  cutout(s, (g) => {
    const tx = lerp(168, 106, reach) + slump * 8;
    const ty = lerp(74, 33, reach) + slump * 28;
    tentacle(g, [166, 76], [150 - reach * 20, 36 + slump * 20], [tx, ty], 8, MID);
    tentacle(g, [tx + 6, ty + 1], [tx - 2, ty - 7], [tx - 6 + Math.sin(t / 200) * 2, ty - 1], 2.6, MID);
  }, { rim: GLINT });
  const big = 2.4 - slump * 1.1;
  cutout(s, (g) => hat(g, h.x, h.y + 6, big, h.turn, h.carried ? 0.14 : Math.sin(slow * 9) * 0.45), { edge: GLINT });
  // Sparkles trailing the prize.
  for (let i = 0; i < 12; i++) {
    const q = frac(t / 700 + i / 12);
    if (wave(t, 90, i * 0.13) > 0) s.set(h.x + (noise(i, 61) - 0.5) * 52, h.y + (noise(i, 62) - 0.5) * 26 + q * 8, i % 3 ? HOT : GLINT);
  }
  // The gull: in from the left, away with the goods.
  if (t >= B.gull - 520) {
    const come = span(t, B.gull - 520, B.gull);
    const gx = t < B.gull ? lerp(-20, h.x, come) : h.x;
    const gy = t < B.gull ? lerp(2, h.y - 14, easeIO(come)) : h.y - 15;
    const flap = Math.round(Math.sin(t / 65) * 7);
    cutout(s, (g) => {
      oval(g, gx, gy, 7, 3.4, GLINT);
      oval(g, gx + 7, gy - 3, 3, 3, GLINT);
      line(g, gx + 10, gy - 3, gx + 14, gy - 2, MID, 2);
      g.set(gx + 8, gy - 4, BG);
      poly(g, [[gx - 3, gy - 1], [gx - 15, gy - 3 - flap], [gx - 8, gy - 1 - flap * 0.3], [gx + 2, gy]], HOT);
      poly(g, [[gx - 6, gy + 1], [gx - 13, gy], [gx - 13, gy + 4]], MID);
      line(g, gx - 1, gy + 3, gx - 1, gy + 7, MID); line(g, gx + 3, gy + 3, gx + 3, gy + 7, MID);
    });
  }
}

// ---- act 8: something underneath ----------------------------------------

export const eyeOpenAt = (t) => ease(t, B.eye, B.eye + 700);

function drawStillWater(s, t) {
  const dread = ease(t, 22200, B.rise);
  const quake = t > 23250 ? Math.round(Math.sin(t / 29) * span(t, 23250, B.rise) * 2) : 0;
  sky(s, t, 24, { sunX: 80, sunY: 23, r: 13, night: dread * 1.2 });
  sea(s, t, 24, { calm: 0.8, night: dread });
  // The two ships, crews peering over.
  tinyShip(s, 17, 35 + quake, 0.95, 1, t, { holes: 3 });
  tinyShip(s, 144, 35 - quake, 0.95, -1, t, { flag: 'octo' });
  captain(s, 33, 31 + quake, { k: 0.75, lean: 2, hand: [5, 2], face: t > B.eye ? 'shock' : 'grim', t });
  cutout(s, (g) => { skirt(g, 127, 28 - quake, 0.4, t, 3); octoHead(g, 127, 26 - quake, 0.6, t > B.eye ? 'wide' : 'calm', t); }, { rim: GLINT });
  // The shadow grows, wider than both of them.
  for (let y = 31; y < H; y++) {
    const half = dread * 100 * Math.sqrt(Math.max(0, 1 - ((y - 49) / 21) ** 2));
    for (let x = Math.max(0, Math.round(80 - half)); x < Math.min(W, 80 + half); x++) if (s.buf[y * W + x] > BG && (x + y) % 2 === 0) s.buf[y * W + x] = BG;
  }
  const open = eyeOpenAt(t);
  if (open > 0) {
    const ey = 52;
    // An eye as wide as a ship.
    for (let x = -34; x <= 34; x++) {
      const lid = Math.sqrt(Math.max(0, 1 - (x / 34) ** 2));
      const up = Math.round(lid * 10 * open);
      const down = Math.round(lid * 7 * open);
      for (let y = -up; y <= down; y++) {
        const d = Math.hypot(x / 1.1, y * 1.15);
        const px = 80 + x + Math.round(Math.sin((ey + y) * 0.9 + t / 130) * 0.8);
        s.set(px, ey + y, d < 4 ? BG : d < 9 ? (d < 5.4 ? GLINT : HOT) : d < 16 ? SOFT : LOW);
      }
      s.set(80 + x, ey - up - 1, MID);
      s.set(80 + x, ey + down + 1, MID);
      s.set(80 + x, ey - up - 4 - Math.round(lid * 2), SHADE);
    }
    box(s, 79, ey - 7 * open, 3, 14 * open, BG);
    oval(s, 73, ey - 4, 3, 1.6 * open, GLINT);
  }
  // The hat settles, and rides very still.
  const h = hatInAirAt(t);
  if (h && t < B.splash + 500) cutout(s, (g) => hat(g, h.x, h.y, 1.2, h.turn), { edge: GLINT });
  else {
    const bob = Math.round(Math.sin(t / 260)) + quake;
    cutout(s, (g) => hat(g, 80, 41 + bob, 1.2), { edge: GLINT });
    ring(s, 80, 43 + bob, 14, 2, SOFT, (i) => i % 2 === 0);
  }
  splash(s, 80, 44, t - B.splash - 500, 0.5);
  // Bubbles.
  if (t > B.eye - 600) for (let i = 0; i < 24; i++) {
    const q = frac(t / 520 + noise(i, 71));
    const x = 80 + (noise(i, 72) - 0.5) * 110;
    if (noise(i, 73) < span(t, B.eye - 600, B.rise)) ring(s, x, 63 - q * 25, 1 + q, 1 + q, q > 0.7 ? HOT : SOFT);
  }
}

// ---- act 9: the whale ---------------------------------------------------

export function whaleAt(t) {
  const rise = easeOut(span(t, B.rise, B.rise + 1700));
  const drift = ease(t, B.farewell, B.dark) * 10;
  return { x: drift, y: Math.round((1 - rise) * 46 + wave(t, 13) * 1.2), rise };
}

// Height of the whale's back, relative to its resting position.
const backTop = (x) => 33 - 9 * Math.exp(-(((x - 112) / 46) ** 2)) + 9 * Math.exp(-(((x - 8) / 26) ** 2));

const EYE = { x: 128, y: 43 };

function drawWhaleBody(s, t, w) {
  cutout(s, (g) => {
    // Flukes rising far behind.
    const fy = Math.round(Math.sin(t / 520) * 2);
    poly(g, [[8, 44 + w.y], [4, 26 + w.y + fy], [-6, 18 + w.y + fy], [9, 22 + w.y + fy], [14, 28 + w.y + fy], [17, 21 + w.y + fy], [28, 17 + w.y + fy], [20, 28 + w.y + fy], [18, 44 + w.y]], LOW);
    for (let x = 6; x < 157; x++) {
      const nose = x > 138 ? ((x - 138) / 19) ** 2 * 22 : 0;
      const top = Math.round(backTop(x) + nose) + w.y;
      for (let y = top; y < H; y++) {
        const d = y - top;
        const groove = y - w.y - (55 - Math.round(((x - 124) / 36) ** 2 * 4));
        g.set(x + w.x, y, d === 0 ? HOT : d < 2 ? MID : d < 6 ? LOW : x > 82 && x < 148 && groove > 1 && groove % 3 === 0 ? SOFT : SHADE);
      }
    }
    // Barnacles and old scars.
    for (let i = 0; i < 22; i++) {
      const x = 20 + noise(i, 81) * 100;
      const y = backTop(x) + 4 + noise(i, 82) * 11 + w.y;
      g.set(x + w.x, y, i % 3 ? SOFT : MID);
      if (i % 5 === 0) { g.set(x + w.x + 1, y, MID); g.set(x + w.x, y + 1, SOFT); }
    }
    line(g, 42 + w.x, 40 + w.y, 66 + w.x, 37 + w.y, LOW);
    // A long, contented mouth and a flipper.
    for (let x = 88; x < 156; x++) g.set(x + w.x, 55 - Math.round(((x - 124) / 36) ** 2 * 4) + w.y - (x > 146 ? (x - 146) : 0), BG);
    poly(g, [[74 + w.x, 52 + w.y], [92 + w.x, 55 + w.y], [76 + w.x, 66 + w.y], [60 + w.x, 66 + w.y]], LOW);
    line(g, 74 + w.x, 52 + w.y, 60 + w.x, 64 + w.y, MID);
  });
  // The eye: wide on arrival, then half-closed with pleasure.
  const ex = EYE.x + w.x;
  const ey = EYE.y + w.y;
  const content = t >= B.tea + 200;
  const wink = t >= B.farewell + 250 && t < B.farewell + 800;
  oval(s, ex, ey, 7, 6, LOW);
  if (wink || (content && frac(t / 2100) > 0.9)) {
    line(s, ex - 5, ey, ex, ey + 2, GLINT);
    line(s, ex, ey + 2, ex + 5, ey, GLINT);
  } else {
    oval(s, ex, ey, 5, 4, GLINT);
    oval(s, ex + 1, ey, 2.4, 2.6, BG);
    s.set(ex, ey - 1, GLINT);
    if (content) { box(s, ex - 6, ey - 5, 13, 3, LOW); line(s, ex - 6, ey - 2, ex + 6, ey - 2, BG); }
  }
  // Brow ridge and blush.
  line(s, ex - 8, ey - 7, ex + 5, ey - 8, MID);
  if (content) for (let i = 0; i < 4; i++) line(s, ex - 11 + i * 3, ey + 9, ex - 13 + i * 3, ey + 11, MID);
}

function drawWhale(s, t) {
  const w = whaleAt(t);
  const night = ease(t, B.tea, B.farewell) * 1.1;
  sky(s, t, 46, { sunX: 52, sunY: 40 + ease(t, B.rise, B.farewell) * 11, r: 15, night });
  sea(s, t, 46, { sunX: 52, night });
  // A moon takes over from the sun.
  if (night > 0.2) {
    const my = lerp(15, 7, span(t, B.tea, B.farewell));
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y <= 38 && (x - 3) ** 2 + (y + 2) ** 2 > 30) s.set(42 + x, my + y, x < -3 ? GLINT : HOT);
  }
  const flung = Math.sin(span(t, B.spout, B.spout + 1150) * Math.PI);
  const landed = ease(t, B.spout + 1150, B.tea);
  // Both ships ride up on the whale's back like bath toys.
  const k = lerp(0.95, 0.72, w.rise);
  const leftY = Math.round(backTop(38)) + w.y + 1 - flung * 9 + (1 - w.rise) * -8;
  const rightY = Math.round(backTop(70)) + w.y - flung * 13 + (1 - w.rise) * -8;
  const fade = ease(t, B.spout + 1200, B.tea + 300);
  drawWhaleBody(s, t, w);
  tinyShip(s, lerp(34, 20, fade) + w.x - flung * 4, leftY, k, 1, t + flung * 900, { holes: 3 });
  tinyShip(s, lerp(68, 49, fade) + w.x + flung * 3, rightY, k, -1, t, { flag: 'octo' });
  // Sheets of water pouring off.
  const pour = 1 - span(t, B.rise + 900, B.rise + 2400);
  if (w.rise > 0.05 && pour > 0) {
    for (let i = 0; i < 90; i++) {
      const x = 6 + noise(i, 85) * 150;
      const q = frac(t / 340 + noise(i, 86));
      const y = backTop(x) + w.y + q * 30;
      if (noise(i, 87) < pour) line(s, x, y, x - 0.5, y + 2 + q * 3, i % 3 === 0 ? GLINT : HOT);
    }
  }
  // Foam churns at the flanks.
  const tide = Math.round(61 - (1 - w.rise) * 8);
  box(s, 0, tide + 1, W, H - tide - 1, DEEP);
  for (let x = 0; x < W; x++) {
    const crest = tide + Math.round(wave(t, 23, x * 0.031) * 0.8);
    box(s, x, crest, 1, 2, SOFT);
    if (wave(t, 41, x * 0.083) + wave(t, 19, x * 0.19) > 0.7) s.set(x, crest - 1, HOT);
  }
  for (let i = 0; i < 12; i++) {
    const x = ((noise(i, 88) * 180 - (t / D) * 360) % 180 + 180) % 180 - 10;
    box(s, x, tide + 2 + (i % 2), 4 + noise(i, 89) * 7, 1, i % 3 ? LOW : MID);
  }
  // The blowhole speaks.
  const blow = span(t, B.spout, B.spout + 1300);
  const bx = 92 + w.x;
  const by = Math.round(backTop(92)) + w.y;
  if (blow > 0 && blow < 1) {
    const power = Math.sin(blow * Math.PI);
    for (let i = 0; i < 130; i++) {
      const u = noise(i, 91) * 2 - 1;
      const q = frac(noise(i, 92) + t / 430);
      const x = bx + u * (2 + q * q * 25) * (0.6 + power * 0.4);
      const y = by - Math.sin(q * Math.PI * 0.72) * (30 - Math.abs(u) * 8) * power;
      line(s, x, y, x, y + 1.5, q < 0.35 ? GLINT : q < 0.7 ? HOT : SOFT);
    }
    box(s, bx - 2, by - 24 * power, 4, 24 * power, HOT);
    box(s, bx - 1, by - 22 * power, 2, 22 * power, GLINT);
  }
  // The new owner of the hat, tossed up on the spout and landing perfectly.
  const hatX = lerp(80, 125, ease(t, B.spout, B.spout + 1100));
  const hatFloor = Math.round(backTop(125)) + w.y - 1;
  const hatY = lerp(Math.round(backTop(80)) + w.y - 2, hatFloor, span(t, B.spout, B.spout + 1100)) - Math.sin(span(t, B.spout, B.spout + 1100) * Math.PI) * 22;
  if (w.rise > 0.3) cutout(s, (g) => hat(g, hatX + w.x, hatY, 1.15, Math.cos(span(t, B.spout, B.spout + 1100) * TAU * 2), -0.05), { edge: GLINT });
  if (t >= B.spout + 1100 && t < B.spout + 1500) spark(s, 138 + w.x, hatY - 9, t - B.spout - 1100, 0.8);
  // Old rivals, and a pot of tea.
  if (t >= B.spout + 1050) {
    const settle = ease(t, B.spout + 1050, B.tea + 100);
    const seat = Math.round(backTop(80)) + w.y;
    const capY = lerp(-8, seat + 1, settle);
    const octY = lerp(-14, Math.round(backTop(103)) + w.y - 5, settle);
    const pour2 = ease(t, 28000, 28400) * (1 - ease(t, 29200, 29600));
    const clink = ease(t, 29650, 29900) * (1 - ease(t, 30150, 30400));
    captain(s, 74 + w.x, capY, {
      k: 1.3, rim: GLINT, sit: settle >= 1, hand: [lerp(7, 9, clink), lerp(2, -2, clink)], off: [-4, 4], face: t > 29700 ? 'grin' : 'grim', t,
      extra: settle >= 1 ? (g, X, Y, ax, ay) => teacup(g, X(ax + 3), Y(ay - 1), 0.75, true, t) : null,
    });
    cutout(s, (g) => {
      const ox = 105 + w.x;
      skirt(g, ox, octY, 0.55, t, 4, 0.8);
      octoHead(g, ox, octY - 2, 0.86, t > 29700 ? 'happy' : 'calm', t);
      const px = lerp(lerp(98, 91, pour2), 90, clink) + w.x;
      const py = lerp(lerp(octY - 2, seat - 17, pour2), seat - 11, clink);
      tentacle(g, [ox - 5, octY], [ox - 10, octY - 11 * Math.max(pour2, clink)], [px, py], 1.8, MID);
      if (pour2 > 0.05) {
        // The pot, tipped.
        oval(g, px, py, 3.4, 2.8, GLINT);
        line(g, px - 3, py, px - 6, py + 2, GLINT);
        box(g, px - 1, py - 4, 3, 1, HOT);
      } else teacup(g, px - 1, py, 0.75, false, t);
    }, { rim: GLINT });
    if (pour2 > 0.9) for (let i = 0; i < 9; i++) s.set(84 + w.x + Math.sin(i + t / 80) * 0.4 - i * 0.1, seat - 15 + i * 1.1, (i + Math.floor(t / 70)) % 3 ? HOT : GLINT);
    spark(s, 88 + w.x, seat - 12, t - 29920, 0.55);
  }
  // The gull comes back to apologise.
  if (t > B.tea + 700) {
    const p = ease(t, B.tea + 700, B.tea + 1900);
    const gx = lerp(176, 141, p) + w.x;
    const gy = lerp(4, hatY - 12, p);
    if (p < 1) gull(s, gx, gy, t, -1, GLINT);
    else cutout(s, (g) => { oval(g, gx, gy + 2, 3, 2, GLINT); oval(g, gx - 3, gy, 1.6, 1.6, GLINT); g.set(gx - 5, gy, MID); g.set(gx - 3, gy - 1, BG); line(g, gx + 2, gy + 1, gx + 5, gy - 1, HOT); });
  }
}

// ---- staging ------------------------------------------------------------

export function irisAt(t) {
  if (t < 900) return easeIO(t / 900) * 150;
  if (t < B.farewell + 650) return Infinity;
  return (1 - easeIO(span(t, B.farewell + 650, B.dark))) * 150;
}

function drawIris(s, t) {
  const r = irisAt(t);
  if (r >= 145) return;
  const w = whaleAt(t);
  // Open on the captain; close on the whale's eye.
  const cx = t < 900 ? 60 : EYE.x + w.x;
  const cy = t < 900 ? 28 : EYE.y + w.y;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (r <= 0.5 || Math.hypot(x - cx, y - cy) > r) s.buf[y * W + x] = BG;
  if (r > 2) { ring(s, cx, cy, r, r, MID); ring(s, cx, cy, r + 2, r + 2, SHADE); }
}

export const actAt = (t) => (t < B.spyglass ? 'quarterdeck' : t < B.rage ? 'spyglass' : t < B.battle ? 'rage'
  : t < B.swing ? 'battle' : t < B.duel ? 'swing' : t < B.hat ? 'duel' : t < B.splash ? 'flight'
    : t < B.rise ? 'water' : 'whale');

const ACTS = { quarterdeck: drawQuarterdeck, spyglass: drawSpyglass, rage: drawRage, battle: drawBattle, swing: drawSwing, duel: drawDeckDuel, flight: drawHatFlight, water: drawStillWater, whale: drawWhale };

// Short, sharp jolts for guns, steel and a very large animal.
function shakeAt(t) {
  const hits = [[B.volley, 200], [B.volley + 380, 200], [B.volley + 760, 200], [B.throwBack + 560, 260], [B.throwBack + 980, 260], [B.duel - 120, 280], [B.clash, 130], [B.clash + 660, 130], [B.clash + 940, 160], [B.rise, 1500], [B.spout, 450]];
  if (!hits.some(([at, len]) => t >= at && t < at + len)) return null;
  const n = Math.floor(t / 55);
  return [(n % 3) - 1, n % 2];
}

function drawPirate2(ctx, state, time) {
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
  for (const at of [B.rage, B.battle, B.swing, B.hat, B.splash]) {
    const p = pulse(t, at, 150);
    if (p > 0) for (let y = 0; y < H; y++) for (let x = (y % 2) * 2; x < W; x += 4) if (noise(x, y) < p) box(s, x, y, 2, 1, BG);
  }
  drawIris(s, t);
  flush(ctx, screen);
}

export const PIRATE_2_SCENE = {
  name: 'pirate-2',
  label: 'Pirate 2',
  durationMs: PIRATE_2_DURATION_MS,
  stillAtMs: 29900,
  fade: 0.92,
  draw: drawPirate2,
};
