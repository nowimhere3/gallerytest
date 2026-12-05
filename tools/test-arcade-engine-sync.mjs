import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  APPROVED_DEPLOY_BRANCH,
  RELOAD_CONFIRM_STORAGE_KEY,
  SYNC_SESSION_STORAGE_KEY,
  createArcadeEngineSyncManager,
} from "../src/runtime/arcade-engine-sync.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let assertions = 0;
function check(condition, message) {
  if (!condition) throw new Error(message);
  assertions += 1;
}

function sha256Text(text) {
  return crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function makeManifest(commit, scenes, filesMap) {
  const files = {};
  for (const [name, content] of Object.entries(filesMap)) {
    files[name] = sha256Text(content);
  }
  return {
    repository: "https://github.com/nowimhere3/Arcade-Engine",
    ref: "main",
    commit,
    engineApiVersion: 1,
    syncedAt: "2026-12-03T21:30:00.000Z",
    sceneCount: scenes.length,
    scenes,
    files,
  };
}

function jsonResponse(data, status = 200) {
  const text = JSON.stringify(data);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => Buffer.from(text, "utf8"),
  };
}

function textResponse(text, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => Buffer.from(text, "utf8"),
  };
}

const installedUpstream = JSON.parse(
  fs.readFileSync(path.join(ROOT, "vendor", "arcade-engine", "UPSTREAM.json"), "utf8"),
);
const expandedScenes = [...installedUpstream.scenes, "gallery-sync-test-bonus"];
const installedFiles = { "engine.js": "// installed engine\n", "scene-library.js": "// installed registry\n" };
const expandedFiles = { ...installedFiles, "scene-library.js": "// expanded registry\n", "bonus-scene.js": "// bonus\n" };
const installedManifest = makeManifest(installedUpstream.commit, installedUpstream.scenes, installedFiles);
const expandedManifest = makeManifest("2ab391fd455511e60472762093f8c67ac95dee6e", expandedScenes, expandedFiles);

// 1. Auth required & credentials kept strictly in memory (never in sessionStorage)
{
  const storage = createMemoryStorage();
  const manager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    initialInstalledCount: installedManifest.sceneCount,
    fetch: async () => {
      throw new Error("Should not fetch without token");
    },
  });
  const res = await manager.startSync();
  check(res.phase === "needs-auth" && res.authPanelOpen, "Missing token prompts Owner Key panel");
  check(Object.keys(storage.dump()).length === 0, "No token persisted to sessionStorage");
}

