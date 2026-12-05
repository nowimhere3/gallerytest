// Super Spy: "Nine Lives".
//
// A wingsuit crosses the moon, a circle of skylight drops away, and a very good
// agent flips, limbos and dives through a gallery of lasers to swap a jewel for
// a rubber duck. A white cat watches all of it, strolls under the beams, and
// boops the duck. Alarms, guards, a leap through the window, an umbrella over
// the city, and the triumphant look inside the pouch: a ball of yarn. Up on the
// roof, somebody is putting on tiny sunglasses.
//
// Every frame is a pure function of loop time. This module is self-contained so
// arcade-scenes.js can register it without an import cycle.

const W = 160;
const H = 64;
const TAU = Math.PI * 2;

const BG = '#03140a';
const DEEP = '#052713';
const SHADE = '#073817';
const LOW = '#0a5c22';
const SOFT = '#0d8a28';
const MID = '#00b52a';
const HOT = '#00ff00';
const GLINT = '#b4ffb4';

export const SPY_DURATION_MS = 32000;
const D = SPY_DURATION_MS;

export const SPY_BEATS = Object.freeze({
  land: 3600, drop: 5400, interior: 6100, lasers: 8400, swap: 13600, boop: 15900,
  alarm: 16200, smash: 19400, outside: 19800, umbrella: 20800, reveal: 22800,
  closeUp: 24300, cat: 26300, liftOff: 28200, irisOut: 30600,
});
const B = SPY_BEATS;

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
const ease = (t, a, b) => easeIO(span(t, a, b));
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const cycle = (t, n, phase = 0) => Math.sin(TAU * (t * n / D + phase));

function path(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
    }
  }
  return points[points.length - 1][1];
}

// ---- pixel toolkit -----------------------------------------------------

function rect(ctx, x, y, w, h, ink) {
  const a = Math.round(w);
  const b = Math.round(h);
  if (a <= 0 || b <= 0) return;
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), a, b);
}
const dot = (ctx, x, y, ink) => rect(ctx, x, y, 1, 1, ink);

function line(ctx, x0, y0, x1, y1, ink, thick = 1) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const wide = Math.abs(x1 - x0) < Math.abs(y1 - y0);
  for (let i = 0; i <= steps; i++) {
    const x = x0 + (x1 - x0) * i / steps;
    const y = y0 + (y1 - y0) * i / steps;
    rect(ctx, x, y, wide ? thick : 1, wide ? 1 : thick, ink);
  }
}

function ellipse(ctx, cx, cy, rx, ry, ink) {
  for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.8))));
    rect(ctx, Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1, ink);
  }
}

function ring(ctx, cx, cy, r, ink, ry = r) {
  const n = Math.max(8, Math.round(r * 7));
  for (let i = 0; i < n; i++) dot(ctx, cx + Math.cos(i * TAU / n) * r, cy + Math.sin(i * TAU / n) * ry, ink);
}

const through = (ctx, put) => ({
  set fillStyle(v) { ctx.fillStyle = v; },
  get fillStyle() { return ctx.fillStyle; },
  fillRect(x, y, w, h) { put(x, y, w, h); },
});
const shifted = (ctx, ox, oy) => through(ctx, (x, y, w, h) => ctx.fillRect(x + ox, y + oy, w, h));

// Paints a figure over a one-pixel outline; `tint` can recolour its fill.
function haloed(ctx, paint, edge = BG, tint = null) {
  const parts = [];
  let ink = edge;
  paint({
    set fillStyle(v) { ink = v; },
    get fillStyle() { return ink; },
    fillRect(x, y, w, h) { parts.push([ink, x, y, w, h]); },
  });
  ctx.fillStyle = edge;
  for (const [, x, y, w, h] of parts) {
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
  }
  for (const [colour, x, y, w, h] of parts) {
    ctx.fillStyle = tint ? tint(colour) : colour;
    ctx.fillRect(x, y, w, h);
  }
}

// ---- the agent: a jointed figure ---------------------------------------

// Joints relative to the hips, facing right: neck, head, front elbow/hand,
// back elbow/hand, front knee/foot, back knee/foot.
const pose = (n, h, e1, h1, e2, h2, k1, f1, k2, f2) => [n, h, e1, h1, e2, h2, k1, f1, k2, f2];
const POSES = {
  stand: pose([0, -6], [0, -9], [3, -3], [3, 0], [-3, -3], [-2, 0], [1, 4], [3, 8], [-1, 4], [-2, 8]),
  crouch: pose([3, -4], [5, -7], [5, -1], [8, 0], [0, -1], [3, 2], [5, 0], [3, 4], [-2, 3], [-5, 4]),
  tuck: pose([2, -4], [3, -7], [5, -2], [4, 1], [3, -1], [5, 2], [5, -2], [2, 2], [4, 0], [0, 3]),
  stretch: pose([0, -6], [0, -9], [2, -9], [1, -13], [-2, -9], [-1, -13], [1, 4], [1, 9], [-1, 4], [-1, 9]),
  limbo: pose([-5, -2], [-8, -1], [-5, -5], [-2, -6], [-8, 2], [-11, 3], [4, -2], [5, 4], [2, -1], [1, 4]),
  split: pose([0, -6], [0, -9], [4, -7], [8, -9], [-4, -7], [-8, -9], [5, 1], [10, 3], [-5, 1], [-10, 3]),
  hang: pose([0, -6], [0, -9], [3, -8], [3, -12], [-2, -8], [-4, -11], [1, 4], [0, 8], [-4, 2], [0, 5]),
  glide: pose([0, -6], [0, -9], [5, -5], [8, -1], [-5, -5], [-8, -1], [2, 4], [5, 8], [-2, 4], [-5, 8]),
  reach: pose([1, -6], [2, -9], [5, -5], [10, -5], [-3, -3], [-3, 0], [2, 4], [3, 8], [-2, 4], [-3, 8]),
  brow: pose([0, -6], [0, -9], [5, -7], [3, -10], [-3, -3], [-2, 0], [1, 4], [3, 8], [-1, 4], [-2, 8]),
  thumb: pose([0, -6], [0, -9], [4, -4], [7, -7], [-4, -3], [-1, -1], [1, 4], [3, 8], [-1, 4], [-2, 8]),
  shock: pose([-1, -6], [-2, -9], [4, -8], [7, -11], [-5, -8], [-8, -11], [3, 3], [5, 8], [-3, 3], [-5, 8]),
  umbrella: pose([0, -6], [0, -9], [3, -8], [2, -12], [-3, -3], [-4, 0], [2, 4], [1, 8], [-1, 4], [-3, 7]),
  peek: pose([0, -6], [1, -9], [3, -8], [2, -12], [3, -2], [7, -4], [2, 4], [1, 8], [-1, 4], [-3, 7]),
};
const mix = (a, b, p) => a.map((j, i) => [lerp(j[0], b[i][0], p), lerp(j[1], b[i][1], p)]);

function runPose(phase) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  return pose([2, -6], [3, -9],
    [2 - s * 3, -4], [3 - s * 6, -3 - Math.max(0, -s) * 3], [0 + s * 3, -4], [1 + s * 6, -3 - Math.max(0, s) * 3],
    [s * 4 + 1, 4 - Math.max(0, c) * 2], [s * 6, 8 - Math.max(0, c) * 4],
    [-s * 4 + 1, 4 - Math.max(0, -c) * 2], [-s * 6, 8 - Math.max(0, -c) * 4]);
}

