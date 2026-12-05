// Starfighter 2: "Mother".
//
// The original Starfighter is a dogfight seen from behind. This one starts as a
// side-scrolling shoot-'em-up, turns into a trench run, and then pulls a
// surprise: the dreadnought at the end of the trench is alive. The drones were
// its antibodies, the reactor door is an eyelid, and the pilot - after a long,
// slit-pupilled staring contest - lowers the guns. The giant cries one glowing
// tear, which becomes a hatchling, which the fighter escorts home before
// rolling out of the frame and into warp.
//
// Every frame is a pure function of loop time. The module is self-contained so
// scene-library.js can register it without touching the original Starfighter.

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

export const SF2_DURATION_MS = 31000;
const D = SF2_DURATION_MS;

export const SF2_BEATS = Object.freeze({
  arrive: 2600, wipe: 11000, trench: 11600, door: 15400, torpedo: 16500, hit: 17100,
  reveal: 17400, lock: 18300, soften: 20400, blink: 21000, tear: 21800, lidsClose: 23800,
  space: 24500, song: 26000, sweep: 27400, hearts: 27800, turn: 28400, dash: 29000,
});
const B = SF2_BEATS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const ease = (t, a, b) => easeIO(span(t, a, b));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const lerp = (a, b, p) => a + (b - a) * p;
const frac = (v) => v - Math.floor(v);
const noise = (i, k = 1) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function track(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return v0 + (v1 - v0) * easeIO((t - t0) / (t1 - t0));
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

function line(ctx, x0, y0, x1, y1, ink) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i++) dot(ctx, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, ink);
}

function ellipse(ctx, cx, cy, rx, ry, ink) {
  if (ry < 0.5 || rx < 0.5) { dot(ctx, cx, cy, ink); return; }
  const r = Math.floor(ry);
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + ry * 0.8))));
    rect(ctx, Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1, ink);
  }
}

function ring(ctx, cx, cy, r, ink, ry = r) {
  const n = Math.max(8, Math.round(Math.max(r, ry) * 7));
  for (let i = 0; i < n; i++) dot(ctx, cx + Math.cos(i * TAU / n) * r, cy + Math.sin(i * TAU / n) * ry, ink);
}

const through = (ctx, put) => ({
  set fillStyle(v) { ctx.fillStyle = v; },
  get fillStyle() { return ctx.fillStyle; },
  fillRect(x, y, w, h) { put(x, y, w, h); },
});

const rowClip = (ctx, y0, y1) => through(ctx, (x, y, w, h) => {
  const a = Math.max(y, y0);
  const b = Math.min(y + h, y1);
  if (b > a) ctx.fillRect(x, a, w, b - a);
});

function circleClip(ctx, cx, cy, r, inside) {
  return through(ctx, (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) {
      const dy = yy + 0.5 - cy;
      const half = Math.abs(dy) < r ? Math.sqrt(r * r - dy * dy) : 0;
      const a = Math.round(cx - half);
      const b = Math.round(cx + half);
      if (inside) {
        const l = Math.max(x, a);
        const rr = Math.min(x + w, b);
        if (rr > l) ctx.fillRect(l, yy, rr - l, 1);
      } else {
        if (Math.min(x + w, a) > x) ctx.fillRect(x, yy, Math.min(x + w, a) - x, 1);
        if (x + w > Math.max(x, b)) ctx.fillRect(Math.max(x, b), yy, x + w - Math.max(x, b), 1);
      }
    }
  });
}

// One-pixel dark outline so small ships separate from planets and plating.
function haloed(ctx, paint, edge = BG) {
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
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }
}

const INK = { 0: SHADE, 1: LOW, 2: MID, 3: HOT, 4: GLINT, 5: SOFT };

// Centre-anchored sprite, optionally mirrored and squashed vertically (rolls).
function sprite(ctx, rows, cx, cy, { flip = false, ys = 1, map = INK } = {}) {
  const h = rows.length;
  const w = rows[0].length;
  const n = Math.max(1, Math.round(h * ys));
  for (let j = 0; j < n; j++) {
    const row = rows[Math.min(h - 1, Math.floor(j * h / n))];
    let c = 0;
    while (c < w) {
      const ch = row[flip ? w - 1 - c : c];
      if (ch === '.') { c++; continue; }
      let e = c + 1;
      while (e < w && row[flip ? w - 1 - e : e] === ch) e++;
      rect(ctx, cx - w / 2 + c, cy - n / 2 + j, e - c, 1, map[ch]);
      c = e;
    }
  }
}

