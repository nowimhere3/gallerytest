import {
  ARCADE_BG, ARCADE_INK, arcadeClamp01, arcadePath, drawArcadeCircle,
  drawArcadeLine, drawArcadeNumber, drawArcadeSprite, easeInOutCubic,
} from './arcade-scenes.js';

const DURATION = 29000;
const UNPLUG = 22600;
const RECONNECT = 27100;
const DIM = ARCADE_INK[1];
const MID = ARCADE_INK[2];
const BRIGHT = ARCADE_INK[3];
const BLACK = '#010703';
const HOOD = [
  '.........11111.......',
  '.......122222221.....',
  '.....122211111221....',
  '....12211111111121...',
  '...1221111111111121..',
  '..12211111111111121..',
  '..12111111111111121..',
  '.121111111111111221..',
  '.12111111111111221...',
  '.1211111111111221....',
  '..12111111111221.....',
  '...121111111221......',
  '....1211111221.......',
  '.....12222221........',
];

function rect(ctx, x, y, width, height, ink) {
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function box(ctx, x, y, w, h, ink) {
  rect(ctx, x, y, w, 1, ink);
  rect(ctx, x, y + h - 1, w, 1, ink);
  rect(ctx, x, y, 1, h, ink);
  rect(ctx, x + w - 1, y, 1, h, ink);
}

function line(ctx, x, y, endX, endY, ink = DIM) {
  drawArcadeLine(ctx, x, y, endX, endY, ink);
}

function progress(t, from, to) {
  return arcadeClamp01((t - from) / (to - from));
}

function traceMeter(ctx, x, y, width, trace) {
  drawArcadeNumber(ctx, trace, x + width - 7, y, BRIGHT);
  box(ctx, x, y + 7, width, 4, MID);
  rect(ctx, x + 2, y + 8, Math.floor((width - 4) * trace / 100), 2, BRIGHT);
}

function disk(ctx, x, y, active) {
  rect(ctx, x, y, 9, 9, MID);
  rect(ctx, x + 2, y, 5, 4, BLACK);
  rect(ctx, x + 6, y + 1, 1, 2, BRIGHT);
  rect(ctx, x + 2, y + 6, 5, 3, BLACK);
  if (active) rect(ctx, x + 3, y + 7, 3, 1, BRIGHT);
}

function monitor(ctx, t, x, y, w, h) {
  const shrink = progress(t, UNPLUG, UNPLUG + 670);
  const wake = progress(t, RECONNECT, RECONNECT + 510);
  if (shrink === 1 && wake === 0) return;
  const power = wake > 0 ? wake : 1 - shrink;
  const beamHeight = Math.max(1, Math.round(h * Math.pow(power, 4)));
  const beamWidth = Math.max(1, Math.round(w * Math.min(1, power * 3)));
  if (power < 1) {
    rect(ctx, x + (w - beamWidth) / 2, y + (h - beamHeight) / 2, beamWidth, beamHeight, MID);
    rect(ctx, x + (w - beamWidth) / 2, y + Math.floor(h / 2), beamWidth, 1, BRIGHT);
    return;
  }
  rect(ctx, x, y, w, h, '#062510');
  box(ctx, x, y, w, h, MID);
  if (t >= 17400 && t < UNPLUG) {
    const trace = Math.min(99, Math.floor(72 + 28 * progress(t, 17400, 22500)));
    const edge = Math.floor((t - 17400) / 220) % 2 ? BRIGHT : MID;
    for (const side of [x + 5, x + w - 11]) {
      line(ctx, side, y + 5, side + 4, y + 9, edge);
      line(ctx, side + 4, y + 9, side, y + 13, edge);
    }
    traceMeter(ctx, x + 15, y + 7, w - 30, trace);
  } else {
    const typing = Math.floor(t / 150) % 8;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4 + (row + typing) % 4; col++) {
        rect(ctx, x + 5 + col * 4, y + 5 + row * 4, 2, 1, row === 0 ? MID : DIM);
      }
    }
    if (Math.floor(t / 290) % 2 === 0) rect(ctx, x + 18 + typing * 2, y + h - 5, 4, 1, BRIGHT);
  }
}

