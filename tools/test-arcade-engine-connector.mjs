import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ARCADE_BG,
  ARCADE_FRAME_MS,
  ARCADE_HEIGHT,
  ARCADE_INK,
  ARCADE_WIDTH,
  ENGINE_API_VERSION,
  SCENE_LIBRARY,
  paintArcadeFrame,
  resetSceneBackground,
} from "../vendor/arcade-engine/engine.js";
import {
  ARCADE_ORDER_SEQUENTIAL,
  ARCADE_ORDER_SHUFFLE_LOOP,
  ARCADE_ORDER_TRUE_RANDOM,
  selectArcadeScene,
} from "../src/runtime/micro-arcade-selector.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR_DIR = path.join(ROOT, "vendor", "arcade-engine");

let assertions = 0;
function check(condition, message) {
  if (!condition) throw new Error(message);
  assertions += 1;
}

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function renderMockFrame(scene, state, t, host = null) {
  const calls = [];
  const stack = [];
  let dx = 0;
  let dy = 0;
  const ctx = {
    globalAlpha: 1,
    fillStyle: "#000000",
    save() {
      stack.push([dx, dy, this.fillStyle, this.globalAlpha]);
    },
    restore() {
      [dx, dy, this.fillStyle, this.globalAlpha] = stack.pop();
    },
    translate(x, y) {
      dx += x;
      dy += y;
    },
    fillRect(x, y, w, h) {
      check(
        [x + dx, y + dy, w, h].every(Number.isFinite),
        `${scene.name} produced non-finite fillRect at ${t}ms`,
      );
      calls.push({ x: x + dx, y: y + dy, w, h, ink: this.fillStyle });
    },
  };
  paintArcadeFrame(ctx, scene, state, t, t, true, host);
  check(stack.length === 0, `${scene.name} balanced save/restore`);
  check(calls.length > 2, `${scene.name} painted pixels`);
  return calls;
}

// 1. Provenance manifest & file integrity
const upstream = JSON.parse(fs.readFileSync(path.join(VENDOR_DIR, "UPSTREAM.json"), "utf8"));
const sceneCount = SCENE_LIBRARY.length;
const sceneNames = SCENE_LIBRARY.map((scene) => scene.name);
check(upstream.engineApiVersion === 1, "UPSTREAM.json declares API v1");
check(upstream.sceneCount === sceneCount, "UPSTREAM.json sceneCount matches SCENE_LIBRARY");
check(
  JSON.stringify(upstream.scenes) === JSON.stringify(sceneNames),
  "UPSTREAM.json scene list matches SCENE_LIBRARY order",
);
check(
  !JSON.stringify(upstream).includes("@github.com"),
  "UPSTREAM.json contains no embedded credentials",
);
for (const [rel, expectedHash] of Object.entries(upstream.files)) {
  const full = path.join(VENDOR_DIR, rel);
  check(fs.existsSync(full), `Vendored module exists: ${rel}`);
  check(sha256(full) === expectedHash, `SHA-256 matches UPSTREAM.json: ${rel}`);
}
for (const forbidden of ["workshop.js", "player.js", "micro-arcade-selector.js"]) {
  check(!fs.existsSync(path.join(VENDOR_DIR, forbidden)), `Workshop file excluded: ${forbidden}`);
}

// 2. Runtime v1 API and rendering for every registered scene
check(ENGINE_API_VERSION === 1, "ENGINE_API_VERSION is 1");
check(ARCADE_WIDTH === 160 && ARCADE_HEIGHT === 64 && ARCADE_FRAME_MS === 33, "Arcade dimensions/clock match");
check(typeof ARCADE_BG === "string" && Boolean(ARCADE_INK[1] && ARCADE_INK[2] && ARCADE_INK[3]), "Arcade palette present");
check(Object.isFrozen(SCENE_LIBRARY) && sceneCount > 0, "SCENE_LIBRARY is frozen and nonempty");

for (const scene of SCENE_LIBRARY) {
  resetSceneBackground(scene);
  scene.onSessionStart?.();
  const state = scene.create?.() ?? null;
  renderMockFrame(scene, state, 0);
  for (let t = 0; t <= scene.stillAtMs; t += ARCADE_FRAME_MS) {
    scene.update?.(state, t, ARCADE_FRAME_MS, t);
  }
  renderMockFrame(scene, state, scene.stillAtMs);
  resetSceneBackground(scene);
}