const HIT = { 0: GLINT, 1: GLINT, 2: GLINT, 3: GLINT, 4: GLINT, 5: GLINT };

// ---- sprites -------------------------------------------------------------

const FIGHTER = [
  '....11...........',
  '...1221......11..',
  '..12222221122221.',
  '5222222222223344.',
  '..12222221122221.',
  '...1221......11..',
  '....11...........',
];
const DRONE = ['..333..', '.22222.', '2252522', '.22222.', '..1.1..'];
const HEAVY = [
  '......333......',
  '....2222222....',
  '..22222222222..',
  '222255222552222',
  '222222222222222',
  '..22222222222..',
  '..1.2222222.1..',
  '..1.1.....1.1..',
];
const HATCH = ['..222..', '.22222.', '.24224.', '.22222.', '2.222.2', '...2...'];
const HEART = ['01010', '11111', '01110', '00100'];
const QUERY = ['111', '001', '011', '000', '010'];
const DIGITS = [
  '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111',
];

function glyph(ctx, rows, x, y, ink) {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) if (rows[r][c] === '1') dot(ctx, x + c, y + r, ink);
  }
}
function digits(ctx, n, x, y, ink) {
  const s = String(n).padStart(2, '0');
  for (let i = 0; i < s.length; i++) {
    const g = DIGITS[+s[i]];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r * 3 + c] === '1') dot(ctx, x + i * 4 + c, y + r, ink);
  }
}

// ---- stars, planets, explosions ------------------------------------------

const STARS = Array.from({ length: 52 }, (_, i) => ({ x: noise(i, 1) * W, y: noise(i, 2) * H, d: i % 3 }));
const STAR_V = [0.0213, 0.0427, 0.085];

function scroll(t) {
  if (t < B.space) return t;
  return B.space + (Math.min(t, B.dash) - B.space) * 0.15 + Math.max(0, t - B.dash) * 2.5;
}

function starfield(ctx, t, streak) {
  const sc = scroll(t);
  for (const s of STARS) {
    const x = (((s.x - sc * STAR_V[s.d]) % W) + W) % W;
    const len = 1 + streak * (10 + s.d * 20);
    rect(ctx, x, s.y, len, 1, streak > 0.5 && s.d === 2 ? GLINT : [LOW, SOFT, MID][s.d]);
  }
}

function planet(ctx, cx, cy, r, ringRx) {
  const tilt = (x) => (x - cx) * 0.12;
  const arc = (front) => {
    const n = Math.round(ringRx * 8);
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n;
      const s = Math.sin(a);
      if ((s >= 0) !== front) continue;
      const x = cx + Math.cos(a) * ringRx;
      dot(ctx, x, cy + s * ringRx * 0.16 + tilt(x), front ? SOFT : LOW);
    }
  };
  arc(false);
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(Math.sqrt(r * r - dy * dy));
    rect(ctx, cx - half, cy + dy, half * 2 + 1, 1, Math.abs(dy) % 5 === 0 ? LOW : SHADE);
    rect(ctx, cx - half, cy + dy, Math.max(1, Math.round(half * 0.25)), 1, SOFT);
  }
  arc(true);
}

function burst(ctx, x, y, age, big = false) {
  const life = big ? 900 : 550;
  if (age < 0 || age > life) return;
  const p = age / life;
  const r = (big ? 18 : 9) * easeOut(p);
  const ink = p < 0.3 ? GLINT : p < 0.6 ? HOT : p < 0.8 ? MID : SOFT;
  if (p < 0.25) ellipse(ctx, x, y, r * 0.6, r * 0.6, GLINT);
  ring(ctx, x, y, r, ink);
  if (p < 0.5) ring(ctx, x, y, r * 0.55, MID);
  const n = big ? 20 : 9;
  for (let i = 0; i < n; i++) {
    const a = noise(i, 7) * TAU;
    const d = (0.5 + noise(i, 8)) * r * 1.2;
    dot(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, p < 0.6 ? HOT : SOFT);
  }
}

