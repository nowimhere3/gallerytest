import {
  ARCADE_BG, ARCADE_INK, arcadeClamp01, arcadePath, drawArcadeLine, easeInOutCubic,
} from './arcade-scenes.js';

const DURATION = 28000;
const SHADOW = '#072814';
const DEEP = '#0a3b1b';
const DIM = ARCADE_INK[1];
const MID = ARCADE_INK[2];
const BRIGHT = ARCADE_INK[3];
const EYE_X = 111;
const EYE_Y = 29;

function rect(ctx, x, y, w, h, ink) {
  ctx.fillStyle = ink;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

// Scan-convert facets at native resolution so diagonal edges stay crisp.
function facet(ctx, points, ink, dy = 0) {
  const ys = points.map(([, y]) => y);
  for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
    const cuts = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      const row = y + 0.5;
      if (row >= Math.min(y1, y2) && row < Math.max(y1, y2)) {
        cuts.push(x1 + (row - y1) * (x2 - x1) / (y2 - y1));
      }
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const left = Math.ceil(cuts[i] - 0.5);
      rect(ctx, left, y + dy, Math.ceil(cuts[i + 1] - 0.5) - left, 1, ink);
    }
  }
}

function stroke(ctx, points, ink, dy = 0) {
  for (let i = 1; i < points.length; i++) {
    drawArcadeLine(ctx, points[i - 1][0], points[i - 1][1] + dy, points[i][0], points[i][1] + dy, ink);
  }
}

// Blend two phosphor tones, so the dragon swims up out of the dark instead of
// switching shade in steps.
function mix(a, b, p) {
  const q = arcadeClamp01(p);
  const part = (i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - q) + parseInt(b.slice(i, i + 2), 16) * q)
    .toString(16).padStart(2, '0');
  return `#${part(1)}${part(3)}${part(5)}`;
}

function disc(ctx, cx, cy, r, ink) {
  for (let dy = -Math.floor(r); dy <= Math.floor(r); dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
    rect(ctx, cx - half, cy + dy, half * 2 + 1, 1, ink);
  }
}

// Whole cycles per loop keep every idle motion continuous across the seam.
const cycle = (t, cycles, phase = 0) => Math.sin(Math.PI * 2 * (t * cycles / DURATION + phase));

const ramp = (t, a, b) => arcadeClamp01((t - a) / (b - a));
const ease = (t, a, b) => easeInOutCubic(ramp(t, a, b));
const COINS = [
  [46, 54], [56, 53], [63, 55], [69, 51], [74, 54], [81, 53],
  [89, 55], [96, 52], [104, 55], [115, 53], [122, 56], [134, 54],
];
const WALK = [
  [0,-18], [800,-18], [4900,48], [7600,72], [10100,96], [11900,96],
  [13200,91], [16300,91], [19450,90], [20200,56], [21600,-20], [28000,-20],
];

function coin(ctx, x, y, phase, ink = BRIGHT) {
  const edge = Math.floor(phase) % 4 === 0;
  rect(ctx, x, y - 1, edge ? 1 : 3, 2, ink);
  if (!edge) rect(ctx, x + 1, y - 2, 1, 1, ink);
}