// Where the agent is, in screen space, for whichever act is on stage.
export function spyAt(t) {
  const a = (x, y, p, extra = {}) => ({ x, y, p, f: 1, angle: 0, ...extra });
  const P = POSES;
  // Rooftop.
  if (t < 500) return null;
  if (t < 3100) {
    const q = span(t, 500, 3100);
    return a(path([[500, 176], [1500, 126], [2300, 95], [3100, 64]], t), path([[500, 2], [1500, 14], [2300, 19], [3100, 29]], t) + Math.sin(q * 11) * 1.2,
      P.glide, { f: -1, angle: lerp(1.75, 1.35, q), wings: true });
  }
  if (t < B.land) {
    const q = span(t, 3100, B.land);
    return a(lerp(64, 55, q), lerp(29, 38, q * q), mix(P.glide, P.crouch, q), { f: -1, angle: lerp(1.35, 0, q) });
  }
  if (t < 4000) return a(55, 41, P.crouch, { f: -1 });
  if (t < 5000) return a(55, 41, mix(P.crouch, pose([3, -4], [5, -7], [6, 0], [10, 3], [0, -1], [3, 2], [5, 0], [3, 4], [-2, 3], [-5, 4]), 1), { f: -1 });
  if (t < B.drop) return a(55, 41, P.crouch, { f: -1 });
  if (t < B.interior) {
    const q = span(t, B.drop, 5750);
    return t < 5750 ? a(lerp(55, 43, q), lerp(41, 52, q) - Math.sin(q * Math.PI) * 14, P.tuck, { f: -1, angle: q * Math.PI }) : null;
  }
  // The gallery.
  if (t < 7700) {
    const q = ease(t, B.interior, 7500);
    return a(42 + Math.sin(t / 230) * (1 - q) * 3, lerp(-8, 27, q), P.hang, { angle: Math.PI, rope: true });
  }
  if (t < B.lasers) {
    const q = span(t, 7700, B.lasers);
    return a(lerp(42, 46, q), lerp(27, 49, q * q), q < 0.5 ? mix(P.hang, P.tuck, q * 2) : mix(P.tuck, P.limbo, q * 2 - 1), { angle: Math.PI + easeIO(q) * Math.PI });
  }
  if (t < 9400) {
    const q = span(t, B.lasers, 9400);
    const p = q < 0.8 ? P.limbo : mix(P.limbo, P.crouch, (q - 0.8) * 5);
    return a(lerp(46, 62, q), 52, p);
  }
  if (t < 10350) {
    const q = span(t, 9400, 10350);
    const p = q < 0.2 ? mix(P.crouch, P.tuck, q * 5) : q > 0.8 ? mix(P.tuck, P.crouch, (q - 0.8) * 5) : P.tuck;
    return a(lerp(62, 74, q), 52 - Math.sin(q * Math.PI) * 25, p, { angle: easeIO(q) * TAU });
  }
  if (t < 11150) {
    const q = span(t, 10350, 11150);
    const p = q < 0.2 ? mix(P.crouch, P.stretch, q * 5) : P.stretch;
    return a(lerp(74, 92, q), lerp(52, 42, Math.sin(q * Math.PI * 0.5)) + q * q * 5, p, { angle: lerp(0.5, 2.1, q) });
  }
  if (t < 11700) {
    const q = span(t, 11150, 11700);
    return a(lerp(92, 91, q), lerp(47, 52, q), mix(P.tuck, P.crouch, q), { angle: lerp(2.1, TAU, easeIO(q)) });
  }
  if (t < 12300) return a(lerp(91, 93, span(t, 11700, 12300)), lerp(52, 49, ease(t, 11700, 12200)), mix(P.crouch, P.stand, ease(t, 11700, 12200)));
  if (t < 14200) return a(93, 49, mix(P.stand, P.reach, ease(t, 12300, 12700)), { holds: t < 13050 ? null : t < B.swap ? 'duck' : 'gem' });
  if (t < 14600) return a(93, 49, mix(P.reach, P.stand, ease(t, 14200, 14500)), { holds: t < 14420 ? 'gem' : null, pouch: true });
  if (t < 15200) return a(93, 49, mix(P.stand, P.brow, ease(t, 14600, 14850)), { pouch: true });
  if (t < B.alarm) return a(93, 49, mix(P.brow, P.thumb, ease(t, 15200, 15450)), { pouch: true, thumb: t > 15350, f: t < 15750 ? -1 : 1 });
  if (t < 16750) {
    const q = span(t, B.alarm, 16450);
    return a(93, 49 - Math.sin(span(t, B.alarm, 16600) * Math.PI) * 5, mix(P.thumb, P.shock, q), { pouch: true, f: 1 });
  }
  if (t < 18600) {
    // Back toward the far wall to take a run at the window.
    const back = t < 17500;
    const x = path([[16750, 93], [17500, 72], [18600, 122]], t);
    return a(x, 49 - Math.abs(Math.sin(t / 105)), runPose(t / 105), { pouch: true, f: back ? -1 : 1 });
  }
  if (t < B.smash + 180) {
    const q = span(t, 18600, B.smash + 180);
    return a(lerp(122, 152, q), 49 - Math.sin(q * Math.PI * 0.75) * 24, q < 0.65 ? P.tuck : mix(P.tuck, P.stretch, (q - 0.65) / 0.35), { angle: lerp(0, TAU + 1.35, easeIO(q)), pouch: true });
  }
  // Over the city.
  if (t < B.outside) return null;
  if (t < B.umbrella) {
    const q = span(t, B.outside, B.umbrella);
    return a(lerp(26, 58, q), lerp(14, 30, q * q), P.tuck, { angle: q * TAU * 2, pouch: true });
  }
  if (t < B.closeUp) {
    const q = span(t, B.umbrella, B.closeUp);
    const bounce = Math.sin(span(t, B.umbrella, 21500) * Math.PI) * -7;
    const p = t < B.reveal ? P.umbrella : mix(P.umbrella, P.peek, ease(t, B.reveal, 23200));
    return a(lerp(58, 78, q) + Math.sin(t / 420) * 2, lerp(30, 38, q) + bounce, p, { angle: Math.sin(t / 420) * 0.12, umbrella: true, pouch: true, holds: t >= 23100 ? 'yarn' : null });
  }
  return null;
}

function transform(figure) {
  const cos = Math.cos(figure.angle);
  const sin = Math.sin(figure.angle);
  return figure.p.map(([px, py]) => {
    const y = py;
    const fx = px * figure.f;
    const angle = figure.f;
    return [figure.x + fx * cos - y * sin * angle, figure.y + fx * sin * angle + y * cos];
  });
}

