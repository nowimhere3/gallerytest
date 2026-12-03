// Arcade toolkit and original scenes adapted from Browser Gallery.

const ARCADE_WIDTH = 160;
const ARCADE_HEIGHT = 64;
const ARCADE_FRAME_MS = 33;

// Three phosphor intensities. Level 3 is exactly the #00ff00 the Live Status
// box already uses, so the brightest pixels on the screen and the green text
// around it are literally the same colour.
const ARCADE_BG = "#03140a";
const ARCADE_INK = { 1: "#0a5c22", 2: "#00b52a", 3: "#00ff00" };

// ---- shared pixel toolkit -------------------------------------------------
//
// Sprites are authored as pixel masks: "." is transparent, "1".."3" pick a
// phosphor intensity. Shading is what gives a small shape a readable
// silhouette at 1x and still holds up blown to 5x during Starfighter's
// fly-by. `inkOverride` flattens a mask to one intensity, which is how the
// same tree/ship mask doubles as its own dim background copy.

// Cells outside the canvas are skipped rather than handed to the context to
// clip. [V2-POLISH / MICRO-ARCADE-IDENTITY-FIRST] made this worth doing: the
// close-up passes deliberately crop large sprites against the frame edge (a
// 102px bust, a 108px saucer entering from off-left), so a partially visible
// sprite is now the normal case rather than the exception, and the invisible
// half was costing a fillRect per cell per frame.
function drawArcadeSprite(ctx, sprite, left, top, scale, inkOverride) {
  for (let r = 0; r < sprite.length; r++) {
    const y = top + r * scale;
    if (y + scale <= 0 || y >= ARCADE_HEIGHT) continue;
    const row = sprite[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === ".") continue;
      const x = left + c * scale;
      if (x + scale <= 0 || x >= ARCADE_WIDTH) continue;
      const ink = inkOverride || ARCADE_INK[row[c]];
      if (!ink) continue;
      ctx.fillStyle = ink;
      ctx.fillRect(x, y, scale, scale);
    }
  }
}

function drawArcadeSpriteCentered(ctx, sprite, cx, cy, scale, inkOverride) {
  const left = Math.round(cx - (sprite[0].length * scale) / 2);
  const top = Math.round(cy - (sprite.length * scale) / 2);
  drawArcadeSprite(ctx, sprite, left, top, scale, inkOverride);
  return { left, top };
}

// Integer Bresenham — spokes, cone edges, masts, rigging and tentacles all
// need a real line, and a shared one keeps every scene's geometry snapped to
// the same pixel grid.
function drawArcadeLine(ctx, x0, y0, x1, y1, ink) {
  ctx.fillStyle = ink;
  let x = Math.round(x0);
  let y = Math.round(y0);
  const ex = Math.round(x1);
  const ey = Math.round(y1);
  const dx = Math.abs(ex - x);
  const dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1;
  const sy = y < ey ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 400; guard++) {
    ctx.fillRect(x, y, 1, 1);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

// Midpoint circle outline — projector reels and sonar-style ripples.
function drawArcadeCircle(ctx, cx, cy, radius, ink) {
  ctx.fillStyle = ink;
  let x = radius;
  let y = 0;
  let err = 1 - radius;
  while (x >= y) {
    const pts = [
      [cx + x, cy + y],
      [cx + y, cy + x],
      [cx - y, cy + x],
      [cx - x, cy + y],
      [cx - x, cy - y],
      [cx - y, cy - x],
      [cx + y, cy - x],
      [cx + x, cy - y],
    ];
    for (const [px, py] of pts) ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
    y += 1;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x -= 1;
      err += 2 * (y - x) + 1;
    }
  }
}

// [t, value] waypoints, linearly interpolated and clamped at both ends. Every
// scene's scripted motion goes through this rather than each inventing its
// own easing — Starfighter's cruise, the pirate ship's sail-in, the UFO's
// approach.
function arcadePath(waypoints, t) {
  if (t <= waypoints[0][0]) return waypoints[0][1];
  for (let i = 1; i < waypoints.length; i++) {
    if (t <= waypoints[i][0]) {
      const [t0, v0] = waypoints[i - 1];
      const [t1, v1] = waypoints[i];
      return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
    }
  }
  return waypoints[waypoints.length - 1][1];
}

function easeInOutCubic(p) {
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function arcadeClamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// 3x5 arcade digits for Starfighter's score-style readout.
const ARCADE_DIGITS = {
  0: ["111", "1.1", "1.1", "1.1", "111"],
  1: [".1.", "11.", ".1.", ".1.", "111"],
  2: ["111", "..1", "111", "1..", "111"],
  3: ["111", "..1", "111", "..1", "111"],
  4: ["1.1", "1.1", "111", "..1", "..1"],
  5: ["111", "1..", "111", "..1", "111"],
  6: ["111", "1..", "111", "1.1", "111"],
  7: ["111", "..1", "..1", "..1", "..1"],
  8: ["111", "1.1", "111", "1.1", "111"],
  9: ["111", "1.1", "111", "..1", "111"],
};

function drawArcadeNumber(ctx, value, left, top, ink) {
  const text = String(value);
  ctx.fillStyle = ink;
  for (let i = 0; i < text.length; i++) {
    const glyph = ARCADE_DIGITS[text[i]];
    if (!glyph) continue;
    for (let r = 0; r < glyph.length; r++) {
      for (let c = 0; c < 3; c++) {
        if (glyph[r][c] === "1") ctx.fillRect(left + i * 4 + c, top + r, 1, 1);
      }
    }
  }
}

// Expanding chunky ring plus a bright core for the first third — pixel
// clusters rather than a circle, so it stays legible at this resolution.
// Shared by Starfighter's kills and the pirate cannon's impact.
const ARCADE_BURST_MS = 420;

function drawArcadeBurst(ctx, burst, now, lifeMs) {
  const age = (now - burst.born) / (lifeMs || ARCADE_BURST_MS);
  if (age < 0 || age >= 1) return;
  const radius = 1 + age * (burst.reach || 9);
  if (age < 0.35) {
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(Math.round(burst.x) - 2, Math.round(burst.y) - 2, 4, 4);
  }
  ctx.fillStyle = age < 0.6 ? ARCADE_INK[3] : ARCADE_INK[2];
  const size = age < 0.5 ? 2 : 1;
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + burst.seed;
    ctx.fillRect(
      Math.round(burst.x + Math.cos(angle) * radius),
      Math.round(burst.y + Math.sin(angle) * radius * 0.8),
      size,
      size
    );
  }
  if (age > 0.45) {
    ctx.fillStyle = ARCADE_INK[1];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - burst.seed;
      ctx.fillRect(
        Math.round(burst.x + Math.cos(angle) * radius * 0.55),
        Math.round(burst.y + Math.sin(angle) * radius * 0.45),
        1,
        1
      );
    }
  }
}

// ---- SCENE 1: starfighter -------------------------------------------------
//
// [V2-POLISH / STARFIGHTER-FLAGSHIP]
// WHAT: The original Starfighter Micro-Arcade prototype was expanded into a
// longer authored cinematic dogfight with richer spacecraft detail, multiple
// combat beats, enemy variation, environmental hazards, a distinct climax,
// and an integrated return-to-camera loop.
// WHY: Starfighter naturally supports near-to-far perspective because
// physical recession is part of the scene itself. The expanded timeline
// gives the battle enough space to read clearly and avoids excessive
// repetition during real library loads.
// FUTURE: Treat Starfighter as a quality benchmark for action-oriented
// Micro-Arcade scenes: readable silhouettes, composition-driven perspective,
// meaningful choreography, distinct escalation and payoff, and no
// unnecessary gameplay architecture.
//
// HOW THE NEAR->FAR TRANSITION AVOIDS SCALE POPPING — the quality gate of
// this rebuild. Three things, together:
//   1. FIVE authored sizes, not integer scaling of one mask. Every size is
//      generated from ONE shared profile by buildFighterMask(), so the
//      silhouette — nose, canopy, swept delta, wingtip lights, twin engine
//      cores — is provably identical at every distance. The eye tracks the
//      shape, so the shape must not change.
//   2. Gentle ratios. 73 -> 49 -> 33 -> 23 -> 15 px is about x0.67 per step,
//      versus the old 75 -> 15 in three violent jumps. Each step is near the
//      threshold where a size change reads as distance rather than as a cut.
//   3. Every step is COVERED by motion: the ship is translating and banking
//      through the swap, the engine plume shortens with distance, and the
//      starfield streaks hardest exactly across the transition. A size
//      change the viewer is not looking at is a size change they do not see.
const SF_DURATION_MS = 28000;

// One profile, five distances. `bank` squeezes one half-span and stretches
// the other, which changes the SILHOUETTE rather than just sliding the
// sprite — a banking ship has to look banked, not merely displaced.
function buildFighterMask(w, h, bank) {
  const width = 2 * w + 1;
  const cx = w;
  const g = Array.from({ length: h }, () => new Array(width).fill("."));
  const put = (r, c, ch) => {
    if (r >= 0 && r < h && c >= 0 && c < width) g[r][c] = ch;
  };

  for (let r = 0; r < h; r++) {
    const p = r / (h - 1);
    const fus = Math.max(0, Math.round(w * (0.08 + 0.26 * Math.min(1, p * 2.4))));
    let wing = 0;
    if (p >= 0.4 && p <= 0.86) {
      const wp = (p - 0.4) / 0.46;
      wing = Math.round(w * (0.3 + 0.7 * Math.min(1, wp * 1.6)));
      if (wp > 0.72) wing = Math.round(wing * (1 - (wp - 0.72) * 2));
    }
    const half = Math.max(fus, wing);
    const lh = Math.max(0, Math.round(half * (bank > 0 ? 0.62 : 1)));
    const rh = Math.max(0, Math.round(half * (bank < 0 ? 0.62 : 1)));
    for (let c = cx - lh; c <= cx + rh; c++) put(r, c, "2");
  }

  // Canopy — the single brightest mass, and the cue that reads as "cockpit"
  // even when the whole ship is 15px wide.
  for (let r = Math.round(h * 0.18); r <= Math.round(h * 0.36); r++) {
    const cw = Math.max(0, Math.round(w * 0.1));
    for (let c = cx - cw; c <= cx + cw; c++) put(r, c, "3");
  }
  put(0, cx, "3");

  // Twin engine cores.
  const eRow = h - Math.max(1, Math.round(h * 0.12)) - 1;
  const eOff = Math.max(1, Math.round(w * 0.22));
  for (let d = 0; d <= Math.max(0, Math.round(h * 0.06)); d++) {
    put(eRow + d, cx - eOff, "3");
    put(eRow + d, cx + eOff, "3");
  }

  // Wingtip navigation lights.
  for (let r = 0; r < h; r++) {
    const p = r / (h - 1);
    if (p <= 0.62 || p >= 0.72) continue;
    const row = g[r];
    const lit = row.indexOf("2");
    if (lit < 0) continue;
    let rit = width - 1;
    while (rit > 0 && row[rit] === ".") rit -= 1;
    put(r, lit, "3");
    put(r, rit, "3");
  }

  return { mask: g.map((r) => r.join("")), engineOff: eOff, w, h };
}

// XL is the close pass; S is the combat size. The two intermediate steps
// exist purely so no single change in apparent size is large enough to read
// as a cut.
const SF_XL = buildFighterMask(36, 35, 0);
const SF_L = buildFighterMask(24, 25, 0);
const SF_M = buildFighterMask(16, 17, 0);
const SF_SM = buildFighterMask(11, 13, 0);
const SF_S = buildFighterMask(7, 11, 0);
const SF_S_BANK_L = buildFighterMask(7, 11, -1);
const SF_S_BANK_R = buildFighterMask(7, 11, 1);
const SF_XL_BANK_L = buildFighterMask(36, 35, -1);
const SF_XL_BANK_R = buildFighterMask(36, 35, 1);
const SF_RECEDE = [SF_XL, SF_L, SF_M, SF_SM, SF_S];

// Three enemy silhouettes, each deliberately unlike the player's delta.
// SCOUT is a round drone, INTERCEPTOR a wide downward chevron, HEAVY a
// blocky cruiser — distinguishable at a glance by outline alone.
const SF_SCOUT = ["..333..", ".32223.", "3222223", ".22222.", "..2.2.."];

const SF_INTERCEPTOR = ["22222222222", "12222222221", ".233333332.", "..2333332..", "....333...."];

const SF_HEAVY = [
  "...22222222222...",
  ".222222222222222.",
  "22222333333322222",
  "22233333333333222",
  "32233333333333223",
  "22233333333333222",
  "22222333333322222",
  ".222222222222222.",
  "....222222222....",
];

const SF_ROCK = [".22..", "22322", "23222", ".222."];

// ---- timeline -------------------------------------------------------------
// CLOSE PASS   0     - 4000   hull fills frame, banking, stars streaking
// RECESSION    4000  - 7000   five sizes over 3s, covered by motion
// DOGFIGHT     7000  - 20000  beats A..E
// CLIMAX       20000 - 25200  the heavy
// RETURN       25200 - 28000  grows back over the camera, loop seam
const SF_PASS_MS = 4000;
const SF_RECEDE_MS = 7000;
const SF_FIGHT_MS = 20000;
const SF_CLIMAX_MS = 25200;