function cave(ctx, t) {
  facet(ctx, [[0,0],[160,0],[160,47],[141,34],[129,21],[107,12],[81,8],[62,12],[46,10],[25,19],[10,31],[0,51]], SHADOW);
  facet(ctx, [[0,0],[66,0],[48,6],[41,15],[32,13],[24,19],[22,17],[7,26],[0,41]], DEEP);
  facet(ctx, [[0,0],[41,0],[22,9],[15,8],[8,22],[0,28]], DIM);
  facet(ctx, [[160,0],[116,0],[131,7],[141,8],[145,15],[152,12],[160,27]], DEEP);
  stroke(ctx, [[4,17],[16,7],[24,7],[36,2]], MID);
  stroke(ctx, [[121,2],[135,5],[141,11],[149,10]], DIM);
  facet(ctx, [[0,54],[23,54],[34,50],[53,51],[69,46],[97,48],[122,45],[160,51],[160,64],[0,64]], SHADOW);
  stroke(ctx, [[0,55],[23,55],[36,52],[53,53],[69,49],[88,51],[109,48],[137,51],[159,53]], DIM);
  // Far columns, then stalactites with a lantern-side edge of light.
  for (const [x, w, top] of [[37, 5, 11], [53, 3, 9]]) {
    facet(ctx, [[x - w, 10], [x + w, 10], [x + 1, top + 13], [x + w + 1, 50], [x - w - 1, 50], [x - 1, top + 13]], '#06210f');
  }
  for (const [x, w, len] of STALACTITES) {
    const top = x < 42 ? 0 : x > 112 ? 0 : 3;
    facet(ctx, [[x - w, 0], [x + w, 0], [x + w, top], [x, top + len], [x - w, top]], DEEP);
    stroke(ctx, [[x - w, top], [x, top + len - 1]], DIM);
    rect(ctx, x, top + len - 1, 1, 1, MID);
  }
  // One slow drip: gathers, falls, and rings the floor. Four times a loop.
  const drip = (t % 7000) / 7000;
  if (drip < 0.5) rect(ctx, 28, 14 + Math.round(drip * 2), 1, 1, drip > 0.3 ? BRIGHT : MID);
  else if (drip < 0.6) rect(ctx, 28, 15 + Math.round(((drip - 0.5) / 0.1) ** 2 * 33), 1, 2, MID);
  else if (drip < 0.72) {
    const r = Math.round(1 + (drip - 0.6) * 50);
    rect(ctx, 28 - r, 49, 2, 1, drip < 0.66 ? MID : DIM);
    rect(ctx, 27 + r, 49, 2, 1, drip < 0.66 ? MID : DIM);
  }
  for (let i = 0; i < 35; i++) {
    const x = (i * 37 + 9) % 160;
    rect(ctx, x, 56 + (i * 11) % 8, 2 + i % 3, 1, i % 5 === 0 ? DIM : DEEP);
  }
  for (let i = 0; i < 8; i++) {
    const p = ((t / DURATION) * 3 + i / 8) % 1;
    const x = 16 + (i * 17) % 68 - p * 6;
    const y = 24 + (i * 7) % 22 - p * 5;
    if (p > 0.18 && p < 0.8) rect(ctx, x, y, 1, 1, DIM);
  }
}

const STALACTITES = [[28, 3, 14], [45, 2, 7], [61, 3, 9], [68, 1, 5], [83, 2, 6], [96, 1, 3]];

// Gold heaped along the floor. Speckle positions are fixed, so it never boils.
const MOUNDS = [
  [[0, 64], [6, 60], [17, 58], [29, 61], [36, 64]],
  [[38, 64], [50, 59], [63, 57], [76, 60], [86, 58], [97, 54], [111, 56], [124, 52], [139, 55], [151, 51], [160, 53], [160, 64]],
];
const SPECKS = Array.from({ length: 120 }, (_, i) => {
  const x = (i * 61 + 7) % 160;
  const y = 52 + (i * 29 + Math.floor(i / 7)) % 12;
  return [x, y];
}).filter(([x, y]) => MOUNDS.some((m) => {
  for (let i = 1; i < m.length; i++) {
    const [x1, y1] = m[i - 1];
    const [x2, y2] = m[i];
    if (x >= x1 && x < x2) return y > y1 + (x - x1) * (y2 - y1) / (x2 - x1);
  }
  return false;
}));

function glint(ctx, x, y, p) {
  if (p < 0 || p > 1) return;
  const big = p > 0.3 && p < 0.7;
  rect(ctx, x, y, 1, 1, BRIGHT);
  rect(ctx, x - (big ? 2 : 1), y, big ? 5 : 3, 1, big ? MID : DIM);
  rect(ctx, x, y - (big ? 2 : 1), 1, big ? 5 : 3, big ? MID : DIM);
  rect(ctx, x, y, 1, 1, BRIGHT);
}