// 3. Starfighter live loading counter via host parameter
const starfighter = SCENE_LIBRARY.find((s) => s.name === "starfighter");
check(Boolean(starfighter), "starfighter scene present");
resetSceneBackground(starfighter);
const sfState = starfighter.create();
const sfBlank = renderMockFrame(starfighter, sfState, 500, { loadedCount: 0 });
const sfCount = renderMockFrame(starfighter, sfState, 500, { loadedCount: 25 });
check(JSON.stringify(sfCount) !== JSON.stringify(sfBlank), "Starfighter HUD renders host.loadedCount");
const sfAfter = renderMockFrame(starfighter, sfState, 500);
check(JSON.stringify(sfAfter) === JSON.stringify(sfBlank), "Starfighter HUD count does not leak across frames");

// 4. Selector coverage across the full registry
let seqIndex = 0;
const seqPicked = [];
for (let i = 0; i < sceneCount; i += 1) {
  const res = selectArcadeScene({
    scenes: SCENE_LIBRARY,
    order: ARCADE_ORDER_SEQUENTIAL,
    readIndex: () => seqIndex,
    writeIndex: (next) => {
      seqIndex = next;
    },
  });
  seqPicked.push(res.scene.name);
}
check(
  JSON.stringify(seqPicked) === JSON.stringify(sceneNames),
  "Sequential mode visits every centralized scene in order",
);

let visited = [];
let previous = null;
const shufflePicked = new Set();
for (let i = 0; i < sceneCount; i += 1) {
  const res = selectArcadeScene({
    scenes: SCENE_LIBRARY,
    order: ARCADE_ORDER_SHUFFLE_LOOP,
    previousScene: previous,
    visitedScenes: visited,
    random: () => 0,
  });
  previous = res.scene;
  visited = res.visitedScenes;
  shufflePicked.add(res.scene.name);
}
check(shufflePicked.size === sceneCount, "Shuffle Loop visits every scene once before repeating");

const randomPick = selectArcadeScene({
  scenes: SCENE_LIBRARY,
  order: ARCADE_ORDER_TRUE_RANDOM,
  random: () => (sceneCount - 0.5) / sceneCount,
});
check(randomPick.scene === SCENE_LIBRARY.at(-1), "True Shuffle can pick newly added tail scenes");

// 5. Gallery main.js wiring & deduplication check
const mainSource = fs.readFileSync(path.join(ROOT, "src", "main.js"), "utf8");
check(
  mainSource.includes('from "../vendor/arcade-engine/engine.js"'),
  "src/main.js imports vendored Arcade-Engine",
);
check(!/\bconst ARCADE_SCENES\s*=/.test(mainSource), "Inline ARCADE_SCENES removed from src/main.js");
check(!/\bconst ARCADE_WIDTH\s*=/.test(mainSource), "Inline ARCADE_WIDTH removed from src/main.js");
check(!/\bfunction paintArcadeFrame\b/.test(mainSource), "Duplicate paintArcadeFrame removed from src/main.js");
check(
  mainSource.includes("{ loadedCount: mobileLoadLoadedCount }"),
  "src/main.js forwards mobileLoadLoadedCount to paintArcadeFrame",
);
check(
  mainSource.includes("resetSceneBackground(scene)"),
  "src/main.js resets mutable scene background on animation start",
);

