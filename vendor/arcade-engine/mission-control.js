// ---- SCENE: mission control -----------------------------------------------
//
// A launch seen from the back of the room. Five controllers, each with their own
// habits, and a standing flight director watch the big board: pre-launch checks,
// countdown, liftoff with room shake, a tracking-camera climb and stage
// separation, the orbital map, a tense loss of signal, a faint returning blip,
// solar-panel deployment, an astronaut who waves back, and a room-wide
// celebration with fireworks, confetti, a high five and a thrown coffee mug.
//
// Pure function of scene time `t` (0..30000ms). No mutable state, no random
// numbers, and t=durationMs renders the exact same picture as t=0.

import {
  ARCADE_BG, ARCADE_INK, ARCADE_WIDTH, ARCADE_HEIGHT,
  drawArcadeSprite, drawArcadeLine, drawArcadeCircle,
  drawArcadeNumber, arcadePath, arcadeClamp01, easeInOutCubic,
} from './arcade-scenes.js';

export const MISSION_DURATION_MS = 30000;

// Big board geometry: centered wall projection screen.
const BOARD = { x: 30, y: 3, w: 100, h: 36, ix: 32, iy: 5, iw: 96, ih: 32 };

// Big 2x-scaled 3x5 digits for the countdown clock on the left wall panel.
const BIG_DIGITS = {
  0: ['111', '1.1', '1.1', '1.1', '111'],
  1: ['.1.', '11.', '.1.', '.1.', '111'],
  2: ['111', '..1', '111', '1..', '111'],
  3: ['111', '..1', '111', '..1', '111'],
  4: ['1.1', '1.1', '111', '..1', '..1'],
  5: ['111', '1..', '111', '..1', '111'],
};

function drawBigDigit(ctx, digit, left, top, ink) {
  const glyph = BIG_DIGITS[digit];
  if (!glyph) return;
  ctx.fillStyle = ink;
  for (let r = 0; r < glyph.length; r++) {
    for (let c = 0; c < 3; c++) {
      if (glyph[r][c] === '1') ctx.fillRect(left + c * 2, top + r * 2, 2, 2);
    }
  }
}

// Rocket sprite on the pad / ascending (7x18).
// The launch vehicle with its two strap-on boosters (11x22).
const ROCKET_SPRITE = [
  '.....3.....',
  '....333....',
  '....333....',
  '...23332...',
  '...23322...',
  '...33333...',
  '...23322...',
  '...21112...',
  '...23322...',
  '...23322...',
  '...22222...',
  '...13331...',
  '...23322...',
  '.3.23322.3.',
  '33323322333',
  '23223322232',
  '23223322232',
  '23223322232',
  '23223322232',
  '22222222222',
  '2.2.222.2.2',
  '....1.1....',
];

// Upper stage after separation (11x11).
const UPPER_STAGE_SPRITE = [
  '.....3.....',
  '....333....',
  '....333....',
  '...23332...',
  '...23322...',
  '...33333...',
  '...23322...',
  '...21112...',
  '...23322...',
  '...23322...',
  '...1.1.1...',
];

// Capsule core (7x7) for solar-panel deployment.
const CAPSULE_CORE = [
  '..232..',
  '.23332.',
  '2233322',
  '2333332',
  '2233322',
  '.22222.',
  '..121..',
];

// Deterministic hash in [0, 1) for static snow during signal loss.
function staticNoise(x, y, step) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + step * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

const D = MISSION_DURATION_MS;
const TAU = Math.PI * 2;
// Whole cycles per loop keep idle motion continuous across the seam.
const cycle = (t, cycles, phase = 0) => Math.sin(TAU * (t * cycles / D + phase));
const span01 = (t, a, b) => arcadeClamp01((t - a) / (b - a));
const inLoss = (t) => t >= 15500 && t < 20200;