function plume(ctx, x, y, dir, len, t) {
  const l = Math.max(1, Math.round(len + Math.sin(t / 45)));
  rect(ctx, dir > 0 ? x - 9 - l : x + 8, y - 1, l, 3, SOFT);
  rect(ctx, dir > 0 ? x - 9 - l * 0.6 : x + 8, y, l * 0.6, 1, HOT);
}

// ---- act 1: side-scrolling dogfight --------------------------------------

const KILLS = [
  [4600, 20], [5000, 32], [5400, 44], [6400, 30], [6800, 40],
  [7200, 24], [7600, 36], [8200, 28], [8600, 44], [9000, 34],
];
const ACE = { appear: 9300, settle: 10300, hits: [10300, 10500, 10700] };
const SHIP_X = 40;
const BOLT_MS = 300;
const SHIP_Y = [
  [B.arrive, 32],
  ...KILLS.map(([tk, y]) => [tk - BOLT_MS, y]),
  [10000, 32], [10400, 32], [11700, 32],
];
const shipYAt = (t) => track(SHIP_Y, t);

function droneAt(i, t) {
  const [tk, yk] = KILLS[i];
  const e = tk - 1500;
  if (t < e || t > tk) return null;
  const p = (t - e) / 1500;
  return { x: 175 - 75 * p, y: yk + 10 * Math.sin(i * 2.1 + p * TAU * 1.5) * (1 - p) };
}

function heavyAt(t) {
  if (t < ACE.appear || t > ACE.hits[2]) return null;
  const p = span(t, ACE.appear, ACE.settle);
  return { x: lerp(175, 105, easeIO(p)), y: 32 + (p < 1 ? 3 * Math.sin(t / 200) : 0) };
}

function shipX(t) {
  return t < 500 ? -30 : t < B.arrive ? -30 + 70 * easeOut(span(t, 500, B.arrive)) : SHIP_X;
}
const bobY = (t) => Math.sin(t / 260) * 0.6;

function drawFighter(ctx, x, y, t, dir, ys, len) {
  haloed(ctx, (c) => {
    plume(c, x, y, dir, len, t);
    sprite(c, FIGHTER, x, y, { flip: dir < 0, ys });
  });
}

function drawPip(ctx, x, y, dir, t) {
  haloed(ctx, (c) => {
    rect(c, x - 2, y - 1, 5, 2, MID);
    rect(c, x - 1, y - 2, 3, 1, HOT);
    dot(c, x + (dir > 0 ? 3 : -3), y - 1, GLINT);
    dot(c, x - dir * 3, y, t % 200 < 100 ? HOT : SOFT);
  });
}

