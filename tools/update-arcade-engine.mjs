#!/usr/bin/env node
/**
 * Pinned runtime vendor sync and verification tool for Arcade-Engine.
 *
 * Fetches a pinned ref from https://github.com/nowimhere3/Arcade-Engine.git
 * using the user's local git CLI in an isolated temporary directory (no stored
 * credentials), discovers the runtime ES-module import closure starting at
 * `src/engine.js`, validates syntax and runtime rendering in staging, and
 * atomically updates `vendor/arcade-engine/` only if all checks pass.
 *
 * Usage:
 *   node tools/update-arcade-engine.mjs [--ref <branch|tag|sha>] [--from <local-dir>] [--target <dir>] [--force]
 *   node tools/update-arcade-engine.mjs --check [--target <dir>]
 */

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_REPO_URL = "https://github.com/nowimhere3/Arcade-Engine.git";
const CANONICAL_REPO_DISPLAY = "https://github.com/nowimhere3/Arcade-Engine";
const DEFAULT_REF = "main";
const EXPECTED_ENGINE_API_VERSION = 1;
const EXCLUDED_RUNTIME_FILES = new Set([
  "workshop.js",
  "player.js",
  "micro-arcade-selector.js",
]);

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GALLERY_ROOT = path.resolve(SCRIPT_DIR, "..");
const VENDOR_DIR = path.join(GALLERY_ROOT, "vendor", "arcade-engine");
const UPSTREAM_FILE = "UPSTREAM.json";
const README_FILE = "README.md";

function parseArgs(argv) {
  const options = {
    check: false,
    force: false,
    ref: DEFAULT_REF,
    repo: DEFAULT_REPO_URL,
    from: null,
    target: VENDOR_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") {
      options.check = true;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg === "--ref") {
      options.ref = argv[++i] ?? "";
      if (!options.ref) throw new Error("--ref requires a value.");
    } else if (arg === "--repo") {
      options.repo = argv[++i] ?? "";
      if (!options.repo) throw new Error("--repo requires a value.");
    } else if (arg === "--from") {
      options.from = argv[++i] ?? "";
      if (!options.from) throw new Error("--from requires a directory path.");
    } else if (arg === "--target") {
      const target = argv[++i] ?? "";
      if (!target) throw new Error("--target requires a directory path.");
      options.target = path.resolve(target);
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function printUsage() {
  console.log(
    [
      "Usage:",
      "  node tools/update-arcade-engine.mjs [--ref <branch|tag|sha>] [--from <local-dir>] [--target <dir>] [--force]",
      "  node tools/update-arcade-engine.mjs --check [--target <dir>]",
    ].join("\n"),
  );
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function sanitizeRepoDisplay(repo) {
  if (repo === DEFAULT_REPO_URL) return CANONICAL_REPO_DISPLAY;
  try {
    const url = new URL(repo);
    url.username = "";
    url.password = "";
    return url.toString().replace(/\.git$/, "");
  } catch {
    return path.resolve(repo);
  }
}

/**
 * Strips JS comments outside of single/double/template string literals so
 * commented-out imports never enter the closure and literal text stays intact.
 */
function stripJsComments(source) {
  let out = "";
  let i = 0;
  let state = "code"; // code | single | double | template | line-comment | block-comment
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line-comment";
        i += 2;
      } else if (ch === "/" && next === "*") {
        state = "block-comment";
        i += 2;
      } else {
        if (ch === "'") state = "single";
        else if (ch === '"') state = "double";
        else if (ch === "`") state = "template";
        out += ch;
        i += 1;
      }
    } else if (state === "line-comment") {
      if (ch === "\n") {
        state = "code";
        out += ch;
      }
      i += 1;
    } else if (state === "block-comment") {
      if (ch === "*" && next === "/") {
        state = "code";
        i += 2;
      } else {
        if (ch === "\n") out += "\n";
        i += 1;
      }
    } else {
      out += ch;
      if (ch === "\\") {
        if (i + 1 < source.length) {
          out += source[i + 1];
          i += 2;
          continue;
        }
      } else if (
        (state === "single" && ch === "'") ||
        (state === "double" && ch === '"') ||
        (state === "template" && ch === "`")
      ) {
        state = "code";
      }
      i += 1;
    }
  }
  return out;
}