function room(ctx, t) {
  const powered = t < UNPLUG || t >= RECONNECT;
  const tense = t >= 17400 && t < UNPLUG;
  const trim = powered ? MID : DIM;
  const pull = easeInOutCubic(progress(t, UNPLUG - 180, UNPLUG + 280));
  const returnPlug = easeInOutCubic(progress(t, 26000, RECONNECT));
  const plugX = 143 - Math.round(18 * (pull - returnPlug));
  const plugY = 50 - Math.round(7 * (pull - returnPlug));

  rect(ctx, 0, 0, 160, 64, powered ? ARCADE_BG : BLACK);
  line(ctx, 0, 49, 159, 49);
  box(ctx, 7, 9, 30, 21, DIM);
  line(ctx, 22, 9, 22, 29);
  line(ctx, 7, 21, 36, 21);
  for (let i = 0; i < 6; i++) {
    const x = 10 + i * 4;
    const y = 11 + (i * 7 + Math.floor(t / 145)) % 7;
    line(ctx, x, y, x - 2, y + 3, DIM);
  }

  rect(ctx, 66, 8, 57, 32, BLACK);
  box(ctx, 66, 8, 57, 32, trim);
  monitor(ctx, t, 70, 11, 49, 24);
  rect(ctx, 90, 40, 10, 4, DIM);
  rect(ctx, 82, 44, 27, 2, trim);
  box(ctx, 127, 26, 12, 20, DIM);
  rect(ctx, 130, 32, 6, 1, DIM);
  rect(ctx, 134, 38, 2, 2, powered ? MID : BLACK);

  line(ctx, 20, 47, 147, 47, trim);
  rect(ctx, 31, 48, 5, 16, DIM);
  rect(ctx, 111, 48, 5, 16, DIM);
  rect(ctx, 68, 44, 14, 2, DIM);
  rect(ctx, 38, 41, 7, 6, trim);
  box(ctx, 44, 42, 4, 4, DIM);
  if (powered && !tense) {
    for (let i = 0; i < 3; i++) {
      const rise = (Math.floor(t / 135) + i * 3) % 10;
      if (rise < 8) rect(ctx, 40 + Math.sin(rise / 2) * 2, 38 - rise, 2, 1, DIM);
    }
  }

  box(ctx, 147, 47, 9, 12, DIM);
  rect(ctx, 148, 51, 3, 2, MID);
  line(ctx, 133, 46, 133, 58, DIM);
  line(ctx, 133, 58, plugX - 8, 59, DIM);
  line(ctx, plugX - 8, 59, plugX, plugY + 3, trim);
  rect(ctx, plugX, plugY, 5, 4, trim);
  rect(ctx, plugX + 5, plugY + 1, 2, 2, MID);

  const reach = progress(t, 19700, 22200) - progress(t, 23200, 24200)
    + progress(t, 25800, 26700) - progress(t, 27150, 28200);
  const lean = Math.round(43 * easeInOutCubic(reach));
  const flinch = Math.round(3 * Math.sin(Math.PI * progress(t, UNPLUG, UNPLUG + 450)));
  const headX = 48 + lean - flinch;
  const headY = 24 + Math.round(8 * reach) - (tense && reach === 0 ? 3 : 0);
  rect(ctx, 44, 48, 18, 15, BLACK);
  box(ctx, 44, 48, 18, 15, DIM);
  line(ctx, 49, 56, 56 + lean, 44, trim);
  for (let row = 0; row < 15; row++) {
    const spread = Math.min(8, row);
    rect(ctx, 52 + lean - spread, headY + 11 + row, 12 + spread * 2, 1, DIM);
  }
  drawArcadeSprite(ctx, HOOD, headX, headY, 1, powered ? undefined : '#073318');
  line(ctx, headX + 8, headY + 12, headX + 5, headY + 6, powered ? BLACK : DIM);
  if (tense || reach > 0.35) rect(ctx, headX + 16, headY + 6, 3, 1, powered ? BRIGHT : MID);

  const key = powered ? Math.floor(t / (tense ? 70 : 150)) % 3 : 0;
  const handX = 76 + (plugX - 76) * reach;
  const handY = (43 + key % 2) * (1 - reach) + (plugY + 2) * reach;
  line(ctx, headX + 17, headY + 16, handX - 6, handY + 2, trim);
  rect(ctx, handX - 5, handY, 6, 3, trim);
  rect(ctx, handX, handY, 3, 2, powered ? BRIGHT : MID);
  if (powered && reach < 0.1) rect(ctx, 70 + key * 3, 44, 2, 1, BRIGHT);

  if (t >= 18600) {
    const lift = Math.sin(Math.PI * progress(t, 24000, 25300)) * 13;
    disk(ctx, 104 - lift, 38 - lift, Math.floor(t / 230) % 2 === 0);
    if (lift > 1) line(ctx, headX + 15, headY + 15, 106 - lift, 42 - lift, MID);
  }
  // After the phosphor pinprick, the copied disk has the only bright light.
  if (t >= 23600 && t < 24350) {
    rect(ctx, 0, 0, 160, 64, BLACK);
    if (Math.floor(t / 135) % 2 === 0) rect(ctx, 109, 45, 2, 1, BRIGHT);
  }
  // Cover the reset with the same unlit room at both ends.
  const darkness = Math.max(1 - progress(t, 0, 360), progress(t, 28500, 28960));
  if (darkness > 0) {
    ctx.globalAlpha = darkness;
    rect(ctx, 0, 0, 160, 64, BLACK);
    ctx.globalAlpha = 1;
  }
}