const SF_SHIP_Y = 50;
const SF_NOSE_Y = 44;
const SF_ENEMY_VY = 0.024;
const SF_BULLET_VY = -0.085;
const SF_HAZARD_VY = 0.042;

// Lateral flight path for the whole battle, in scene time. The dodges at
// 11200 and 18300 are authored to be clear of incoming fire; the long
// 12800->14600 sweep is the pursuit.
const SF_SHIP_PATH = [
  [7000, 80],
  [8000, 80],
  [8700, 44],
  [9800, 44],
  [10600, 96],
  [11200, 96],
  [12100, 30],
  [12800, 30],
  [14600, 132],
  [15400, 132],
  [16200, 60],
  [17200, 96],
  [17900, 96],
  [18300, 24],
  [19200, 24],
  [19900, 80],
  [21000, 80],
  [21700, 128],
  [22600, 128],
  [23200, 80],
  [24600, 80],
  [25200, 80],
];

// kind: scout | interceptor | heavy. fireAt fires one aimed shot downward.
//
// Every enemy's x is the x the SHIP PATH actually puts the fighter at when
// it fires, and every spawn time is solved backwards from the intended
// collision height so the shot connects where it is meant to. Hand-picking
// round numbers for these produced a scene whose climax silently never hit —
// the heavy sat at x=80 while the fighter fired from x=128 — which is
// exactly the kind of miss that looks like "nothing happened" rather than
// like a bug. The numbers below are solved, not guessed.
const SF_ENEMIES = [
  // BEAT A — first contact: a formation drifts in, two die.
  { t: 7080, x: 70, kind: "scout" },
  { t: 8090, x: 44, kind: "scout" },
  { t: 7300, x: 120, kind: "scout" },
  // BEAT B — crossing attack with return fire, then a kill.
  { t: 9885, x: 96, kind: "interceptor", fireAt: 10500 },
  { t: 10200, x: 140, kind: "scout" },
  // BEAT C — pursuit across the full width, three exchanges.
  { t: 11880, x: 41, kind: "scout" },
  { t: 12990, x: 92, kind: "interceptor" },
  { t: 13830, x: 132, kind: "scout" },
  // BEAT E — ambush: two vectors at once, crossfire, counterattack.
  { t: 17585, x: 24, kind: "interceptor", fireAt: 17900 },
  { t: 17200, x: 128, kind: "scout", fireAt: 18200 },
  { t: 18490, x: 40, kind: "scout" },
  // CLIMAX — three hits required, all from x=80 where the path parks.
  { t: 20200, x: 80, kind: "heavy", fireAt: 21400 },
];

// Extra aimed shots from the heavy, so the climax threat fires a pattern
// rather than a single pellet.
const SF_HEAVY_VOLLEY = [21400, 22100, 22800];

const SF_SHOTS = [8200, 9000, 10900, 13000, 13900, 14900, 18600, 19400, 21900, 23400, 23700, 24000];

// BEAT D — a drifting debris field the fighter threads through. Bullets
// destroy fragments; the fighter simply flies among them.
const SF_DEBRIS = [
  { t: 15100, x: 20 },
  { t: 15100, x: 58 },
  { t: 15400, x: 104 },
  { t: 15400, x: 140 },
  { t: 15900, x: 38 },
  { t: 15900, x: 122 },
  { t: 16400, x: 76 },
];

const SF_STARS = Array.from({ length: 40 }, (_, i) => ({
  x: (i * 37) % ARCADE_WIDTH,
  y: (i * 53) % ARCADE_HEIGHT,
  depth: 0.3 + ((i * 17) % 12) / 13,
}));

function createStarfighterState() {
  return { enemies: [], bullets: [], hazards: [], debris: [], bursts: [], spawned: 0, fired: 0, rocks: 0, volley: 0 };
}

// Star speed carries the whole depth illusion, so it is driven by the phase
// rather than being constant: fast during the close pass and both accel
// phases, slow while the dogfight needs a calm background.
function starfighterStarSpeed(t) {
  if (t < SF_PASS_MS) return 0.05;
  if (t < SF_RECEDE_MS) return 0.115;
  if (t < SF_FIGHT_MS) return 0.014;
  if (t < SF_CLIMAX_MS) return 0.02;
  return 0.13;
}

function starfighterShipX(t) {
  return arcadePath(SF_SHIP_PATH, t);
}

function updateStarfighter(state, t, dt, now) {
  const speed = starfighterStarSpeed(t);
  for (const star of SF_STARS) {
    star.y += speed * star.depth * dt;
    if (star.y > ARCADE_HEIGHT) {
      star.y -= ARCADE_HEIGHT;
      star.x = (star.x + 41) % ARCADE_WIDTH;
    }
  }

  if (t < SF_RECEDE_MS || t > SF_CLIMAX_MS) return;

  while (state.spawned < SF_ENEMIES.length && SF_ENEMIES[state.spawned].t <= t) {
    const def = SF_ENEMIES[state.spawned];
    state.enemies.push({
      x: def.x,
      y: def.kind === "heavy" ? -10 : -6,
      kind: def.kind,
      hp: def.kind === "heavy" ? 3 : 1,
      fireAt: def.fireAt || 0,
      fired: false,
      dead: false,
    });
    state.spawned += 1;
  }
  while (state.fired < SF_SHOTS.length && SF_SHOTS[state.fired] <= t) {
    state.bullets.push({ x: starfighterShipX(SF_SHOTS[state.fired]), y: SF_NOSE_Y, dead: false });
    state.fired += 1;
  }
  while (state.rocks < SF_DEBRIS.length && SF_DEBRIS[state.rocks].t <= t) {
    state.debris.push({ x: SF_DEBRIS[state.rocks].x, y: -6, dead: false });
    state.rocks += 1;
  }

  const heavy = state.enemies.find((e) => e.kind === "heavy" && !e.dead);
  while (state.volley < SF_HEAVY_VOLLEY.length && SF_HEAVY_VOLLEY[state.volley] <= t) {
    if (heavy) {
      // A spread, not a pellet — this is what makes the heavy read as a
      // different class of threat.
      for (const off of [-7, 0, 7]) state.hazards.push({ x: heavy.x + off, y: heavy.y + 6 });
    }
    state.volley += 1;
  }

  for (const enemy of state.enemies) {
    enemy.y += SF_ENEMY_VY * dt * (enemy.kind === "heavy" ? 0.42 : 1);
    if (enemy.kind === "heavy" && enemy.y > 16) enemy.y = 16;
    if (!enemy.fired && enemy.fireAt && t >= enemy.fireAt && enemy.kind !== "heavy") {
      enemy.fired = true;
      state.hazards.push({ x: enemy.x, y: enemy.y + 3 });
    }
  }
  for (const rock of state.debris) rock.y += SF_ENEMY_VY * 0.85 * dt;
  for (const bullet of state.bullets) bullet.y += SF_BULLET_VY * dt;
  for (const hazard of state.hazards) hazard.y += SF_HAZARD_VY * dt;

  for (const bullet of state.bullets) {
    if (bullet.dead) continue;
    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      const halfW = enemy.kind === "heavy" ? 9 : enemy.kind === "interceptor" ? 6 : 4;
      const halfH = enemy.kind === "heavy" ? 5 : 4;
      if (Math.abs(bullet.x - enemy.x) <= halfW && Math.abs(bullet.y - enemy.y) <= halfH) {
        bullet.dead = true;
        enemy.hp -= 1;
        if (enemy.hp <= 0) {
          enemy.dead = true;
          state.bursts.push({
            x: enemy.x,
            y: enemy.y,
            born: now,
            seed: (enemy.x % 7) * 0.9,
            reach: enemy.kind === "heavy" ? 30 : enemy.kind === "interceptor" ? 12 : 9,
            life: enemy.kind === "heavy" ? 1500 : 460,
          });
        } else {
          // Non-fatal hit: a small spark, so shots that do not kill still
          // read as landing.
          state.bursts.push({ x: bullet.x, y: enemy.y + 3, born: now, seed: 2.1, reach: 5, life: 240 });
        }
        break;
      }
    }
    if (bullet.dead) continue;
    for (const rock of state.debris) {
      if (rock.dead) continue;
      if (Math.abs(bullet.x - rock.x) <= 3 && Math.abs(bullet.y - rock.y) <= 3) {
        rock.dead = true;
        bullet.dead = true;
        state.bursts.push({ x: rock.x, y: rock.y, born: now, seed: 1.4, reach: 7, life: 380 });
      }
    }
  }

  state.enemies = state.enemies.filter((e) => !e.dead && e.y < ARCADE_HEIGHT + 10);
  state.debris = state.debris.filter((r) => !r.dead && r.y < ARCADE_HEIGHT + 8);
  state.bullets = state.bullets.filter((b) => !b.dead && b.y > -6);
  state.hazards = state.hazards.filter((h) => h.y < ARCADE_HEIGHT + 6);
  state.bursts = state.bursts.filter((b) => now - b.born < (b.life || ARCADE_BURST_MS));
}

// Engine plume, drawn beneath whichever hull size is current. Length scales
// with the hull so it shortens naturally with distance — one of the cues
// carrying the recession.
function drawFighterPlume(ctx, entry, left, top, thrust, now) {
  const cx = left + entry.w;
  const baseY = top + entry.h;
  const unit = Math.max(1, Math.round(entry.w / 7));
  const pulse = Math.floor(now / 70) % 3;
  const bands = [
    [ARCADE_INK[3], unit * (1 + pulse) * thrust],
    [ARCADE_INK[2], unit * 2 * thrust],
    [ARCADE_INK[1], unit * (1 + ((pulse + 1) % 3)) * thrust],
  ];
  for (const side of [-1, 1]) {
    let y = baseY - unit;
    for (const [ink, len] of bands) {
      const h = Math.max(1, Math.round(len));
      ctx.fillStyle = ink;
      ctx.fillRect(Math.round(cx + side * entry.engineOff - unit / 2), Math.round(y), Math.max(1, unit), h);
      y += h;
    }
  }
}

function drawStarfighterScene(ctx, state, t, now, host) {
  // Background: stars streak when the ship is moving through depth and sit
  // still during the dogfight, so speed is legible without any HUD.
  const streak = starfighterStarSpeed(t) > 0.04;
  ctx.fillStyle = ARCADE_INK[1];
  for (const star of SF_STARS) {
    const bright = star.depth > 1.1;
    ctx.fillStyle = bright ? ARCADE_INK[2] : ARCADE_INK[1];
    ctx.fillRect(Math.round(star.x), Math.round(star.y), 1, streak ? Math.round(2 + star.depth * 3) : 1);
  }

  let entry = SF_S;
  let cx = ARCADE_WIDTH / 2;
  let cy = SF_SHIP_Y;
  let thrust = 1;

  if (t < SF_PASS_MS) {
    // CLOSE PASS. Never static: the hull drifts, banks through the middle of
    // the beat, and rides a slow vertical float.
    const p = t / SF_PASS_MS;
    const bankPhase = Math.sin(p * Math.PI * 1.4);
    entry = bankPhase > 0.45 ? SF_XL_BANK_R : bankPhase < -0.45 ? SF_XL_BANK_L : SF_XL;
    cx = 80 + Math.sin(p * Math.PI * 1.1) * 16;
    cy = 26 + p * 8 + Math.sin(now / 520) * 1.5;
    thrust = 1.5 + Math.sin(now / 90) * 0.25;
  } else if (t < SF_RECEDE_MS) {
    // RECESSION.
    const p = (t - SF_PASS_MS) / (SF_RECEDE_MS - SF_PASS_MS);
    const idx = Math.min(SF_RECEDE.length - 1, Math.floor(p * SF_RECEDE.length));
    entry = SF_RECEDE[idx];
    const e = easeInOutCubic(p);
    cx = 80 + Math.sin(p * Math.PI) * 14;
    cy = 30 + (SF_SHIP_Y - 30) * e;
    thrust = 1.8 - 0.8 * e;
  } else if (t <= SF_CLIMAX_MS) {
    // COMBAT. Bank state is derived from actual lateral velocity, so the
    // ship banks because it is turning rather than on a timer.
    cx = starfighterShipX(t);
    const dx = starfighterShipX(Math.min(SF_CLIMAX_MS, t + 120)) - cx;
    entry = dx > 5 ? SF_S_BANK_R : dx < -5 ? SF_S_BANK_L : SF_S;
    cy = SF_SHIP_Y + Math.sin(t / 520);
    thrust = Math.abs(dx) > 5 ? 1.4 : 1;
  } else {
    // RETURN. The recession list played backwards, so the last frame of the
    // scene is the same hull at the same scale the first frame opens on.
    const p = (t - SF_CLIMAX_MS) / (SF_DURATION_MS - SF_CLIMAX_MS);
    const idx = Math.min(SF_RECEDE.length - 1, Math.floor((1 - p) * SF_RECEDE.length));
    entry = SF_RECEDE[idx];
    const e = easeInOutCubic(p);
    cx = 80 + Math.sin((1 - p) * Math.PI) * 14;
    cy = SF_SHIP_Y + (26 - SF_SHIP_Y) * e;
    thrust = 1 + 0.9 * e;
  }

  // Enemies, debris, fire.
  for (const rock of state.debris) drawArcadeSpriteCentered(ctx, SF_ROCK, rock.x, rock.y, 1);
  for (const enemy of state.enemies) {
    const sprite = enemy.kind === "heavy" ? SF_HEAVY : enemy.kind === "interceptor" ? SF_INTERCEPTOR : SF_SCOUT;
    drawArcadeSpriteCentered(ctx, sprite, enemy.x, enemy.y, 1);
  }

  // Player fire is a long bright lance; enemy fire is a short mid-tone
  // dash. Different length, different brightness, opposite direction —
  // three independent cues so they never read as the same object.
  ctx.fillStyle = ARCADE_INK[3];
  for (const bullet of state.bullets) ctx.fillRect(Math.round(bullet.x), Math.round(bullet.y), 1, 4);
  ctx.fillStyle = ARCADE_INK[2];
  for (const hazard of state.hazards) ctx.fillRect(Math.round(hazard.x), Math.round(hazard.y), 2, 2);

  const left = Math.round(cx - entry.w);
  const top = Math.round(cy - entry.h / 2);
  drawFighterPlume(ctx, entry, left, top, thrust, now);
  drawArcadeSprite(ctx, entry.mask, left, top, 1);

  for (const burst of state.bursts) drawArcadeBurst(ctx, burst, now, burst.life);

  const loadedCount = host?.loadedCount ?? 0;
  if (loadedCount > 0) drawArcadeNumber(ctx, loadedCount, 3, 3, ARCADE_INK[1]);
}