// 2. Full update flow: sync_id correlation -> syncing -> applying -> live cache:reload + SHA-256 -> complete -> reload confirm
{
  const storage = createMemoryStorage();
  const phases = [];
  const cacheModesSeen = [];
  let dispatchedSyncId = null;
  let pollCount = 0;
  let deployChecks = 0;
  let reloaded = false;
  let liveManifest = installedManifest;

  const mockFetch = async (url, init = {}) => {
    if (url.endsWith("/vendor/arcade-engine/UPSTREAM.json") && !url.includes("github.com") && url.startsWith("./")) {
      return jsonResponse(liveManifest);
    }
    if (url.includes("/actions/workflows/sync-arcade-engine.yml/dispatches")) {
      check(init.headers.Authorization === "Bearer secret_pat_123", "Dispatch sends Bearer token");
      const body = JSON.parse(init.body);
      dispatchedSyncId = body.inputs.sync_id;
      check(body.ref === APPROVED_DEPLOY_BRANCH, "Dispatches approved deployment branch");
      return { ok: true, status: 204 };
    }
    if (url.includes("/actions/workflows/sync-arcade-engine.yml/runs")) {
      return jsonResponse({
        workflow_runs: [
          { id: 100, display_title: "Sync Arcade Engine [other-id]", html_url: "https://example.test/100" },
          { id: 101, display_title: `Sync Arcade Engine [${dispatchedSyncId}]`, html_url: "https://example.test/101" },
        ],
      });
    }
    if (url.endsWith("/actions/runs/101")) {
      pollCount += 1;
      return jsonResponse({
        id: 101,
        status: pollCount >= 3 ? "completed" : "in_progress",
        conclusion: pollCount >= 3 ? "success" : null,
        head_branch: APPROVED_DEPLOY_BRANCH,
        html_url: "https://example.test/101",
      });
    }
    if (url.endsWith("/actions/runs/101/jobs")) {
      return jsonResponse({
        jobs: [
          {
            name: "sync",
            status: pollCount >= 2 ? "completed" : "in_progress",
            conclusion: pollCount >= 2 ? "success" : null,
            steps: [{ name: "Already up to date", conclusion: "skipped" }],
          },
          {
            name: "deploy",
            status: pollCount >= 3 ? "completed" : pollCount >= 2 ? "in_progress" : "queued",
            conclusion: pollCount >= 3 ? "success" : null,
            steps: [],
          },
        ],
      });
    }
    if (url.includes("/contents/vendor/arcade-engine/UPSTREAM.json")) {
      return jsonResponse({
        content: Buffer.from(JSON.stringify(expandedManifest), "utf8").toString("base64"),
      });
    }
    if (url.startsWith("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/")) {
      cacheModesSeen.push(init.cache);
      const rel = url.replace("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/", "");
      if (rel === "UPSTREAM.json") {
        deployChecks += 1;
        // First check simulates brief CDN propagation lag before the expanded snapshot appears
        return jsonResponse(deployChecks === 1 ? installedManifest : expandedManifest);
      }
      return textResponse(expandedFiles[rel]);
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const manager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    fetch: mockFetch,
    sleep: async () => {},
    pollIntervalMs: 1,
    verifyIntervalMs: 1,
    initialInstalledCount: installedManifest.sceneCount,
    reload: () => {
      reloaded = true;
    },
  });
  await manager.loadInstalledUpstream();
  manager.subscribe((s) => phases.push(s.phase));

  const finalState = await manager.startSync({ token: "secret_pat_123" });
  check(finalState.phase === "complete", `Expected complete, got ${finalState.phase}: ${finalState.detail}`);
  check(finalState.message === `Sync complete — ${expandedManifest.sceneCount} animations available`, "Completion message includes new count");
  check(phases.includes("syncing") && phases.includes("applying"), "Exposed both syncing and applying states");
  check(deployChecks >= 2, "Waited for live deployed manifest to match expected commit");
  check(cacheModesSeen.every((c) => c === "reload"), "Used cache: reload for every deployed verification fetch");
  check(!JSON.stringify(storage.dump()).includes("secret_pat_123"), "Token never entered sessionStorage");

  manager.triggerReload();
  check(reloaded, "Reload Gallery triggers reload");

  // Simulate post-reload boot confirming the expanded registry is active
  liveManifest = expandedManifest;
  const managerAfterReload = createArcadeEngineSyncManager({
    sessionStorage: storage,
    fetch: mockFetch,
    initialInstalledCount: expandedManifest.sceneCount,
    initialScenes: expandedManifest.scenes,
  });
  const confirm = await managerAfterReload.confirmReloadIfPending({
    installedCount: expandedManifest.sceneCount,
    installedScenes: expandedManifest.scenes,
  });
  check(confirm?.confirmed === true, "Post-reload confirms the expanded library");
  check(managerAfterReload.getState().phase === "reloaded-confirmed", "State reflects reloaded confirmation");
}