function treasure(ctx, t, fire) {
  for (const m of MOUNDS) {
    facet(ctx, m, mix('#072814', '#0a4a1e', fire));
    stroke(ctx, m.filter(([, y]) => y < 64), fire > 0.5 ? MID : DIM);
  }
  SPECKS.forEach(([x, y], i) => {
    rect(ctx, x, y, i % 3 === 0 ? 3 : 2, 1, i % 11 === 0 ? MID : i % 3 === 0 ? DEEP : DIM);
  });
  // A goblet and a crown, half buried.
  facet(ctx, [[17, 53], [24, 53], [22, 57], [19, 57]], DIM);
  rect(ctx, 17, 53, 7, 1, MID);
  rect(ctx, 20, 57, 1, 2, DIM);
  rect(ctx, 18, 59, 5, 1, DIM);
  facet(ctx, [[112, 59], [112, 55], [115, 57], [117, 54], [119, 57], [122, 55], [122, 59]], DIM);
  rect(ctx, 112, 59, 11, 1, MID);
  rect(ctx, 117, 54, 1, 1, BRIGHT);
  // Ten twinkles, one at a time, ten per loop.
  const spots = [[21, 54], [97, 56], [57, 59], [151, 53], [10, 60], [124, 54], [80, 61], [44, 62], [139, 60], [66, 58]];
  const beat = DURATION / spots.length;
  const [gx, gy] = spots[Math.floor(t / beat) % spots.length];
  glint(ctx, gx, gy, ((t % beat) - 900) / 800);
}

// The horns, brow and cheek introduce the same ridges seen in the dark cave.
const HORN = [[123,23],[126,14],[135,11],[151,3],[147,13],[138,19],[138,27]];
const HEAD = [[63,39],[67,33],[81,31],[91,34],[99,24],[109,20],[125,21],[135,24],[152,22],[159,31],[160,53],[146,57],[124,54],[110,48],[89,45],[74,46],[64,43]];
const JAW = [[67,42],[86,44],[110,40],[132,43],[143,51],[131,55],[109,51],[82,49],[69,47]];
const CHEEK = [[105,35],[115,30],[128,28],[140,31],[148,37],[145,48],[135,51],[117,46],[111,42]];

const NECK = [[134,27],[142,19],[151,17],[160,12],[160,64],[139,64],[136,52]];
const BROW = [[96,26],[102,19],[112,18],[122,21],[128,26],[118,23],[108,22],[101,25]];

const wakeAt = (t) => ease(t, 11200, 14300) * (1 - ease(t, 23900, 26700));
// Light thrown by the furnace in its throat, then by the breath itself.
const fireAt = (t) => ease(t, 17500, 19450) * (1 - ease(t, 19900, 21200));

// A tail as thick as a tree, curling in from far across the cavern: the rest
// of the animal is everywhere.
function tail(ctx, t) {
  const wake = wakeAt(t);
  const twitch = cycle(t, 7) * (0.6 + wake) + 5 * Math.sin(Math.PI * ramp(t, 17000, 17700)) - 4 * Math.sin(Math.PI * ramp(t, 17700, 18300));
  const tipX = 31 + Math.round(twitch);
  const tipY = 33 - Math.round(twitch * 0.8);
  const skin = mix('#082c15', DIM, wake * 0.75);
  const rim = mix(DEEP, MID, wake);
  facet(ctx, [[0,41],[7,44],[13,45],[19,42],[tipX-4,tipY+3],[tipX-2,tipY+5],[22,47],[16,51],[8,52],[0,50]], skin);
  stroke(ctx, [[0,41],[7,44],[13,45],[19,42],[tipX-4,tipY+3]], rim);
  const spade = [[tipX-3,tipY+4],[tipX-5,tipY-2],[tipX,tipY-2],[tipX+10,tipY-9],[tipX+5,tipY+3],[tipX+4,tipY+8],[tipX,tipY+5]];
  facet(ctx, spade, skin);
  stroke(ctx, spade.slice(0, 6), rim);
  stroke(ctx, [[tipX-2,tipY+3],[tipX+7,tipY-6]], rim);
  for (const [x, y] of [[4, 43], [10, 45], [17, 43]]) facet(ctx, [[x-2,y],[x,y-4],[x+2,y+1]], rim);
}