// ---- SCENE 4: projector booth ---------------------------------------------
//
// The most literally on-brand scene: a machine whose entire job is showing you
// pictures. The wide canvas is what lets the machinery AND the projected image
// both be legible — at 128px one of the two always lost.
//
// Reels and film share ONE speed function, so when the film jams the reels
// stutter with it rather than each drifting on its own clock. That single
// shared value is what makes it read as a mechanism instead of two spinning
// circles.
const PROJECTOR_DURATION_MS = 15000;

const PROJECTED_FRAMES = [
  [
    "...............",
    "..........333..",
    "..........333..",
    ".......2.......",
    "......222......",
    ".....22322.....",
    "....2222222....",
    "...222222222...",
    "..22222222222..",
    ".2222222222222.",
    "222222222222222",
  ],
  [
    ".....22222.....",
    "...222222222...",
    "..22222222222..",
    "..23322233222..",
    "..22222222222..",
    "..22222222222..",
    "..22222222222..",
    "..22333333222..",
    "..22222222222..",
    "...222222222...",
    ".....22222.....",
  ],
  [
    ".......2.......",
    "......222......",
    ".....22322.....",
    "....2233222....",
    "...223333222...",
    "..22333333222..",
    "...223333222...",
    "....2233222....",
    ".....22322.....",
    "......222......",
    ".......2.......",
  ],
  [
    ".......2.......",
    "......222......",
    ".....22222.....",
    "....2222222....",
    "......222......",
    ".....22222.....",
    "....2222222....",
    "...222222222...",
    ".......1.......",
    ".......1.......",
    ".....22222.....",
  ],
];

// One speed curve drives both reels and the film. The 8000-9200 window is the
// jam: alternating near-stall and over-run, which is what a slipping sprocket
// actually looks like.
// [V2-POLISH / MICRO-ARCADE-COMPOSITION-FIRST]
// RESTORED to the original pre-close-up curves. The whole mechanism visible
// at once IS this scene, so it opens on the full machine and never cuts.
function projectorSpeed(t) {
  if (t < 1500) return 0;
  if (t < 2500) return ((t - 1500) / 1000) * 0.006;
  if (t < 8000) return 0.006;
  if (t < 9200) return Math.floor((t - 8000) / 150) % 2 === 0 ? 0.0009 : 0.0105;
  if (t < 12800) return 0.006;
  if (t < 14200) return 0.006 * (1 - (t - 12800) / 1400);
  return 0;
}

function projectorLamp(t) {
  if (t < 2500) return 0;
  if (t < 3500) return (t - 2500) / 1000;
  if (t < 12800) return 1;
  if (t < 14200) return 1 - (t - 12800) / 1400;
  return 0;
}

function createProjectorState() {
  return { angle: 0, film: 0 };
}

function updateProjectorState(state, t, dt) {
  const speed = projectorSpeed(t);
  state.angle += speed * dt;
  state.film += speed * dt * 9;
}

// [V2-POLISH / MICRO-ARCADE-IDENTITY-FIRST]
// The establishing close-up: one big reel cropped by the left edge, the film
// running right out of it through sprockets, and the gate it feeds. Drawn
// from the same primitives as the booth but at a `scale` multiplier, and
// positioned so that shrinking 3 -> 2 walks the reel toward exactly where
// the booth's feed reel will be. That is what makes the cut to the wide
// shot read as pulling back rather than as changing the subject.
function drawProjectorScene(ctx, state, t, now) {
  const lamp = projectorLamp(t);
  const jamming = t >= 8000 && t < 9200;
  const jitter = jamming ? (Math.floor(now / 60) % 2 === 0 ? 1 : -1) : 0;

  // --- projector body ---
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(6, 30, 46, 20);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(6, 30, 46, 1);
  ctx.fillRect(6, 49, 46, 1);
  ctx.fillRect(6, 30, 1, 20);
  ctx.fillRect(51, 30, 1, 20);
  ctx.fillRect(20, 50, 4, 6);
  ctx.fillRect(38, 50, 4, 6);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(12, 54, 34, 2);

  // --- reels: feed above, take-up below-right, both on the shared angle ---
  const reels = [
    [17, 14, 9],
    [42, 18, 7],
  ];
  for (const [cx, cy, r] of reels) {
    drawArcadeCircle(ctx, cx, cy, r, ARCADE_INK[2]);
    drawArcadeCircle(ctx, cx, cy, Math.max(1, r - 5), ARCADE_INK[1]);
    for (let s = 0; s < 4; s++) {
      const angle = state.angle + (s * Math.PI) / 2;
      drawArcadeLine(
        ctx,
        cx + Math.cos(angle) * 2,
        cy + Math.sin(angle) * 2,
        cx + Math.cos(angle) * (r - 1),
        cy + Math.sin(angle) * (r - 1),
        ARCADE_INK[2]
      );
    }
  }

  // --- film path: feed reel -> gate -> take-up reel, sprockets travelling ---
  const filmPath = [
    [17, 23, 30, 36],
    [30, 36, 42, 25],
  ];
  for (const [x0, y0, x1, y1] of filmPath) {
    drawArcadeLine(ctx, x0, y0, x1, y1, ARCADE_INK[1]);
    drawArcadeLine(ctx, x0, y0 + 2, x1, y1 + 2, ARCADE_INK[1]);
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (let s = 0; s < 6; s++) {
      const p = ((s * 4 + (state.film % 4)) % len) / len;
      ctx.fillStyle = ARCADE_INK[2];
      ctx.fillRect(Math.round(x0 + (x1 - x0) * p), Math.round(y0 + (y1 - y0) * p + 1), 1, 1);
    }
  }

  // --- gate + lamp house + lens ---
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(28, 33, 5, 7);
  if (lamp > 0.05) {
    ctx.fillStyle = lamp > 0.6 ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(29, 34, 3, 5);
  }
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(52, 33, 6, 8);
  ctx.fillRect(58, 35, 2, 4);

  // --- light cone: lens out to the screen, widening ---
  const screenX = 112;
  const screenTop = 14;
  const screenH = 34;
  if (lamp > 0.05) {
    // The cone's axis tilts from the lens centre (37) to the SCREEN centre
    // (screenTop + screenH/2), and its half-height lands exactly on the
    // screen's own half-height. Aiming it straight out of the lens instead
    // left the light overshooting the bottom of the screen by 6px, which
    // reads as a misaligned projector rather than a working one.
    const screenMidY = screenTop + screenH / 2;
    const screenHalf = Math.round((screenH / 2) * lamp);
    ctx.fillStyle = ARCADE_INK[1];
    for (let x = 60; x < screenX; x += 1) {
      const p = (x - 60) / (screenX - 60);
      const half = Math.round((2 + p * (screenH / 2 - 2)) * lamp);
      if (half < 1) continue;
      const axis = 37 + (screenMidY - 37) * p;
      if (x % 2 === 0) ctx.fillRect(x, Math.round(axis - half), 1, half * 2);
    }
    drawArcadeLine(ctx, 60, 35, screenX, screenMidY - screenHalf, ARCADE_INK[2]);
    drawArcadeLine(ctx, 60, 39, screenX, screenMidY + screenHalf, ARCADE_INK[2]);
  }

  // --- screen ---
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(screenX, screenTop, 1, screenH);
  ctx.fillRect(ARCADE_WIDTH - 4, screenTop, 1, screenH);
  ctx.fillRect(screenX, screenTop, ARCADE_WIDTH - 4 - screenX, 1);
  ctx.fillRect(screenX, screenTop + screenH, ARCADE_WIDTH - 4 - screenX, 1);

  if (lamp > 0.25 && t >= 3500) {
    const frame = PROJECTED_FRAMES[Math.floor((t - 3500) / 1100) % PROJECTED_FRAMES.length];
    const cx = (screenX + ARCADE_WIDTH - 4) / 2 + jitter;
    const cy = screenTop + screenH / 2 + (jamming ? jitter : 0);
    drawArcadeSpriteCentered(ctx, frame, cx, cy, 2, lamp > 0.7 ? null : ARCADE_INK[1]);

    // The jam leaves a burn blooming in the middle of the frame, which
    // shrinks away again once the mechanism catches up.
    if (jamming) {
      const burn = 2 + Math.round(6 * arcadeClamp01((t - 8000) / 1200));
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(Math.round(cx - burn / 2), Math.round(cy - burn / 2), burn, burn);
    } else if (t >= 9200 && t < 9800) {
      const burn = Math.round(8 * (1 - arcadeClamp01((t - 9200) / 600)));
      if (burn > 0) {
        ctx.fillStyle = ARCADE_INK[2];
        ctx.fillRect(Math.round(cx - burn / 2), Math.round(cy - burn / 2), burn, burn);
      }
    }
  }
}

// ---- SCENE: science lab ---------------------------------------------------
//
// Wide bench, no camera moves. The entertainment here is SIMULTANEITY — the
// promise is "we're cooking something up for you", so the rule I set myself
// was that at any instant at least three different things must be moving:
// a flame licking, bubbles rising, a droplet travelling the tube, vapour
// curling, a needle creeping. A single-focus composition would have wasted
// the concept.
const LAB_DURATION_MS = 27000;
const LAB_BENCH_Y = 52;

// Glassware, all visibly different silhouettes rather than one triangle
// repeated. Sizes are ~35% up on the previous bench so liquid levels, bubbles
// and shapes are legible instead of implied.
const LAB_ROUND = [
  "...33333...",
  "..3.....3..",
  ".33.....33.",
  "3.........3",
  "3.........3",
  "3.........3",
  "3.........3",
  ".3.......3.",
  "..3.....3..",
  "...33333...",
];

const LAB_CONE = [
  "....333....",
  "....3.3....",
  "....3.3....",
  "...3...3...",
  ".3.......3.",
  "3.........3",
  "3.........3",
  "3.........3",
  "33333333333",
];

const LAB_BEAKER = ["33.....33", "3.......3", "3.......3", "3.......3", "3.......3", "3.......3", "33333333 "];

const LAB_CYLINDER = ["333", "3.3", "3.3", "3.3", "3.3", "3.3", "3.3", "3.3", "3.3", "3.3", "3.3", "333"];

const LAB_VIAL = ["3..3", "3..3", "3..3", "3..3", "33.3", ".33."];

const LAB_WIDE_FLASK = ["...33...", "...33...", "...33...", "..3..3..", ".3....3.", "3......3", "3......3", ".3....3.", "..3333.."];

const LAB_TALL_FLASK = ["..33..", "..33..", "..33..", "..33..", ".3..3.", "3....3", "3....3", ".3..3.", "..33.."];

const LAB_SMALL_ROUND = ["..33..", "..33..", ".3..3.", "3....3", ".3..3.", "..33.."];

const LAB_NARROW_CONE = ["..33..", "..33..", ".3..3.", ".3..3.", "3....3", "333333"];

const LAB_SQUAT_CONE = ["..33..", ".3..3.", "3....3", "3....3", "333333"];

const LAB_TILE = ["3333333", "3222223", "32.3.23", "32333.3", "3222223", "3333333"];

// Liquid poured into a vessel mask: fills from the bottom up to `level` rows,
// clipped to whatever is inside the glass on each row. One helper keeps every
// vessel's liquid consistent instead of hand-placing rectangles per flask.
function drawLabLiquid(ctx, mask, left, top, level, ink) {
  ctx.fillStyle = ink;
  for (let r = mask.length - 1; r >= 0 && mask.length - r <= level; r--) {
    const row = mask[r];
    let lo = -1;
    let hi = -1;
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== ".") {
        if (lo < 0) lo = c;
        hi = c;
      }
    }
    if (lo < 0 || hi - lo < 2) continue;
    ctx.fillRect(left + lo + 1, top + r, hi - lo - 1, 1);
  }
}

function drawLabBubbles(ctx, left, top, w, h, count, rate, now, seed, ink) {
  for (let i = 0; i < count; i++) {
    const ph = ((now / rate + i * 0.31 + seed) % 1);
    const by = top + h - Math.round(ph * h);
    ctx.fillStyle = ph > 0.65 ? ARCADE_INK[3] : ink;
    ctx.fillRect(left + 1 + ((i * 5 + seed * 3) % Math.max(1, w - 2)), by, 1, 1);
  }
}