// 6. Failed update leaves existing vendor/arcade-engine snapshot intact
const badSource = fs.mkdtempSync(path.join(os.tmpdir(), "arcade-bad-upstream-"));
try {
  fs.mkdirSync(path.join(badSource, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(badSource, "src", "engine.js"),
    "export const ENGINE_API_VERSION = 999;\nexport const SCENE_LIBRARY = [];\n",
    "utf8",
  );
  let failed = false;
  try {
    execFileSync(process.execPath, [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--from", badSource], {
      stdio: "pipe",
    });
  } catch {
    failed = true;
  }
  check(failed, "update-arcade-engine.mjs rejects invalid upstream snapshot");
  execFileSync(process.execPath, [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--check"], {
    stdio: "pipe",
  });
  assertions += 1;
} finally {
  fs.rmSync(badSource, { recursive: true, force: true });
}

// 7. Isolated --target sync: scene discovery, no-op detection, and failed-update rollback
const isoWork = fs.mkdtempSync(path.join(os.tmpdir(), "arcade-connector-iso-"));
try {
  const fakeUpstream = path.join(isoWork, "upstream");
  const fakeTarget = path.join(isoWork, "target");
  const fakeSource = path.join(fakeUpstream, "src");
  for (const file of Object.keys(upstream.files)) {
    const destination = path.join(fakeSource, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(VENDOR_DIR, file), destination);
  }
  const manifestPath = path.join(fakeTarget, "UPSTREAM.json");
  const bonusName = "gallery-connector-test-bonus";
  const bonusModule = "gallery-connector-test-bonus.js";
  const bonusPath = path.join(fakeSource, bonusModule);
  const expandedCount = sceneCount + 1;

  const out1 = execFileSync(
    process.execPath,
    [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--from", fakeUpstream, "--target", fakeTarget],
    { encoding: "utf8" },
  );
  check(out1.includes(`Synced Arcade-Engine (${sceneCount} scenes,`), "Isolated sync writes the installed scene count");
  const up1 = fs.readFileSync(manifestPath, "utf8");

  const out2 = execFileSync(
    process.execPath,
    [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--from", fakeUpstream, "--target", fakeTarget],
    { encoding: "utf8" },
  );
  check(out2.includes(`Already up to date (${sceneCount} scenes,`), "Unchanged upstream reports Already up to date");
  const up2 = fs.readFileSync(manifestPath, "utf8");
  check(up2 === up1, "No-op sync leaves UPSTREAM.json byte-identical (no timestamp churn)");

  // Extend the fixture's public registry without depending on its internal layout.
  fs.writeFileSync(
    bonusPath,
    [
      "export const BONUS_SCENE = {",
      `  name: '${bonusName}',`,
      "  durationMs: 5000,",
      "  stillAtMs: 1000,",
      "  fade: 1,",
      "  draw(ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(10, 10, 4, 4); },",
      "};",
    ].join("\n"),
    "utf8",
  );
  const enginePath = path.join(fakeSource, "engine.js");
  const originalEngine = "gallery-connector-test-engine.js";
  fs.renameSync(enginePath, path.join(fakeSource, originalEngine));
  fs.writeFileSync(
    enginePath,
    [
      `import { SCENE_LIBRARY as installedScenes } from './${originalEngine}';`,
      `import { BONUS_SCENE } from './${bonusModule}';`,
      `export * from './${originalEngine}';`,
      "export const SCENE_LIBRARY = Object.freeze([...installedScenes, BONUS_SCENE]);",
    ].join("\n"),
    "utf8",
  );

  const out3 = execFileSync(
    process.execPath,
    [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--from", fakeUpstream, "--target", fakeTarget],
    { encoding: "utf8" },
  );
  check(out3.includes(`Synced Arcade-Engine (${expandedCount} scenes,`), "Sync reports one additional scene");
  const expandedManifestText = fs.readFileSync(manifestPath, "utf8");
  const expandedManifest = JSON.parse(expandedManifestText);
  check(expandedManifest.sceneCount === expandedCount, "Manifest records the expanded scene count");
  check(
    JSON.stringify(expandedManifest.scenes) === JSON.stringify([...sceneNames, bonusName]),
    "Manifest preserves installed scene order and appends the new scene",
  );
  check(
    expandedManifest.files[bonusModule] === sha256(path.join(fakeTarget, bonusModule)),
    "New scene module is copied and recorded in the manifest",
  );

  // Break the added scene and verify that the expanded target survives.
  fs.writeFileSync(bonusPath, "export const BONUS_SCENE = { broken: true };", "utf8");
  let brokenRejected = false;
  try {
    execFileSync(
      process.execPath,
      [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--from", fakeUpstream, "--target", fakeTarget],
      { stdio: "pipe" },
    );
  } catch {
    brokenRejected = true;
  }
  check(brokenRejected, "Invalid added scene rejected in staging");
  check(fs.readFileSync(manifestPath, "utf8") === expandedManifestText, "Failed sync preserves the expanded manifest");
  execFileSync(
    process.execPath,
    [path.join(ROOT, "tools", "update-arcade-engine.mjs"), "--check", "--target", fakeTarget],
    { stdio: "pipe" },
  );
  assertions += 1;
} finally {
  fs.rmSync(isoWork, { recursive: true, force: true });
}

console.log(`arcade-engine connector: ${assertions} assertions passed`);