// A forepaw bigger than the visitor, resting on the gold. It flexes awake and
// taps once, impatiently, before the puff.
function claw(ctx, t) {
  const wake = wakeAt(t);
  const flex = Math.round(2 * ease(t, 12800, 13600) * (1 - ease(t, 24200, 25600)));
  const tap = Math.round(3 * Math.sin(Math.PI * ramp(t, 16700, 17000)) + 3 * Math.sin(Math.PI * ramp(t, 17050, 17350)));
  const skin = mix('#08301a', '#0d6b29', wake);
  const rim = mix(DIM, MID, wake);
  const talon = mix(DIM, BRIGHT, wake);
  // Forearm coming down out of the dark to the paw.
  const arm = [[160,40],[152,43],[144,49],[130,55],[135,58],[160,58]];
  facet(ctx, arm, ARCADE_BG, -1);
  facet(ctx, arm, skin);
  stroke(ctx, [[159,40],[152,43],[144,49],[133,54]], rim);
  scales(ctx, [[151,47],[154,51],[146,52]], ARCADE_BG, 0);
  // Three round toes side by side, each ending in a hooked talon.
  [[127, tap], [138, 0], [149, 0]].forEach(([x, lift]) => {
    const y = 58 - lift;
    const toe = [[x-4,y+1],[x-3,y-3],[x,y-5],[x+5,y-5],[x+8,y-2],[x+9,y+3],[x-2,y+3]];
    facet(ctx, toe, ARCADE_BG, -1);
    facet(ctx, toe, skin);
    stroke(ctx, [[x-4,y],[x-3,y-3],[x,y-5],[x+5,y-5],[x+8,y-2]], rim);
    facet(ctx, [[x-3,y-1],[x-5-flex,y+1],[x-6-flex,y+6],[x-3,y+2],[x+1,y+2]], talon);
  });
}

function scales(ctx, list, ink, dy) {
  for (const [x, y] of list) stroke(ctx, [[x, y], [x + 1, y + 1], [x + 2, y + 1], [x + 3, y]], ink, dy);
}
const NECK_SCALES = [[147,23],[153,27],[148,31],[155,19],[154,36],[149,40],[155,45],[149,49],[155,55],[144,57]];
const CHEEK_SCALES = [[125,41],[131,44],[137,41],[134,37],[141,45],[119,42],[94,37],[100,35]];