// Reaction energy 0..1 — the spine every other element reads from, so the
// whole bench escalates together instead of each vessel running its own clock.
function labEnergy(t) {
  if (t < 3000) return 0.08;
  if (t < 6000) return 0.08 + 0.32 * ((t - 3000) / 3000);
  if (t < 13000) return 0.4 + 0.25 * ((t - 6000) / 7000);
  if (t < 19000) return 0.65 + 0.3 * ((t - 13000) / 6000);
  if (t < 21500) return 0.95;
  if (t < 22200) return 1;
  if (t < 24500) return 0.35;
  return 0.15;
}

// THE COMPLICATION, 13.5s-17s: pressure runs away, the centre flask foams up
// toward its neck and the flame flares — then a
// hand reaches in and throttles the burner back. Without a scare in the middle
// the bench was just pleasant activity; the near-miss gives the success at the
// end something to be a success over.
function labPanic(t) {
  if (t < 13500 || t > 17000) return 0;
  if (t < 15200) return (t - 13500) / 1700;
  if (t < 15900) return 1;
  return 1 - (t - 15900) / 1100;
}

function drawLabScene(ctx, state, t, now) {
  const e = Math.min(1, labEnergy(t) + labPanic(t) * 0.35);
  const panic = labPanic(t);
  const burnerOn = t > 2600;
  const bench = LAB_BENCH_Y;

  // bench slab + a shelf line behind, for depth
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, bench, ARCADE_WIDTH, 1);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, bench + 3, ARCADE_WIDTH, 1);
  ctx.fillRect(0, 8, ARCADE_WIDTH, 1);
  for (let x = 4; x < ARCADE_WIDTH; x += 30) ctx.fillRect(x, bench + 1, 3, 2);

  // ---- LEFT: burner + main round-bottom flask ----
  const rx = 8;
  const ry = bench - LAB_ROUND.length - 5;
  drawArcadeSprite(ctx, LAB_ROUND, rx, ry, 1);
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(rx + 4, ry - 7, 1, 8);
  ctx.fillRect(rx + 6, ry - 7, 1, 8);
  ctx.fillRect(rx + 3, ry - 8, 5, 1);
  drawLabLiquid(ctx, LAB_ROUND, rx, ry, 6, ARCADE_INK[1]);
  drawLabBubbles(ctx, rx, ry + 3, 11, 7, 8, 240 - e * 110, now, 0, ARCADE_INK[2]);
  // burner
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(rx + 2, bench - 4, 7, 1);
  ctx.fillRect(rx + 5, bench - 3, 1, 3);
  if (burnerOn) {
    const fl = 3 + Math.round(e * 4) + Math.round(panic * 5) + (Math.floor(now / 80) % 2);
    for (let i = 0; i < fl; i++) {
      ctx.fillStyle = i < fl - 2 ? ARCADE_INK[3] : ARCADE_INK[2];
      const w = Math.max(1, 4 - Math.floor(i / 2));
      ctx.fillRect(rx + 5 - Math.floor(w / 2), bench - 5 - i, w, 1);
    }
  }

  // ---- LEFT-CENTRE: a beaker simmering on its own ----
  const bx = 24;
  const by2 = bench - LAB_BEAKER.length;
  drawArcadeSprite(ctx, LAB_BEAKER, bx, by2, 1);
  drawLabLiquid(ctx, LAB_BEAKER, bx, by2, 4, ARCADE_INK[1]);
  drawLabBubbles(ctx, bx, by2 + 2, 9, 4, 4, 460, now, 1, ARCADE_INK[2]);

  // A staggered run of quieter experiments fills out the bench without
  // competing with the main reaction: low pulse, still sample, slow fizz.
  const wx = 36;
  const wy = bench - LAB_WIDE_FLASK.length;
  drawArcadeSprite(ctx, LAB_WIDE_FLASK, wx, wy, 1);
  drawLabLiquid(ctx, LAB_WIDE_FLASK, wx, wy, 2 + (Math.floor(now / 1100) % 2), ARCADE_INK[1]);

  const ntx = 47;
  const nty = bench - LAB_NARROW_CONE.length;
  drawArcadeSprite(ctx, LAB_NARROW_CONE, ntx, nty, 1);
  drawLabLiquid(ctx, LAB_NARROW_CONE, ntx, nty, 1, ARCADE_INK[1]);

  // ---- tubing: neck-to-neck round flask -> centre cone ----
  const ax = rx + 5;
  const cx2 = 57;
  const cy2 = bench - LAB_CONE.length;
  const tox = cx2 + 5;
  const tubeStartY = ry - 8;
  const tubeEndY = cy2;
  const tubePt = (p) => [
    ax + (tox - ax) * p,
    tubeStartY + (tubeEndY - tubeStartY) * p - Math.sin(p * Math.PI) * 10,
  ];
  ctx.fillStyle = ARCADE_INK[1];
  for (let p = 0; p <= 1.001; p += 0.02) {
    const [x, y] = tubePt(p);
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  if (t > 7000) {
    for (let i = 0; i < 4; i++) {
      const [x, y] = tubePt((now / 1500 + i * 0.25) % 1);
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(Math.round(x), Math.round(y) - 1, 1, 2);
    }
  }

  // ---- CENTRE: the main conical flask (the reaction vessel) ----
  drawArcadeSprite(ctx, LAB_CONE, cx2, cy2, 1);
  const fill = 2 + Math.round(arcadeClamp01((t - 7000) / 11000) * 6);
  drawLabLiquid(ctx, LAB_CONE, cx2, cy2, fill, ARCADE_INK[1]);
  drawLabBubbles(ctx, cx2, cy2 + 3, 11, 6, 7, 300 - e * 160, now, 2, ARCADE_INK[2]);

  // foam surging up the neck during the complication
  if (panic > 0.05) {
    const foam = Math.round(panic * 11);
    for (let i = 0; i < foam; i++) {
      ctx.fillStyle = i > foam - 3 ? ARCADE_INK[3] : ARCADE_INK[2];
      ctx.fillRect(cx2 + 2 + ((i * 2) % 4), cy2 - i, 5 + (i % 3), 1);
    }
    ctx.fillStyle = Math.floor(now / 130) % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[1];
    ctx.fillRect(88, bench - 6, 5, 5);
  }
  // a hand throttles the burner back
  if (t > 15600 && t < 17200) {
    const p = arcadeClamp01((t - 15600) / 700) - arcadeClamp01((t - 16600) / 600);
    const hx = rx + 20 - Math.round(p * 13);
    ctx.fillStyle = ARCADE_INK[2];
    // sleeve running back to the left frame edge, so the hand has an owner
    ctx.fillRect(0, bench - 9, hx + 2, 6);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(0, bench - 9, hx + 2, 1);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(hx, bench - 8, 8, 5);
    ctx.fillRect(hx + 6, bench - 11, 3, 8);
  }
  // vapour
  if (t > 9000) {
    for (let i = 0; i < 7; i++) {
      const ph = (now / 1700 + i * 0.15) % 1;
      ctx.fillStyle = ph > 0.55 ? ARCADE_INK[1] : ARCADE_INK[2];
      ctx.fillRect(cx2 + 5 + Math.round(Math.sin(ph * 7 + i) * (1 + ph * 5)), cy2 - Math.round(ph * 20), 1, 1);
    }
  }

  // ---- CENTRE-RIGHT: graduated cylinder + varied receiving glassware ----
  const gx2 = 74;
  drawArcadeSprite(ctx, LAB_CYLINDER, gx2, bench - LAB_CYLINDER.length, 1);
  drawLabLiquid(ctx, LAB_CYLINDER, gx2, bench - LAB_CYLINDER.length, 5 + Math.round(e * 4), ARCADE_INK[1]);
  ctx.fillStyle = ARCADE_INK[1];
  for (let i = 1; i < 6; i++) ctx.fillRect(gx2 + 3, bench - 2 - i * 2, 2, 1);

  const sbx = 82;
  const sby = bench - LAB_SMALL_ROUND.length;
  drawArcadeSprite(ctx, LAB_SMALL_ROUND, sbx, sby, 1);
  drawLabLiquid(ctx, LAB_SMALL_ROUND, sbx, sby, 2, ARCADE_INK[1]);

  const tfx = 91;
  const tfy = bench - LAB_TALL_FLASK.length;
  drawArcadeSprite(ctx, LAB_TALL_FLASK, tfx, tfy, 1);
  drawLabLiquid(ctx, LAB_TALL_FLASK, tfx, tfy, 5, ARCADE_INK[1]);
  drawLabBubbles(ctx, tfx, tfy + 3, 6, 5, 2, 920, now, 4, ARCADE_INK[2]);

  const tvx = 101;
  const tvy = bench - LAB_SQUAT_CONE.length;
  drawArcadeSprite(ctx, LAB_SQUAT_CONE, tvx, tvy, 1);
  drawLabLiquid(ctx, LAB_SQUAT_CONE, tvx, tvy, 4, ARCADE_INK[1]);

  // ---- RIGHT: test-tube rack, receiving vial, side flask ----
  const tr = 116;
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(tr - 2, bench - 20, 30, 1);
  for (let i = 0; i < 4; i++) {
    const tx = tr + i * 7;
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(tx, bench - 20, 1, 17);
    ctx.fillRect(tx + 4, bench - 20, 1, 17);
    ctx.fillRect(tx + 1, bench - 3, 3, 1);
    const lvl = 3 + Math.round(Math.abs(Math.sin(now / 900 + i)) * 7 * e) + i;
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(tx + 1, bench - 3 - lvl, 3, lvl);
    if (i % 2 === 0) drawLabBubbles(ctx, tx, bench - 3 - lvl, 5, lvl, 3, 700, now, i, ARCADE_INK[2]);
    // Drips now start AT the dropper nozzle above each tube, not three rows
    // above the rack in open air — that was the unexplained floating object.
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(tx + 1, bench - 26, 3, 4);
    ctx.fillRect(tx + 2, bench - 22, 1, 2);
    const dp = (now / 1200 + i * 0.3) % 1;
    if (dp < 0.4) {
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(tx + 2, bench - 20 + Math.round((dp / 0.4) * 15), 1, 2);
    }
  }
  const vx2 = 148;
  drawArcadeSprite(ctx, LAB_VIAL, vx2, bench - LAB_VIAL.length, 1);
  drawLabLiquid(ctx, LAB_VIAL, vx2, bench - LAB_VIAL.length, 3, ARCADE_INK[1]);

  // ---- payoff ----
  if (t >= 21500 && t < 22200) {
    const p = (t - 21500) / 700;
    const r = Math.round(8 + p * 30);
    drawArcadeCircle(ctx, cx2 + 5, cy2 + 3, r, p < 0.5 ? ARCADE_INK[3] : ARCADE_INK[2]);
    drawArcadeCircle(ctx, cx2 + 5, cy2 + 3, Math.max(1, r - 5), ARCADE_INK[1]);
  }
  if (t >= 22200) {
    const p = arcadeClamp01((t - 22200) / 2200);
    const ty = cy2 - 3 - Math.round(easeInOutCubic(p) * 18);
    if (Math.floor(now / 160) % 2 === 0) {
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(cx2 + 1, ty - 1, 9, 8);
    }
    drawArcadeSprite(ctx, LAB_TILE, cx2 + 2, ty, 1);
  }
}

const DIVER_DURATION_MS = 28000;

const DIVER_SPRITE = [
  "..2222..",
  ".233332.",
  ".233332.",
  "..2222..",
  ".222222.",
  "22222222",
  "22222222",
  "2.2222.2",
  "..2222..",
  "..2..2..",
  ".22..22.",
];

const DIVER_CHEST = [
  ".2222222222.",
  "222222222222",
  "23333333332 ",
  "222222222222",
  "2.22222222.2",
  "222222222222",
];

const DIVER_PARTICLES = Array.from({ length: 26 }, (_, i) => ({
  x: (i * 53) % ARCADE_WIDTH,
  y: (i * 29) % ARCADE_HEIGHT,
  sp: 0.004 + ((i * 7) % 5) / 700,
}));

function createDiverState() {
  return { bubbles: [] };
}

function updateDiverState(state, t, dt, now) {
  for (const p of DIVER_PARTICLES) {
    p.y -= p.sp * dt;
    if (p.y < 0) p.y += ARCADE_HEIGHT;
  }
  // bubble trail from the helmet, denser when the diver bolts
  const rate = t > 23000 ? 70 : 320;
  if (!state.last || now - state.last > rate) {
    state.last = now;
    const dy = diverY(t);
    state.bubbles.push({ x: diverX(t) + 3 + ((now / 97) % 3), y: dy, born: now });
  }
  state.bubbles = state.bubbles.filter((b) => now - b.born < 3200);
  for (const b of state.bubbles) b.y -= 0.011 * dt;
}

function diverX(t) {
  return arcadePath(
    [
      [0, 74],
      [9000, 74],
      [12000, 52],
      [17000, 52],
      [20000, 62],
      [23000, 62],
      [28000, 70],
    ],
    t
  );
}

function diverY(t) {
  return arcadePath(
    [
      [0, -12],
      [8500, 30],
      [12000, 34],
      [20500, 34],
      [23000, 30],
      [28000, -14],
    ],
    t
  );
}