function rect(ctx, x, y, w, h, ink) {
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

// Fill clipped to the big-board interior, so board art can never spill out.
function boardRect(ctx, ix, iy, x, y, w, h, ink) {
  const left = Math.max(Math.round(x), ix);
  const top = Math.max(Math.round(y), iy);
  const right = Math.min(Math.round(x) + w, ix + BOARD.iw);
  const bottom = Math.min(Math.round(y) + h, iy + BOARD.ih);
  if (right > left && bottom > top) rect(ctx, left, top, right - left, bottom - top, ink);
}

function boardDisc(ctx, ix, iy, cx, cy, r, ink) {
  for (let dy = -Math.floor(r); dy <= Math.floor(r); dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
    boardRect(ctx, ix, iy, cx - half, cy + dy, half * 2 + 1, 1, ink);
  }
}

// Room shake during peak liftoff thrust (t = 7000..10400ms).
export function missionShake(t) {
  if (t < 7000 || t > 10400) return { ox: 0, oy: 0 };
  const env = Math.sin(((t - 7000) / 3400) * Math.PI);
  const step = Math.floor(t / 55);
  const ox = env > 0.25 ? (step % 3 === 0 ? 1 : step % 3 === 1 ? -1 : 0) : 0;
  const oy = env > 0.35 ? (step % 2 === 0 ? 1 : 0) : 0;
  return { ox, oy };
}

// Countdown state: 5..0 from t=3500..6500ms, holds 0 briefly, fades for launch.
function countdownState(t) {
  if (t < 3500 || t >= 29000) return { digit: 5, active: false, ink: ARCADE_INK[1] };
  if (t < 6500) {
    const rem = 5 - Math.floor((t - 3500) / 600);
    return { digit: Math.max(0, rem), active: true, ink: rem <= 1 ? ARCADE_INK[3] : ARCADE_INK[2] };
  }
  if (t < 7600) return { digit: 0, active: true, ink: ARCADE_INK[3] };
  return { digit: 0, active: false, ink: ARCADE_INK[1] };
}

// Trajectory points along the orbital arc inside the big board.
function trajectoryPoint(p) {
  const u = arcadeClamp01(p);
  const x = 39 + u * 80;
  const y = 33 - Math.sin(u * Math.PI * 0.68) * 21 - u * 4;
  return { x: Math.round(x), y: Math.round(y) };
}

// ---- Left wall panel: countdown & 5 station GO/NO-GO lamps ----------------

function drawLeftPanel(ctx, ox, oy, t) {
  const px = 4 + ox;
  const py = 4 + oy;
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(px, py, 22, 34);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(px + 1, py + 1, 20, 32);

  // Countdown readout box
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(px + 3, py + 3, 16, 14);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(px + 4, py + 4, 14, 12);
  const cd = countdownState(t);
  if (cd.active || t < 3500 || t >= 27800) {
    drawBigDigit(ctx, cd.digit, px + 8, py + 5, cd.ink);
  } else {
    // During flight, show mission elapsed seconds (01..20)
    const met = Math.min(20, Math.max(1, Math.floor((t - 7000) / 1000)));
    drawArcadeNumber(ctx, String(met).padStart(2, '0'), px + 7, py + 8, t > 15500 && t < 20200 ? ARCADE_INK[1] : ARCADE_INK[2]);
  }

  // Five station status lamps (one per controller)
  const inLos = t >= 15500 && t < 20200;
  const recovered = t >= 21400 && t < 27600;
  for (let i = 0; i < 5; i++) {
    const ly = py + 19 + i * 3;
    let lit = 1; // 1 = dim, 2 = medium, 3 = bright
    if (t >= 800 + i * 480 && t < 15500) lit = t >= 6500 ? 3 : 2;
    if (inLos) {
      lit = i === 2 && Math.floor(t / 240) % 2 === 0 ? 3 : 1;
    } else if (t >= 20200 && t < 21400) {
      lit = i <= 2 ? 2 : 1;
    } else if (recovered) {
      lit = 3;
    }
    if (t >= 27800) lit = 1;
    ctx.fillStyle = ARCADE_INK[lit];
    ctx.fillRect(px + 4, ly, 14, 2);
  }
}

// ---- Right wall panel: tracking dish & signal strength bar ----------------

function drawRightPanel(ctx, ox, oy, t) {
  const px = 134 + ox;
  const py = 4 + oy;
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(px, py, 22, 34);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(px + 1, py + 1, 20, 32);

  // Small tracking dish silhouette at top-right aiming up-left
  drawArcadeLine(ctx, px + 11, py + 12, px + 15, py + 15, ARCADE_INK[2]);
  drawArcadeLine(ctx, px + 9, py + 15, px + 17, py + 15, ARCADE_INK[2]);
  drawArcadeLine(ctx, px + 7, py + 7, px + 13, py + 13, ARCADE_INK[3]);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(px + 7, py + 10, 2, 2);

  // Dish signal arcs when transmitting
  const inLos = t >= 15500 && t < 20200;
  if (t >= 6500 && t < 27600 && !inLos) {
    const pulse = Math.floor(t / 260) % 2;
    const ink = t >= 20200 && t < 21400 ? ARCADE_INK[2] : ARCADE_INK[3];
    if (pulse === 0) {
      ctx.fillStyle = ink;
      ctx.fillRect(px + 5, py + 5, 2, 1);
      ctx.fillRect(px + 4, py + 6, 1, 2);
    } else {
      ctx.fillStyle = ARCADE_INK[2];
      ctx.fillRect(px + 3, py + 3, 2, 1);
      ctx.fillRect(px + 2, py + 4, 1, 2);
    }
  }

  // Signal strength bar (5 segments)
  let strength = 2;
  if (t < 3500) strength = Math.min(3, 1 + Math.floor(t / 1200));
  else if (t < 15500) strength = 4;
  else if (inLos) strength = 0;
  else if (t < 21400) strength = Math.floor(t / 220) % 2 === 0 ? 1 : 0;
  else if (t < 23200) strength = 3;
  else if (t < 27600) strength = 5;
  else strength = 1;

  for (let i = 0; i < 5; i++) {
    const segY = py + 30 - i * 3;
    const active = i < strength;
    ctx.fillStyle = active ? (i >= 3 ? ARCADE_INK[3] : ARCADE_INK[2]) : ARCADE_INK[1];
    ctx.fillRect(px + 5, segY, 12, 2);
  }
}

// ---- Big Board: launch pad -> ascent -> orbital map -> LOS -> capsule -----

function drawBigBoard(ctx, ox, oy, t) {
  const bx = BOARD.x + ox;
  const by = BOARD.y + oy;
  const ix = BOARD.ix + ox;
  const iy = BOARD.iy + oy;

  // Outer bezel & screen interior
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(bx, by, BOARD.w, BOARD.h);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(bx + 1, by + 1, BOARD.w - 2, BOARD.h - 2);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(ix - 1, iy - 1, BOARD.iw + 2, BOARD.ih + 2);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(ix, iy, BOARD.iw, BOARD.ih);

  // Subtle corner calibration ticks
  ctx.fillStyle = ARCADE_INK[1];
  for (let x = ix + 12; x < ix + BOARD.iw; x += 16) {
    ctx.fillRect(x, iy, 1, 1);
    ctx.fillRect(x, iy + BOARD.ih - 1, 1, 1);
  }

  // Wipe transition back to pad at end of loop (t = 27500..29000)
  if (t >= 27500 && t < 29000) {
    const p = (t - 27500) / 1500;
    const wipeY = iy + Math.round(p * BOARD.ih);
    drawPadScene(ctx, ix, iy, 0);
    ctx.fillStyle = ARCADE_BG;
    ctx.fillRect(ix, wipeY, BOARD.iw, iy + BOARD.ih - wipeY);
    // Below the wipe line the last orbital picture is still on screen.
    const below = {
      set fillStyle(v) { ctx.fillStyle = v; },
      get fillStyle() { return ctx.fillStyle; },
      fillRect(x, y, w, h) {
        const top = Math.max(y, wipeY);
        if (y + h > top) ctx.fillRect(x, top, w, y + h - top);
      },
    };
    drawOrbitalMap(below, ix, iy, 27499);
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(ix, wipeY, BOARD.iw, 1);
    return;
  }

  // Pad & Liftoff, then the tracking camera
  if (t < 9300 || t >= 29000) {
    drawPadScene(ctx, ix, iy, t >= 29000 ? 0 : t);
    return;
  }
  if (t < 12600) {
    drawChaseCam(ctx, ix, iy, t);
    // The cut between cameras arrives as a bright field tear.
    if (t < 9420) for (let y = 0; y < BOARD.ih; y += 2) rect(ctx, ix, iy + y, BOARD.iw, 1, t < 9360 ? ARCADE_INK[2] : ARCADE_INK[1]);
    return;
  }

  // Stage-wipe into orbital map (t = 12600..13100)
  if (t < 13100) {
    const p = (t - 12600) / 500;
    const wipeX = ix + Math.round(p * BOARD.iw);
    drawOrbitalMap(ctx, ix, iy, t);
    ctx.fillStyle = ARCADE_BG;
    ctx.fillRect(wipeX, iy, ix + BOARD.iw - wipeX, BOARD.ih);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(wipeX, iy, 1, BOARD.ih);
    return;
  }

  // Orbital map, LOS, recovery & solar-panel capsule (t = 13100..27500)
  drawOrbitalMap(ctx, ix, iy, t);
}

const SKY = Array.from({ length: 34 }, (_, i) => ({ x: (i * 41 + 5) % BOARD.iw, y: (i * 23 + 3) % 26, k: i }));

function drawSky(ctx, ix, iy, t, drop = 0, streak = 0) {
  for (const s of SKY) {
    const y = (s.y + drop * (0.5 + (s.k % 4) * 0.25)) % BOARD.ih;
    const twinkle = cycle(t, 12, s.k * 0.13) > 0.8;
    boardRect(ctx, ix, iy, ix + s.x, iy + y - streak, 1, 1 + streak, twinkle ? ARCADE_INK[2] : ARCADE_INK[1]);
  }
}

function drawRocketSprite(ctx, ix, iy, left, top, sprite = ROCKET_SPRITE) {
  for (let r = 0; r < sprite.length; r++) {
    for (let c = 0; c < sprite[r].length; c++) {
      if (sprite[r][c] !== '.') boardRect(ctx, ix, iy, left + c, top + r, 1, 1, ARCADE_INK[sprite[r][c]]);
    }
  }
}

// Exhaust: a hot core, flickering skirt and the bright knots of shock diamonds.
function drawFlame(ctx, ix, iy, cx, top, len, t) {
  const flick = Math.floor(t / 70) % 3;
  for (let i = 0; i < len + flick; i++) {
    const p = i / (len + flick);
    const w = p < 0.25 ? 3 : p < 0.7 ? 5 - (flick === 1 ? 2 : 0) : 3 - (flick === 2 ? 2 : 0);
    boardRect(ctx, ix, iy, cx - Math.floor(w / 2), top + i, w, 1, p < 0.55 ? ARCADE_INK[2] : ARCADE_INK[1]);
    if (p < 0.65) boardRect(ctx, ix, iy, cx - (p < 0.3 ? 1 : 0), top + i, p < 0.3 ? 3 : 1, 1, ARCADE_INK[3]);
    if (i % 4 === 2) boardRect(ctx, ix, iy, cx - 1, top + i, 3, 1, ARCADE_INK[3]);
  }
}

function drawPadScene(ctx, ix, iy, t) {
  // The camera tilts up with the vehicle, sliding the pad out of frame.
  const tilt = Math.round(14 * easeInOutCubic(span01(t, 7900, 9300)));
  const groundY = iy + BOARD.ih - 3 + tilt;
  drawSky(ctx, ix, iy, t, tilt * 0.6);

  // Two floodlights crossing on the vehicle.
  if (t < 7600) {
    for (const [from, to] of [[8, 44], [88, 54]]) {
      for (let i = 1; i < 24; i++) {
        const p = i / 24;
        const x = from + (to - from) * p;
        const half = Math.round(1 + p * 2);
        boardRect(ctx, ix, iy, ix + x - half, groundY - 1 - i, half * 2, 1, '#05260f');
      }
      boardRect(ctx, ix, iy, ix + from - 2, groundY - 2, 4, 2, ARCADE_INK[3]);
    }
  }

  // Distant ridge, water tower and lightning mast.
  for (let x = 0; x < BOARD.iw; x++) {
    const h = 2 + Math.round(1.5 * Math.sin(x / 9) + Math.sin(x / 4));
    boardRect(ctx, ix, iy, ix + x, groundY - h, 1, h, '#073314');
  }
  boardRect(ctx, ix, iy, ix + 16, groundY - 11, 7, 4, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, ix + 17, groundY - 12, 5, 1, ARCADE_INK[2]);
  boardRect(ctx, ix, iy, ix + 17, groundY - 7, 1, 7, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, ix + 21, groundY - 7, 1, 7, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, ix + 63, groundY - 20, 1, 20, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, ix + 63, groundY - 21, 1, 1, Math.floor(t / 500) % 2 ? ARCADE_INK[3] : ARCADE_INK[1]);

  // Ground & launch pad base
  boardRect(ctx, ix, iy, ix, groundY, BOARD.iw, 3, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, ix + 38, groundY - 2, 20, 2, ARCADE_INK[2]);

  // Umbilical gantry tower to the left of the rocket
  const towerX = ix + 37;
  const towerTop = iy + 9 + tilt;
  boardRect(ctx, ix, iy, towerX, towerTop, 2, groundY - towerTop, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, towerX + 3, towerTop + 2, 1, groundY - towerTop - 2, ARCADE_INK[1]);
  for (let y = towerTop + 3; y < groundY; y += 4) boardRect(ctx, ix, iy, towerX, y, 4, 1, ARCADE_INK[1]);
  boardRect(ctx, ix, iy, towerX, towerTop - 1, 1, 1, Math.floor(t / 375) % 2 ? ARCADE_INK[3] : ARCADE_INK[1]);

  // Gantry arm retracts between t=5000..6200ms
  const armRetract = span01(t, 5000, 6200);
  if (armRetract < 1) boardRect(ctx, ix, iy, towerX + 4, iy + 16 + tilt, Math.max(1, Math.round(5 * (1 - armRetract))), 1, ARCADE_INK[3]);

  const climb = span01(t, 7000, 11800);
  const rocketX = ix + 43;
  const rocketY = iy + BOARD.ih - 27 - Math.round(climb * climb * 50);

  // Cryogenic vapour curling off the tank before ignition.
  if (t < 6300) {
    for (let i = 0; i < 6; i++) {
      const p = (t / 1000 + i / 6) % 1;
      boardRect(ctx, ix, iy, rocketX + 9 + p * 9, rocketY + 8 + (i % 2) * 4 + p * p * 5, p < 0.5 ? 2 : 1, 1, p < 0.35 ? ARCADE_INK[2] : ARCADE_INK[1]);
    }
  }

  drawRocketSprite(ctx, ix, iy, rocketX, rocketY);
  if (t >= 6300) {
    const len = t < 7000 ? 3 : 11;
    drawFlame(ctx, ix, iy, rocketX + 5, rocketY + 22, len, t);
    for (const side of [1, 9]) drawFlame(ctx, ix, iy, rocketX + side, rocketY + 21, Math.ceil(len * 0.55), t + 70);
  }

  // Billowing exhaust rolling out across the pad, lit from the flame side.
  if (t >= 6400) {
    const smoke = span01(t, 6400, 9000);
    for (let i = 13; i >= 0; i--) {
      const side = i % 2 ? 1 : -1;
      const reach = smoke * (4 + (i >> 1) * 6.5);
      const x = ix + 48 + side * (4 + reach);
      const y = groundY - 1 - (i % 3) - Math.round(Math.sin(i * 1.7 + t / 260));
      const r = 1.5 + Math.sin(Math.PI * Math.min(0.8, smoke)) * (4.5 - (i >> 1) * 0.35);
      boardDisc(ctx, ix, iy, x, y, r, ARCADE_INK[1]);
      boardDisc(ctx, ix, iy, x - side, y - 1, r * 0.55, i < 6 ? ARCADE_INK[2] : '#0d7027');
    }
  }
  if (t >= 6950 && t < 7120) boardRect(ctx, ix, iy, ix + 36, groundY - 3, 24, 3, ARCADE_INK[3]);

  // A giant count beside the vehicle.
  const cd = countdownState(t);
  if (t >= 3500 && t < 7000) {
    const beat = (t - 3500) % 600;
    drawBigDigit(ctx, cd.digit, ix + 76, iy + 7, beat < 160 ? ARCADE_INK[3] : ARCADE_INK[2]);
    if (beat < 300) drawArcadeCircle(ctx, ix + 79, iy + 11, 8 + Math.round(beat / 100), ARCADE_INK[1]);
  }
}

// The long-range tracking camera: cloud decks drop away, the sky empties, the
// curve of the world appears, and the spent first stage tumbles off.
function drawChaseCam(ctx, ix, iy, t) {
  const rise = span01(t, 9300, 12600);
  const thin = span01(t, 9300, 10800);
  drawSky(ctx, ix, iy, t, (t - 9300) / 45, thin < 0.8 ? 2 : 1);

  // Cloud decks rushing past.
  for (let i = 0; i < 9; i++) {
    const y = -6 + ((t - 9300) / 28 + i * 13) % 48;
    if (t > 10200 + (i % 3) * 120) continue;
    const x = (i * 37 + 7) % 86;
    boardDisc(ctx, ix, iy, ix + x, iy + y, 2, ARCADE_INK[1]);
    boardRect(ctx, ix, iy, ix + x - 7, iy + y + 1, 15, 2, ARCADE_INK[1]);
    boardRect(ctx, ix, iy, ix + x - 3, iy + y - 2, 7, 1, '#0d7027');
  }

  // The planet falls away into a curve.
  if (t > 10300) {
    const p = easeInOutCubic(span01(t, 10300, 11600));
    for (let x = 0; x < BOARD.iw; x++) {
      const n = (x - 48) / 48;
      const y = iy + BOARD.ih - Math.round(p * 8) + Math.round(n * n * 7);
      boardRect(ctx, ix, iy, ix + x, y, 1, iy + BOARD.ih - y, '#073a17');
      boardRect(ctx, ix, iy, ix + x, y, 1, 1, ARCADE_INK[2]);
      if (x % 2 === 0) boardRect(ctx, ix, iy, ix + x, y - 2, 1, 1, ARCADE_INK[1]);
    }
  }

  const buffet = t < 10600 ? (Math.floor(t / 60) % 3) - 1 : 0;
  const rx = ix + 43 + buffet;
  const separated = t >= 11000;
  if (!separated) {
    const ry = iy + 4 - Math.round(rise * 3);
    drawRocketSprite(ctx, ix, iy, rx, ry);
    drawFlame(ctx, ix, iy, rx + 5, ry + 22, 11, t);
    for (const side of [1, 9]) drawFlame(ctx, ix, iy, rx + side, ry + 21, 7, t + 70);
    return;
  }
  const sep = span01(t, 11000, 12500);
  const upperY = iy + 3 - Math.round(sep * 4);
  // Booster stage: backs away, then turns end over end.
  const bx = rx + 5 - sep * 24;
  const by = iy + 19 + sep * 11;
  const angle = sep * 4.2;
  const ax = Math.sin(-angle);
  const ay = Math.cos(angle);
  for (let k = -5; k <= 5; k += 0.5) {
    for (let w = -3; w <= 3; w += 0.5) {
      const edge = Math.abs(w) === 3 || k === -5;
      const band = Math.abs(k + 1.5) < 1;
      const nozzle = k > 3.5;
      if (nozzle && Math.abs(Math.abs(w) - 1.5) > 0.6) continue;
      boardRect(ctx, ix, iy, bx + ax * k + ay * w, by + ay * k - ax * w, 1, 1, band || nozzle ? ARCADE_INK[3] : edge ? ARCADE_INK[2] : ARCADE_INK[1]);
    }
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 1.9 + 0.4;
    boardRect(ctx, ix, iy, rx + 5 + Math.cos(a) * sep * 28, iy + 15 + Math.sin(a) * sep * 14, 1, 1, sep < 0.6 ? ARCADE_INK[3] : ARCADE_INK[1]);
  }
  drawRocketSprite(ctx, ix, iy, rx, upperY, UPPER_STAGE_SPRITE);
  if (t > 11180) drawFlame(ctx, ix, iy, rx + 5, upperY + 11, t < 11450 ? 15 : 9, t);
  if (t < 11350) {
    const p = span01(t, 11000, 11350);
    boardDisc(ctx, ix, iy, rx + 5, iy + 14, 4 * (1 - p), ARCADE_INK[3]);
    drawArcadeCircle(ctx, rx + 5, iy + 14, 4 + Math.round(p * 11), p < 0.5 ? ARCADE_INK[3] : ARCADE_INK[2]);
  }
}

function drawOrbitalMap(ctx, ix, iy, t) {
  const ox = ix - BOARD.ix;
  const oy = iy - BOARD.iy;

  drawSky(ctx, ix, iy, t);
  if (inLoss(t)) {
    // Interference rolls down the dead picture.
    for (const [offset, h] of [[0, 3], [19, 1]]) {
      const y = (Math.floor((t - 15500) / 55) + offset) % BOARD.ih;
      boardRect(ctx, ix, iy, ix, iy + y, BOARD.iw, h, '#073314');
    }
    // The ground station keeps calling into the dark.
    for (let k = 0; k < 3; k++) {
      const p = ((t - 15500) / 1500 + k / 3) % 1;
      const r = 4 + p * 52;
      for (let a = 0; a <= 1.35; a += 1.4 / r) {
        boardRect(ctx, ix, iy, ix + 7 + Math.cos(a) * r, iy + BOARD.ih - 9 - Math.sin(a) * r, 1, 1, p < 0.45 ? ARCADE_INK[2] : ARCADE_INK[1]);
      }
    }
  }

  // The world below: limb, thin atmosphere and slowly turning coastlines.
  for (let x = 0; x < BOARD.iw; x++) {
    const norm = (x - 10) / BOARD.iw;
    const limbY = iy + BOARD.ih - 7 + Math.round(norm * norm * 14);
    if (x % 2 === 0) boardRect(ctx, ix, iy, ix + x, limbY - 2, 1, 1, ARCADE_INK[1]);
    boardRect(ctx, ix, iy, ix + x, limbY, 1, iy + BOARD.ih - limbY, '#073a17');
    boardRect(ctx, ix, iy, ix + x, limbY, 1, 1, ARCADE_INK[2]);
    const turn = x + Math.floor(t / 500);
    for (let d = 2; d < 8; d += 2) {
      if (Math.sin(turn / 4.3 + d) + Math.sin(turn / 2.1 - d * 1.7) > 0.9) boardRect(ctx, ix, iy, ix + x, limbY + d, 1, 1, ARCADE_INK[1]);
    }
  }
  // Ground station, with its mast light.
  rect(ctx, ix + 7, iy + BOARD.ih - 8, 1, 3, ARCADE_INK[2]);
  rect(ctx, ix + 6, iy + BOARD.ih - 9, 3, 1, ARCADE_INK[3]);

  // Capsule close-up mode after signal lock (t >= 23200ms)
  if (t >= 23200) {
    // The craft slides aside to make room for the picture from inside.
    const cx = ix + 48 - Math.round(16 * crewOpen(t));
    const cy = iy + 15;
    // Dotted trail leading into the capsule
    for (let i = 0; i < 8; i++) {
      const p = 0.45 + i * 0.045;
      const pt = trajectoryPoint(p);
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(pt.x + ox, pt.y + oy, 1, 1);
    }

    // Solar panels unfold from 0..14px wide on each side (t = 23200..24500)
    const wingP = easeInOutCubic(arcadeClamp01((t - 23200) / 1300));
    const wingW = Math.round(wingP * 14);
    if (wingW > 0) {
      // Left and right solar arrays
      for (const side of [-1, 1]) {
        const wx = side < 0 ? cx - 4 - wingW : cx + 5;
        ctx.fillStyle = ARCADE_INK[2];
        ctx.fillRect(wx, cy - 2, wingW, 5);
        ctx.fillStyle = ARCADE_INK[3];
        ctx.fillRect(wx, cy, wingW, 1);
        ctx.fillStyle = ARCADE_BG;
        for (let sx = 3; sx < wingW; sx += 4) ctx.fillRect(wx + sx, cy - 2, 1, 5);
      }
    }
    drawArcadeSprite(ctx, CAPSULE_CORE, cx - 3, cy - 3, 1);
    // Steady recovery beacon above capsule
    if (Math.floor(t / 280) % 2 === 0) {
      drawArcadeCircle(ctx, cx, cy, 8, ARCADE_INK[1]);
    }
    // Sunlight sweeps across the new wings.
    for (const start of [24500, 26300]) {
      const p = span01(t, start, start + 700);
      if (p <= 0 || p >= 1) continue;
      const gx = cx - 18 + p * 36;
      boardRect(ctx, ix, iy, gx, cy - 2, 2, 5, ARCADE_INK[3]);
      boardRect(ctx, ix, iy, gx - 2, cy, 6, 1, ARCADE_INK[3]);
      boardRect(ctx, ix, iy, gx, cy - 5, 1, 11, ARCADE_INK[2]);
    }
    drawFireworks(ctx, ix, iy, t);
    drawCrewFeed(ctx, ix, iy, t);
    return;
  }

  // Trajectory progress: climbs to 0.46 at 15500, freezes during LOS, resumes at 20200
  let prog = 0;
  if (t < 15500) {
    prog = arcadeClamp01((t - 13000) / 2500) * 0.46;
  } else if (t < 20200) {
    prog = 0.46;
  } else {
    prog = 0.46 + arcadeClamp01((t - 20200) / 3000) * 0.34;
  }

  // The planned path, faint, shows where the craft ought to be.
  for (let i = Math.floor(prog * 24) + 2; i <= 22; i += 2) {
    const pt = trajectoryPoint(i / 24);
    rect(ctx, pt.x + ox, pt.y + oy, 1, 1, '#0d7027');
  }
  // Uplink pulses running from the station to the craft.
  if (!inLoss(t)) {
    const to = trajectoryPoint(prog);
    for (let i = 0; i < 5; i++) {
      const p = (t / 750 + i / 5) % 1;
      rect(ctx, ix + 7 + (to.x + ox - ix - 7) * p, iy + BOARD.ih - 9 + (to.y + oy - iy - BOARD.ih + 9) * p, 1, 1, t < 21400 && t >= 20200 ? ARCADE_INK[1] : ARCADE_INK[2]);
    }
  }

  // Draw dotted orbital path up to `prog`
  const dots = Math.floor(prog * 24);
  for (let i = 0; i <= dots; i++) {
    const pt = trajectoryPoint(i / 24);
    ctx.fillStyle = t >= 15500 && t < 20200 ? ARCADE_INK[1] : ARCADE_INK[2];
    ctx.fillRect(pt.x + ox, pt.y + oy, 1, 1);
  }

  // Loss of Signal (t = 15500..20200): static burst + blinking hollow reticle
  if (t >= 15500 && t < 20200) {
    const step = Math.floor(t / 110);
    // Initial tear burst
    if (t < 16000) {
      ctx.fillStyle = ARCADE_INK[2];
      for (let r = 0; r < 6; r++) {
        const sy = iy + 4 + ((step * 7 + r * 5) % (BOARD.ih - 8));
        ctx.fillRect(ix + 4, sy, BOARD.iw - 8, 1);
      }
    } else {
      // Sparse quiet static snow
      ctx.fillStyle = ARCADE_INK[1];
      for (let i = 0; i < 18; i++) {
        const sx = ix + 2 + Math.floor(staticNoise(i, 1, step) * (BOARD.iw - 4));
        const sy = iy + 2 + Math.floor(staticNoise(i, 2, step) * (BOARD.ih - 4));
        ctx.fillRect(sx, sy, 1, 1);
      }
    }
    // Blinking lost-contact reticle at last known point
    const last = trajectoryPoint(0.46);
    if (Math.floor(t / 320) % 2 === 0) {
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(last.x + ox - 2, last.y + oy, 1, 1);
      ctx.fillRect(last.x + ox + 2, last.y + oy, 1, 1);
      ctx.fillRect(last.x + ox, last.y + oy - 2, 1, 1);
      ctx.fillRect(last.x + ox, last.y + oy + 2, 1, 1);
    }
    return;
  }

  // First faint blip (20200..21400), then strong lock (21400..23200)
  const craft = trajectoryPoint(prog);
  const cx = craft.x + ox;
  const cy = craft.y + oy;
  if (t >= 20200 && t < 21400) {
    const pingP = ((t - 20200) % 600) / 600;
    const ink = pingP < 0.5 ? ARCADE_INK[2] : ARCADE_INK[1];
    ctx.fillStyle = ink;
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
    drawArcadeCircle(ctx, cx, cy, 2 + Math.round(pingP * 6), ARCADE_INK[1]);
  } else {
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
    if (t >= 21400) {
      const pingP = ((t - 21400) % 700) / 700;
      drawArcadeCircle(ctx, cx, cy, 3 + Math.round(pingP * 7), ARCADE_INK[2]);
    }
  }
}

const FIREWORKS = [[23700, 18, 9], [24150, 77, 8], [24750, 30, 18], [25350, 68, 23], [26050, 14, 15], [26600, 33, 7]];

function drawFireworks(ctx, ix, iy, t) {
  FIREWORKS.forEach(([born, x, y], k) => {
    const p = (t - born) / 850;
    if (p < 0 || p >= 1) return;
    const r = 2 + (1 - (1 - p) * (1 - p)) * 9;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + k;
      const py = Math.sin(a) * r * 0.8 + p * p * 4;
      boardRect(ctx, ix, iy, ix + x + Math.cos(a) * r, iy + y + py, 1, 1, p < 0.5 ? ARCADE_INK[3] : ARCADE_INK[2]);
      if (p > 0.2) boardRect(ctx, ix, iy, ix + x + Math.cos(a) * r * 0.65, iy + y + py * 0.65, 1, 1, ARCADE_INK[1]);
    }
    if (p < 0.2) boardRect(ctx, ix, iy, ix + x - 1, iy + y - 1, 3, 3, ARCADE_INK[3]);
  });
}