function paintAgent(ctx, figure, t) {
  const J = transform(figure);
  const [n, h, e1, h1, e2, h2, k1, f1, k2, f2] = J;
  const hip = [figure.x, figure.y];
  const limb = (a, b, ink, thick) => line(ctx, a[0], a[1], b[0], b[1], ink, thick);
  // The long scarf is the agent's signature: it lags behind every move.
  let px = n[0];
  let py = n[1];
  for (let i = 1; i <= 11; i++) {
    const lagT = t - i * 45;
    const lag = spyAt(lagT) ?? figure;
    const nx = n[0] - (figure.x - lag.x) * 0.9 - i * figure.f * 0.85;
    const ny = n[1] - (figure.y - lag.y) * 0.9 + Math.sin(i * 0.8 - t / 80) * (i / 6);
    line(ctx, px, py, nx, ny, i < 7 ? HOT : MID, i < 6 ? 2 : 1);
    px = nx;
    py = ny;
  }
  limb(hip, k2, SOFT, 2); limb(k2, f2, SOFT, 2);
  limb(n, e2, SOFT, 2); limb(e2, h2, SOFT, 2);
  dot(ctx, h2[0], h2[1], MID);
  limb(hip, n, SOFT, 3);
  limb(hip, n, MID);
  limb(hip, k1, SOFT, 2); limb(k1, f1, SOFT, 2);
  rect(ctx, f1[0] - 1, f1[1], 3, 1, HOT);
  rect(ctx, f2[0] - 1, f2[1], 3, 1, SOFT);
  // Belt, and the pouch once something is in it.
  rect(ctx, hip[0] - 1, hip[1] - 1, 3, 1, HOT);
  if (figure.pouch) rect(ctx, hip[0] - 3 * figure.f - 1, hip[1], 3, 3, Math.floor(t / 180) % 2 ? GLINT : HOT);
  // Head: cap of dark hair, face, and a bright goggle strip.
  const up = [h[0] - n[0], h[1] - n[1]];
  const len = Math.hypot(...up) || 1;
  const u = [up[0] / len, up[1] / len];
  const side = [-u[1] * figure.f, u[0] * figure.f];
  ellipse(ctx, h[0], h[1], 3, 3, MID);
  ellipse(ctx, h[0] + side[0] - u[0], h[1] + side[1] - u[1], 2, 2, HOT);
  for (const k of [0, 1, 2, 3]) dot(ctx, h[0] + side[0] * k, h[1] + side[1] * k, k > 0 ? GLINT : BG);
  dot(ctx, h[0] + u[0] * 3, h[1] + u[1] * 3, MID);
  // Front arm and gloved hand.
  limb(n, e1, MID, 2); limb(e1, h1, MID, 2);
  rect(ctx, h1[0] - 1, h1[1] - 1, 2, 2, GLINT);
  if (figure.thumb) rect(ctx, h1[0], h1[1] - 3, 1, 2, GLINT);
}

// The wingsuit in profile: head and reaching arm lead, the membrane hangs
// beneath, boots trail. Drawn without an outline so it cuts cleanly on the moon.
const GLIDER = [
  '....###...............',
  '...##g##..............',
  '...#####.######.......',
  '##################.###',
  '....ooooooooooooo...##',
  '......o~~~~~~~~o......',
  '........o~~~~o........',
  '..........oo..........',
];

function drawGlider(ctx, figure, t) {
  const inks = { '#': HOT, g: GLINT, o: MID, '~': SOFT };
  const left = Math.round(figure.x) - 11;
  const top = Math.round(figure.y) - 3;
  // Nose down: the leading (left) end rides lower than the boots.
  const tilt = (col) => -Math.round((col - 11) * 0.2);
  let px = left + 8;
  let py = top + 2 + tilt(8);
  for (let i = 1; i <= 10; i++) {
    const nx = left + 8 + i * 1.8;
    const ny = top + 2 + tilt(8) - i * 0.7 + Math.sin(i * 0.9 - t / 80) * (i / 6);
    line(ctx, px, py, nx, ny, i < 6 ? HOT : MID);
    px = nx;
    py = ny;
  }
  GLIDER.forEach((cells, row) => {
    for (let col = 0; col < cells.length; col++) {
      if (inks[cells[col]]) dot(ctx, left + col, top + row + tilt(col), inks[cells[col]]);
    }
  });
}

function drawAgent(ctx, t, tint = null, edge = BG) {
  const figure = spyAt(t);
  if (!figure) return;
  if (figure.wings) {
    drawGlider(ctx, figure, t);
    return;
  }
  if (figure.rope) {
    const [, , , , , , , f1] = transform(figure);
    line(ctx, 42, -2, f1[0], f1[1], SOFT);
  }
  haloed(ctx, (g) => paintAgent(g, figure, t), edge, tint);
  const J = transform(figure);
  const hand = J[3];
  if (figure.umbrella) drawUmbrella(ctx, hand[0], hand[1], ease(t, B.umbrella, B.umbrella + 280));
  if (figure.holds === 'gem') drawGem(ctx, hand[0] + 2, hand[1] - 3, t, 3);
  if (figure.holds === 'duck') drawDuck(ctx, hand[0] + 1, hand[1] - 2, 1);
  if (figure.holds === 'yarn') drawYarn(ctx, J[5][0] + 2, J[5][1] - 3, 4, t);
}

function drawUmbrella(ctx, x, y, open) {
  const top = y - 12;
  const half = 3 + open * 11;
  haloed(ctx, (g) => {
    line(g, x, y, x, top, SOFT);
    dot(g, x - 1, y + 1, SOFT);
    for (let dx = -Math.round(half); dx <= half; dx++) {
      const arch = Math.round((dx * dx) / (half * half) * 6 * (0.5 + open * 0.5));
      const scallop = Math.abs(dx % 7) === 3 ? 0 : 1;
      rect(g, x + dx, top + arch - 2, 1, 2 + scallop, Math.floor((dx + 28) / 7) % 2 ? MID : SOFT);
      dot(g, x + dx, top + arch - 3, HOT);
    }
    rect(g, x, top - 5, 1, 3, GLINT);
  });
}

// ---- props -------------------------------------------------------------

function drawGem(ctx, x, y, t, size) {
  haloed(ctx, (g) => {
    for (let i = -size; i <= size; i++) {
      const half = i < 0 ? size + i + 1 : size - i;
      rect(g, x - half, y + i, half * 2 + 1, 1, i < 0 ? HOT : MID);
    }
    line(g, x - size + 1, y, x, y + size, GLINT);
    rect(g, x - 1, y - size + 1, 2, 2, GLINT);
  });
  const beat = Math.floor(t / 160) % 4;
  if (beat < 2) {
    const r = size + 2 + beat;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { dot(ctx, x + dx * r, y + dy * r, GLINT); dot(ctx, x + dx * (r + 1), y + dy * (r + 1), MID); }
  }
}

function drawDuck(ctx, x, y, squash) {
  haloed(ctx, (g) => {
    ellipse(g, x, y + 1, 3 + (squash < 1 ? 1 : 0), squash < 1 ? 1 : 2, GLINT);
    rect(g, x + 1, y - 3 + (squash < 1 ? 2 : 0), 3, 3, GLINT);
    rect(g, x + 4, y - 2 + (squash < 1 ? 2 : 0), 2, 1, MID);
    dot(g, x + 2, y - 2 + (squash < 1 ? 2 : 0), BG);
    rect(g, x - 4, y - 1, 2, 1, GLINT);
  });
}