function drawDiverScene(ctx, state, t, now) {
  // drifting motes — the only thing proving the water is water early on
  ctx.fillStyle = ARCADE_INK[1];
  for (const p of DIVER_PARTICLES) ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);

  const dx = diverX(t);
  const dy = diverY(t);

  // ---- lamp cone: reveals the world, sweeps when the diver looks around ----
  let aim = 0.5;
  if (t > 17000 && t < 20500) aim = 0.5 + Math.sin((t - 17000) / 900) * 0.55;
  if (t > 20500) aim = 0.95;
  const coneLen = 46;
  const cxs = dx + 4;
  const cys = dy + 6;
  for (let i = 6; i < coneLen; i++) {
    const spread = Math.round(i * 0.42);
    const ang = Math.PI * (0.18 + aim * 0.64);
    const px = cxs + Math.cos(ang) * i;
    const py = cys + Math.sin(ang) * i;
    if (i % 2) continue;
    ctx.fillStyle = i < 26 ? ARCADE_INK[1] : ARCADE_INK[1];
    ctx.fillRect(Math.round(px - spread / 2), Math.round(py), Math.max(1, spread), 1);
  }

  // ---- seabed + wreck, only from the point the descent nears it ----
  if (t > 6000) {
    const reveal = arcadeClamp01((t - 6000) / 2600);
    ctx.fillStyle = ARCADE_INK[1];
    for (let x = 0; x < ARCADE_WIDTH; x++) {
      const h = 3 + Math.round(Math.sin(x / 19) * 2 + Math.sin(x / 7) * 1.2);
      if (x / ARCADE_WIDTH > reveal + 0.15) continue;
      ctx.fillRect(x, ARCADE_HEIGHT - h, 1, h);
    }
    // wreck: a broken hull leaning on the seabed
    if (reveal > 0.5) {
      ctx.fillStyle = ARCADE_INK[1];
      drawArcadeLine(ctx, 96, 60, 132, 46, ARCADE_INK[2]);
      drawArcadeLine(ctx, 96, 60, 128, 58, ARCADE_INK[1]);
      drawArcadeLine(ctx, 132, 46, 128, 58, ARCADE_INK[1]);
      for (let i = 0; i < 5; i++) ctx.fillRect(104 + i * 6, 55 - i * 2, 2, 2);
      // mast stub
      drawArcadeLine(ctx, 120, 51, 118, 34, ARCADE_INK[1]);
    }
  }

  // ---- the chest: found, opened, treasure ----
  if (t > 9500) {
    const chestX = 40;
    const chestY = 52;
    drawArcadeSprite(ctx, DIVER_CHEST, chestX, chestY, 1);
    if (t > 13000) {
      // lid swings up
      const p = arcadeClamp01((t - 13000) / 900);
      drawArcadeLine(
        ctx,
        chestX,
        chestY,
        chestX + 12 - Math.round(p * 5),
        chestY - Math.round(p * 7),
        ARCADE_INK[2]
      );
      // glow pouring out, pulsing
      const gl = Math.floor(now / 180) % 2 === 0 ? 3 : 2;
      for (let i = 0; i < 7; i++) {
        const ph = (now / 900 + i * 0.14) % 1;
        ctx.fillStyle = ph > 0.6 ? ARCADE_INK[2] : ARCADE_INK[gl];
        ctx.fillRect(chestX + 2 + i, chestY - 1 - Math.round(ph * 9), 1, 1);
      }
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(chestX + 3, chestY + 2, 6, 2);
    }
  }

  // ---- THE PAYOFF: it was never a wreck's shadow ----
  // Two eyes, far enough apart that the implied head is wider than the
  // whole seabed. Nothing else is ever drawn of it — the negative space
  // does the work, and drawing a body would only make it smaller.
  if (t > 20500) {
    const p = arcadeClamp01((t - 20500) / 1400);
    const open = Math.round(p * 5);
    if (open > 0) {
      for (const ex of [26, 118]) {
        ctx.fillStyle = ARCADE_INK[1];
        ctx.fillRect(ex - 9, 16 - open - 1, 18, open * 2 + 3);
        ctx.fillStyle = ARCADE_INK[3];
        ctx.fillRect(ex - 7, 16 - open, 14, open * 2);
        ctx.fillStyle = ARCADE_INK[1];
        // slit pupil, tracking the diver
        const px = ex + Math.round((dx - ex) * 0.06);
        ctx.fillRect(px - 1, 16 - open, 3, open * 2);
      }
      // the faintest suggestion of a brow ridge between them
      ctx.fillStyle = ARCADE_INK[1];
      for (let x = 30; x < 116; x += 3) {
        ctx.fillRect(x, 8 + Math.round(Math.sin(x / 26) * 2), 2, 1);
      }
    }
  }

  // bubbles
  for (const b of state.bubbles) {
    const age = (now - b.born) / 3200;
    ctx.fillStyle = age > 0.6 ? ARCADE_INK[1] : ARCADE_INK[2];
    ctx.fillRect(Math.round(b.x), Math.round(b.y), 1, 1);
  }

  // the diver
  if (dy > -12 && dy < ARCADE_HEIGHT) {
    drawArcadeSprite(ctx, DIVER_SPRITE, Math.round(dx), Math.round(dy), 1);
    // air line back up to the surface
    ctx.fillStyle = ARCADE_INK[1];
    for (let y = 0; y < dy; y += 3) {
      ctx.fillRect(Math.round(dx + 4 + Math.sin(y / 9 + now / 900) * 3), y, 1, 2);
    }
  }
}

// ---- SCENE: vintage superspy ----------------------------------------------
//
// The only scene in the pool with a CAMERA. Everything else is staged in a
// fixed 160px frame; this one is a ~900px world the camera tracks across,
// because a five-act story crammed into one static tableau read as clutter
// rather than as cinema — the first version drew the fence, the vault, the
// alarm and the getaway all at once and none of them had room. Panning gives
// each act a clean, uncrowded composition and turns the canvas width into
// pacing instead of a constraint.
//
// Staged in silhouette against searchlights: a suited figure in pure outline
// reads instantly at 5x11 where any attempt at a face would read as noise.
// Original throughout — no borrowed iconography.
const SPY_DURATION_MS = 32000;
const SPY_GROUND_Y = 50;

const SPY_AGENT = [".222.", ".222.", "22222", "32223", "22222", "22222", ".222.", ".2.2.", ".2.2.", "22.22"];
const SPY_AGENT_RUN = [".222.", ".222.", "22222", "32223", "22222", ".2222", ".2.2.", "22..2", "2...2", "......"];
const SPY_AGENT_CROUCH = ["......", "......", ".222..", "32223.", "222222", "22222.", ".2..2.", "22..22"];

const SPY_GUARD = [".22.", ".22.", "2222", "2222", ".22.", ".2.2", ".2.2", "22.2"];

const SPY_CAR = [
  ".....2222222......",
  "...2233333322....",
  "..223333333322...",
  ".22222222222222..",
  "222222222222222 2",
  "222222222222222222",
  ".33.222222.33.....",
];

// The camera. Authored as its own path so the pan can lead the action —
// it drifts ahead of the spy during stealth and snaps behind the car once
// the chase starts, which is what makes the escape feel fast.
function spyCam(t) {
  return arcadePath(
    [
      [0, 0],
      [3000, 10],
      [7000, 120],
      [11000, 190],
      [14500, 270],
      [18500, 300],
      [19500, 320],
      [24000, 470],
      [28000, 690],
      [31000, 790],
      [32000, 820],
    ],
    t
  );
}

// World x of the agent through the stealth acts.
function spyAgentWorldX(t) {
  return arcadePath(
    [
      [0, 30],
      [3000, 70],
      [5200, 120],
      [7000, 150],
      [9000, 205],
      [11000, 240],
      [12800, 250],
      [14500, 330],
      [18500, 355],
      [19600, 380],
      [22500, 470],
      [24200, 520],
    ],
    t
  );
}