function crewOpen(t) {
  return easeInOutCubic(span01(t, 25100, 25500)) * (1 - span01(t, 27300, 27500));
}

// The surprise: a live picture from the capsule. Someone up there waves back.
function drawCrewFeed(ctx, ix, iy, t) {
  const open = crewOpen(t);
  if (open <= 0.05) return;
  const cx = ix + 80;
  const cy = iy + 15;
  const r = 13 * open;
  boardDisc(ctx, ix, iy, cx, cy, r + 1, ARCADE_INK[3]);
  boardDisc(ctx, ix, iy, cx, cy, r, ARCADE_BG);
  if (open < 0.95) return;
  // Shoulders, helmet, visor and a smile behind the glass.
  boardRect(ctx, ix, iy, cx - 8, cy + 8, 13, 4, ARCADE_INK[2]);
  boardRect(ctx, ix, iy, cx - 6, cy + 7, 9, 1, ARCADE_INK[2]);
  boardRect(ctx, ix, iy, cx - 3, cy + 10, 3, 2, ARCADE_INK[3]);
  boardDisc(ctx, ix, iy, cx - 2, cy - 1, 7, ARCADE_INK[2]);
  boardDisc(ctx, ix, iy, cx - 2, cy, 5, ARCADE_BG);
  boardRect(ctx, ix, iy, cx - 5, cy - 2, 2, 1, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx, cy - 2, 2, 1, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx - 5, cy + 1, 1, 1, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx + 1, cy + 1, 1, 1, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx - 4, cy + 2, 5, 1, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx - 5, cy - 6, 3, 1, ARCADE_INK[3]);
  // The glove, waving.
  const wave = Math.round(Math.sin(t / 120) * 2);
  for (const d of [0, 1]) {
    drawArcadeLine(ctx, cx + 4 + d, cy + 9, cx + 8 + d, cy + 4, ARCADE_INK[2]);
    drawArcadeLine(ctx, cx + 7 + d, cy + 4, cx + 7 + d + wave, cy - 1, ARCADE_INK[2]);
  }
  boardRect(ctx, ix, iy, cx + 7 + wave, cy - 4, 3, 3, ARCADE_INK[3]);
  boardRect(ctx, ix, iy, cx + 6 + wave, cy - 2, 1, 1, ARCADE_INK[3]);
  // Feed indicator.
  if (Math.floor(t / 250) % 2) boardRect(ctx, ix, iy, cx - 1, cy - 11, 2, 2, ARCADE_INK[3]);
}