function drawSpace(ctx, t) {
  const warp = t < B.arrive - 200 ? 1 - ease(t, 300, B.arrive - 200) : 0;
  starfield(ctx, t, warp);
  planet(ctx, 118, 50, 22, 36);

  // Drone volleys: near-miss shots first, then the kills.
  KILLS.forEach(([tk, yk], i) => {
    if (i % 2) return;
    const tf = tk - 1300;
    const ta = tf + 1008;
    const target = shipYAt(ta) + (i % 4 < 2 ? 8 : -8);
    const d0 = droneAt(i, tf);
    if (t < tf || !d0) return;
    const p = (t - tf) / (ta - tf);
    const x = lerp(d0.x, SHIP_X + 4, p);
    const y = p < 1 ? lerp(d0.y, target, p) : target;
    if (x > -4) { rect(ctx, x, y, 3, 1, HOT); rect(ctx, x + 3, y, 2, 1, SOFT); }
  });
  KILLS.forEach(([tk, yk], i) => {
    const d = droneAt(i, t);
    if (d) sprite(ctx, DRONE, d.x, d.y);
    const age = t - tk;
    burst(ctx, 100, yk, age);
    const tf = tk - BOLT_MS;
    if (t >= tf && t < tk) {
      const bx = 49 + (t - tf) / BOLT_MS * 47;
      rect(ctx, bx - 4, shipYAt(tf) + 0, 6, 1, GLINT);
      rect(ctx, bx - 9, shipYAt(tf) + 0, 5, 1, HOT);
    }
  });
  const heavy = heavyAt(t);
  if (heavy) {
    const flash = ACE.hits.some((h) => t >= h && t < h + 90);
    if (t > ACE.settle - 400 && t < ACE.hits[0]) ring(ctx, heavy.x - 8, heavy.y, 3 + (t % 400) / 130, SOFT);
    sprite(ctx, HEAVY, heavy.x, heavy.y, { map: flash ? HIT : INK });
  }
  ACE.hits.forEach((h, i) => {
    if (t >= h - BOLT_MS && t < h) {
      const bx = 49 + (t - (h - BOLT_MS)) / BOLT_MS * 53;
      rect(ctx, bx - 4, 32, 6, 1, GLINT);
      rect(ctx, bx - 9, 32, 5, 1, HOT);
    }
    if (i === 2) burst(ctx, 105, 32, t - h, true);
    else burst(ctx, 106, 32 + (i ? -3 : 3), t - h - 20);
  });

  const kills = KILLS.filter(([tk]) => t >= tk).length + (t >= ACE.hits[2] ? 1 : 0);
  if (t > KILLS[0][0] && kills > 0) digits(ctx, kills, 3, 57, MID);

  // The fighter and Pip, its wing drone.
  const y = shipYAt(t) + bobY(t);
  const x = shipX(t);
  if (t > B.arrive - 220 && t < B.arrive + 260) ring(ctx, SHIP_X + 2, 32, (t - B.arrive + 220) / 30, SOFT);
  drawFighter(ctx, x, y, t, 1, 1, t < B.arrive ? 3 + 6 * (1 - span(t, 500, B.arrive)) : 3);
  const px = t < 1800 ? -30 : lerp(-30, 27, ease(t, 1800, 3000));
  drawPip(ctx, px, shipYAt(t - 250) + 9 + Math.sin(t / 300) * 1.5, 1, t);
}

// ---- act 2: the trench ---------------------------------------------------

const VX = 80;
const VY = 22;
const TOWERS = [[12700, 0.1], [13400, -0.5], [14100, 0.5], [14800, -0.5], [15700, -0.8], [15700, 0.8]];
const SHIP_S = 0.71;
const SHIP_OFF = [
  [B.trench, 0], [12700, -0.6], [13400, 0.5], [14100, -0.5], [14800, 0.6], [15700, 0], [18400, 0],
];
const shipOffAt = (t) => track(SHIP_OFF, t);