function extractRelativeSpecifiers(source, relPath) {
  const cleaned = stripJsComments(source);
  if (/\bimport\s*\(/.test(cleaned)) {
    throw new Error(`Dynamic import() is not allowed in runtime module: ${relPath}`);
  }
  const specifiers = [];
  const staticImportRe =
    /(?:^|;|\n)\s*(?:import\s+(?:[\s\S]*?\s+from\s+)?|export\s+(?:\{[\s\S]*?\}|\*(?:\s+as\s+\w+)?)\s+from\s+)["']([^"']+)["']/g;
  for (const match of cleaned.matchAll(staticImportRe)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

function discoverRuntimeClosure(srcRoot) {
  const entry = path.join(srcRoot, "engine.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`Missing required runtime entrypoint: ${entry}`);
  }
  const visited = new Map(); // relPath -> fullSourcePath

  function visit(filePath) {
    const resolved = path.resolve(filePath);
    const rel = path.relative(srcRoot, resolved).replace(/\\/g, "/");
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(`Import escapes Arcade-Engine src/: ${resolved}`);
    }
    if (!rel.endsWith(".js")) {
      throw new Error(`Runtime module must be a .js file: ${rel}`);
    }
    if (EXCLUDED_RUNTIME_FILES.has(rel)) {
      throw new Error(`Runtime closure must not reference Workshop module: ${rel}`);
    }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new Error(`Missing imported runtime module: ${rel}`);
    }
    if (visited.has(rel)) return;
    visited.set(rel, resolved);

    const source = fs.readFileSync(resolved, "utf8");
    for (const specifier of extractRelativeSpecifiers(source, rel)) {
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
        throw new Error(`Non-relative import "${specifier}" is not allowed in ${rel}`);
      }
      visit(path.resolve(path.dirname(resolved), specifier));
    }
  }

  visit(entry);
  return [...visited.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function acquireSourceTree(options, workRoot) {
  if (options.from) {
    const sourceDir = path.resolve(options.from);
    if (!fs.existsSync(path.join(sourceDir, "src", "engine.js"))) {
      throw new Error(`--from directory does not contain src/engine.js: ${sourceDir}`);
    }
    let commit = "local-untracked";
    let repoDisplay = sanitizeRepoDisplay(sourceDir);
    if (fs.existsSync(path.join(sourceDir, ".git"))) {
      commit = git(["rev-parse", "HEAD"], sourceDir);
      const dirty = git(["status", "--porcelain=v1"], sourceDir);
      if (dirty) {
        console.warn("[update-arcade-engine] WARNING: --from checkout has uncommitted changes.");
        commit = `${commit}-dirty`;
      }
      try {
        repoDisplay = sanitizeRepoDisplay(git(["remote", "get-url", "origin"], sourceDir));
      } catch {
        // Local git repo without origin remote.
      }
    }
    return {
      rootDir: sourceDir,
      commit,
      ref: options.ref,
      repository: repoDisplay,
    };
  }

  const cloneDir = path.join(workRoot, "upstream");
  fs.mkdirSync(cloneDir, { recursive: true });
  git(["init", "-q"], cloneDir);
  git(["config", "core.autocrlf", "false"], cloneDir);
  git(["remote", "add", "origin", options.repo], cloneDir);
  try {
    git(["fetch", "--depth", "1", "origin", options.ref], cloneDir);
  } catch (err) {
    // Full/short SHAs may need an unshallow or branch fetch when the remote
    // rejects direct tip fetch by abbreviated SHA.
    const isShortSha = /^[0-9a-f]{7,39}$/i.test(options.ref);
    if (!isShortSha) throw err;
    git(["fetch", "--quiet", "origin"], cloneDir);
  }
  git(["checkout", "--detach", "-q", "FETCH_HEAD"], cloneDir);
  const commit = git(["rev-parse", "HEAD"], cloneDir);
  return {
    rootDir: cloneDir,
    commit,
    ref: options.ref,
    repository: sanitizeRepoDisplay(options.repo),
  };
}

function validateRuntimeDirectory(runtimeDir) {
  const jsFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) jsFiles.push(full);
    }
  }
  walk(runtimeDir);
  if (!jsFiles.length) throw new Error(`No runtime .js files found in ${runtimeDir}`);

  for (const file of jsFiles) {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  }

  const engineUrl = pathToFileURL(path.join(runtimeDir, "engine.js")).href;
  const validatorScript = `
    import assert from 'node:assert/strict';
    import {
      ENGINE_API_VERSION,
      SCENE_LIBRARY,
      ARCADE_WIDTH,
      ARCADE_HEIGHT,
      ARCADE_FRAME_MS,
      ARCADE_BG,
      ARCADE_INK,
      paintArcadeFrame,
      resetSceneBackground,
    } from ${JSON.stringify(engineUrl)};

    assert.equal(ENGINE_API_VERSION, ${EXPECTED_ENGINE_API_VERSION}, 'Unexpected ENGINE_API_VERSION');
    assert.equal(ARCADE_WIDTH, 160);
    assert.equal(ARCADE_HEIGHT, 64);
    assert.equal(ARCADE_FRAME_MS, 33);
    assert.match(ARCADE_BG, /^#[a-f\\d]{6}$/i);
    assert.ok(ARCADE_INK && ARCADE_INK[1] && ARCADE_INK[2] && ARCADE_INK[3]);
    assert.ok(Array.isArray(SCENE_LIBRARY) && Object.isFrozen(SCENE_LIBRARY) && SCENE_LIBRARY.length > 0);
    assert.equal(typeof paintArcadeFrame, 'function');
    assert.equal(typeof resetSceneBackground, 'function');

    function checkFrame(scene, state, t, host = null) {
      let draws = 0;
      const stack = [];
      let dx = 0;
      let dy = 0;
      const ctx = {
        globalAlpha: 1,
        fillStyle: '#000000',
        save() { stack.push([dx, dy, this.fillStyle, this.globalAlpha]); },
        restore() { [dx, dy, this.fillStyle, this.globalAlpha] = stack.pop(); },
        translate(x, y) { dx += x; dy += y; },
        fillRect(x, y, w, h) {
          assert.ok([x + dx, y + dy, w, h].every(Number.isFinite), scene.name + ' non-finite fillRect at ' + t);
          draws += 1;
        },
      };
      paintArcadeFrame(ctx, scene, state, t, t, true, host);
      assert.equal(stack.length, 0, scene.name + ' unbalanced save/restore');
      assert.ok(draws > 2, scene.name + ' painted no pixels');
      return draws;
    }

    const seen = new Set();
    for (const scene of SCENE_LIBRARY) {
      assert.match(scene.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.ok(!seen.has(scene.name), 'Duplicate scene name: ' + scene.name);
      seen.add(scene.name);
      assert.ok(Number.isFinite(scene.durationMs) && scene.durationMs > 0);
      assert.ok(Number.isFinite(scene.stillAtMs) && scene.stillAtMs >= 0 && scene.stillAtMs < scene.durationMs);
      assert.ok(Number.isFinite(scene.fade) && scene.fade > 0 && scene.fade <= 1);
      assert.equal(typeof scene.draw, 'function');

      resetSceneBackground(scene);
      scene.onSessionStart?.();
      const state = scene.create?.() ?? null;
      checkFrame(scene, state, 0, { loadedCount: 42 });
      for (let t = 0; t <= scene.stillAtMs; t += ARCADE_FRAME_MS) {
        scene.update?.(state, t, ARCADE_FRAME_MS, t);
      }
      checkFrame(scene, state, scene.stillAtMs, { loadedCount: 42 });
      const loopState = scene.create?.() ?? null;
      checkFrame(scene, loopState, scene.durationMs);
      resetSceneBackground(scene);
    }

    console.log(JSON.stringify({
      engineApiVersion: ENGINE_API_VERSION,
      sceneCount: SCENE_LIBRARY.length,
      scenes: SCENE_LIBRARY.map(s => s.name),
    }));
  `;

  const output = execFileSync(process.execPath, ["--input-type=module", "-e", validatorScript], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  return JSON.parse(output);
}