// ---- Foreground: console desk, 5 controllers, standing director, paper ---

function controllerPose(index, t) {
  // Staggered cheer and return-to-seat offsets
  const cheerStart = 23400 + (index % 3) * 140;
  const sitStart = 27100 + index * 110;

  if (t >= cheerStart && t < sitStart) {
    const bounce = Math.floor((t - cheerStart) / 220) % 2;
    return { mode: 'cheer', dy: -4 - bounce };
  }
  if (t >= 20200 && t < cheerStart) {
    return { mode: 'alert', dy: -1 };
  }
  if (t >= 17400 && t < 20200) {
    // One controller slumps noticeably lower during LOS silence
    return { mode: 'slump', dy: index === 1 || index === 3 ? 2 : 1 };
  }
  if (t >= 7000 && t < 17400) {
    return { mode: 'lean', dy: -1 };
  }
  // Subtle pre-launch confirmation nod
  const checkAt = 900 + index * 480;
  if (t >= checkAt && t < checkAt + 360) {
    return { mode: 'nod', dy: 1 };
  }
  return { mode: 'seat', dy: 0 };
}

// Five people, five silhouettes, and a habit or two each.
function drawHair(ctx, index, cx, cy, ink, t) {
  if (index === 0) { // flat top
    rect(ctx, cx - 2, cy - 1, 5, 1, ink);
  } else if (index === 1) { // unruly tufts
    for (const [x, y] of [[-2, -1], [0, -2], [0, -1], [2, -1]]) rect(ctx, cx + x, cy + y, 1, 1, ink);
  } else if (index === 2) { // swinging ponytail
    const moving = t >= 23400 && t < 27600;
    const swing = moving ? Math.round(Math.sin(t / 110) * 1.5) : 0;
    rect(ctx, cx - 1, cy - 1, 3, 1, ink);
    rect(ctx, cx, cy + 4, 1, 2, ARCADE_INK[3]);
    rect(ctx, cx + swing, cy + 6, 2, 3, ARCADE_INK[3]);
    rect(ctx, cx + swing * 2, cy + 9, 1, 1, ARCADE_INK[3]);
  } else if (index === 3) { // top knot
    rect(ctx, cx - 1, cy - 3, 3, 2, ink);
    rect(ctx, cx, cy - 1, 1, 1, ink);
  } else { // backwards cap
    rect(ctx, cx - 2, cy - 1, 5, 2, ARCADE_INK[3]);
    rect(ctx, cx - 4, cy, 2, 1, ARCADE_INK[3]);
  }
}