function drawTrench(ctx, t) {
  for (const s of STARS) if (s.y < 14) dot(ctx, s.x, s.y, s.d ? SOFT : LOW);
  for (let x = 0; x < W / 2; x++) {
    const s = (VX - x) / VX;
    const top = Math.round(VY - 8 * s);
    const bottom = Math.round(VY + 42 * s);
    rect(ctx, x, top, 1, bottom - top, DEEP);
    rect(ctx, W - 1 - x, top, 1, bottom - top, DEEP);
    for (const q of [0.33, 0.66]) {
      const y = VY + (42 - 50 * q) * s;
      dot(ctx, x, y, SHADE);
      dot(ctx, W - 1 - x, y, SHADE);
    }
  }
  line(ctx, VX, VY, 0, VY + 42, LOW);
  line(ctx, VX, VY, W - 1, VY + 42, LOW);
  line(ctx, VX, VY, 0, VY - 8, SOFT);
  line(ctx, VX, VY, W - 1, VY - 8, SOFT);

  // Rungs rush toward the camera; s = f^2 makes them accelerate.
  const rungs = [];
  for (let k = 0; k < 8; k++) rungs.push(frac(t / 900 + k / 8));
  rungs.sort((a, b) => a - b);
  for (const f of rungs) {
    const s = f * f;
    const yf = VY + 42 * s;
    const xl = VX - 80 * s;
    const xr = VX + 80 * s;
    const ink = s < 0.15 ? LOW : s < 0.4 ? SOFT : MID;
    rect(ctx, xl, yf, xr - xl, 1, s < 0.4 ? SHADE : LOW);
    rect(ctx, xl, yf - 50 * s, 1, 50 * s, ink);
    rect(ctx, xr - 1, yf - 50 * s, 1, 50 * s, ink);
    if (s > 0.05) { dot(ctx, xl, yf - 50 * s - 1, HOT); dot(ctx, xr - 1, yf - 50 * s - 1, HOT); }
    if (f > 0.3) rect(ctx, VX - 1, yf, 2, Math.max(1, 5 * s), LOW);
  }

  // Reactor door at the vanishing point.
  if (t > B.door) {
    const p = span(t, B.door, B.hit);
    const r = 1 + 15 * p * p;
    const opening = span(t, B.hit, B.hit + 400);
    ellipse(ctx, VX, VY, r, r, opening > 0 ? SOFT : DEEP);
    if (opening > 0) {
      ellipse(ctx, VX, VY, r * opening * 0.6, r * 0.9, GLINT);
      rect(ctx, VX, VY - r * 0.7, 1, r * 1.4, BG);
    } else {
      ring(ctx, VX, VY, r * 0.55, LOW);
      dot(ctx, VX, VY, HOT);
    }
    ring(ctx, VX, VY, r, MID);
    ring(ctx, VX, VY, r + 1.5, SHADE);
  }

  const shipOff = shipOffAt(t);
  const drawTower = ([tp, off]) => {
    const p = (t - (tp - 2197)) / 2600;
    if (p <= 0.04 || p > 1.18) return;
    const s = p * p;
    const x = VX + off * 70 * s;
    const yf = VY + 42 * s;
    const w = 16 * s;
    const h = 30 * s;
    rect(ctx, x - w / 2, yf - h, w, h, SOFT);
    rect(ctx, x - w / 2, yf - h, w, 1, GLINT);
    rect(ctx, x - w / 2, yf - h, 1, h, MID);
    rect(ctx, x - w / 4, yf - h * 0.6, Math.max(1, w / 2), Math.max(1, h * 0.12), BG);
    rect(ctx, x - w / 2 - 1, yf, w + 2, 1, SHADE);
    if (s > 0.08) { rect(ctx, x - 1, yf - h - 2, 2, 2, HOT); }
  };
  const before = (tw) => ((t - (tw[0] - 2197)) / 2600) ** 2 < SHIP_S;
  TOWERS.filter(before).forEach(drawTower);

  // The fighter from behind, banking with its lateral speed.
  const sx = VX + shipOff * 50;
  const bank = Math.max(-1, Math.min(1, (shipOffAt(t + 60) - shipOffAt(t - 60)) * 5));
  const sy = 52 + Math.sin(t / 300);
  haloed(ctx, (c) => {
    rect(c, sx - 1, sy - 3, 3, 6, MID);
    rect(c, sx, sy - 4, 1, 2, GLINT);
    for (let i = 2; i <= 6; i++) {
      rect(c, sx - i, sy + 1 + Math.round(bank * i * 0.3), 1, 2, i > 4 ? SOFT : MID);
      rect(c, sx + i, sy + 1 - Math.round(bank * i * 0.3), 1, 2, i > 4 ? SOFT : MID);
    }
    dot(c, sx - 3, sy + 3, HOT);
    dot(c, sx + 3, sy + 3, HOT);
    dot(c, sx, sy + 3 + (t % 100 < 50 ? 1 : 0), HOT);
  });
  TOWERS.filter((tw) => !before(tw)).forEach(drawTower);

  // Torpedo and impact.
  if (t >= B.torpedo && t < B.hit) {
    const p = easeIO(span(t, B.torpedo, B.hit));
    const x = lerp(VX, VX, p);
    const y = lerp(49, VY, p);
    rect(ctx, x, y, 2, 2, GLINT);
    rect(ctx, x, y + 2, 1, 5 * (1 - p) + 1, HOT);
  }
  if (t >= B.hit && t < B.hit + 700) burst(ctx, VX, VY, t - B.hit, true);
}

// ---- act 3: the eye ------------------------------------------------------