function dragon(ctx, t) {
  const wake = wakeAt(t);
  const fire = fireAt(t);
  const sleepingBreath = Math.sin(Math.PI * ramp(t, 6650, 9200));
  const idle = cycle(t, 7, -0.25) > 0.45 ? -1 : 0;
  const up = Math.round(-sleepingBreath - 3 * wake - 2 * Math.sin(Math.PI * ramp(t, 17300, 19300))) + (wake < 0.05 ? idle : 0);
  const jaw = Math.round(9 * ease(t, 16400, 19300) * (1 - ease(t, 19900, 21300)));
  const skin = mix(SHADOW, '#0a4a1e', wake);
  const plate = mix('#08301a', DIM, wake);
  const rim = mix(DEEP, MID, wake);
  const hot = mix(DIM, BRIGHT, wake);
  const hornInk = mix('#08301a', '#0b6a28', wake);

  // Neck and its crest of spines, running out of frame.
  for (const [i, [x, y]] of [[139,22],[146,18],[153,16],[159,11]].entries()) {
    facet(ctx, [[x-4,y+4],[x+2+i,y-7],[x+3,y+3]], plate, up);
    stroke(ctx, [[x-3,y+2],[x+2+i,y-7]], rim, up);
  }
  facet(ctx, NECK, mix(SHADOW, DEEP, wake), up);
  scales(ctx, NECK_SCALES, plate, up);
  stroke(ctx, [[134,27],[142,19],[151,17],[160,12]], rim, up);

  // Far horn, then the great near horn with its growth rings.
  facet(ctx, [[103,24],[106,13],[119,5],[116,15],[123,23]], plate, up);
  stroke(ctx, [[104,22],[107,13],[119,5]], rim, up);
  facet(ctx, HORN, hornInk, up);
  stroke(ctx, [[123,22],[126,14],[135,11],[151,3]], hot, up);
  stroke(ctx, [[138,26],[138,19],[147,13],[151,4]], rim, up);
  for (const ring of [[[126,15],[132,19]], [[132,12],[137,17]], [[139,9],[143,13]], [[145,6],[147,10]]]) stroke(ctx, ring, SHADOW, up);

  // Frill of spikes behind the jaw.
  for (const [a, b, c] of [[[143,36],[159,34],[148,42]], [[144,43],[160,45],[146,49]], [[139,50],[153,57],[137,54]]]) {
    facet(ctx, [a, b, c], plate, up);
    stroke(ctx, [a, b], rim, up);
  }

  facet(ctx, HEAD, skin, up);

  // The jaw swings from a hinge under the cheek: the chin travels furthest.
  const swing = (points) => points.map(([x, y]) => [x, y + Math.round(jaw * arcadeClamp01((128 - x) / 48))]);
  if (jaw > 1) {
    facet(ctx, [[65,42],[84,43],[100,42],[116,42],...swing([[116,43],[100,44],[84,45],[68,44]])], ARCADE_BG, up);
    if (fire > 0.1) {
      facet(ctx, [[88,43],[116,43],...swing([[116,43],[100,44],[90,44]])], mix(ARCADE_BG, '#0a5c22', fire), up);
    }
    // Tongue, and the furnace building at the back of the throat.
    stroke(ctx, swing([[76,43],[86,42],[96,43]]), DIM, up);
    if (fire > 0.15) {
      const flick = Math.floor(t / 70) % 2;
      const deep = 43 + up + Math.round(jaw * 0.3);
      disc(ctx, 101, deep, 1 + fire * (2.6 + flick * 0.6), MID);
      disc(ctx, 101, deep, fire * 2.2, BRIGHT);
      for (let i = 0; i < 8; i++) {
        const p = (t / 320 + i / 8) % 1;
        rect(ctx, 100 - p * 32, deep + (i % 5 - 2) * fire + Math.sin(p * 9 + i) * 1.5, 1, 1, p < 0.5 ? BRIGHT : MID);
      }
    }
  }
  facet(ctx, swing(JAW), mix('#08301a', '#0a3b1b', wake), up);
  stroke(ctx, swing([[67,43],[86,44],[110,43],[124,44]]), rim, up);
  stroke(ctx, swing([[69,47],[82,49],[109,51],[131,55],[143,51]]), mix(DEEP, DIM, wake), up);
  // Chin barbs.
  for (const x of [76, 87, 98]) {
    const base = 48 + (x - 76) / 11;
    facet(ctx, swing([[x, base], [x + 7, base + 6], [x + 6, base + 1]]), plate, up);
  }

  facet(ctx, CHEEK, plate, up);
  facet(ctx, [[65,39],[69,34],[84,33],[94,36],[109,32],[113,39],[97,42],[73,44]], plate, up);
  // Rim light along the profile: snout, nose horn, brow and crown.
  stroke(ctx, [[63,39],[67,33],[73,31],[81,31],[91,34],[99,24],[109,20],[125,21],[135,24]], rim, up);
  stroke(ctx, [[68,32],[74,31],[81,31]], hot, up);
  facet(ctx, [[80,32],[86,25],[87,33]], plate, up);
  stroke(ctx, [[80,32],[86,25]], hot, up);
  for (const x of [91, 95]) rect(ctx, x, 31 - (x - 91) + up, 2, 1, rim);
  stroke(ctx, [[84,36],[96,38],[104,35]], mix(SHADOW, DEEP, wake), up);
  stroke(ctx, [[64,42],[69,43],[83,44],[98,42],[113,40],[121,43]], ARCADE_BG, up);
  stroke(ctx, [[120,34],[128,32],[137,34],[142,38]], rim, up);
  stroke(ctx, [[113,46],[124,50],[137,51],[146,47]], mix(SHADOW, DIM, wake), up);
  scales(ctx, CHEEK_SCALES, mix(SHADOW, '#0b6a28', wake), up);

  // Nostril: a flared curl that glows as the temper rises.
  facet(ctx, [[69,37],[72,35],[77,36],[75,39],[71,39]], ARCADE_BG, up);
  stroke(ctx, [[68,36],[72,34],[77,35]], rim, up);
  if (fire > 0.35) rect(ctx, 71, 37 + up, 3, 1, Math.floor(t / 90) % 2 ? BRIGHT : MID);

  // Fangs overlap the lip even with the mouth shut.
  const tooth = mix(DIM, BRIGHT, wake);
  for (const [x, len] of [[67, 4], [74, 3], [80, 2], [87, 3], [95, 2]]) {
    facet(ctx, [[x, 43], [x + 3, 43], [x + 1, 43 + len + (jaw > 1 ? 1 : 0)]], tooth, up);
  }
  if (jaw > 1) {
    for (const [x, len] of [[69, 5], [78, 3], [84, 3], [92, 2]]) {
      const [[, base]] = swing([[x, 44]]);
      facet(ctx, [[x, base + 1], [x + 2, base - len], [x + 3, base + 1]], tooth, up);
    }
  }

  // Heavy brow: it lifts in surprise and drops into a glare before the puff.
  const glare = ease(t, 16600, 17600) * (1 - ease(t, 20000, 21000));
  const lift = Math.sin(Math.PI * ramp(t, 13400, 14900));
  const browY = up + Math.round(2 * glare - 2 * lift);

  const lidOpen = ease(t, 10450, 11000) * (1 - ease(t, 24600, 26100));
  // One late blink while the intruder nervously makes the offering.
  const blink = Math.sin(Math.PI * ramp(t, 16120, 16420));
  const eyeH = Math.round(5 * lidOpen * (1 - blink * 0.9));
  const y = EYE_Y + up;
  if (eyeH > 0) {
    facet(ctx, [[EYE_X-10,y],[EYE_X-5,y-eyeH-2],[EYE_X+5,y-eyeH-2],[EYE_X+9,y],[EYE_X+4,y+eyeH+1],[EYE_X-6,y+eyeH+1]], ARCADE_BG);
    facet(ctx, [[EYE_X-8,y],[EYE_X-4,y-eyeH],[EYE_X+4,y-eyeH],[EYE_X+7,y],[EYE_X+3,y+eyeH],[EYE_X-5,y+eyeH]], BRIGHT);
    facet(ctx, [[EYE_X-5,y+eyeH-2],[EYE_X+4,y+eyeH-2],[EYE_X+3,y+eyeH],[EYE_X-4,y+eyeH]], MID);
    // The pupil finds the visitor, and thins to a needle when annoyed.
    const pupil = EYE_X - Math.round(2 * ease(t, 11200, 12050) + ease(t, 20100, 20900) * 2 * (1 - ease(t, 21800, 22600)));
    const wide = glare > 0.5 ? 1 : 2;
    facet(ctx, [[pupil,y-eyeH],[pupil+wide,y],[pupil,y+eyeH],[pupil-wide,y]], ARCADE_BG);
    if (glare > 0.5) rect(ctx, pupil, y - eyeH, 1, eyeH * 2, ARCADE_BG);
    if (eyeH > 2) rect(ctx, EYE_X + 2, y - 2, 2, 1, BRIGHT);
    // Expression lids: unimpressed at the single coin, smug after the puff.
    const bored = ease(t, 15300, 15700) * (1 - ease(t, 16000, 16150));
    const smug = ease(t, 21700, 22400) * (1 - ease(t, 24500, 25000));
    const droop = Math.round(eyeH * Math.max(bored * 0.9, smug * 0.9));
    if (droop > 0) {
      rect(ctx, EYE_X - 9, y - eyeH - 1, 18, droop + 1, skin);
      stroke(ctx, [[EYE_X-9,y-eyeH+droop],[EYE_X+8,y-eyeH+droop]], rim);
    }
    if (smug > 0.5) stroke(ctx, [[EYE_X-6,y+eyeH],[EYE_X-2,y+eyeH-2],[EYE_X+3,y+eyeH-2],[EYE_X+6,y+eyeH]], skin);
    if (glare > 0.3) facet(ctx, [[EYE_X-11,y-eyeH-2],[EYE_X+10,y-eyeH-3],[EYE_X+10,y-eyeH-2],[EYE_X-9,y-eyeH+1+Math.round(2*glare)]], skin);
    stroke(ctx, [[EYE_X-10,y+2],[EYE_X-6,y+eyeH+2],[EYE_X+4,y+eyeH+2],[EYE_X+10,y+1],[EYE_X+13,y+2]], rim);
  } else if (t < 10450 || t >= 26100) {
    coin(ctx, EYE_X - 1, y + 1, 1, t > 7900 && t < 10450 ? BRIGHT : MID);
  } else {
    rect(ctx, EYE_X - 6, y, 11, 1, MID);
  }
  facet(ctx, BROW, mix('#08301a', '#0b6a28', wake), browY);
  stroke(ctx, [[96,26],[102,19],[112,18],[122,21],[129,26]], hot, browY);
  stroke(ctx, [[121,20],[128,18],[133,20]], rim, browY);

  // Sleeping wisps from the nostril: eight soft exhales a loop.
  if (wake < 0.05) {
    const p = ((t / 3500) % 1) * 1.6;
    for (let i = 0; i < 4; i++) {
      const q = p - i * 0.12;
      if (q <= 0 || q >= 1) continue;
      rect(ctx, 68 - q * 12 - i, 35 + up - q * 8 + Math.sin(q * 8 + i) * 1.5, q < 0.5 ? 2 : 1, 1, q < 0.35 ? MID : q < 0.7 ? DIM : DEEP);
    }
  }
  // A curl of smoke the moment it notices.
  if (t > 13300 && t < 14350) {
    const p = ramp(t, 13300, 14350);
    for (const [dx, dy, r] of [[0, 0, 2], [-5, -2, 1.5], [-9, -6, 1]]) disc(ctx, 66 - p * 9 + dx, 35 + up - p * 5 + dy, r * (1 - p * 0.5), p < 0.5 ? MID : DIM);
  }
}