function drawYarn(ctx, x, y, r, t) {
  haloed(ctx, (g) => {
    ellipse(g, x, y, r, r, MID);
    // Strands wound two ways, clipped to the round of the ball.
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const edge = dx * dx + dy * dy;
        if (edge > r * r) continue;
        const across = dx + dy * 0.35 < r * 0.15 ? dy + dx * 0.55 : dx - dy * 0.7;
        const wound = ((Math.round(across) % 4) + 4) % 4;
        if (wound === 0) dot(g, x + dx, y + dy, HOT);
        else if (wound === 2 && r > 6) dot(g, x + dx, y + dy, SOFT);
      }
    }
    ring(g, x, y, r, HOT);
    line(g, x - r * 0.65, y - r * 0.35, x - r * 0.2, y - r * 0.75, GLINT);
  });
  let px = x + r - 1;
  let py = y + r - 1;
  for (let i = 1; i < 9 + r; i++) {
    const nx = x + r - 1 + Math.sin(i * 0.7 + t / 240) * 2 + i * 0.35;
    const ny = y + r - 1 + i;
    line(ctx, px, py, nx, ny, HOT);
    px = nx;
    py = ny;
  }
}

// ---- the cat -----------------------------------------------------------

export function catAt(t) {
  if (t < 8700 || t >= B.outside) return null;
  const c = (x, y, mode, f = 1) => ({ x, y, mode, f });
  if (t < 12300) return c(path([[8700, -8], [12300, 126]], t), 57, 'walk');
  if (t < 14900) return c(126, 57, t > 14100 && t < 14800 ? 'yawn' : 'sit', -1);
  if (t < 15500) {
    const q = span(t, 14900, 15500);
    return c(lerp(126, 119, q), lerp(57, 45, q) - Math.sin(q * Math.PI) * 9, 'walk', -1);
  }
  if (t < B.alarm + 250) return c(119, 45, t > 15650 ? 'swipe' : 'sit', -1);
  if (t < 17000) {
    const q = span(t, B.alarm + 250, 17000);
    return c(lerp(119, 121, q), lerp(45, 57, q) - Math.sin(q * Math.PI) * 6, 'walk', 1);
  }
  return c(121, 57, 'lick', -1);
}

// A white cat, drawn on a grid scaled by `s`, feet at (x, y).
function drawCat(ctx, x, y, mode, f, t, s = 1, extra = {}) {
  haloed(ctx, (g) => {
    const r = (dx, dy, w, h, ink) => {
      // Round both edges, so a shrinking cat never opens seams between rows.
      const left = f > 0 ? x + dx * s : x - (dx + w) * s + 1;
      const a = Math.round(left);
      const b = Math.round(y + dy * s);
      rect(g, a, b, Math.max(1, Math.round(left + w * s) - a), Math.max(1, Math.round(y + (dy + h) * s) - b), ink);
    };
    const flying = mode === 'fly';
    const walking = mode === 'walk' || flying;
    // Tail: a slow, self-satisfied question mark.
    let tx = walking ? -5 : -4;
    let ty = walking ? -4 : -1;
    for (let i = 0; i < 7; i++) {
      const sway = Math.sin(t / 210 + i * 0.55) * i / 5;
      tx += walking ? -0.45 : -0.75;
      ty -= walking ? 1 : i > 2 ? 1 : 0;
      r(Math.round(tx + sway), Math.round(ty), 2, 1, i > 4 ? GLINT : HOT);
    }
    if (flying) {
      // Paws out front, hind legs streaming behind.
      r(-5, -5, 9, 3, HOT); r(-4, -6, 7, 1, HOT);
      r(4, -4, 4, 1, HOT); r(7, -4, 1, 1, GLINT); r(3, -2, 3, 1, MID);
      r(-8, -3, 4, 1, HOT); r(-7, -2, 2, 1, MID);
    } else if (walking) {
      r(-5, -5, 9, 3, HOT); r(-4, -6, 7, 1, HOT);
      const step = Math.floor(t / 140) % 2;
      r(-5 + step, -2, 1, 2, HOT); r(-2 - step, -2, 1, 2, MID);
      r(1 + step, -2, 1, 2, HOT); r(3 - step, -2, 1, 2, MID);
    } else {
      r(-4, -4, 7, 4, HOT); r(-3, -6, 5, 2, HOT);
      r(2, -2, 1, 2, GLINT); r(4, -1, 1, 1, GLINT);
      r(-2, -3, 3, 1, MID);
    }
    // Head, ears, face.
    const hy = walking ? -10 : -11;
    const bob = mode === 'lick' && Math.floor(t / 230) % 2 ? 1 : 0;
    r(0, hy + 1 + bob, 6, 4, HOT); r(1, hy + 5 + bob, 4, 1, HOT);
    r(0, hy - 1 + bob, 2, 2, HOT); r(4, hy - 1 + bob, 2, 2, HOT);
    r(1, hy + bob, 1, 1, MID); r(4, hy + bob, 1, 1, MID);
    if (extra.shades) {
      const drop = extra.drop ?? 0;
      // Slim wraparounds: a brow bar and two small lenses, with fur showing
      // all round. They stay bright while falling so the drop can be seen.
      const frame = drop < 0 ? GLINT : BG;
      const top = hy + 2 + drop;
      r(-0.5, top, 6.5, 0.5, frame);
      r(0.5, top + 0.5, 2, 1, frame); r(3.5, top + 0.5, 2, 1, frame);
      for (const lens of [1, 4]) r(lens, top + 0.5, 0.5, 0.5, GLINT);
    } else if (mode === 'yawn' || mode === 'lick') {
      r(1, hy + 3 + bob, 2, 1, BG); r(4, hy + 3 + bob, 2, 1, BG);
      if (mode === 'yawn') r(3, hy + 4, 2, 2, BG);
    } else {
      r(2, hy + 2, 1, 2, BG); r(4, hy + 2, 1, 2, BG);
    }
    r(3, hy + 4 + bob, 1, 1, SOFT);
    if (mode === 'lick') r(3, -5 + bob, 2, 4, GLINT);
    if (mode === 'swipe') {
      const jab = t >= B.boop - 120 && t < B.boop + 180 ? 4 : 1;
      r(4, -5, 2 + jab, 2, GLINT);
    }
    if (extra.paw) { r(3, -5, 4, 2, HOT); r(6, -5, 1, 2, GLINT); }
  });
}

// ---- exterior ----------------------------------------------------------

const MOON = { x: 118, y: 18, r: 15 };