function drawMug(ctx, x, y) {
  rect(ctx, x, y, 3, 3, ARCADE_INK[3]);
  rect(ctx, x + 3, y + 1, 1, 1, ARCADE_INK[3]);
}

function drawController(ctx, x, baseY, index, ox, oy, t) {
  const pose = controllerPose(index, t);
  const cheering = pose.mode === 'cheer';
  // Idle breathing, each a little out of step; the nervous one jiggles.
  let sway = pose.mode === 'seat' && cycle(t, 10, index * 0.21) > 0.85 ? 1 : 0;
  if (index === 1 && t >= 3500 && t < 6900) sway = Math.floor(t / 150) % 2;
  const cx = x + ox;
  const cy = baseY + pose.dy + sway + oy;
  const bodyInk = ARCADE_INK[2];
  const headInk = cheering ? ARCADE_INK[3] : ARCADE_INK[2];
  const lit = t >= 6300 && t < 9300;

  // Shoulders: five different builds and shirts, with a neck above them.
  const half = [5, 4, 4, 5, 6][index];
  const dimShirt = index === 2 || index === 3;
  const shirt = dimShirt ? ARCADE_INK[1] : bodyInk;
  rect(ctx, cx - half - 1, cy + 4, half * 2 + 3, 9, ARCADE_BG);
  rect(ctx, cx - half, cy + 6, half * 2 + 1, 5, shirt);
  rect(ctx, cx - half + 1, cy + 5, half * 2 - 1, 1, shirt);
  rect(ctx, cx - 1, cy + 4, 3, 1, headInk);
  if (index === 0) { // white collar
    rect(ctx, cx - 2, cy + 5, 2, 1, ARCADE_INK[3]);
    rect(ctx, cx + 1, cy + 5, 2, 1, ARCADE_INK[3]);
  } else if (index === 1) { // striped jumper
    for (const y of [6, 8]) rect(ctx, cx - half, cy + y, half * 2 + 1, 1, ARCADE_INK[1]);
  } else if (index === 2) { // piped jacket
    rect(ctx, cx - half, cy + 6, 1, 5, ARCADE_INK[2]);
    rect(ctx, cx + half, cy + 6, 1, 5, ARCADE_INK[2]);
  } else if (index === 3) { // braces
    rect(ctx, cx - 3, cy + 5, 1, 6, ARCADE_INK[3]);
    rect(ctx, cx + 3, cy + 5, 1, 6, ARCADE_INK[3]);
  } else { // mission patch
    rect(ctx, cx - 4, cy + 7, 2, 2, ARCADE_INK[3]);
  }
  // Chair back
  rect(ctx, x - 4 + ox, baseY + 7 + oy, 9, 1, ARCADE_BG);
  rect(ctx, x - 3 + ox, baseY + 8 + oy, 7, 4, ARCADE_INK[1]);
  rect(ctx, x - 3 + ox, baseY + 8 + oy, 7, 1, ARCADE_INK[3]);

  // Head + headset band
  rect(ctx, cx - 2, cy, 5, 4, headInk);
  drawHair(ctx, index, cx, cy, headInk, t);
  if (cheering) { // open mouth, mid-shout
    rect(ctx, cx - 1, cy + 2, 3, 1 + (Math.floor(t / 220 + index) % 2), ARCADE_BG);
  }
  rect(ctx, cx - 3, cy + 1, 1, 2, ARCADE_INK[3]);
  rect(ctx, cx + 3, cy + 1, 1, 2, ARCADE_INK[3]);
  // The glare of ignition catches every head.
  if (lit) {
    rect(ctx, cx - 2, cy, 5, 1, ARCADE_INK[3]);
    rect(ctx, cx - half + 1, cy + 5, half * 2 - 1, 1, ARCADE_INK[3]);
  }

  const arm = (side, ex, ey, hx, hy, ink = ARCADE_INK[3]) => {
    drawArcadeLine(ctx, cx + side * half, cy + 6, cx + ex, cy + ey, ink);
    drawArcadeLine(ctx, cx + ex, cy + ey, cx + hx, cy + hy, ink);
    rect(ctx, cx + hx, cy + hy - 1, 1, 2, ARCADE_INK[3]);
  };
  const beat = Math.floor(t / 180 + index) % 2;

  if (cheering) {
    if (index === 0) { // lets go of the coffee
      arm(-1, -8, 3, -8 - beat, -3);
      arm(1, 8, 3, 8, -3);
    } else if (index === 1) { // both arms windmilling
      arm(-1, -8, 2, -6 - beat * 4, -4 + beat * 2);
      arm(1, 8, 2, 10 - beat * 4, -2 - beat * 2);
    } else if (index === 2) { // fist pump
      arm(-1, -8, 7, -7, 3);
      arm(1, 7, 2 - beat * 2, 6, -3 - beat * 3);
    } else { // three and four share a high five
      const side = index === 3 ? 1 : -1;
      const clap = t >= 24400 && t < 25300;
      arm(-side, -side * 8, 2, -side * 8, -4 - beat);
      if (clap) arm(side, side * 9, 1, side * 12, -3);
      else arm(side, side * 8, 2, side * 9, -3 - beat);
    }
  } else if (pose.mode === 'slump' && index === 1) {
    // Head in both hands
    arm(-1, -7, 3, -4, 1, ARCADE_INK[2]);
    arm(1, 7, 3, 4, 1, ARCADE_INK[2]);
  } else if (pose.mode === 'alert' && index === 3) {
    arm(1, 8, 4, 7, -1, ARCADE_INK[2]); // pressing the headset closer
  } else if (index === 0 && t < 6000) {
    // A calm sip, every few seconds.
    const sip = (t % 3000) > 1800 && (t % 3000) < 2600;
    if (sip) {
      arm(1, 8, 6, 5, 2, ARCADE_INK[2]);
      drawMug(ctx, cx + 4, cy + 1);
    }
  }
}