const eyeOpen = (t) => {
  if (t < B.space) {
    const base = t < B.lidsClose ? ease(t, B.reveal, 19500) : 1 - ease(t, B.lidsClose, B.space);
    const blink = t > B.blink && t < B.blink + 320 ? Math.sin(span(t, B.blink, B.blink + 320) * Math.PI) * 0.8 : 0;
    return Math.max(0, base - blink * base);
  }
  return 3.2 * ease(t, B.space, 25900);
};

const foreOff = (t) => 0.55 * Math.sin((t - 17000) / 750) * (1 - ease(t, 20200, 21000));

function drawLids(ctx, open) {
  const slab = (y, x0, x1) => {
    if (x1 <= x0) return;
    rect(ctx, x0, y, x1 - x0, 1, y % 6 === 0 ? DEEP : SHADE);
  };
  for (let y = 0; y < H; y++) {
    const q = (y < 32 ? 32 - y : y + 1 - 32) / Math.max(0.02, open * 35);
    const u0 = q >= 1 ? 0 : Math.sqrt((1 - q) / 0.7);
    const left = Math.round(79.5 - u0 * 80);
    const right = Math.round(79.5 + u0 * 80);
    if (open >= 3.05) continue;
    if (u0 > 1.2) continue;
    slab(y, 0, Math.min(W, left));
    slab(y, Math.max(0, right), W);
    if (q < 1 && left > 0 && left < W) rect(ctx, left - 1, y, 2, 1, MID);
    if (q < 1 && right > 0 && right < W) rect(ctx, right - 1, y, 2, 1, MID);
  }
  if (open < 0.04) rect(ctx, 0, 31, W, 2, LOW);
}

function drawEye(ctx, t) {
  rect(ctx, 0, 0, W, H, DEEP);
  for (let row = 0; row * 16 < H; row++) {
    rect(ctx, 0, row * 16, W, 1, SHADE);
    for (let x = (row % 2) * 10; x < W; x += 20) {
      rect(ctx, x, row * 16, 1, 16, SHADE);
      dot(ctx, x + 2, row * 16 + 2, LOW);
      dot(ctx, x + 2, row * 16 + 13, LOW);
    }
  }
  for (let k = 0; k < 18; k++) {
    const a = k * TAU / 18 + 0.2;
    line(ctx, 80 + Math.cos(a) * 80, 32 + Math.sin(a) * 40, 80 + Math.cos(a) * 100, 32 + Math.sin(a) * 52, LOW);
  }

  const oe = foreOff(t);
  const gx = foreOff(t - 200) * 12;
  const pulse = Math.sin(t / 160) * 0.6;
  const widen = ease(t, B.soften, 22200);
  const pw = lerp(2, 9, widen) + pulse * 0.4;
  const ph = lerp(16, 11, widen) + pulse;
  ellipse(ctx, 80, 32, 78, 37, LOW);
  for (let k = 0; k < 9; k++) line(ctx, 6 + k * 3, 30 + (k % 3) * 4, 18 + k * 4, 22 + k * 2, SOFT);
  ellipse(ctx, 80 + gx, 32, 25, 25, SHADE);
  ellipse(ctx, 80 + gx, 32, 23, 23, SOFT);
  for (let k = 0; k < 28; k++) {
    const a = k * TAU / 28;
    line(ctx, 80 + gx + Math.cos(a) * 9, 32 + Math.sin(a) * 9, 80 + gx + Math.cos(a) * 21, 32 + Math.sin(a) * 21, k % 2 ? MID : LOW);
  }
  ring(ctx, 80 + gx, 32, 22, MID);
  ellipse(ctx, 80 + gx, 32, pw, ph, BG);
  ring(ctx, 80 + gx, 32, Math.max(pw, 2), ph, SHADE);
  rect(ctx, 80 + gx - 9, 32 - 12, 4, 2, GLINT);
  rect(ctx, 80 + gx - 8, 32 - 10, 2, 3, HOT);
  rect(ctx, 80 + gx + 6, 32 + 8, 2, 1, MID);
  haloed(ctx, (c) => { rect(c, 80 + gx + 1, 32 + 2, 3, 1, GLINT); rect(c, 80 + gx + 2, 32 + 1, 1, 2, GLINT); });

  // The tear.
  if (t >= B.tear) {
    const grow = ease(t, B.tear, 23000);
    const drift = ease(t, 23000, B.lidsClose + 200);
    const x = lerp(58, 80, drift);
    const y = lerp(47, 34, drift) + (1 - drift) * grow * 4;
    const r = 1 + grow * 3 + drift * 8;
    ring(ctx, x, y, r + 1.5, LOW);
    ellipse(ctx, x, y, r, r * (1 + 0.35 * (1 - drift)), MID);
    ellipse(ctx, x, y, r * 0.6, r * 0.6, HOT);
    rect(ctx, x - r * 0.3, y - r * 0.4, 2, 2, GLINT);
  }

  // The lock-on reticle, then the pilot lets go of it.
  const lock = ease(t, B.reveal + 600, B.lock + 900);
  const release = ease(t, B.soften - 200, B.soften + 1000);
  if (t > B.reveal + 500 && release < 1) {
    const half = lerp(46, 18, lock) + release * 44;
    const ink = release > 0.3 ? SOFT : t > B.lock + 900 && t % 240 < 140 ? HOT : MID;
    const cx = 80 + gx;
    const L = 6;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        rect(ctx, cx + sx * half - (sx > 0 ? L - 1 : 0), 32 + sy * half * 0.62, L, 1, ink);
        rect(ctx, cx + sx * half, 32 + sy * half * 0.62 - (sy > 0 ? L - 1 : 0), 1, L, ink);
      }
    }
  }

  // The pilot and Pip, tiny in the foreground.
  const fx = 80 + oe * 30;
  haloed(ctx, (c) => {
    rect(c, fx - 1, 54, 3, 6, MID);
    rect(c, fx, 53, 1, 2, GLINT);
    for (let i = 2; i <= 5; i++) { rect(c, fx - i, 58, 1, 2, i > 3 ? SOFT : MID); rect(c, fx + i, 58, 1, 2, i > 3 ? SOFT : MID); }
    dot(c, fx, 60, t % 100 < 50 ? HOT : MID);
  });
  const pipX = fx - 14;
  haloed(ctx, (c) => { rect(c, pipX - 2, 58, 5, 2, MID); rect(c, pipX - 1, 57, 3, 1, HOT); });
  if (t > B.blink + 500 && t < 22800) glyph(ctx, QUERY, pipX - 1, 49 + Math.round(Math.sin(t / 120)), HOT);

  drawLids(ctx, eyeOpen(t));
}