function hoard(ctx, t) {
  for (const [i, [x, y]] of COINS.entries()) {
    const pocket = 5100 + i * 405;
    if (i < 7 && t >= pocket - 290 && t < pocket) {
      const p = ramp(t, pocket - 290, pocket);
      const bagX = arcadePath(WALK, t) - 6;
      coin(ctx, x + (bagX - x) * p, y + (48 - y) * p - Math.sin(p * Math.PI) * 7, p * 8);
      continue;
    }
    if (i < 7 && t >= pocket && t < 19650) {
      if (t >= 15100 && i === 0) coin(ctx, 97, 48, 1);
      continue;
    }
    if (i < 7 && t >= 19650 && t < 25300) {
      const p = ease(t, 19650 + i * 70, 21600 + i * 180);
      if (p === 0) continue;
      coin(ctx, 73 + (x - 73) * p, 40 + (y - 40) * p - Math.sin(p * Math.PI) * (9 + i), p * 12, MID);
      continue;
    }
    coin(ctx, x, y, i + 1, Math.floor(t / 260) % 12 === i ? BRIGHT : MID);
  }
}

// A one-pixel dark halo keeps the little figure legible against the fangs.
function intruderHalo(ctx, t) {
  const shadow = {
    set fillStyle(_) {},
    fillRect(x, y, w, h) { rect(ctx, x - 1, y - 1, w + 2, h + 2, ARCADE_BG); },
  };
  intruder(shadow, t, false);
}