function drawSpyScene(ctx, state, t, now) {
  const cam = spyCam(t);
  const X = (worldX) => Math.round(worldX - cam);
  const onScreen = (worldX, pad) => worldX - cam > -(pad || 40) && worldX - cam < ARCADE_WIDTH + (pad || 40);

  const alarm = t > 18500 && t < 29000;
  const flash = alarm && Math.floor(now / 200) % 2 === 0;

  // ---- sky: stars parallax at a fraction of the camera ----
  ctx.fillStyle = ARCADE_INK[1];
  for (let i = 0; i < 18; i++) {
    const sx = ((i * 61 - cam * 0.15) % 190 + 190) % 190 - 15;
    ctx.fillRect(Math.round(sx), 3 + ((i * 13) % 11), 1, 1);
  }
  drawArcadeCircle(ctx, X(120) + 0, 9, 4, ARCADE_INK[1]);

  // ---- ground ----
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, SPY_GROUND_Y, ARCADE_WIDTH, 1);
  ctx.fillStyle = ARCADE_INK[1];
  for (let i = 0; i < 40; i++) {
    const wx = i * 26;
    if (onScreen(wx, 10)) ctx.fillRect(X(wx), SPY_GROUND_Y + 4, 6, 1);
  }

  // ---- ACT 1: perimeter fence + searchlight towers ----
  for (const [wx, phase] of [[0, 0], [230, 1.9]]) {
    if (!onScreen(wx, 60)) continue;
    const tx = X(wx);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(tx - 1, 22, 3, SPY_GROUND_Y - 22);
    ctx.fillRect(tx - 3, 20, 7, 3);
    const aim = Math.PI * (0.34 + Math.sin(now / 1600 + phase) * 0.15);
    for (let i = 5; i < 40; i++) {
      const px = tx + Math.cos(aim) * i;
      const py = 22 + Math.sin(aim) * i;
      if (py > SPY_GROUND_Y) break;
      const spread = Math.max(2, Math.round(i * 0.4));
      ctx.fillStyle = i % 3 === 0 ? ARCADE_INK[2] : ARCADE_INK[1];
      ctx.fillRect(Math.round(px - spread / 2), Math.round(py), spread, 1);
    }
  }
  // chain-link fence
  for (let wx = 40; wx < 200; wx += 4) {
    if (!onScreen(wx, 6)) continue;
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(X(wx), 34, 1, SPY_GROUND_Y - 34);
  }
  ctx.fillStyle = ARCADE_INK[2];
  if (onScreen(120, 90)) ctx.fillRect(X(40), 34, 160, 1);

  // ---- ACT 1b: the security beam and the gadget that kills it ----
  const beamAlive = t < 9200;
  if (onScreen(212, 30)) {
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(X(206), 30, 2, 6);
    ctx.fillRect(X(206), SPY_GROUND_Y - 8, 2, 6);
    if (beamAlive) {
      ctx.fillStyle = Math.floor(now / 120) % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[2];
      for (let y = 36; y < SPY_GROUND_Y - 8; y += 2) ctx.fillRect(X(207), y, 1, 1);
    } else if (t < 10200) {
      // dying sparks
      ctx.fillStyle = ARCADE_INK[2];
      for (let i = 0; i < 4; i++) ctx.fillRect(X(207) + ((i * 3) % 5) - 2, 38 + i * 3, 1, 1);
    }
  }
  // the gadget: a small disc the agent sets down, which pulses then kills it
  if (t > 7600 && t < 11500 && onScreen(200, 20)) {
    const pulse = Math.floor(now / 140) % 2 === 0;
    ctx.fillStyle = t < 9200 && pulse ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(X(199), SPY_GROUND_Y - 3, 4, 2);
    if (t < 9200) {
      const r = 3 + Math.round(((now / 90) % 10));
      drawArcadeCircle(ctx, X(201), SPY_GROUND_Y - 3, r, ARCADE_INK[1]);
    }
  }

  // ---- ACT 1c: a guard on patrol ----
  const guardWorld = 268 + Math.sin(t / 2100) * 30;
  if (onScreen(guardWorld, 20)) {
    drawArcadeSprite(ctx, SPY_GUARD, X(guardWorld), SPY_GROUND_Y - SPY_GUARD.length, 1);
    // torch
    ctx.fillStyle = ARCADE_INK[1];
    const dir = Math.cos(t / 2100) > 0 ? 1 : -1;
    for (let i = 2; i < 14; i += 2) ctx.fillRect(X(guardWorld) + 2 + dir * i, SPY_GROUND_Y - 6 + (i >> 2), 2, 1);
  }

  // ---- ACT 2: the facility wall + vault ----
  if (onScreen(360, 120)) {
    ctx.fillStyle = flash ? ARCADE_INK[2] : ARCADE_INK[1];
    ctx.fillRect(X(300), 26, 1, SPY_GROUND_Y - 26);
    ctx.fillRect(X(430), 26, 1, SPY_GROUND_Y - 26);
    ctx.fillRect(X(300), 26, 131, 1);
    for (let i = 0; i < 8; i++) {
      const wx = 312 + i * 15;
      ctx.fillStyle = flash ? ARCADE_INK[3] : i % 3 === 0 ? ARCADE_INK[2] : ARCADE_INK[1];
      ctx.fillRect(X(wx), 31, 4, 3);
    }
    // vault
    const vx = X(348);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(vx, 36, 14, 14);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(vx + 1, 37, 12, 12);
    drawArcadeCircle(ctx, vx + 7, 43, 3, ARCADE_INK[2]);
    if (t > 15600) {
      ctx.fillStyle = ARCADE_INK[2];
      ctx.fillRect(vx - 6, 36, 6, 14);
      if (t < 18500) {
        ctx.fillStyle = Math.floor(now / 150) % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[2];
        ctx.fillRect(vx + 5, 41, 5, 5);
      }
    }
  }

  // ---- ACT 3: the closing gate, and the pursuer ----
  if (t > 22000 && onScreen(560, 60)) {
    const p = arcadeClamp01((t - 22000) / 3200);
    const gh = Math.round(p * 28);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(X(556), 20, 2, SPY_GROUND_Y - 20);
    ctx.fillRect(X(600), 20, 2, SPY_GROUND_Y - 20);
    ctx.fillRect(X(556), 20, 46, 2);
    for (let i = 0; i < gh; i += 3) ctx.fillRect(X(558), 22 + i, 42, 1);
  }
  if (t > 24500) {
    const chaseX = arcadePath([[24500, 420], [31000, 700]], t);
    if (onScreen(chaseX, 30)) {
      drawArcadeSprite(ctx, SPY_CAR, X(chaseX), SPY_GROUND_Y - 7, 1, ARCADE_INK[1]);
      if (flash) {
        ctx.fillStyle = ARCADE_INK[3];
        ctx.fillRect(X(chaseX) + 6, SPY_GROUND_Y - 11, 2, 2);
      }
    }
  }

  // ---- the agent ----
  let agentWorld = spyAgentWorldX(t);
  let sprite = SPY_AGENT;
  let agentVisible = t < 24600;
  if (t > 4200 && t < 5200) sprite = SPY_AGENT_CROUCH; // ducks a sweep
  else if (t > 7600 && t < 9200) sprite = SPY_AGENT_CROUCH; // placing the gadget
  else if (t > 11400 && t < 12900) sprite = SPY_AGENT_CROUCH; // hides from the guard
  else if (t > 18500) sprite = Math.floor(t / 130) % 2 === 0 ? SPY_AGENT_RUN : SPY_AGENT;
  else if (t > 3000 && t < 14500) sprite = Math.floor(t / 210) % 2 === 0 ? SPY_AGENT_RUN : SPY_AGENT;

  if (agentVisible && onScreen(agentWorld, 20)) {
    drawArcadeSprite(ctx, sprite, X(agentWorld), SPY_GROUND_Y - sprite.length, 1);
    // the stolen tile, once taken, stays visibly in hand for the rest of it
    if (t > 17400) {
      ctx.fillStyle = Math.floor(now / 150) % 2 === 0 ? ARCADE_INK[3] : ARCADE_INK[2];
      ctx.fillRect(X(agentWorld) - 2, SPY_GROUND_Y - sprite.length - 3, 4, 4);
    }
  }

  // ---- ACT 4: the car, the dock, and the payoff ----
  const carWorld = arcadePath(
    [
      [20000, 620],
      [23200, 505],
      [24400, 505],
      [28600, 800],
      [30000, 872],
      [32000, 940],
    ],
    t
  );
  const launched = t > 24400;

  // the dock and the water beyond it
  if (onScreen(840, 140)) {
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(X(700), SPY_GROUND_Y, Math.max(0, X(846) - X(700)), 1);
    ctx.fillStyle = ARCADE_INK[1];
    for (let i = 0; i < 5; i++) ctx.fillRect(X(760 + i * 20), SPY_GROUND_Y + 1, 2, 6);
    // sea
    for (let x = Math.max(0, X(846)); x < ARCADE_WIDTH; x++) {
      const wy = SPY_GROUND_Y + 4 + Math.round(Math.sin((x + cam * 0.6 + now / 90) / 6) * 1.6);
      ctx.fillStyle = ARCADE_INK[2];
      ctx.fillRect(x, wy, 1, 1);
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(x, wy + 5, 1, 1);
    }
  }

  if (t > 20000 && onScreen(carWorld, 40)) {
    // arc off the end of the dock, then submerge
    let carY = SPY_GROUND_Y - 7;
    let submerged = false;
    if (t > 29300) {
      const p = arcadeClamp01((t - 29300) / 900);
      carY = SPY_GROUND_Y - 7 - Math.round(Math.sin(p * Math.PI) * 9) + Math.round(p * 14);
      submerged = p >= 1;
    }
    if (!submerged) {
      drawArcadeSprite(ctx, SPY_CAR, X(carWorld), Math.round(carY), 1);
      if (launched) {
        ctx.fillStyle = ARCADE_INK[1];
        for (let i = 1; i <= 5; i++) ctx.fillRect(X(carWorld) - i * 8 - 4, Math.round(carY) + 3 + (i % 2), 6, 1);
      }
    } else {
      // PAYOFF: it surfaces as a submersible — hull, conning tower, periscope,
      // and the stolen tile still glowing behind the canopy.
      const subY = SPY_GROUND_Y + 8;
      ctx.fillStyle = ARCADE_INK[2];
      ctx.fillRect(X(carWorld) + 1, subY, 16, 4);
      ctx.fillRect(X(carWorld) + 5, subY - 3, 6, 3);
      ctx.fillStyle = ARCADE_INK[3];
      ctx.fillRect(X(carWorld) + 7, subY - 8, 1, 5);
      ctx.fillRect(X(carWorld) + 7, subY - 9, 3, 1);
      ctx.fillRect(X(carWorld) + 12, subY + 1, 2, 2);
      // bubbles
      ctx.fillStyle = ARCADE_INK[1];
      for (let i = 0; i < 5; i++) {
        const ph = (now / 700 + i * 0.2) % 1;
        ctx.fillRect(X(carWorld) - 3 - i * 3, subY + 2 - Math.round(ph * 6), 1, 1);
      }
    }
    // the splash as it hits
    if (t > 29900 && t < 30600) {
      const p = (t - 29900) / 700;
      ctx.fillStyle = p < 0.5 ? ARCADE_INK[3] : ARCADE_INK[2];
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(
          X(carWorld) + 8 + Math.round((i - 4) * p * 9),
          SPY_GROUND_Y + 6 - Math.round(Math.sin(p * Math.PI) * 12) + Math.abs(i - 4),
          1,
          2
        );
      }
    }
  }
}

// ---- SCENE: aquarium ------------------------------------------------------
//
// The calm one. No story, no payoff to wait for — the brief is simply "this is
// a nice little aquarium", so the design goal was continuous life rather than
// progression.
//
// SEAMLESS LOOP: every fish's motion is a pure function of scene time whose
// period divides AQUARIUM_DURATION_MS exactly (32s / 1, 2 or 4). At t=duration
// every swimmer is therefore back where it began, so the wrap is invisible
// even on a load long enough to replay it several times. Bubbles and seaweed
// key off `now` instead and are continuous by construction.
const AQUARIUM_DURATION_MS = 32000;
const AQ_FLOOR_Y = 54;

// Fish silhouettes, deliberately unalike: a plain swimmer, a tall round one,
// a tiny dart, a long slow cruiser, and a flat bottom-dweller.
const AQ_FISH_S = [".22.", "2222", "3222", ".22."];
const AQ_FISH_S_L = [".22.", "2222", "2223", ".22."];
const AQ_FISH_ROUND = ["..222..", ".22222.", "3222222", ".222222", "..2222."];
const AQ_FISH_TINY = ["22.", "323"];
const AQ_FISH_BIG = [
  "....22222....",
  "..222222222..",
  ".32222222222.",
  "3222222222222",
  ".32222222222.",
  "..222222222..",
  "....22222....",
];
const AQ_FISH_FLAT = [".2222.", "322222", ".2222."];

// The landmark: a little sunken ship, listing to port with a snapped mast,
// two portholes and a half-buried bow.
const AQ_WRECK = [
  "..........3..........",
  ".........3...........",
  "........3............",
  "......33.............",
  ".....3...............",
  "..3333333333333......",
  ".3.2.....2....33.....",
  "33333333333333333....",
  "..3333333333333333...",
];

function aqFish(t, period, phase) {
  // 0..1, wrapping. Period divides the scene duration so the loop is clean.
  return ((t / period + phase) % 1 + 1) % 1;
}

function drawAqSeaweed(ctx, baseX, height, now, seed) {
  for (let i = 0; i < height; i++) {
    const sway = Math.sin(now / 900 + seed + i / 3.2) * (i / height) * 3.5;
    ctx.fillStyle = i > height - 3 ? ARCADE_INK[2] : ARCADE_INK[1];
    ctx.fillRect(Math.round(baseX + sway), AQ_FLOOR_Y - i, 2, 1);
  }
}

function drawAquariumScene(ctx, state, t, now) {
  // tank glass
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, 1, ARCADE_WIDTH, 1);
  ctx.fillRect(0, 0, 1, ARCADE_HEIGHT);
  ctx.fillRect(ARCADE_WIDTH - 1, 0, 1, ARCADE_HEIGHT);
  // surface shimmer
  for (let x = 2; x < ARCADE_WIDTH - 2; x += 2) {
    const s = Math.sin((x + now / 40) / 7) > 0.3;
    ctx.fillStyle = s ? ARCADE_INK[2] : ARCADE_INK[1];
    ctx.fillRect(x, 3, 1, 1);
  }

  // gravel + rocks
  ctx.fillStyle = ARCADE_INK[1];
  for (let x = 1; x < ARCADE_WIDTH - 1; x++) {
    const h = 4 + Math.round(Math.sin(x / 13) * 1.6 + Math.sin(x / 5) * 0.9);
    ctx.fillRect(x, ARCADE_HEIGHT - h, 1, h);
  }
  ctx.fillStyle = ARCADE_INK[2];
  for (let x = 3; x < ARCADE_WIDTH; x += 7) ctx.fillRect(x, AQ_FLOOR_Y + 4, 2, 1);
  // a couple of boulders
  for (const [bx, bw] of [[18, 9], [96, 7]]) {
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(bx, AQ_FLOOR_Y - 1, bw, 5);
    ctx.fillRect(bx + 1, AQ_FLOOR_Y - 3, bw - 2, 3);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(bx + 1, AQ_FLOOR_Y - 3, bw - 2, 1);
  }

  drawAqSeaweed(ctx, 8, 22, now, 0);
  drawAqSeaweed(ctx, 12, 15, now, 1.4);
  drawAqSeaweed(ctx, 140, 26, now, 2.1);
  drawAqSeaweed(ctx, 146, 17, now, 3.3);
  drawAqSeaweed(ctx, 70, 12, now, 4.7);

  // the sunken ship, the tank's landmark
  const wreckX = 46;
  const wreckY = AQ_FLOOR_Y - AQ_WRECK.length + 3;
  drawArcadeSprite(ctx, AQ_WRECK, wreckX, wreckY, 1);
  // it burps a bubble now and then, from the same porthole
  const burp = (now / 2600) % 1;
  if (burp < 0.5) {
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(wreckX + 4, wreckY + 6 - Math.round(burp * 2 * 26), 1, 1);
  }

  // air stone, bottom left — a continuous column, the tank's heartbeat
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(30, AQ_FLOOR_Y + 3, 5, 2);
  for (let i = 0; i < 9; i++) {
    const ph = ((now / 1500 + i * 0.111) % 1);
    const by = AQ_FLOOR_Y + 2 - Math.round(ph * (AQ_FLOOR_Y - 2));
    ctx.fillStyle = ph > 0.7 ? ARCADE_INK[1] : ARCADE_INK[2];
    ctx.fillRect(32 + Math.round(Math.sin(ph * 9 + i) * 2), by, 1, 1);
  }

  // ---- fish ----
  // Big slow cruiser, right to left, one full traverse per loop.
  {
    const p = aqFish(t, AQUARIUM_DURATION_MS, 0.15);
    const x = ARCADE_WIDTH + 16 - p * (ARCADE_WIDTH + 34);
    const y = 20 + Math.sin(p * Math.PI * 4) * 5;
    drawArcadeSprite(ctx, AQ_FISH_BIG, Math.round(x), Math.round(y), 1);
    // tail beat
    ctx.fillStyle = ARCADE_INK[2];
    const tw = Math.abs(Math.sin(now / 340)) > 0.5 ? 3 : 2;
    ctx.fillRect(Math.round(x) + 13, Math.round(y) + 2, tw, 3);

    // THE GAG: a tiny fish tucks in behind the cruiser and tags along, then
    // loses interest and peels off.
    const follow = p > 0.28 && p < 0.62;
    if (follow) {
      const fx = x + 17 + Math.sin(now / 300) * 2;
      drawArcadeSprite(ctx, AQ_FISH_TINY, Math.round(fx), Math.round(y + 3), 1);
    }
  }

  // Round fish, left to right, twice per loop, bobbing.
  {
    const p = aqFish(t, AQUARIUM_DURATION_MS / 2, 0.6);
    const x = -10 + p * (ARCADE_WIDTH + 22);
    const y = 32 + Math.sin(p * Math.PI * 6) * 6;
    drawArcadeSprite(ctx, AQ_FISH_ROUND, Math.round(x), Math.round(y), 1);
  }

  // Two small fish loosely schooling, right to left, twice per loop.
  for (let i = 0; i < 2; i++) {
    const p = aqFish(t, AQUARIUM_DURATION_MS / 2, 0.05 + i * 0.06);
    const x = ARCADE_WIDTH + 8 - p * (ARCADE_WIDTH + 20);
    const y = 12 + i * 5 + Math.sin(p * Math.PI * 8 + i) * 3;
    drawArcadeSprite(ctx, AQ_FISH_S_L, Math.round(x), Math.round(y), 1);
  }

  // Tiny darter: four traversals, moves in bursts then coasts.
  {
    const p = aqFish(t, AQUARIUM_DURATION_MS / 4, 0.33);
    const burst = Math.min(1, Math.max(0, (Math.sin(p * Math.PI * 6) + 1) / 2));
    const x = -6 + (p * 0.75 + burst * 0.25) * (ARCADE_WIDTH + 14);
    const y = 40 + Math.sin(p * Math.PI * 10) * 4;
    drawArcadeSprite(ctx, AQ_FISH_TINY, Math.round(x), Math.round(y), 1);
  }

  // Bottom-dweller, hugging the gravel, one slow pass per loop.
  {
    const p = aqFish(t, AQUARIUM_DURATION_MS, 0.72);
    const x = -8 + p * (ARCADE_WIDTH + 18);
    const y = AQ_FLOOR_Y - 3 + Math.sin(p * Math.PI * 12) * 1.2;
    drawArcadeSprite(ctx, AQ_FISH_FLAT, Math.round(x), Math.round(y), 1);
  }

  // A shy one that peeks out of the wreck and thinks better of it.
  {
    const ph = (t / (AQUARIUM_DURATION_MS / 2)) % 1;
    if (ph > 0.55 && ph < 0.78) {
      const out = Math.sin(((ph - 0.55) / 0.23) * Math.PI) * 6;
      drawArcadeSprite(ctx, AQ_FISH_S, Math.round(wreckX + 8 + out), wreckY + 5, 1);
    }
  }
}