const NODES = [[13, 45], [39, 45], [39, 22], [78, 22], [78, 39], [114, 39], [114, 28], [145, 28]];
const PATH_X = NODES.map(([x], i) => [i, x]);
const PATH_Y = NODES.map(([, y], i) => [i, y]);

function signal(ctx, x, y) {
  rect(ctx, x - 1, y - 3, 3, 7, BRIGHT);
  rect(ctx, x - 3, y - 1, 7, 3, BRIGHT);
}

function packet(ctx, position, hunter = false, carrying = false) {
  const x = arcadePath(PATH_X, position);
  const y = arcadePath(PATH_Y, position);
  if (hunter) {
    line(ctx, x + 5, y - 4, x, y, BRIGHT);
    line(ctx, x, y, x + 5, y + 4, BRIGHT);
  } else if (carrying) {
    disk(ctx, x - 4, y - 4, true);
  } else {
    signal(ctx, x, y);
  }
}

function network(ctx, t) {
  const returning = t >= 14100;
  const last = NODES.length - 1;
  const position = returning
    ? last * (1 - progress(t, 14200, 17300))
    : last * easeInOutCubic(progress(t, 5400, 10200));
  for (let x = 5; x < 156; x += 10) {
    for (let y = 7; y < 61; y += 9) rect(ctx, x, y, 1, 1, '#093419');
  }
  for (let i = 1; i <= last; i++) {
    line(ctx, ...NODES[i - 1], ...NODES[i], returning || position >= i ? MID : DIM);
  }
  NODES.forEach(([x, y], i) => {
    rect(ctx, x - 3, y - 3, 7, 7, ARCADE_BG);
    box(ctx, x - 3, y - 3, 7, 7, returning || position >= i ? MID : DIM);
    if (!returning && position >= i && position - i < 0.32) drawArcadeCircle(ctx, x, y, 5, BRIGHT);
  });
  box(ctx, 4, 36, 18, 18, MID);
  box(ctx, 135, 18, 21, 21, MID);
  if (returning) {
    traceMeter(ctx, 112, 47, 41, Math.floor(72 * progress(t, 14100, 17400)));
    for (let i = 2; i >= 0; i--) {
      const launch = 14900 + i * 220;
      if (t >= launch) packet(ctx, last * (1 - progress(t, launch, 17620 + i * 160)), true);
    }
  }
  packet(ctx, position, false, returning);
}

function vault(ctx, t) {
  const open = easeInOutCubic(progress(t, 13020, 13600));
  const separation = Math.round(21 * open);
  for (let i = 0; i < 4; i++) {
    const r = 25 - i * 3;
    drawArcadeCircle(ctx, 80 - separation, 32, r, i % 2 ? DIM : MID);
    drawArcadeCircle(ctx, 80 + separation, 32, r, i % 2 ? DIM : MID);
    const a = t / (95 + i * 41) + i;
    rect(ctx, 80 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2, 2, BRIGHT);
  }
  rect(ctx, 62, 24, 36, 16, BLACK);
  if (open > 0.6) {
    disk(ctx, 76, 27, true);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const distance = 8 + open * 14;
      rect(ctx, 80 + Math.cos(a) * distance, 32 + Math.sin(a) * distance, 2, 1, BRIGHT);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const locked = t >= 11220 + i * 900;
      const x = 64 + i * 11;
      box(ctx, x, 25, 10, 14, locked ? BRIGHT : DIM);
      const digit = locked ? [7, 4, 2][i] : Math.floor(t / (70 + i * 17)) % 10;
      drawArcadeNumber(ctx, digit, x + 4, 29, locked ? BRIGHT : MID);
    }
  }
}

function drawHacker(ctx, state, time) {
  const t = time % DURATION;
  if (t < 4400 || t >= 17400) {
    room(ctx, t);
  } else if (t < 5400) {
    room(ctx, t);
    const zoom = easeInOutCubic(progress(t, 4400, 5400));
    const x = 70 * (1 - zoom);
    const y = 11 * (1 - zoom);
    const w = 49 + 111 * zoom;
    const h = 24 + 40 * zoom;
    rect(ctx, x, y, w, h, ARCADE_BG);
    box(ctx, x, y, w, h, Math.floor(t / 85) % 2 ? MID : DIM);
    signal(ctx, 94 - 81 * zoom, 23 + 22 * zoom);
  } else if (t < 10200 || t >= 14100) {
    network(ctx, t);
  } else {
    vault(ctx, t);
  }
}

export const THE_HACKER_SCENE = {
  name: 'the-hacker',
  durationMs: DURATION,
  stillAtMs: 22400,
  fade: 1,
  draw: drawHacker,
};