function drawStationScreen(ctx, x, w, k, ox, oy, t) {
  const left = x + ox;
  const top = 45 + oy;
  rect(ctx, left, top, w, 9, ARCADE_INK[1]);
  rect(ctx, left + 1, top + 1, w - 2, 7, ARCADE_BG);
  rect(ctx, left + (w >> 1), top + 9, 1, 1, ARCADE_INK[1]);
  const inner = w - 2;
  if (inLoss(t)) {
    // Flatline, with the odd crackle.
    rect(ctx, left + 1, top + 4, inner, 1, ARCADE_INK[1]);
    const n = Math.floor(t / 140);
    rect(ctx, left + 1 + ((n * 5 + k * 3) % inner), top + 2 + ((n + k) % 5), 1, 1, ARCADE_INK[3]);
  } else if (t >= 23400 && t < 27600) {
    // A big tick on every screen.
    drawArcadeLine(ctx, left + 2, top + 4, left + 4, top + 6, ARCADE_INK[3]);
    drawArcadeLine(ctx, left + 4, top + 6, left + w - 3, top + 2, ARCADE_INK[3]);
  } else if (k % 2 === 0) {
    for (let i = 0; i < inner; i++) {
      const y = Math.round(Math.sin(i * 1.1 + (t / D) * TAU * (30 + k * 4)) * (t >= 6500 && t < 12600 ? 3 : 1.6));
      rect(ctx, left + 1 + i, top + 4 + y, 1, 1, ARCADE_INK[2]);
    }
  } else {
    for (let i = 0; i < inner - 1; i += 2) {
      const h = 2 + Math.round((cycle(t, 24 + i, k * 0.3 + i * 0.17) + 1) * 2);
      rect(ctx, left + 1 + i, top + 8 - h, 1, h, ARCADE_INK[2]);
    }
  }
}