// ---- SCENE: first-person drive --------------------------------------------
//
// The purest living diorama in the pool: the cockpit never moves at all, and
// every bit of motion comes from the world beyond the glass. The road is
// drawn with pseudo-3D scanlines — each screen row is a depth, so one
// curvature value bends the whole road AND slides the roadside furniture
// without anything being animated individually.
//
// PERFECT LOOP: curvature is sin() over exactly two cycles of the duration
// and the scroll distance over one duration is a whole multiple of the lane
// -marking period, so at t=duration every dash, pole and bend is exactly
// where it was at t=0.
const DRIVE_DURATION_MS = 33000;
const DRIVE_HORIZON = 22;
const DRIVE_DASH_PERIOD = 2;
const DRIVE_SPEED = 0.02;

// -1 hard left .. +1 hard right, returning to 0 at both ends of the loop.
function driveCurve(t) {
  const p = t / DRIVE_DURATION_MS;
  return Math.sin(p * Math.PI * 4) * 0.72 + Math.sin(p * Math.PI * 8) * 0.18;
}

function drawDriveScene(ctx, state, t, now) {
  const curve = driveCurve(t);
  const travel = t * DRIVE_SPEED;
  const dashBottom = 62;

  // ---- sky + distant hills ----
  ctx.fillStyle = ARCADE_INK[1];
  for (let i = 0; i < 12; i++) {
    const sx = ((i * 61 - curve * 30) % 170 + 170) % 170 - 5;
    ctx.fillRect(Math.round(sx), 4 + ((i * 17) % 9), 1, 1);
  }
  for (let x = 0; x < ARCADE_WIDTH; x++) {
    const h = 4 + Math.round(Math.sin((x + curve * 26) / 31) * 3 + Math.sin((x + curve * 26) / 13) * 1.4);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(x, DRIVE_HORIZON - h, 1, h);
  }
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, DRIVE_HORIZON, ARCADE_WIDTH, 1);

  // ---- the road, one scanline per depth ----
  const centreAt = (d) => 80 + curve * (620 / (d + 6));
  for (let y = DRIVE_HORIZON + 1; y <= dashBottom; y++) {
    const d = y - DRIVE_HORIZON;
    const half = 2 + d * 2.05;
    const cxr = centreAt(d);
    // verge + edge lines
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(Math.round(cxr - half), y, 2, 1);
    ctx.fillRect(Math.round(cxr + half - 1), y, 2, 1);
    // road surface tone, kept dim so the markings stay the brightest thing
    if (d % 3 === 0) {
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(Math.round(cxr - half + 2), y, Math.max(1, Math.round(half * 2 - 4)), 1);
    }
    // centre dashes: world distance for this row, scrolling toward the viewer
    const worldZ = 260 / d + travel;
    if (worldZ % (DRIVE_DASH_PERIOD * 2) < DRIVE_DASH_PERIOD) {
      ctx.fillStyle = ARCADE_INK[3];
      const w = Math.max(1, Math.round(d / 9));
      ctx.fillRect(Math.round(cxr - w / 2), y, w, 1);
    }
  }

  // ---- roadside furniture: poles marching past on both shoulders ----
  for (let i = 0; i < 9; i++) {
    const z = ((i * 6 - travel) % 54 + 54) % 54 + 2;
    const d = 260 / z;
    if (d < 1.5 || d > 42) continue;
    const y = DRIVE_HORIZON + d;
    if (y > dashBottom) continue;
    const half = 2 + d * 2.05;
    const cxr = centreAt(d);
    const hgt = Math.max(2, Math.round(d * 0.62));
    for (const side of [-1, 1]) {
      const px = Math.round(cxr + side * (half + 3 + d * 0.16));
      if (px < -4 || px > ARCADE_WIDTH + 4) continue;
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(px, Math.round(y) - hgt, Math.max(1, Math.round(d / 22)), hgt);
      // reflective marker catching the headlights
      ctx.fillStyle = d > 12 ? ARCADE_INK[3] : ARCADE_INK[2];
      ctx.fillRect(px, Math.round(y) - Math.round(hgt * 0.5), Math.max(1, Math.round(d / 20)), 1);
    }
  }

  // ---- cockpit: absolutely fixed, the anchor the whole scene reads from ----
  const dashTop = 44;
  // A-pillars + roof line
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, 0, 6, dashTop);
  ctx.fillRect(ARCADE_WIDTH - 6, 0, 6, dashTop);
  ctx.fillRect(0, 0, ARCADE_WIDTH, 2);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(6, 2, ARCADE_WIDTH - 12, 1);

  // dashboard slab
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, dashTop, ARCADE_WIDTH, ARCADE_HEIGHT - dashTop);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, dashTop, ARCADE_WIDTH, 1);

  // speedometer + tachometer, needles alive but calm
  for (const [gx, gy, gr, base, swing, rate] of [
    [26, 54, 8, 0.62, 0.06, 1900],
    [46, 55, 6, 0.5, 0.09, 1300],
  ]) {
    drawArcadeCircle(ctx, gx, gy, gr, ARCADE_INK[2]);
    for (let i = 0; i <= 5; i++) {
      const a = Math.PI * (0.82 + (i / 5) * 1.36);
      ctx.fillStyle = ARCADE_INK[1];
      ctx.fillRect(Math.round(gx + Math.cos(a) * (gr - 1)), Math.round(gy + Math.sin(a) * (gr - 1)), 1, 1);
    }
    const v = base + Math.sin(now / rate) * swing;
    const a = Math.PI * (0.82 + v * 1.36);
    drawArcadeLine(ctx, gx, gy, gx + Math.cos(a) * (gr - 2), gy + Math.sin(a) * (gr - 2), ARCADE_INK[3]);
  }
  // odometer digits
  drawArcadeNumber(ctx, 20 + (Math.floor(t / 900) % 80), 8, 50, ARCADE_INK[2]);
  // indicator lamps
  for (let i = 0; i < 3; i++) {
    const on = i === 0 ? Math.floor(now / 700) % 2 === 0 : i === 1;
    ctx.fillStyle = on ? ARCADE_INK[3] : ARCADE_INK[1];
    ctx.fillRect(58 + i * 5, 47, 3, 3);
  }

  // ---- steering wheel: rim + spokes, rotating with the bend ----
  const wcx = 112;
  const wcy = 62;
  const wr = 17;
  const rot = -curve * 0.5;
  drawArcadeCircle(ctx, wcx, wcy, wr, ARCADE_INK[3]);
  drawArcadeCircle(ctx, wcx, wcy, wr - 1, ARCADE_INK[2]);
  drawArcadeCircle(ctx, wcx, wcy, 3, ARCADE_INK[3]);
  for (let s = 0; s < 3; s++) {
    const a = rot + Math.PI + (s * Math.PI * 2) / 3;
    drawArcadeLine(ctx, wcx + Math.cos(a) * 3, wcy + Math.sin(a) * 3, wcx + Math.cos(a) * (wr - 1), wcy + Math.sin(a) * (wr - 1), ARCADE_INK[2]);
  }
  // grip mark, so the rotation is unmistakable
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(Math.round(wcx + Math.cos(rot - Math.PI / 2) * (wr - 2)) - 1, Math.round(wcy + Math.sin(rot - Math.PI / 2) * (wr - 2)) - 1, 3, 3);
}

// ---- SCENE: control room --------------------------------------------------
//
// A wall of analog instrumentation that never moves; everything interesting
// happens inside the gauges. Grouped deliberately — meters left, scope
// centre, status column and lever right — so it reads as a console rather
// than a scatter of shapes.
const CTRL_DURATION_MS = 31000;

// One escalation, competently handled: a level creeps up, the warning lamp
// lights, the trace goes unstable, an operator reaches in and corrects it,
// everything settles and the status column goes fully lit.
function ctrlAlarm(t) {
  if (t < 9000) return 0;
  if (t < 13000) return (t - 9000) / 4000;
  if (t < 17500) return 1;
  if (t < 20500) return 1 - (t - 17500) / 3000;
  return 0;
}

function drawControlScene(ctx, state, t, now) {
  const alarm = ctrlAlarm(t);
  const settled = t > 21500;

  // console surface + panel frame
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, 0, ARCADE_WIDTH, ARCADE_HEIGHT);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(2, 2, ARCADE_WIDTH - 4, 50);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(2, 2, ARCADE_WIDTH - 4, 1);
  ctx.fillRect(2, 51, ARCADE_WIDTH - 4, 1);
  ctx.fillRect(2, 2, 1, 50);
  ctx.fillRect(ARCADE_WIDTH - 3, 2, 1, 50);
  // desk lip
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(0, 54, ARCADE_WIDTH, 1);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(0, 58, ARCADE_WIDTH, 1);

  // ---- LEFT: three round gauges, the middle one is the one that climbs ----
  for (let i = 0; i < 3; i++) {
    const gx = 15 + i * 22;
    const gy = 16;
    drawArcadeCircle(ctx, gx, gy, 10, ARCADE_INK[2]);
    for (let k = 0; k <= 6; k++) {
      const a = Math.PI * (0.8 + (k / 6) * 1.4);
      ctx.fillStyle = k > 4 ? ARCADE_INK[3] : ARCADE_INK[1];
      ctx.fillRect(Math.round(gx + Math.cos(a) * 8), Math.round(gy + Math.sin(a) * 8), 1, 1);
    }
    let v = 0.32 + Math.sin(now / (1400 + i * 500) + i) * 0.1;
    if (i === 1) v = 0.32 + alarm * 0.6;
    const a = Math.PI * (0.8 + v * 1.4);
    drawArcadeLine(ctx, gx, gy, gx + Math.cos(a) * 7, gy + Math.sin(a) * 7, i === 1 && alarm > 0.5 ? ARCADE_INK[3] : ARCADE_INK[2]);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(gx - 1, gy - 1, 3, 3);
  }

  // ---- LEFT-LOWER: bar meters fluctuating ----
  for (let i = 0; i < 7; i++) {
    const bx = 8 + i * 6;
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(bx, 32, 3, 14);
    const h = Math.round((0.35 + Math.abs(Math.sin(now / (700 + i * 130) + i)) * 0.45 + alarm * 0.2) * 14);
    ctx.fillStyle = h > 11 ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(bx, 46 - h, 3, h);
  }

  // ---- CENTRE: oscilloscope ----
  const ox = 84;
  const oy = 8;
  const ow = 44;
  const oh = 26;
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(ox, oy, ow, 1);
  ctx.fillRect(ox, oy + oh, ow, 1);
  ctx.fillRect(ox, oy, 1, oh);
  ctx.fillRect(ox + ow - 1, oy, 1, oh);
  ctx.fillStyle = ARCADE_INK[1];
  for (let x = ox + 6; x < ox + ow; x += 8) ctx.fillRect(x, oy + 2, 1, oh - 4);
  for (let y = oy + 6; y < oy + oh; y += 7) ctx.fillRect(ox + 2, y, ow - 4, 1);
  // the trace: a clean sine that goes ragged under alarm
  let prevY = null;
  for (let x = 2; x < ow - 2; x++) {
    const ph = (x + now / 26) / 7;
    const noise = alarm * (Math.sin(ph * 5.3) * 4 + Math.sin(ph * 11.7) * 3);
    const yy = oy + oh / 2 + Math.sin(ph) * (5 + alarm * 3) + noise;
    const cy2 = Math.max(oy + 2, Math.min(oy + oh - 2, Math.round(yy)));
    ctx.fillStyle = alarm > 0.5 ? ARCADE_INK[3] : ARCADE_INK[2];
    if (prevY !== null) {
      const lo = Math.min(prevY, cy2);
      const hi = Math.max(prevY, cy2);
      ctx.fillRect(ox + x, lo, 1, hi - lo + 1);
    } else ctx.fillRect(ox + x, cy2, 1, 1);
    prevY = cy2;
  }

  // ---- RIGHT: warning lamp, status column, rotary selector, lever ----
  const warn = alarm > 0.35 && Math.floor(now / 190) % 2 === 0;
  ctx.fillStyle = warn ? ARCADE_INK[3] : ARCADE_INK[1];
  ctx.fillRect(134, 8, 12, 7);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(134, 8, 12, 1);
  ctx.fillRect(134, 14, 12, 1);

  // status column — all lit once the system is settled, the small payoff
  for (let i = 0; i < 5; i++) {
    const lit = settled || i < 3 - Math.round(alarm * 2);
    ctx.fillStyle = lit ? ARCADE_INK[3] : ARCADE_INK[1];
    ctx.fillRect(134, 19 + i * 5, 4, 3);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(140, 19 + i * 5, 6, 3);
  }

  // rotary selector, clicking round one step at a time
  const sel = 20 + Math.floor(t / 3400) % 6;
  drawArcadeCircle(ctx, 70, 42, 7, ARCADE_INK[2]);
  const sa = (sel % 6) * (Math.PI / 3);
  drawArcadeLine(ctx, 70, 42, 70 + Math.cos(sa) * 5, 42 + Math.sin(sa) * 5, ARCADE_INK[3]);

  // toggle switches, one of which flips mid-scene
  for (let i = 0; i < 6; i++) {
    const sx = 88 + i * 8;
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(sx, 38, 5, 9);
    const up = i === 2 ? t < 17800 : i % 2 === 0;
    ctx.fillStyle = ARCADE_INK[3];
    ctx.fillRect(sx + 1, up ? 39 : 43, 3, 3);
  }

  // ---- the operator: one hand, used twice and never more ----
  const reach = t > 16400 && t < 19200;
  if (reach) {
    const p = arcadeClamp01((t - 16400) / 700) - arcadeClamp01((t - 18200) / 800);
    const hy = 62 - Math.round(p * 22);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(100, hy, 7, 64 - hy);
    ctx.fillStyle = ARCADE_INK[1];
    ctx.fillRect(100, hy, 7, 1);
    ctx.fillStyle = ARCADE_INK[2];
    ctx.fillRect(97, hy, 5, 4);
  }
}