function intruder(ctx, t, lantern = true) {
  const x = Math.round(arcadePath(WALK, t));
  if (x < -15) return;
  const airborne = t >= 19450;
  const steps = t < 10100 ? Math.floor(t / 130) % 4 : 0;
  const climb = Math.round(6 * ease(t, 7600, 10000) - 3 * ease(t, 11900, 13200));
  const y = 53 - climb - Math.round(8 * Math.sin(Math.PI * ramp(t, 19450, 21600)));
  const reach = ease(t, 9150, 10100) * (1 - ease(t, 11400, 13100));
  const offer = ease(t, 13300, 15100) * (1 - ease(t, 15400, 16600));
  const handX = x + Math.round(5 + 8 * reach + 3 * offer);
  const handY = y - Math.round(7 + 9 * reach - 2 * offer);
  // Lantern casts a low wedge of light as the figure comes in from the left.
  if (lantern && t < 19350) {
    facet(ctx, [[x+3,y-6],[x+12,y-9],[x+25,y+2],[x+23,y+5],[x+5,y+2]], '#093619');
  }
  facet(ctx, [[x-9,y-7],[x-4,y-9],[x-2,y-1],[x-5,y+2],[x-11,y+1]], DIM);
  stroke(ctx, [[x-10,y],[x-9,y-5],[x-6,y-6]], MID);
  facet(ctx, [[x-3,y-10],[x+2,y-10],[x+4,y-4],[x+2,y-1],[x-4,y-1]], MID);
  rect(ctx, x - 2, y - 11, 5, 4, MID);
  rect(ctx, x + 2, y - 11, 2, 2, BRIGHT);
  stroke(ctx, [[x-2,y-2],[x-3-steps,y+1],[x-5-steps,y+2]], MID);
  stroke(ctx, [[x+1,y-2],[x+3+steps,y+2],[x+5+steps,y+2]], DIM);
  stroke(ctx, [[x+2,y-8],[handX,handY]], MID);
  if (offer > 0.5) coin(ctx, handX, handY - 1, 1);
  if (t < 18600 && reach < 0.2 && offer < 0.2) {
    rect(ctx, x + 5, y - 5, 4, 5, DIM);
    rect(ctx, x + 6, y - 4, 2, 3, BRIGHT);
  }
  const hatX = airborne ? x - 12 : x;
  const hatY = airborne ? y - 20 : y - 14;
  rect(ctx, hatX - 4, hatY + 2, 9, 1, BRIGHT);
  rect(ctx, hatX - 2, hatY, 5, 2, MID);
}