// Whatever passes in front of the moon turns black, pixel by pixel.
function moonlit(ctx) {
  return {
    set fillStyle(v) { this.ink = v; },
    get fillStyle() { return this.ink; },
    fillRect(x, y, w, h) {
      for (let py = y; py < y + h; py++) {
        for (let px = x; px < x + w; px++) {
          const behind = Math.hypot(px - MOON.x, py - MOON.y) <= MOON.r + 1;
          ctx.fillStyle = behind ? BG : this.ink;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    },
  };
}

function drawNight(ctx, t, scroll = 0) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(noise(i, 3) * W);
    const y = Math.floor(noise(i, 4) * 40);
    const tw = cycle(t, 11 + (i % 7), noise(i, 5));
    dot(ctx, x, y, tw > 0.8 ? MID : i % 3 ? SHADE : LOW);
  }
  for (let a = 0; a < TAU; a += 0.16) dot(ctx, MOON.x + Math.cos(a) * (MOON.r + 4), MOON.y + Math.sin(a) * (MOON.r + 4), DEEP);
  ellipse(ctx, MOON.x, MOON.y, MOON.r + 1, MOON.r + 1, SOFT);
  ellipse(ctx, MOON.x, MOON.y, MOON.r, MOON.r, MID);
  ellipse(ctx, MOON.x - 2, MOON.y - 2, MOON.r - 3, MOON.r - 3, HOT);
  for (const [dx, dy, rx] of [[-6, -3, 2], [3, 5, 3], [5, -6, 1], [-3, 7, 1], [8, 1, 1]]) ellipse(ctx, MOON.x + dx, MOON.y + dy, rx, rx, MID);
  // Two ranks of city.
  for (const [step, base, tall, body, lamp, seed] of [[11, 52, 18, DEEP, LOW, 21], [17, 60, 20, SHADE, MID, 33]]) {
    for (let i = -1; i < W / step + 1; i++) {
      const x = i * step - ((scroll * (seed > 30 ? 1 : 0.5)) % step);
      const k = i + Math.floor((scroll * (seed > 30 ? 1 : 0.5)) / step);
      const height = 6 + Math.floor(noise(k, seed) * tall);
      const top = base - height;
      rect(ctx, x, top, step - 2, H - top, body);
      rect(ctx, x, top, step - 2, 1, seed > 30 ? LOW : SHADE);
      if (noise(k, seed + 1) > 0.6) rect(ctx, x + step / 2 - 1, top - 4, 1, 4, LOW);
      for (let wy = top + 3; wy < H - 1; wy += 4) {
        for (let wx = 2; wx < step - 4; wx += 4) {
          if (noise(k * 31 + wx, wy) > 0.62 && cycle(t, 3, noise(wx + k, wy + 7)) > -0.9) rect(ctx, x + wx, wy, 2, 1, lamp);
        }
      }
    }
  }
}

function searchlight(ctx, x, angle, ink) {
  for (let r = 6; r < 70; r += 2) {
    const half = 1 + r * 0.09;
    const cx = x + Math.sin(angle) * r;
    const y = 63 - Math.cos(angle) * r;
    rect(ctx, cx - half, y, half * 2, 1, ink);
  }
}

function drawRooftop(ctx, t) {
  searchlight(ctx, 100, -0.5 + cycle(t, 5) * 0.35, DEEP);
  drawNight(ctx, t);
  // The target tower, with its glass skylight.
  rect(ctx, 6, 50, 82, 14, BG);
  rect(ctx, 4, 49, 86, 2, MID);
  rect(ctx, 6, 51, 82, 1, LOW);
  for (let x = 10; x < 86; x += 8) for (let y = 55; y < 64; y += 5) rect(ctx, x, y, 4, 2, (x + y) % 3 ? SHADE : SOFT);
  // Water tank and aerial.
  rect(ctx, 9, 35, 13, 9, SHADE); rect(ctx, 9, 35, 13, 1, LOW);
  rect(ctx, 11, 44, 1, 5, LOW); rect(ctx, 19, 44, 1, 5, LOW);
  rect(ctx, 80, 30, 1, 19, LOW); dot(ctx, 80, 29, Math.floor(t / 400) % 2 ? GLINT : LOW);
  // Skylight.
  for (let i = 0; i < 6; i++) line(ctx, 34 + i * 4, 48, 36 + i * 3, 45, SOFT);
  rect(ctx, 36, 45, 16, 1, MID);
  const cut = span(t, 4000, 4900);
  if (cut > 0 && t < 5000) {
    // A pen-laser draws the circle, throwing sparks.
    const n = Math.floor(cut * 26);
    for (let i = 0; i <= n; i++) dot(ctx, 43 + Math.cos(i / 26 * TAU) * 7, 47 + Math.sin(i / 26 * TAU) * 2, GLINT);
    const x = 43 + Math.cos(cut * TAU) * 7;
    const y = 47 + Math.sin(cut * TAU) * 2;
    for (let i = 0; i < 6; i++) dot(ctx, x + (noise(i, Math.floor(t / 60)) - 0.5) * 9, y - noise(i + 9, Math.floor(t / 60)) * 6, i % 2 ? HOT : GLINT);
  }
  if (t >= 5000) {
    ellipse(ctx, 43, 47, 7, 2, BG);
    ring(ctx, 43, 47, 8, HOT, 2);
    const flip = span(t, 5000, 5400);
    if (flip < 1) ellipse(ctx, 43 - flip * 22, 47 - Math.sin(flip * Math.PI) * 12, 6, Math.max(0, Math.abs(Math.cos(flip * 9)) * 3), SOFT);
  }
  const figure = spyAt(t);
  if (!figure) return;
  drawAgent(t < 3200 ? moonlit(ctx) : ctx, t);
  const dust = span(t, B.land, B.land + 350);
  if (dust > 0 && dust < 1) for (let i = -4; i <= 4; i++) dot(ctx, 55 + i * (2 + dust * 4), 48 - Math.abs(i % 2) - dust * 3, MID);
}

// ---- interior ----------------------------------------------------------

const alarmAt = (t) => t >= B.alarm && t < B.outside;