function renderVendorReadme(metadata) {
  return [
    "# Arcade-Engine (Vendored Runtime Snapshot)",
    "",
    "Do not edit files in `vendor/arcade-engine/` directly.",
    "Author, refine, and register scenes in `Arcade-Engine`, then sync this snapshot:",
    "",
    "```sh",
    "node tools/update-arcade-engine.mjs",
    "```",
    "",
    "## Provenance",
    "",
    `- Upstream: \`${metadata.repository}\``,
    `- Ref: \`${metadata.ref}\``,
    `- Commit: \`${metadata.commit}\``,
    `- Engine API version: \`v${metadata.engineApiVersion}\``,
    `- Scenes (${metadata.sceneCount}): ${metadata.scenes.join(", ")}`,
    "",
    "## Pin / Rollback / Verify",
    "",
    "- Pin or roll back to a specific upstream ref/SHA:",
    "  `node tools/update-arcade-engine.mjs --ref <tag-or-sha>`",
    "- Verify local snapshot integrity against `UPSTREAM.json`:",
    "  `node tools/update-arcade-engine.mjs --check`",
    "",
  ].join("\n");
}

function replaceDirectoryAtomically(stageDir, targetDir) {
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  const backupDir = `${targetDir}.bak-${process.pid}-${Date.now()}`;
  const hadExisting = fs.existsSync(targetDir);
  if (hadExisting) {
    fs.renameSync(targetDir, backupDir);
  }
  try {
    fs.cpSync(stageDir, targetDir, { recursive: true });
    if (hadExisting) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }
  } catch (err) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    if (hadExisting && fs.existsSync(backupDir)) {
      fs.renameSync(backupDir, targetDir);
    }
    throw err;
  }
}