// Confetti over the whole room for the celebration.
const CONFETTI = Array.from({ length: 56 }, (_, i) => ({
  x: (i * 47 + 3) % ARCADE_WIDTH, delay: (i * 137) % 1700, fall: 1900 + (i * 211) % 1100,
}));

function drawConfetti(ctx, t) {
  CONFETTI.forEach((c, i) => {
    const age = t - (23600 + c.delay);
    if (age < 0 || age > c.fall || t > 27900) return;
    const p = age / c.fall;
    const x = c.x + Math.sin(p * 11 + i) * 3;
    const flat = Math.floor(age / 110 + i) % 2;
    const y = -2 + p * 66;
    if (x > 34 && x < 128 && y > 9 && y < 33) return; // keep the board picture clear
    rect(ctx, x, y, flat ? 2 : 1, flat ? 1 : 2, i % 3 === 0 ? ARCADE_INK[3] : ARCADE_INK[2]);
  });
}

// The coffee makes a full, regrettable arc.
function drawThrownMug(ctx, ox, oy, t) {
  const p = (t - 23550) / 1500;
  if (p < 0 || p >= 1) return;
  const x = 22 + p * 30 + ox;
  const y = 45 - Math.sin(p * Math.PI) * 34 + p * 8 + oy;
  if (Math.floor(t / 100) % 2) drawMug(ctx, x, y);
  else { rect(ctx, x, y, 3, 4, ARCADE_INK[3]); rect(ctx, x + 1, y + 4, 1, 1, ARCADE_INK[3]); }
  for (let i = 1; i <= 5; i++) {
    const q = Math.max(0, p - i * 0.035);
    rect(ctx, 22 + q * 30 + ox + (i % 2), 45 - Math.sin(q * Math.PI) * 34 + q * 8 + oy + 3 + i % 3, 1, 1, ARCADE_INK[i < 3 ? 2 : 1]);
  }
}

function drawDirector(ctx, ox, oy, t) {
  // Paces during LOS (15800..20200), settles back before cheer, returns to 84
  let dx = 84;
  let stepBob = 0;
  if (t >= 15800 && t < 20200) {
    dx = Math.round(arcadePath([
      [15800, 84],
      [17000, 77],
      [18400, 91],
      [19600, 82],
      [20200, 84],
    ], t));
    stepBob = Math.floor(t / 240) % 2;
  }

  const cheering = t >= 23350 && t < 27300;
  const cueing = t >= 4500 && t < 7100;
  const jump = cheering ? -2 - (Math.floor(t / 200) % 2) : 0;
  const x = dx + ox;
  const y = 40 + stepBob + jump + oy;
  const ink = cheering ? ARCADE_INK[3] : ARCADE_INK[2];

  // Standing figure (head, torso, legs)
  ctx.fillStyle = ink;
  ctx.fillRect(x - 2, y, 4, 4); // head
  ctx.fillRect(x - 1, y + 4, 2, 1); // neck
  ctx.fillRect(x - 4, y + 5, 8, 9); // jacket/torso
  ctx.fillRect(x - 3, y + 14, 2, 8); // left leg
  ctx.fillRect(x + 1, y + 14, 2, 8); // right leg
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(x - 3, y + 1, 1, 2); // headset

  // Loose tie, and shoes planted on the floor.
  rect(ctx, x, y + 5, 1, 5, ARCADE_BG);
  rect(ctx, x - 4, y + 21, 3, 1, ARCADE_INK[3]);
  rect(ctx, x + 1, y + 21, 3, 1, ARCADE_INK[3]);

  if (t >= 17600 && t < 19300) {
    // Pacing, one hand dragged down over the face.
    const rub = Math.floor(t / 300) % 2;
    drawArcadeLine(ctx, x + 4, y + 6, x + 6, y + 8, ink);
    drawArcadeLine(ctx, x + 6, y + 8, x + 2, y + 1 + rub, ARCADE_INK[3]);
  } else if (t >= 19500 && t < 21400) {
    // Hands on hips, willing the signal back.
    for (const side of [-1, 1]) {
      drawArcadeLine(ctx, x + side * 4, y + 6, x + side * 8, y + 9, ink);
      drawArcadeLine(ctx, x + side * 8, y + 9, x + side * 4, y + 12, ink);
    }
  } else if (t >= 21400 && t < 23350) {
    // One finger raised: wait for it.
    drawArcadeLine(ctx, x + 4, y + 6, x + 7, y + 5, ink);
    drawArcadeLine(ctx, x + 7, y + 5, x + 7, y - 1, ARCADE_INK[3]);
  } else if (t >= 27300 && t < 28500) {
    // A quiet salute to the board once everyone else has sat down.
    drawArcadeLine(ctx, x + 4, y + 6, x + 8, y + 4, ink);
    drawArcadeLine(ctx, x + 8, y + 4, x + 3, y + 1, ARCADE_INK[3]);
  } else if (cueing) {
    // Right arm raised to cue liftoff
    drawArcadeLine(ctx, x + 4, y + 6, x + 9, y - 1, ARCADE_INK[3]);
  } else if (cheering) {
    // Both arms thrown up
    drawArcadeLine(ctx, x - 4, y + 6, x - 9, y - 2, ARCADE_INK[3]);
    drawArcadeLine(ctx, x + 4, y + 6, x + 9, y - 2, ARCADE_INK[3]);
  }
}