function drawGallery(ctx, t) {
  const alarm = alarmAt(t);
  const flash = alarm && Math.floor(t / 210) % 2 === 0;
  rect(ctx, 0, 0, W, 57, flash ? DEEP : BG);
  // Panelled wall.
  for (let x = 12; x < W; x += 24) { rect(ctx, x, 5, 1, 45, flash ? LOW : DEEP); rect(ctx, x + 2, 5, 1, 45, flash ? SHADE : DEEP); }
  rect(ctx, 0, 4, W, 1, SHADE); rect(ctx, 0, 50, W, 1, SHADE);
  // Moonlight falling through the new hole.
  for (let y = 3; y < 57; y += 2) rect(ctx, 36 - y * 0.22, y, 13 + y * 0.44, 1, DEEP);
  ellipse(ctx, 42, 1, 8, 2, SOFT); ellipse(ctx, 42, 1, 6, 1, MID);
  // Portraits: the collection has a favourite sitter.
  for (const [x, w] of [[3, 20], [68, 22]]) {
    rect(ctx, x, 9, w, 19, LOW); rect(ctx, x + 1, 10, w - 2, 17, BG);
    rect(ctx, x, 9, w, 1, SOFT);
  }
  rect(ctx, 74, 20, 10, 7, SHADE); rect(ctx, 75, 14, 8, 7, LOW); rect(ctx, 75, 12, 2, 2, LOW); rect(ctx, 81, 12, 2, 2, LOW);
  dot(ctx, 77, 17, alarm ? GLINT : SOFT); dot(ctx, 80, 17, alarm ? GLINT : SOFT);
  ellipse(ctx, 13, 17, 3, 4, SHADE); rect(ctx, 8, 22, 11, 5, SHADE);
  // The tall window and the city behind it.
  rect(ctx, 138, 10, 22, 38, SOFT);
  rect(ctx, 140, 12, 20, 34, BG);
  const broken = t >= B.smash;
  ellipse(ctx, 152, 19, 4, 4, MID);
  for (let i = 0; i < 4; i++) { const h = 8 + noise(i, 77) * 14; rect(ctx, 140 + i * 5, 46 - h, 4, h, SHADE); dot(ctx, 141 + i * 5, 49 - h, MID); }
  if (!broken) {
    rect(ctx, 149, 12, 1, 34, SOFT); rect(ctx, 140, 28, 20, 1, SOFT);
    line(ctx, 142, 24, 147, 15, LOW);
  } else {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      const x = 150 + Math.cos(a) * 10;
      const y = 29 + Math.sin(a) * 17;
      line(ctx, x, y, 150 + Math.cos(a + 0.2) * (6 + (i % 3) * 2), 29 + Math.sin(a + 0.2) * (10 + (i % 2) * 5), MID);
    }
  }
  // Checkered floor.
  rect(ctx, 0, 57, W, 1, flash ? HOT : SOFT);
  rect(ctx, 0, 58, W, 6, DEEP);
  for (let row = 0; row < 3; row++) {
    const w = 10 + row * 4;
    for (let x = -w; x < W + w; x += w * 2) rect(ctx, 80 + (x - 80) * (1 + row * 0.12) + (row % 2) * w, 58 + row * 2, w, 2, SHADE);
  }
  // Pedestal.
  rect(ctx, 100, 53, 15, 4, SOFT); rect(ctx, 103, 47, 9, 6, LOW); rect(ctx, 105, 47, 1, 6, MID);
  rect(ctx, 99, 45, 17, 2, MID); rect(ctx, 99, 45, 17, 1, HOT);
  const lift = ease(t, 12400, 12950);
  if (t < B.swap) drawGem(ctx, 107, 40, t, 3);
  if (t >= B.swap) {
    const squeak = t >= B.boop && t < B.boop + 600;
    drawDuck(ctx, 104, 42, squeak && Math.floor(t / 110) % 2 === 0 ? 0 : 1);
    if (squeak) {
      for (let k = 0; k < 3; k++) {
        const r = 6 + k * 4 + span(t, B.boop, B.boop + 600) * 6;
        for (let a = -2.5; a <= -0.65; a += 0.14) dot(ctx, 104 + Math.cos(a) * r, 41 + Math.sin(a) * r, k ? MID : GLINT);
      }
    }
  }
  // The glass dome, lifted off and set aside.
  const dx = Math.round(lift * 16);
  const dy = Math.round(-Math.sin(lift * Math.PI) * 8 + lift * 12);
  if (lift < 0.98 && t < 14000) {
    for (let a = Math.PI; a <= TAU + 0.01; a += 0.13) dot(ctx, 107 + dx + Math.cos(a) * 7, 39 + dy + Math.sin(a) * 7, MID);
    rect(ctx, 100 + dx, 39 + dy, 1, 6, MID); rect(ctx, 114 + dx, 39 + dy, 1, 6, MID);
    line(ctx, 103 + dx, 36 + dy, 105 + dx, 34 + dy, GLINT);
  }
  if (alarm) drawSirens(ctx, t);
}

function drawSirens(ctx, t) {
  for (const [x, ph] of [[26, 0], [122, 1.7]]) {
    const a = t / 150 + ph;
    rect(ctx, x - 3, 0, 7, 3, Math.floor(t / 105) % 2 ? GLINT : HOT);
    for (const dir of [a, a + Math.PI]) {
      const reach = Math.cos(dir);
      for (let i = 4; i < 34; i += 2) rect(ctx, x + reach * i, 3 + i * 0.22, 2, 1 + i / 14, i < 18 ? SOFT : LOW);
    }
  }
}

function emitter(ctx, x, y) {
  rect(ctx, x - 1, y - 1, 3, 3, SOFT);
  dot(ctx, x, y, GLINT);
}

function laser(ctx, x0, y0, x1, y1, t, seed) {
  const bright = Math.floor(t / 70 + seed) % 5;
  line(ctx, x0, y0, x1, y1, bright ? MID : HOT);
  // A hot pulse travels the beam.
  const p = frac(t / 600 + seed * 0.37);
  for (let k = 0; k < 4; k++) dot(ctx, lerp(x0, x1, p + k * 0.02), lerp(y0, y1, p + k * 0.02), GLINT);
  emitter(ctx, x0, y0);
  emitter(ctx, x1, y1);
}

function drawLasers(ctx, t) {
  const on = ease(t, 6500, 7400);
  if (on <= 0 || t >= B.outside) return;
  const wild = alarmAt(t) ? 1 : 0;
  const quiet = t >= 11800 && t < B.alarm;
  const w = wild ? Math.sin(t / 120) * 9 : 0;
  // The high ward under the skylight parts for the landing.
  const gate = 40 + cycle(t, 24) * 2;
  if (!quiet || t < 12200) {
    laser(ctx, 30, gate + w * 0.3, 30 + 34 * on, gate - w * 0.3, t, 1);
    laser(ctx, 66, 53 - w, 66 + cycle(t, 16) * 3 + w, 30 + w, t, 2);
    laser(ctx, 72, 26 + w * 0.5, 72 + 24 * on, 40 + cycle(t, 20) * 2, t, 3);
    laser(ctx, 72, 56, 72 + 24 * on, 47 + cycle(t, 28) + w * 0.6, t, 4);
  } else {
    for (const [x, y] of [[30, 40], [66, 53], [72, 26], [72, 56], [96, 40]]) rect(ctx, x - 1, y - 1, 3, 3, LOW);
  }
  if (wild) {
    laser(ctx, 0, 30 + w, 98, 10 - w, t, 5);
    laser(ctx, 36, 6, 90 + w * 3, 56, t, 6);
    laser(ctx, 134, 8, 112 - w * 2, 56, t, 7);
  }
}

function drawGuards(ctx, t) {
  if (t < 17200 || t >= B.outside) return;
  for (const [delay, speed, k] of [[0, 1, 0], [420, 0.86, 1]]) {
    const x = Math.round(path([[17200 + delay, -14], [19300 + delay, 84 * speed - 12]], t));
    const step = t < 19300 + delay ? Math.floor(t / 130 + k) % 2 : 0;
    haloed(ctx, (g) => {
      // Peaked cap, broad coat, torch.
      rect(g, x - 3, 38, 7, 2, MID); rect(g, x + 2, 40, 4, 1, MID);
      rect(g, x - 2, 40, 5, 4, HOT); dot(g, x + 1, 41, BG);
      rect(g, x - 4, 44, 9, 8, SOFT); rect(g, x, 44, 1, 8, MID); rect(g, x - 4, 49, 9, 1, DEEP);
      line(g, x - 2, 52, x - 2 - step * 3, 57, SOFT, 2);
      line(g, x + 2, 52, x + 2 + step * 3, 57, SOFT, 2);
      line(g, x + 3, 45, x + 9, 47, MID, 2);
      rect(g, x + 9, 46, 3, 3, GLINT);
    });
    for (let i = 3; i < 22; i += 2) rect(ctx, x + 10 + i, 47 - i * 0.18 + Math.sin(t / 130 + k) * i * 0.12, 1, 1 + i * 0.22, i < 12 ? LOW : SHADE);
  }
}