// ---- act 4: home ---------------------------------------------------------

const WHALE_EYE = { x: 90, y: 31 };
const whaleDy = (t) => Math.sin(t / 900) * 1;

function drawWhale(ctx, t) {
  const dy = whaleDy(t);
  ellipse(ctx, 28, 34 + dy, 72, 19, DEEP);
  ellipse(ctx, 28, 36 + dy, 70, 14, SHADE);
  for (let x = -44; x <= 98; x += 2) dot(ctx, x, 34 + dy - 19 * Math.sqrt(Math.max(0, 1 - ((x - 28) / 72) ** 2)), LOW);
  for (let k = 0; k < 8; k++) rect(ctx, -30 + k * 14, 41 + dy, 9, 1, LOW);
  line(ctx, 62, 44 + dy, 50, 58, LOW);
  line(ctx, 50, 58, 74, 47 + dy, LOW);
  line(ctx, 62, 44 + dy, 74, 47 + dy, SHADE);
  for (let k = 0; k < 12; k++) {
    const age = t - (B.sweep + k * 70);
    const ink = age < 0 ? LOW : age < 900 ? HOT : SOFT;
    rect(ctx, -20 + k * 7, 33 + dy, 2, 2, ink);
  }
  const blink = (t >= 26200 && t < 26450) || (t >= 27700 && t < 27950);
  if (blink) {
    rect(ctx, WHALE_EYE.x - 6, WHALE_EYE.y + dy, 13, 1, MID);
  } else {
    ellipse(ctx, WHALE_EYE.x, WHALE_EYE.y + dy, 6, 3, SOFT);
    rect(ctx, WHALE_EYE.x + 1, WHALE_EYE.y - 1 + dy, 1, 3, BG);
    dot(ctx, WHALE_EYE.x - 2, WHALE_EYE.y - 1 + dy, HOT);
  }
}