// Authored paper slips tossed during the celebration (t = 23600..27500).
const PAPER_SLIPS = [
  { x0: 14, vx: -4, y0: 44, peak: 18, delay: 0, dur: 2600 },
  { x0: 20, vx: 6, y0: 45, peak: 22, delay: 180, dur: 2700 },
  { x0: 39, vx: -5, y0: 44, peak: 20, delay: 90, dur: 2500 },
  { x0: 44, vx: 7, y0: 46, peak: 24, delay: 260, dur: 2600 },
  { x0: 62, vx: -6, y0: 44, peak: 19, delay: 120, dur: 2700 },
  { x0: 67, vx: 4, y0: 45, peak: 23, delay: 320, dur: 2500 },
  { x0: 84, vx: -3, y0: 37, peak: 16, delay: 60, dur: 2800 },
  { x0: 86, vx: 5, y0: 38, peak: 18, delay: 220, dur: 2700 },
  { x0: 108, vx: -6, y0: 44, peak: 21, delay: 150, dur: 2600 },
  { x0: 112, vx: 5, y0: 45, peak: 19, delay: 340, dur: 2500 },
  { x0: 133, vx: -5, y0: 44, peak: 20, delay: 110, dur: 2600 },
  { x0: 138, vx: 4, y0: 45, peak: 22, delay: 280, dur: 2500 },
];

function drawFlyingPaper(ctx, ox, oy, t) {
  if (t < 23600 || t > 27400) return;
  for (let i = 0; i < PAPER_SLIPS.length; i++) {
    const s = PAPER_SLIPS[i];
    const age = t - (23600 + s.delay);
    if (age < 0 || age > s.dur) continue;
    const p = age / s.dur;
    const x = Math.round(s.x0 + s.vx * p + Math.sin(p * Math.PI * 3 + i) * 2) + ox;
    const arc = 4 * p * (1 - p);
    const y = Math.round(s.y0 - arc * s.peak + p * 8) + oy;
    ctx.fillStyle = i % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(x, y, i % 3 === 0 ? 2 : 1, 1);
  }
}

function drawRoom(ctx, ox, oy, t) {
  // Subtle wall dado line separating wall boards from foreground room
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, 41 + oy, ARCADE_WIDTH, 1);

  // Flying paper behind/around silhouettes
  drawFlyingPaper(ctx, ox, oy, t);

  // Station screens between the chairs
  [[2, 8], [23, 11], [47, 11], [116, 11], [146, 11]].forEach(([x, w], k) => drawStationScreen(ctx, x, w, k, ox, oy, t));

  // Five seated controllers (left 3, right 2, leaving aisle for director)
  const seats = [16, 40, 64, 108, 134];
  for (let i = 0; i < seats.length; i++) {
    drawController(ctx, seats[i], 46, i, ox, oy, t);
  }

  // Console desk silhouette in the foreground
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(0, 54 + oy, ARCADE_WIDTH, 12);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, 54 + oy, ARCADE_WIDTH, 1);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, 58 + oy, ARCADE_WIDTH, 1);
  // Subtle individual desk monitor glow dots along the console
  for (const sx of seats) {
    ctx.fillStyle = t >= 15500 && t < 20200 ? ARCADE_INK[1] : ARCADE_INK[2];
    ctx.fillRect(sx - 3 + ox, 55 + oy, 6, 2);
  }

  // A mug waiting on the first desk until its owner celebrates with it.
  if (t >= 6000 && t < 23400) drawMug(ctx, 22 + ox, 51 + oy);
  else if (t < 6000 && !((t % 3000) > 1800 && (t % 3000) < 2600)) drawMug(ctx, 22 + ox, 51 + oy);
  else if (t >= 28200) drawMug(ctx, 22 + ox, 51 + oy);
  if (t < 6000 && Math.floor(t / 250) % 2) rect(ctx, 23 + ox, 49 + oy - (Math.floor(t / 500) % 2), 1, 1, ARCADE_INK[1]);

  // The high five lands.
  if (t >= 24450 && t < 24800) {
    const p = (t - 24450) / 350;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      rect(ctx, 121 + ox + Math.cos(a) * (2 + p * 5), 40 + oy + Math.sin(a) * (2 + p * 5), 1, 1, ARCADE_INK[3]);
    }
  }
  drawThrownMug(ctx, ox, oy, t);

  // Standing Flight Director in the aisle
  drawDirector(ctx, ox, oy, t);
}

// Ceiling lamps and the alarm beacon that sweeps the room while we wait.
function drawCeiling(ctx, ox, oy, t) {
  for (const x of [15, 80, 145]) rect(ctx, x - 4 + ox, oy, 9, 1, inLoss(t) ? ARCADE_INK[1] : ARCADE_INK[2]);
  if (!inLoss(t)) return;
  const on = Math.floor(t / 260) % 2 === 0;
  rect(ctx, 77 + ox, oy, 7, 3, on ? ARCADE_INK[3] : ARCADE_INK[1]);
  const sweep = ((t - 15500) / 1175) % 1;
  rect(ctx, sweep * ARCADE_WIDTH - 7, 40 + oy, 14, 1, ARCADE_INK[3]);
  rect(ctx, (1 - sweep) * ARCADE_WIDTH - 5, 1 + oy, 10, 1, ARCADE_INK[2]);
}

function drawMissionControlScene(ctx, state, time) {
  const t = time % D;
  const { ox, oy } = missionShake(t);
  drawLeftPanel(ctx, ox, oy, t);
  drawBigBoard(ctx, ox, oy, t);
  drawRightPanel(ctx, ox, oy, t);
  drawCeiling(ctx, ox, oy, t);
  drawRoom(ctx, ox, oy, t);

  // The lights sink as the silence drags on, and slam back with the signal.
  const hush = 0.34 * span01(t, 16100, 17800) * (t < 20200 ? 1 : 0);
  if (hush > 0) {
    ctx.globalAlpha = hush;
    rect(ctx, 0, 0, ARCADE_WIDTH, ARCADE_HEIGHT, ARCADE_BG);
    ctx.globalAlpha = 1;
  }
  if (t >= 21400 && t < 21520) {
    for (const y of [0, 41]) rect(ctx, 0, y, ARCADE_WIDTH, 1, ARCADE_INK[3]);
  }
  drawConfetti(ctx, t);
}

export const MISSION_CONTROL_SCENE = {
  name: 'mission-control',
  durationMs: MISSION_DURATION_MS,
  // Cheer with the unfolded solar-panel capsule on the big board.
  stillAtMs: 26200,
  fade: 0.9,
  draw: drawMissionControlScene,
};