function drawGlass(ctx, t) {
  const p = (t - B.smash) / 700;
  if (p < 0 || p >= 1 || t >= B.outside) return;
  for (let i = 0; i < 46; i++) {
    const a = Math.PI * (0.55 + noise(i, 91) * 0.95);
    const r = (8 + noise(i, 92) * 46) * (1 - (1 - p) * (1 - p));
    const x = 150 + Math.cos(a) * r;
    const y = 29 + Math.sin(a) * r * 0.7 + p * p * 16;
    if (i % 3 === 0) line(ctx, x, y, x + 2, y - 2, GLINT);
    else dot(ctx, x, y, i % 2 ? HOT : MID);
  }
}

function drawInterior(ctx, t) {
  drawGallery(ctx, t);
  drawLasers(ctx, t);
  const cat = catAt(t);
  if (cat) drawCat(ctx, Math.round(cat.x), Math.round(cat.y), cat.mode, cat.f, t);
  drawGuards(ctx, t);
  drawAgent(ctx, t);
  if (t >= B.alarm && t < B.alarm + 700) {
    // The universal sign for "oh no".
    haloed(ctx, (g) => { rect(g, 92, 18, 3, 9, GLINT); rect(g, 92, 29, 3, 3, GLINT); });
  }
  if (t >= 14250 && t < 14500) ring(ctx, 90, 49, 3 + span(t, 14250, 14500) * 7, GLINT);
  drawGlass(ctx, t);
  if (t >= B.smash && t < B.smash + 90) for (let y = 0; y < H; y += 2) rect(ctx, 0, y, W, 1, MID);
}

// ---- escape ------------------------------------------------------------

function drawEscape(ctx, t) {
  searchlight(ctx, 24, 0.55 + cycle(t, 7) * 0.4, SHADE);
  searchlight(ctx, 140, -0.5 + cycle(t, 9, 0.4) * 0.4, SHADE);
  drawNight(ctx, t, (t - B.outside) / 260);
  searchlight(ctx, 66, cycle(t, 11, 0.2) * 0.6, DEEP);
  // The tower we just left, sliding away.
  const slide = (t - B.outside) / 95;
  if (slide < 40) {
    const x = -slide;
    rect(ctx, x, 0, 20, H, BG); rect(ctx, x + 19, 0, 1, H, MID);
    for (let y = 2; y < H; y += 7) rect(ctx, x + 4, y, 9, 3, SHADE);
    rect(ctx, x + 11, 8, 9, 14, HOT); rect(ctx, x + 12, 10, 8, 10, BG);
    for (let i = 0; i < 14; i++) {
      const p = span(t, B.outside, B.outside + 900);
      dot(ctx, x + 20 + noise(i, 95) * 30 * p, 14 + (noise(i, 96) - 0.3) * 30 * p + p * p * 20, i % 2 ? GLINT : MID);
    }
  }
  drawAgent(ctx, t);
  const pop = span(t, B.umbrella, B.umbrella + 400);
  if (pop > 0 && pop < 1) ring(ctx, 62, 16, 4 + pop * 20, pop < 0.5 ? GLINT : MID, 3 + pop * 9);
  if (t >= 23500) {
    // Wait.
    const f = spyAt(t);
    if (f && Math.floor(t / 170) % 2 === 0) for (const x of [0, 6]) haloed(ctx, (g) => { rect(g, f.x + 14 + x, f.y - 18, 2, 3, GLINT); rect(g, f.x + 13 + x, f.y - 20, 4, 2, GLINT); rect(g, f.x + 14 + x, f.y - 13, 2, 2, GLINT); });
  }
}

function drawCloseUp(ctx, t) {
  const q = span(t, B.closeUp, B.cat);
  rect(ctx, 0, 0, W, H, BG);
  // Shock lines rush in toward the face.
  for (let i = 0; i < 38; i++) {
    const a = i / 38 * TAU + noise(i, 101) * 0.1;
    const inner = 46 + noise(i, Math.floor(t / 90)) * 16;
    line(ctx, 62 + Math.cos(a) * inner * 1.5, 32 + Math.sin(a) * inner * 0.75, 62 + Math.cos(a) * 130, 32 + Math.sin(a) * 66, i % 3 ? SHADE : LOW);
  }
  const jolt = t >= 25000 && t < 25200 ? (Math.floor(t / 40) % 2) * 2 - 1 : 0;
  const x = 58 + jolt;
  // Face, hair and shoulders.
  rect(ctx, x - 28, 55, 56, 9, SOFT); rect(ctx, x - 8, 50, 16, 8, MID);
  ellipse(ctx, x, 31, 25, 26, SHADE);
  ellipse(ctx, x, 35, 21, 21, MID);
  ellipse(ctx, x - 2, 33, 18, 18, HOT);
  for (let i = -23; i <= 23; i++) rect(ctx, x + i, 8 + Math.round(i * i / 40), 1, 9 + Math.round(Math.sin(i * 0.5) * 2 + (i < -6 ? 5 : 0)), LOW);
  // Goggles shoved up onto the forehead.
  rect(ctx, x - 24, 15, 48, 2, SOFT);
  for (const gx of [-11, 11]) { ellipse(ctx, x + gx, 15, 8, 5, BG); ellipse(ctx, x + gx, 15, 6, 3, SOFT); line(ctx, x + gx - 4, 16, x + gx, 12, GLINT); }
  // Eyes: smug at first, then enormous with shrinking pupils.
  const wide = ease(t, 24850, 25050);
  for (const ex of [-9, 9]) {
    const ry = lerp(1.2, 7, wide);
    ellipse(ctx, x + ex, 31, 7, ry, GLINT);
    const pupil = lerp(2, 0.6, ease(t, 25100, 25800));
    ellipse(ctx, x + ex + (t > 25400 ? 2 : 0), 31, pupil + 0.5, Math.min(ry, pupil + 0.8), BG);
    line(ctx, x + ex - 6, lerp(27, 20, wide) + (ex < 0 ? -1 : 1), x + ex + 6, lerp(27, 20, wide) + (ex < 0 ? 1 : -1), BG, 2);
  }
  dot(ctx, x, 38, SOFT); dot(ctx, x + 1, 39, SOFT);
  if (wide < 0.5) { line(ctx, x - 7, 45, x + 2, 47, BG); line(ctx, x + 2, 47, x + 8, 43, BG); }
  else { const gape = Math.round(2 + wide * 3); ellipse(ctx, x, 47, 5, gape, BG); rect(ctx, x - 3, 45, 7, 1, GLINT); }
  // A single bead of sweat.
  const drip = span(t, 25200, 26200);
  if (drip > 0) { const y = 22 + drip * 20; ellipse(ctx, x + 22, y, 2, 2, GLINT); dot(ctx, x + 22, y - 3, GLINT); }
  // The prize, held up where nobody can miss it.
  const rise = ease(t, B.closeUp, 24700);
  const by = Math.round(lerp(72, 36, rise));
  drawYarn(ctx, 125 + jolt, by, 15, t);
  haloed(ctx, (g) => {
    rect(g, 112 + jolt, by + 13, 27, 5, SOFT);
    for (const fx of [112, 119, 126, 133]) rect(g, fx + jolt, by + 10, 5, 5, MID);
    rect(g, 116 + jolt, by + 18, 18, 20, LOW);
  });
  // Cinema bars close in.
  const bar = Math.round(3 * Math.min(1, q * 6));
  rect(ctx, 0, 0, W, bar, BG); rect(ctx, 0, H - bar, W, bar, BG);
  if (t < B.closeUp + 90) for (let y = 0; y < H; y += 2) rect(ctx, 0, y, W, 1, LOW);
}