export function hatchAt(t) {
  const bob = Math.sin(t / 240) * 1.4;
  const p = ease(t, B.song, 27200);
  return { x: lerp(108, 97, p), y: 35 + bob - 4 * Math.sin(p * TAU) * (1 - p) };
}

export function fighterFinaleAt(t) {
  const dash = Math.max(0, t - B.dash) / 1000;
  const phi = span(t, B.turn, B.dash) * Math.PI;
  const c = Math.cos(phi);
  return {
    x: 128 + dash * dash * 130,
    y: 30 + 1.2 * Math.sin(t / 500),
    dir: t >= B.dash ? 1 : c > 0 ? -1 : 1,
    ys: t >= B.turn && t < B.dash ? Math.max(0.3, Math.abs(c)) : 1,
    dashing: dash > 0,
  };
}

function drawFinale(ctx, t) {
  const streak = ease(t, B.dash, 30400);
  starfield(ctx, t, streak);
  if (streak < 0.9) planet(ctx, 140, 13, 9, 15);
  if (t < B.dash + 800) drawWhale(ctx, t);
  for (const s of [B.song, B.song + 500, B.sweep]) {
    const age = t - s;
    if (age >= 0 && age < 1100) ring(ctx, WHALE_EYE.x, WHALE_EYE.y + whaleDy(t), 2 + age / 22, age < 400 ? MID : age < 800 ? SOFT : LOW, (2 + age / 22) * 0.8);
  }
  if (t < B.dash + 800) {
    const h = hatchAt(t);
    for (let i = 3; i >= 1; i--) {
      const q = hatchAt(t - i * 90);
      if (Math.abs(q.x - h.x) + Math.abs(q.y - h.y) > 1) dot(ctx, q.x + 4, q.y + 3, i === 1 ? SOFT : LOW);
    }
    haloed(ctx, (c) => sprite(c, HATCH, h.x, h.y));
    if (t >= B.hearts && t < B.hearts + 900) {
      const age = t - B.hearts;
      glyph(ctx, HEART, h.x - 3, h.y - 10 - age * 0.012, age < 600 ? HOT : MID);
      if (age > 250) glyph(ctx, HEART, h.x + 4, h.y - 8 - (age - 250) * 0.012, age < 700 ? MID : SOFT);
    }
  }
  const f = fighterFinaleAt(t);
  drawFighter(ctx, f.x, f.y, t, f.dir, f.ys, f.dashing ? 5 + (t - B.dash) / 60 : 2);
  const pd = Math.max(0, t - B.dash - 150) / 1000;
  if (!f.dashing || pd > 0) drawPip(ctx, 144 + pd * pd * 130, 41 + Math.sin(t / 400) * 1.2, f.dashing ? 1 : -1, t);
  drawLids(ctx, eyeOpen(t));
}

// ---- staging -------------------------------------------------------------

function drawStarfighter2(ctx, state, time) {
  const t = ((time % D) + D) % D;
  if (t < B.wipe) drawSpace(ctx, t);
  else if (t < B.trench) {
    const yb = Math.round(span(t, B.wipe, B.trench) * H);
    drawTrench(rowClip(ctx, 0, yb), t);
    drawSpace(rowClip(ctx, yb, H), t);
    rect(ctx, 0, yb, W, 1, GLINT);
  } else if (t < B.reveal) drawTrench(ctx, t);
  else if (t < B.reveal + 900) {
    const r = easeIO(span(t, B.reveal, B.reveal + 900)) * 120;
    drawTrench(circleClip(ctx, VX, VY, r, false), t);
    drawEye(circleClip(ctx, VX, VY, r, true), t);
    ring(ctx, VX, VY, r, GLINT);
  } else if (t < B.space) drawEye(ctx, t);
  else drawFinale(ctx, t);
}

export const STARFIGHTER_2_SCENE = {
  name: 'starfighter-2',
  label: 'Starfighter 2',
  durationMs: SF2_DURATION_MS,
  stillAtMs: 21900,
  fade: 0.9,
  draw: drawStarfighter2,
};