// ---- SCENE: tape machine --------------------------------------------------
// A front-facing hybrid of a reel-to-reel and a cassette deck. Eight whole
// reel turns in each direction make both reverse points and the loop seam
// mechanically continuous rather than hiding a reset.
const TAPE_DURATION_MS = 34000;

function tapePlayback(t) {
  if (t < 15800) return { position: t / 15800, direction: 1, running: 1 };
  if (t < 17000) return { position: 1, direction: 1, running: 0 };
  if (t < 32800) return { position: 1 - (t - 17000) / 15800, direction: -1, running: 1 };
  return { position: 0, direction: -1, running: 0 };
}

function drawTapeReel(ctx, cx, cy, packRadius, angle, markerOffset) {
  drawArcadeCircle(ctx, cx, cy, 17, ARCADE_INK[2]);
  drawArcadeCircle(ctx, cx, cy, 15, ARCADE_INK[1]);
  drawArcadeCircle(ctx, cx, cy, packRadius, ARCADE_INK[2]);
  drawArcadeCircle(ctx, cx, cy, 4, ARCADE_INK[3]);
  // Five spokes plus one offset bright stud make even a small rotation clear.
  for (let i = 0; i < 5; i++) {
    const a = angle + (i * Math.PI * 2) / 5;
    drawArcadeLine(ctx, cx + Math.cos(a) * 5, cy + Math.sin(a) * 5,
      cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, i === 0 ? ARCADE_INK[3] : ARCADE_INK[2]);
  }
  const ma = angle + markerOffset;
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(Math.round(cx + Math.cos(ma) * 11) - 1, Math.round(cy + Math.sin(ma) * 11) - 1, 2, 2);
}

function drawTapeVu(ctx, left, top, value) {
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(left, top, 39, 1);
  ctx.fillRect(left, top + 11, 39, 1);
  ctx.fillRect(left, top, 1, 12);
  ctx.fillRect(left + 38, top, 1, 12);
  ctx.fillStyle = ARCADE_INK[1];
  for (let i = 0; i < 6; i++) ctx.fillRect(left + 5 + i * 6, top + 2, 1, 2 + (i > 3 ? 1 : 0));
  const pivotX = left + 19;
  const pivotY = top + 10;
  const a = Math.PI * (1.15 + value * 0.7);
  drawArcadeLine(ctx, pivotX, pivotY, pivotX + Math.cos(a) * 14, pivotY + Math.sin(a) * 14, ARCADE_INK[3]);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(pivotX - 1, pivotY - 1, 3, 2);
}

function drawTapeMachineScene(ctx, state, t) {
  const play = tapePlayback(t);
  const turns = play.position * Math.PI * 16;
  const leftPack = Math.round(12 - play.position * 5);
  const rightPack = Math.round(7 + play.position * 5);

  // Full-frame faceplate, screws and separator rails establish one machine.
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(1, 1, 158, 62);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(3, 3, 154, 58);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(3, 38, 154, 1);
  for (const [x, y] of [[5, 5], [154, 5], [5, 58], [154, 58]]) drawArcadeCircle(ctx, x, y, 1, ARCADE_INK[2]);

  drawTapeReel(ctx, 48, 20, leftPack, turns, 0.35);
  drawTapeReel(ctx, 109, 20, rightPack, turns, 1.55);

  // Tape leaves each pack tangentially, passes over guides and across the
  // head/capstan block. Every segment terminates on a visible mechanism.
  drawArcadeLine(ctx, 48, 20 + leftPack, 63, 35, ARCADE_INK[3]);
  drawArcadeCircle(ctx, 65, 35, 2, ARCADE_INK[2]);
  drawArcadeLine(ctx, 67, 35, 75, 37, ARCADE_INK[3]);
  ctx.fillStyle = ARCADE_INK[2];
  ctx.fillRect(75, 34, 18, 5);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(79, 34, 3, 3);
  ctx.fillRect(86, 34, 3, 3);
  drawArcadeCircle(ctx, 94, 35, 2, ARCADE_INK[2]);
  drawArcadeLine(ctx, 93, 37, 107, 20 + rightPack, ARCADE_INK[3]);
  ctx.fillStyle = ARCADE_INK[3];
  ctx.fillRect(82, 36, 4, 1);

  const waking = play.running ? Math.min(1, t < 17000 ? t / 450 : (t - 17000) / 450) : 0;
  const leftVu = waking * arcadeClamp01(0.38 + Math.sin(t / 510) * 0.16 + Math.sin(t / 137) * 0.1 + (Math.sin(t / 2400) > 0.88 ? 0.22 : 0));
  const rightVu = waking * arcadeClamp01(0.44 + Math.sin(t / 670 + 1.7) * 0.14 + Math.sin(t / 181) * 0.08 + (Math.sin(t / 3100 + 2) > 0.91 ? 0.2 : 0));
  drawTapeVu(ctx, 7, 42, leftVu);
  drawTapeVu(ctx, 49, 42, rightVu);

  // Four-digit mechanical counter tracks tape position in both directions.
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(93, 42, 23, 10);
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(95, 44, 19, 6);
  const counter = 372 + Math.floor(play.position * 13);
  drawArcadeNumber(ctx, String(counter).padStart(4, "0"), 97, 44, ARCADE_INK[3]);

  // Direction, record lamp and cassette-style transport bank.
  ctx.fillStyle = play.direction > 0 ? ARCADE_INK[3] : ARCADE_INK[1];
  drawArcadeLine(ctx, 121, 44, 126, 47, ctx.fillStyle);
  drawArcadeLine(ctx, 121, 50, 126, 47, ctx.fillStyle);
  ctx.fillStyle = play.direction < 0 ? ARCADE_INK[3] : ARCADE_INK[1];
  drawArcadeLine(ctx, 133, 44, 128, 47, ctx.fillStyle);
  drawArcadeLine(ctx, 133, 50, 128, 47, ctx.fillStyle);
  ctx.fillStyle = ARCADE_INK[1];
  ctx.fillRect(139, 43, 4, 4);
  ctx.fillStyle = play.running ? ARCADE_INK[3] : ARCADE_INK[1];
  ctx.fillRect(146, 43, 7, 4);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i === 1 && play.running ? ARCADE_INK[3] : ARCADE_INK[2];
    ctx.fillRect(119 + i * 7, 54, 5, 5);
  }
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(120, 56, 2, 1); // rewind
  ctx.fillRect(127, 55, 1, 3); // play
  ctx.fillRect(134, 55, 3, 3); // stop
  ctx.fillRect(142, 56, 2, 1); // fast-forward
  drawArcadeCircle(ctx, 150, 56, 1, play.running ? ARCADE_INK[1] : ARCADE_INK[3]); // record/click lamp
}

// ---- the pool -------------------------------------------------------------
//
// A scene is a plain object. `create`/`update` are optional — scenes whose
// choreography is a pure function of scene time (Bigfoot, UFO, Pirate) omit
// them entirely, which is why only Starfighter and Projector carry mutable
// state at all.
//   durationMs  full loop length; ~15s so a small load sees a meaningful
//               chunk, a typical load sees most of one, and a big load
//               repeats only a couple of times.
//   stillAtMs   the moment rendered for prefers-reduced-motion. Chosen per
//               scene as its strongest single frame.
//   fade        alpha used to repaint the background each frame. Lower keeps
//               more phosphor trail. Fast-moving scenes want the smear;
//               character scenes want a crisper silhouette, so Bigfoot and
//               Projector sit near-opaque.
const ARCADE_SCENES = [
  {
    name: "starfighter",
    durationMs: SF_DURATION_MS,
    // The heavy on screen, its three-shot spread descending, the fighter
    // banking clear with a lance in flight — the frame with the most
    // "tiny space battle" context in it, rather than the one with the most
    // pixels.
    stillAtMs: 22000,
    fade: 0.62,
    create: createStarfighterState,
    update: updateStarfighter,
    draw: drawStarfighterScene,
  },
  {
    name: "projector",
    durationMs: PROJECTOR_DURATION_MS,
    stillAtMs: 6200,
    fade: 0.9,
    create: createProjectorState,
    update: updateProjectorState,
    draw: drawProjectorScene,
  },
  {
    name: "science-lab",
    durationMs: LAB_DURATION_MS,
    stillAtMs: 19000,
    fade: 0.94,
    draw: drawLabScene,
  },
  {
    name: "tape-machine",
    durationMs: TAPE_DURATION_MS,
    // Both tape packs are visibly unequal, meters active and PLAY lit.
    stillAtMs: 11200,
    fade: 1,
    draw: drawTapeMachineScene,
  },
  {
    name: "deep-sea-diver",
    durationMs: DIVER_DURATION_MS,
    stillAtMs: 22200,
    fade: 0.86,
    create: createDiverState,
    update: updateDiverState,
    draw: drawDiverScene,
  },
  {
    name: "superspy",
    durationMs: SPY_DURATION_MS,
    // Agent at the vault with the glowing tile, alarm just lit.
    stillAtMs: 17800,
    fade: 0.94,
    draw: drawSpyScene,
  },
  {
    name: "aquarium",
    durationMs: AQUARIUM_DURATION_MS,
    stillAtMs: 9000,
    fade: 0.9,
    draw: drawAquariumScene,
  },
  {
    name: "drive",
    durationMs: DRIVE_DURATION_MS,
    stillAtMs: 8000,
    fade: 1,
    draw: drawDriveScene,
  },
  {
    name: "control-room",
    durationMs: CTRL_DURATION_MS,
    stillAtMs: 15000,
    fade: 1,
    draw: drawControlScene,
  },
];


export function paintArcadeFrame(context, scene, state, t, now, solid, host = null) {
  const ctx = context;
  ctx.globalAlpha = solid ? 1 : scene.fade;
  ctx.fillStyle = ARCADE_BG;
  ctx.fillRect(0, 0, ARCADE_WIDTH, ARCADE_HEIGHT);
  ctx.globalAlpha = 1;

  scene.draw(ctx, state, t, now, host);

  ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
  for (let y = 0; y < ARCADE_HEIGHT; y += 2) ctx.fillRect(0, y, ARCADE_WIDTH, 1);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.03 + 0.02 * Math.sin(now / 260)})`;
  ctx.fillRect(0, 0, ARCADE_WIDTH, ARCADE_HEIGHT);
}


export { ARCADE_SCENES, ARCADE_WIDTH, ARCADE_HEIGHT, ARCADE_FRAME_MS };

// Workshop session reset: these two original background arrays are mutable
// outside scene-local state. Keep original update/draw bodies untouched while
// making an explicit selection or Restart reproducible.
const originalStars = SF_STARS.map(star => ({ ...star }));
const originalParticles = DIVER_PARTICLES.map(particle => ({ ...particle }));
export function resetSceneBackground(scene) {
  if (scene.name === 'starfighter') SF_STARS.forEach((star, i) => Object.assign(star, originalStars[i]));
  if (scene.name === 'deep-sea-diver') DIVER_PARTICLES.forEach((particle, i) => Object.assign(particle, originalParticles[i]));
}


// Shared toolkit for scenes authored in their own modules. Export-only: no
// original scene body or helper is changed.
export { ARCADE_BG, ARCADE_INK, drawArcadeSprite, drawArcadeLine, drawArcadeCircle, drawArcadeBurst, drawArcadeNumber, arcadePath, arcadeClamp01, easeInOutCubic };