function collectJsFiles(dir) {
  const relFiles = new Set();
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) {
        relFiles.add(path.relative(dir, full).replace(/\\/g, "/"));
      }
    }
  }
  walk(dir);
  return relFiles;
}

function verifyManifestAgainstDisk(targetDir, metadata) {
  const diskJsFiles = collectJsFiles(targetDir);
  const manifestFiles = Object.keys(metadata.files);
  for (const rel of manifestFiles) {
    if (!diskJsFiles.has(rel)) {
      throw new Error(`Missing vendored runtime file declared in UPSTREAM.json: ${rel}`);
    }
    const actualHash = sha256File(path.join(targetDir, rel));
    if (actualHash !== metadata.files[rel]) {
      throw new Error(
        `Hash mismatch for ${rel}: expected ${metadata.files[rel]}, found ${actualHash}`,
      );
    }
  }
  for (const rel of diskJsFiles) {
    if (!(rel in metadata.files)) {
      throw new Error(`Unexpected unmanifested JS file in ${path.relative(GALLERY_ROOT, targetDir)}: ${rel}`);
    }
  }
}

function checkExistingVendor(targetDir = VENDOR_DIR) {
  if (!fs.existsSync(targetDir)) {
    throw new Error(`Missing vendored directory: ${targetDir}`);
  }
  const upstreamPath = path.join(targetDir, UPSTREAM_FILE);
  if (!fs.existsSync(upstreamPath)) {
    throw new Error(`Missing provenance file: ${upstreamPath}`);
  }
  const metadata = JSON.parse(fs.readFileSync(upstreamPath, "utf8"));
  if (!metadata || typeof metadata.files !== "object") {
    throw new Error("UPSTREAM.json is missing a valid files manifest.");
  }

  verifyManifestAgainstDisk(targetDir, metadata);

  const summary = validateRuntimeDirectory(targetDir);
  if (summary.sceneCount !== metadata.sceneCount) {
    throw new Error(
      `Scene count mismatch: UPSTREAM.json=${metadata.sceneCount}, runtime=${summary.sceneCount}`,
    );
  }
  if (JSON.stringify(summary.scenes) !== JSON.stringify(metadata.scenes)) {
    throw new Error("Scene list mismatch between UPSTREAM.json and runtime SCENE_LIBRARY.");
  }
  console.log(
    `ok    vendor/arcade-engine verified (${summary.sceneCount} scenes, commit ${metadata.commit.slice(0, 12)}, API v${summary.engineApiVersion})`,
  );
}