// ---- the real professional ---------------------------------------------

export function heroCatAt(t) {
  if (t < B.cat) return null;
  if (t < B.liftOff + 400) return { x: 56, y: 50, flying: false };
  const q = span(t, B.liftOff + 400, 30500);
  const e = q * q * (3 - 2 * q);
  return { x: path([[0, 56], [0.35, 82], [0.62, 116], [1, 166]], e), y: path([[0, 50], [0.35, 26], [0.62, 26], [1, -8]], e), flying: true };
}

function drawFinale(ctx, t) {
  drawNight(ctx, t, 40);
  // A tiny umbrella, far off, still holding a ball of yarn.
  const fx = 14 + (t - B.cat) / 900;
  const fy = 16 + (t - B.cat) / 420;
  rect(ctx, fx - 4, fy, 9, 1, MID); rect(ctx, fx - 2, fy - 1, 5, 1, SOFT); rect(ctx, fx, fy + 1, 1, 3, SOFT); rect(ctx, fx - 1, fy + 4, 3, 4, SOFT);
  // Roof ledge and chimney.
  rect(ctx, 0, 51, 112, 13, BG); rect(ctx, 0, 50, 112, 2, MID);
  for (let y = 55; y < 64; y += 4) for (let x = (y % 8 ? 2 : 8); x < 110; x += 12) rect(ctx, x, y, 8, 1, SHADE);
  rect(ctx, 84, 36, 14, 14, SHADE); rect(ctx, 82, 34, 18, 3, LOW);
  const cat = heroCatAt(t);
  const x = Math.round(cat.x);
  const y = Math.round(cat.y);
  const shades = t >= 26900;
  const drop = t < 27150 ? -Math.round((1 - span(t, 26900, 27150)) * 5) : 0;
  const strapped = t >= 27900;
  // The cat dwindles as it heads off toward the moon.
  const size = lerp(2, 1.15, ease(t, B.liftOff + 400, 29600));
  const k = size / 2;
  if (cat.flying) {
    // Exhaust and a trail of glitter.
    for (let i = 1; i < 26; i++) {
      const then = heroCatAt(t - i * 45);
      if (!then?.flying) break;
      const jx = then.x - 9 * k + (noise(i, Math.floor(t / 60)) - 0.5) * i * 0.35;
      const jy = then.y - 3 * k + (noise(i + 40, Math.floor(t / 60)) - 0.5) * i * 0.35 + i * 0.2;
      rect(ctx, jx, jy, i < 8 ? 2 : 1, i < 8 ? 2 : 1, i < 6 ? GLINT : i < 14 ? HOT : MID);
    }
  }
  if (strapped) {
    haloed(ctx, (g) => { rect(g, x - 15 * k, y - 13 * k, 6 * k, 10 * k, SOFT); rect(g, x - 15 * k, y - 13 * k, 6 * k, 2, MID); rect(g, x - 14 * k, y - 3 * k, 4 * k, 2, LOW); });
    if (t >= B.liftOff) for (let i = 0; i < 6 + (Math.floor(t / 60) % 3) * 2; i++) rect(ctx, x - 14 * k + (i % 2), y - k + i, 4 - (i % 2) * 2, 1, i < 4 ? GLINT : HOT);
  }
  drawCat(cat.flying ? moonlit(ctx) : ctx, x, y, cat.flying ? 'fly' : 'sit', 1, t, size, { shades, drop, paw: t >= 27200 && !cat.flying });
  if (t >= 27200 && !cat.flying) {
    drawGem(ctx, x + 18, y - 18, t, 4);
    const burst = span(t, 27250, 27800);
    if (burst < 1) ring(ctx, x + 18, y - 18, 5 + burst * 16, burst < 0.5 ? GLINT : MID);
  } else if (cat.flying) drawGem(ctx, Math.round(x + 19 * k), Math.round(y - 8 * k), t, 2);
  // The collar radio checks in.
  if (t >= 27750 && t < B.liftOff + 300) for (let k = 0; k < 3; k++) { const r = 4 + frac(t / 420 + k / 3) * 16; for (let a = -0.9; a <= 0.5; a += 0.14) dot(ctx, x + 14 + Math.cos(a) * r, y - 10 + Math.sin(a) * r, MID); }
  const blast = span(t, B.liftOff, B.liftOff + 600);
  if (blast > 0 && blast < 1) for (let i = -6; i <= 6; i++) ellipse(ctx, x - 12 + i * (2 + blast * 5), 49 - Math.abs(i % 3), 2 + (1 - blast) * 2, 1 + (1 - blast) * 2, i % 2 ? SOFT : LOW);
  // Gone, with a twinkle.
  const gone = span(t, 30200, 30800);
  if (gone > 0 && gone < 1) {
    const r = Math.sin(gone * Math.PI) * 9;
    for (let i = -r; i <= r; i++) { dot(ctx, 142 + i, 8, GLINT); dot(ctx, 142, 8 + i, GLINT); }
  }
}

// ---- iris and staging --------------------------------------------------

export function irisRadius(t) {
  if (t < 1000) return 3 + easeIO(t / 1000) * 150;
  if (t < B.irisOut) return Infinity;
  return 3 + (1 - easeIO(span(t, B.irisOut, 31850))) * 150;
}

function drawIris(ctx, t) {
  const r = irisRadius(t);
  if (r >= 140) return;
  for (let y = 0; y < H; y++) {
    const dy = y - MOON.y;
    const half = Math.abs(dy) < r ? Math.round(Math.sqrt(r * r - dy * dy)) : 0;
    rect(ctx, 0, y, MOON.x - half, 1, BG);
    rect(ctx, MOON.x + half, y, W - MOON.x - half, 1, BG);
  }
  ring(ctx, MOON.x, MOON.y, r, MID);
  ring(ctx, MOON.x, MOON.y, r + 2, SHADE);
}

function drawSuperSpy(ctx, state, time) {
  const t = ((time % D) + D) % D;
  if (t < B.drop + 100) drawRooftop(ctx, t);
  else if (t < B.interior + 100) {
    // The camera follows the agent down through the roof.
    const p = easeIO(span(t, B.drop + 100, B.interior + 100));
    const drop = Math.round(p * H);
    drawRooftop(shifted(ctx, 0, -drop), Math.min(t, 5990));
    drawInterior(shifted(ctx, 0, H - drop), Math.max(t, B.interior));
  } else if (t < B.outside) {
    const hit = (t >= B.alarm && t < B.alarm + 450) || (t >= B.smash && t < B.smash + 300);
    const n = Math.floor(t / 55);
    drawInterior(hit ? shifted(ctx, (n % 3) - 1, n % 2) : ctx, t);
  } else if (t < B.closeUp) drawEscape(ctx, t);
  else if (t < B.cat) drawCloseUp(ctx, t);
  else drawFinale(ctx, t);
  drawIris(ctx, t);
}

export const SUPER_SPY_SCENE = {
  name: 'superspy',
  label: 'Super Spy',
  durationMs: SPY_DURATION_MS,
  stillAtMs: 9850,
  fade: 0.94,
  draw: drawSuperSpy,
};