// The indignant puff: a short tongue of flame, then billows rolling across the
// cave, hollowing out as they thin, with embers riding inside.
function smoke(ctx, t) {
  for (let i = 0; i < 17; i++) {
    const age = t - (19560 + i * 100);
    if (age < 0 || age > 3100) continue;
    const p = age / 3100;
    const out = 1 - (1 - p) * (1 - p);
    const x = 60 - out * (74 + (i % 5) * 9);
    const y = 44 + Math.sin(i * 2.4) * (3 + out * 8) - out * (i % 4) * 4;
    const r = 2 + Math.sin(Math.PI * Math.min(1, p * 1.15)) * (3 + i % 3);
    // Solid billows, lit from above, built from three overlapping lobes.
    const body = p < 0.2 ? DIM : p < 0.6 ? '#0a4a1e' : DEEP;
    const lit = p < 0.2 ? MID : p < 0.6 ? DIM : '#0a4a1e';
    disc(ctx, x, y, r, body);
    disc(ctx, x + r * 0.8, y + 1, r * 0.65, body);
    disc(ctx, x - r * 0.75, y + 1, r * 0.55, body);
    disc(ctx, x - r * 0.2, y - r * 0.45, r * 0.5, lit);
    if (p < 0.35) rect(ctx, x - r * 0.5, y - r * 0.8, Math.max(1, Math.round(r * 0.6)), 1, p < 0.2 ? BRIGHT : MID);
  }
  if (t >= 19420 && t < 20100) {
    const p = ramp(t, 19420, 19620);
    const fade = ramp(t, 19820, 20100);
    const reach = (8 + p * 36) * (1 - fade * 0.55);
    const nose = 66 - fade * 24;
    const k = Math.floor(t / 55);
    const wob = (i) => ((k + i) * 7) % 5 - 2;
    const at = (a, y) => [nose - reach * a, y];
    facet(ctx, [[nose,44],at(.25,42+wob(0)/2),at(.4,43),at(.62,33+wob(1)),at(.68,40),at(1.05,37+wob(2)),at(.82,45),at(1.12,50+wob(3)),at(.7,49),at(.6,55+wob(4)),at(.4,48),at(.22,48+wob(5)/2),[nose,46]], MID);
    facet(ctx, [[nose,45],at(.35,44+wob(6)/2),at(.55,40+wob(7)),at(.62,44),at(.9,44+wob(8)),at(.56,47),at(.45,50+wob(9)/2),at(.25,46),[nose,46]], BRIGHT);
  }
  for (let i = 0; i < 18; i++) {
    const age = t - (19480 + i * 75);
    if (age < 0 || age > 1700) continue;
    const p = age / 1700;
    rect(ctx, 64 - p * (50 + (i * 13) % 40), 43 + Math.sin(i * 5) * p * 20 - p * p * 12, 1, 1, p < 0.5 ? BRIGHT : MID);
  }
}

function drawDragonsLair(ctx, state, time) {
  const t = time % DURATION;
  const fire = fireAt(t);
  cave(ctx, t);
  tail(ctx, t);
  treasure(ctx, t, fire);
  // The floor jumps with the puff.
  const recoil = Math.round(3 * Math.sin(Math.PI * ramp(t, 19400, 19850)));
  ctx.save?.();
  ctx.translate?.(recoil, 0);
  dragon(ctx, t);
  claw(ctx, t);
  ctx.restore?.();
  intruderHalo(ctx, t);
  intruder(ctx, t);
  hoard(ctx, t);
  smoke(ctx, t);
}

export const DRAGONS_LAIR_SCENE = {
  name: 'dragons-lair',
  label: "Dragon's Lair",
  durationMs: DURATION,
  stillAtMs: 14800,
  fade: 0.96,
  draw: drawDragonsLair,
};