function isTargetAlreadyUpToDate(targetDir, acquired, summary, fileHashes) {
  const upstreamPath = path.join(targetDir, UPSTREAM_FILE);
  const readmePath = path.join(targetDir, README_FILE);
  if (!fs.existsSync(upstreamPath) || !fs.existsSync(readmePath)) return false;
  let existing;
  try {
    existing = JSON.parse(fs.readFileSync(upstreamPath, "utf8"));
    verifyManifestAgainstDisk(targetDir, existing);
  } catch {
    return false;
  }
  return (
    existing.repository === acquired.repository &&
    existing.ref === acquired.ref &&
    existing.commit === acquired.commit &&
    existing.engineApiVersion === summary.engineApiVersion &&
    existing.sceneCount === summary.sceneCount &&
    JSON.stringify(existing.scenes) === JSON.stringify(summary.scenes) &&
    JSON.stringify(existing.files) === JSON.stringify(fileHashes)
  );
}

function syncUpstream(options) {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arcade-engine-sync-"));
  try {
    const acquired = acquireSourceTree(options, workRoot);
    const srcRoot = path.join(acquired.rootDir, "src");
    const closure = discoverRuntimeClosure(srcRoot);

    const stageDir = path.join(workRoot, "stage");
    fs.mkdirSync(stageDir, { recursive: true });
    const fileHashes = {};
    for (const [rel, sourcePath] of closure) {
      const destPath = path.join(stageDir, rel);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const normalized = fs.readFileSync(sourcePath, "utf8").replace(/\r\n/g, "\n");
      fs.writeFileSync(destPath, normalized, "utf8");
      fileHashes[rel] = sha256File(destPath);
    }

    const summary = validateRuntimeDirectory(stageDir);
    if (!options.force && isTargetAlreadyUpToDate(options.target, acquired, summary, fileHashes)) {
      console.log(
        `ok    Already up to date (${summary.sceneCount} scenes, commit ${acquired.commit.slice(0, 12)}, API v${summary.engineApiVersion})`,
      );
      return;
    }

    const metadata = {
      repository: acquired.repository,
      ref: acquired.ref,
      commit: acquired.commit,
      engineApiVersion: summary.engineApiVersion,
      syncedAt: new Date().toISOString(),
      sceneCount: summary.sceneCount,
      scenes: summary.scenes,
      files: fileHashes,
    };

    fs.writeFileSync(
      path.join(stageDir, UPSTREAM_FILE),
      `${JSON.stringify(metadata, null, 2)}\n`,
      "utf8",
    );
    fs.writeFileSync(path.join(stageDir, README_FILE), renderVendorReadme(metadata), "utf8");

    replaceDirectoryAtomically(stageDir, options.target);

    console.log(
      `ok    Synced Arcade-Engine (${summary.sceneCount} scenes, ${closure.length} modules, commit ${acquired.commit.slice(0, 12)}, API v${summary.engineApiVersion}) -> ${path.relative(GALLERY_ROOT, options.target) || options.target}/`,
    );
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.check) checkExistingVendor(options.target);
  else syncUpstream(options);
} catch (error) {
  console.error(`FAIL  update-arcade-engine: ${error.message}`);
  process.exit(1);
}