// 3. Unchanged snapshot MUST NOT report "Already up to date" when deployment is stale or missing
{
  for (const scenario of ["missing-404", "stale-commit"]) {
    const storage = createMemoryStorage();
    const manager = createArcadeEngineSyncManager({
      sessionStorage: storage,
      sleep: async () => {},
      initialInstalledCount: installedManifest.sceneCount,
      fetch: async (url) => {
        if (url.startsWith("./vendor/arcade-engine/UPSTREAM.json")) return jsonResponse(installedManifest);
        if (url.includes("/dispatches")) return { ok: true, status: 204 };
        if (url.includes("/runs?")) {
          const idMatch = storage.getItem(SYNC_SESSION_STORAGE_KEY);
          const syncId = JSON.parse(idMatch).syncId;
          return jsonResponse({ workflow_runs: [{ id: 201, display_title: `[${syncId}]`, html_url: "https://example.test/201" }] });
        }
        if (url.endsWith("/actions/runs/201")) {
          return jsonResponse({ id: 201, status: "completed", conclusion: "success", head_branch: APPROVED_DEPLOY_BRANCH });
        }
        if (url.endsWith("/actions/runs/201/jobs")) {
          return jsonResponse({
            jobs: [{ name: "sync", status: "completed", conclusion: "success", steps: [{ name: "Already up to date", conclusion: "success" }] }],
          });
        }
        if (url.includes("/contents/vendor/arcade-engine/UPSTREAM.json")) {
          return jsonResponse({ content: Buffer.from(JSON.stringify(installedManifest), "utf8").toString("base64") });
        }
        if (url.endsWith("/UPSTREAM.json")) {
          if (scenario === "missing-404") return textResponse("Not Found", 404);
          return jsonResponse(makeManifest("0000000000000000000000000000000000000000", installedManifest.scenes, installedFiles));
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    await manager.loadInstalledUpstream();
    const res = await manager.startSync({ token: "pat" });
    check(res.phase === "failed", `Scenario ${scenario} must fail instead of reporting Already up to date`);
    check(res.detail.toLowerCase().includes("missing or stale"), `Scenario ${scenario} reports stale/missing reason`);
  }
}

// 4. Genuine "Already up to date" when both workflow and live deployed files match
{
  const storage = createMemoryStorage();
  const manager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    sleep: async () => {},
    initialInstalledCount: installedManifest.sceneCount,
    fetch: async (url) => {
      if (url.startsWith("./vendor/arcade-engine/UPSTREAM.json")) return jsonResponse(installedManifest);
      if (url.includes("/dispatches")) return { ok: true, status: 204 };
      if (url.includes("/runs?")) {
        const syncId = JSON.parse(storage.getItem(SYNC_SESSION_STORAGE_KEY)).syncId;
        return jsonResponse({ workflow_runs: [{ id: 301, display_title: `[${syncId}]`, html_url: "https://example.test/301" }] });
      }
      if (url.endsWith("/actions/runs/301")) {
        return jsonResponse({ id: 301, status: "completed", conclusion: "success", head_branch: APPROVED_DEPLOY_BRANCH });
      }
      if (url.endsWith("/actions/runs/301/jobs")) {
        return jsonResponse({
          jobs: [{ name: "sync", status: "completed", conclusion: "success", steps: [{ name: "Already up to date", conclusion: "success" }] }],
        });
      }
      if (url.includes("/contents/vendor/arcade-engine/UPSTREAM.json")) {
        return jsonResponse({ content: Buffer.from(JSON.stringify(installedManifest), "utf8").toString("base64") });
      }
      if (url.startsWith("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/")) {
        const rel = url.replace("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/", "");
        return rel === "UPSTREAM.json" ? jsonResponse(installedManifest) : textResponse(installedFiles[rel]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });
  await manager.loadInstalledUpstream();
  const res = await manager.startSync({ token: "pat" });
  check(res.phase === "up-to-date", "Genuine match reports Already up to date");
  check(res.message === `Already up to date (${installedManifest.sceneCount} animations)`, "Reports animation count when up to date");
}

// 5. Feature branch run must not report live deployment success
{
  const storage = createMemoryStorage();
  const manager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    targetBranch: "feature/arcade-engine-sync",
    sleep: async () => {},
    initialInstalledCount: installedManifest.sceneCount,
    fetch: async (url) => {
      if (url.includes("/dispatches")) return { ok: true, status: 204 };
      if (url.includes("/runs?")) {
        const syncId = JSON.parse(storage.getItem(SYNC_SESSION_STORAGE_KEY)).syncId;
        return jsonResponse({ workflow_runs: [{ id: 401, display_title: `[${syncId}]`, html_url: "https://example.test/401" }] });
      }
      if (url.endsWith("/actions/runs/401")) {
        return jsonResponse({ id: 401, status: "completed", conclusion: "success", head_branch: "feature/arcade-engine-sync" });
      }
      if (url.endsWith("/actions/runs/401/jobs")) {
        return jsonResponse({ jobs: [{ name: "sync", status: "completed", conclusion: "success", steps: [] }] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });
  const res = await manager.startSync({ token: "pat" });
  check(res.phase === "failed", "Non-approved branch cannot claim production sync completion");
  check(res.detail.includes(APPROVED_DEPLOY_BRANCH), "Error explains approved deployment branch restriction");
}

// 6. Failure messages (401 auth error, workflow step failure) and Retry recovery
{
  const storage = createMemoryStorage();
  let attempt = 0;
  const manager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    sleep: async () => {},
    initialInstalledCount: installedManifest.sceneCount,
    fetch: async (url) => {
      if (url.includes("/dispatches")) {
        attempt += 1;
        if (attempt === 1) return jsonResponse({ message: "Bad credentials" }, 401);
        return { ok: true, status: 204 };
      }
      if (url.includes("/runs?")) {
        const syncId = JSON.parse(storage.getItem(SYNC_SESSION_STORAGE_KEY)).syncId;
        return jsonResponse({ workflow_runs: [{ id: 501, display_title: `[${syncId}]`, html_url: "https://example.test/501" }] });
      }
      if (url.endsWith("/actions/runs/501")) {
        return jsonResponse({ id: 501, status: "completed", conclusion: "failure", head_branch: APPROVED_DEPLOY_BRANCH, html_url: "https://example.test/501" });
      }
      if (url.endsWith("/actions/runs/501/jobs")) {
        return jsonResponse({
          jobs: [{ name: "sync", status: "completed", conclusion: "failure", steps: [{ name: "Verify connector and Gallery contracts", conclusion: "failure" }] }],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });
  const fail1 = await manager.startSync({ token: "bad-token" });
  check(fail1.phase === "failed" && fail1.authPanelOpen, "401 prompts re-entering key");
  check(fail1.detail.includes("rejected or expired"), "401 message is user-friendly");

  manager.setOwnerToken("good-token");
  const fail2 = await manager.retry();
  check(fail2.phase === "failed", "Failed workflow job transitions to failed");
  check(fail2.detail.includes("Verify connector and Gallery contracts"), "Failed step name surfaced");
  check(fail2.runUrl === "https://example.test/501", "Failed state links to workflow run");
}

// 7. Interrupted mobile tab tracking resumes without credentials
{
  const storage = createMemoryStorage();
  storage.setItem(
    SYNC_SESSION_STORAGE_KEY,
    JSON.stringify({
      syncId: "sync-deadbeef",
      runId: 601,
      dispatched: true,
      targetBranch: APPROVED_DEPLOY_BRANCH,
      preSyncCommit: installedManifest.commit,
      runUrl: "https://example.test/601",
      phase: "applying",
      startedAt: Date.now(),
    }),
  );

  const resumedManager = createArcadeEngineSyncManager({
    sessionStorage: storage,
    sleep: async () => {},
    initialInstalledCount: installedManifest.sceneCount,
    fetch: async (url) => {
      if (url.endsWith("/actions/runs/601")) {
        return jsonResponse({ id: 601, status: "completed", conclusion: "success", head_branch: APPROVED_DEPLOY_BRANCH, html_url: "https://example.test/601" });
      }
      if (url.endsWith("/actions/runs/601/jobs")) {
        return jsonResponse({
          jobs: [
            { name: "sync", status: "completed", conclusion: "success", steps: [] },
            { name: "deploy", status: "completed", conclusion: "success", steps: [] },
          ],
        });
      }
      if (url.includes("/contents/vendor/arcade-engine/UPSTREAM.json")) {
        return jsonResponse({ content: Buffer.from(JSON.stringify(expandedManifest), "utf8").toString("base64") });
      }
      if (url.startsWith("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/")) {
        const rel = url.replace("https://nowimhere3.github.io/gallerytest/vendor/arcade-engine/", "");
        return rel === "UPSTREAM.json" ? jsonResponse(expandedManifest) : textResponse(expandedFiles[rel]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  const resumed = await resumedManager.resumeIfNeeded();
  check(resumed?.phase === "complete" && resumed.pendingSceneCount === expandedManifest.sceneCount, "Resumed sync completes cleanly without token");
  check(storage.getItem(SYNC_SESSION_STORAGE_KEY) === null, "In-flight session cleared after completion");
  check(Boolean(storage.getItem(RELOAD_CONFIRM_STORAGE_KEY)), "Reload handoff record saved");
}

// 8. GitHub Actions workflow contracts & credential/branch guards
{
  const deployYml = fs.readFileSync(path.join(ROOT, ".github", "workflows", "deploy-pages.yml"), "utf8");
  const syncYml = fs.readFileSync(path.join(ROOT, ".github", "workflows", "sync-arcade-engine.yml"), "utf8");
  check(deployYml.includes("refs/heads/feature/folder-favs"), "deploy-pages.yml restricts deployment to approved branch");
  check(!deployYml.includes("github.event_name == 'workflow_call'"), "deploy-pages.yml avoids broken workflow_call event_name check");
  check(deployYml.includes("inputs.target_ref == 'feature/folder-favs'"), "deploy-pages.yml enforces approved target_ref on workflow_call");
  check(deployYml.includes("ref: ${{ inputs.target_ref || github.ref_name }}"), "deploy-pages.yml checks out latest pushed branch tip");
  check(!deployYml.includes("feature/arcade-engine-sync"), "deploy-pages.yml does not deploy feature branch");
  check(syncYml.includes("secrets.ARCADE_ENGINE_READ_TOKEN"), "sync-arcade-engine.yml reads private token from Secrets");
  check(syncYml.includes("if: always()") && syncYml.includes("--unset-all"), "sync-arcade-engine.yml always clears ephemeral git auth");
  check(syncYml.includes("LIVE_UPSTREAM_URL"), "sync-arcade-engine.yml checks live deployment parity when repo unchanged");
  check(syncYml.includes("needs.sync.outputs.should_deploy == 'true' && github.ref == 'refs/heads/feature/folder-favs'"), "sync-arcade-engine.yml restricts deploy job to approved branch");
}

console.log(`arcade-engine sync: ${assertions} assertions passed`);
