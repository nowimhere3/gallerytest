// [ARCADE-ENGINE-SYNC]
// On-demand Arcade-Engine synchronization client and state machine.
// Security invariants:
//   - Owner credentials (GitHub Actions dispatch PAT) live ONLY in memory in
//     this module's closure and are never written to IndexedDB, localStorage,
//     sessionStorage, or URLs.
//   - The private Arcade-Engine read token never leaves GitHub Actions Secrets.
//   - Production deployment is restricted to APPROVED_DEPLOY_BRANCH; feature
//     branch runs never claim live deployment succeeded.
//   - Completion ("complete" or "up-to-date") is reported ONLY after fetching
//     and SHA-256 verifying UPSTREAM.json and every runtime module from the
//     deployed site with `{ cache: "reload" }`.

export const DEFAULT_REPO_OWNER = "nowimhere3";
export const DEFAULT_REPO_NAME = "gallerytest";
export const DEFAULT_WORKFLOW_FILE = "sync-arcade-engine.yml";
export const DEFAULT_ENGINE_REF = "main";
export const APPROVED_DEPLOY_BRANCH = "feature/folder-favs";
export const DEFAULT_DEPLOYED_BASE_URL = "https://nowimhere3.github.io/gallerytest/";

export const SYNC_SESSION_STORAGE_KEY = "bg-arcade-engine-sync-inflight";
export const RELOAD_CONFIRM_STORAGE_KEY = "bg-arcade-engine-sync-reload-confirm";

const SYNC_STAGES_IN_FLIGHT = new Set(["syncing", "applying"]);
const MAX_INFLIGHT_AGE_MS = 20 * 60 * 1000;
const DEFAULT_RUN_DISCOVERY_TIMEOUT_MS = 45 * 1000;
const DEFAULT_WORKFLOW_TIMEOUT_MS = 8 * 60 * 1000;
const DEFAULT_DEPLOY_VERIFY_TIMEOUT_MS = 90 * 1000;

function randomHex(bytes = 4) {
  const arr = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function decodeBase64Utf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (typeof globalThis.atob === "function") {
    const binary = globalThis.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(clean, "base64").toString("utf8");
}

async function sha256Hex(arrayBuffer, cryptoObj = globalThis.crypto) {
  if (!cryptoObj?.subtle?.digest) {
    throw new Error("Browser Web Crypto SHA-256 verification is unavailable in this context.");
  }
  const digest = await cryptoObj.subtle.digest("SHA-256", arrayBuffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function resolveDeployedBaseUrl(locationObj = globalThis.location, overrideUrl = null) {
  if (overrideUrl) return overrideUrl.endsWith("/") ? overrideUrl : `${overrideUrl}/`;
  if (!locationObj?.origin || !locationObj?.pathname) return DEFAULT_DEPLOYED_BASE_URL;
  const host = String(locationObj.hostname || "").toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]" || locationObj.protocol === "file:") {
    return DEFAULT_DEPLOYED_BASE_URL;
  }
  const dir = locationObj.pathname.endsWith("/")
    ? locationObj.pathname
    : locationObj.pathname.slice(0, locationObj.pathname.lastIndexOf("/") + 1);
  return `${locationObj.origin}${dir}`;
}

export function isLocalPreviewOrigin(locationObj = globalThis.location) {
  const host = String(locationObj?.hostname || "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || locationObj?.protocol === "file:";
}

export function formatSyncTimestamp(isoString) {
  if (!isoString) return "Unknown";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Unknown";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function findFailedStepName(jobs = []) {
  for (const job of jobs) {
    if (job?.conclusion === "failure" || job?.conclusion === "cancelled" || job?.conclusion === "timed_out") {
      const failedStep = (job.steps || []).find(
        (step) => step.conclusion === "failure" || step.conclusion === "cancelled" || step.conclusion === "timed_out",
      );
      if (failedStep?.name) return `${job.name}: ${failedStep.name}`;
      if (job.name) return `${job.name} (${job.conclusion})`;
    }
  }
  return null;
}

function defaultStorageRead(storage, key) {
  try {
    if (!storage) return null;
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function defaultStorageWrite(storage, key, value) {
  try {
    if (!storage) return;
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage failures in private browsing modes must never break sync.
  }
}

export function formatSyncError(error, context = {}) {
  const message = String(error?.message || error || "Sync failed.");
  const status = error?.status;
  if (status === 401) {
    return "Owner key was rejected or expired. Enter a valid GitHub token and retry.";
  }
  if (status === 403) {
    if (message.toLowerCase().includes("rate limit")) {
      return "GitHub API rate limit reached while checking status. Wait a moment or enter an owner key and retry.";
    }
    return "Owner key lacks Actions (Read & write) permission for this repository.";
  }
  if (status === 404) {
    return `Sync workflow '${context.workflowFile || DEFAULT_WORKFLOW_FILE}' was not found on GitHub. Ensure the workflow is committed on the default branch.`;
  }
  if (status === 422) {
    return `GitHub rejected the sync request for branch '${context.targetBranch || APPROVED_DEPLOY_BRANCH}'.`;
  }
  if (error?.name === "TypeError" && /fetch|network/i.test(message)) {
    return "Network error reaching GitHub or the deployed site. Check your connection and retry.";
  }
  return message;
}

export function createArcadeEngineSyncManager(options = {}) {
  const owner = options.owner || DEFAULT_REPO_OWNER;
  const repo = options.repo || DEFAULT_REPO_NAME;
  const workflowFile = options.workflowFile || DEFAULT_WORKFLOW_FILE;
  const approvedDeployBranch = options.approvedDeployBranch || APPROVED_DEPLOY_BRANCH;
  const targetBranch = options.targetBranch || approvedDeployBranch;
  const engineRef = options.engineRef || DEFAULT_ENGINE_REF;
  const apiBaseUrl = (options.apiBaseUrl || "https://api.github.com").replace(/\/+$/, "");
  const fetchFn = options.fetch || globalThis.fetch.bind(globalThis);
  const cryptoObj = options.crypto || globalThis.crypto;
  const locationObj = options.location || globalThis.location;
  const sessionStorageObj = options.sessionStorage ?? globalThis.sessionStorage ?? null;
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const nowFn = options.now || (() => Date.now());
  const pollIntervalMs = options.pollIntervalMs ?? 3000;
  const verifyIntervalMs = options.verifyIntervalMs ?? 4000;
  const runDiscoveryTimeoutMs = options.runDiscoveryTimeoutMs ?? DEFAULT_RUN_DISCOVERY_TIMEOUT_MS;
  const workflowTimeoutMs = options.workflowTimeoutMs ?? DEFAULT_WORKFLOW_TIMEOUT_MS;
  const deployVerifyTimeoutMs = options.deployVerifyTimeoutMs ?? DEFAULT_DEPLOY_VERIFY_TIMEOUT_MS;
  const deployedBaseUrlOverride = options.deployedBaseUrl || null;
  const reloadFn = options.reload || (() => globalThis.location?.reload?.());

  // Strictly in-memory credential storage; never persisted to browser storage.
  let ownerToken = "";
  let activeRunGeneration = 0;

  let state = {
    phase: "idle", // idle | needs-auth | syncing | applying | complete | up-to-date | reloaded-confirmed | failed
    installedCount: Number(options.initialInstalledCount) || 0,
    installedScenes: Array.isArray(options.initialScenes) ? [...options.initialScenes] : [],
    lastSyncedAt: null,
    installedCommit: null,
    message: "",
    detail: "",
    runUrl: null,
    pendingCommit: null,
    pendingSceneCount: null,
    hasToken: false,
    authPanelOpen: false,
    localPreview: isLocalPreviewOrigin(locationObj),
  };

  const listeners = new Set();
  function emit() {
    const snapshot = getState();
    for (const fn of listeners) fn(snapshot);
  }

  function setState(patch) {
    state = { ...state, ...patch, hasToken: Boolean(ownerToken) };
    emit();
  }

  function getState() {
    return { ...state, installedScenes: [...state.installedScenes], hasToken: Boolean(ownerToken) };
  }

  function subscribe(fn) {
    listeners.add(fn);
    fn(getState());
    return () => listeners.delete(fn);
  }

  function setOwnerToken(token) {
    ownerToken = String(token || "").trim();
    setState({ hasToken: Boolean(ownerToken) });
  }

  function clearOwnerToken() {
    ownerToken = "";
    setState({
      hasToken: false,
      authPanelOpen: false,
    });
  }

  function openAuthPanel() {
    setState({ authPanelOpen: true });
  }

  function closeAuthPanel() {
    setState({
      authPanelOpen: false,
      phase: state.phase === "needs-auth" ? "idle" : state.phase,
    });
  }

  async function githubRequest(path, { method = "GET", body = null, requireAuth = false } = {}) {
    if (requireAuth && !ownerToken) {
      const err = new Error("Owner key is required to dispatch a sync.");
      err.code = "NO_TOKEN";
      throw err;
    }
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (ownerToken) headers.Authorization = `Bearer ${ownerToken}`;
    if (body !== null) headers["Content-Type"] = "application/json";

    const res = await fetchFn(`${apiBaseUrl}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });

    if (!res.ok) {
      let apiMsg = `GitHub API returned HTTP ${res.status}.`;
      try {
        const data = await res.json();
        if (data?.message) apiMsg = data.message;
      } catch {
        // Ignore non-JSON error bodies.
      }
      const err = new Error(apiMsg);
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async function loadInstalledUpstream() {
    const manifestUrl = options.localUpstreamUrl || "./vendor/arcade-engine/UPSTREAM.json";
    try {
      const res = await fetchFn(manifestUrl, { cache: "no-store" });
      if (!res.ok) return null;
      const manifest = await res.json();
      setState({
        lastSyncedAt: manifest.syncedAt || null,
        installedCommit: manifest.commit || null,
        installedCount: state.installedCount || Number(manifest.sceneCount) || 0,
        installedScenes: state.installedScenes.length ? state.installedScenes : manifest.scenes || [],
      });
      return manifest;
    } catch {
      return null;
    }
  }

  function saveInFlightSession(record) {
    defaultStorageWrite(sessionStorageObj, SYNC_SESSION_STORAGE_KEY, record);
  }

  function clearInFlightSession() {
    defaultStorageWrite(sessionStorageObj, SYNC_SESSION_STORAGE_KEY, null);
  }

  async function dispatchWorkflow(syncId) {
    await githubRequest(`/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`, {
      method: "POST",
      requireAuth: true,
      body: {
        ref: targetBranch,
        inputs: {
          sync_id: syncId,
          engine_ref: engineRef,
        },
      },
    });
  }

  async function findRunBySyncId(syncId, generation) {
    const deadline = nowFn() + runDiscoveryTimeoutMs;
    while (nowFn() <= deadline) {
      if (generation !== activeRunGeneration) return null;
      const data = await githubRequest(
        `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?event=workflow_dispatch&per_page=15`,
      );
      const runs = Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
      const matched = runs.find(
        (run) =>
          (typeof run.display_title === "string" && run.display_title.includes(syncId)) ||
          (typeof run.name === "string" && run.name.includes(syncId)),
      );
      if (matched) return matched;
      await sleep(pollIntervalMs);
    }
    throw new Error("Timed out waiting for GitHub Actions to register the sync run.");
  }

  async function pollRunUntilComplete(runId, sessionRecord, generation) {
    const deadline = nowFn() + workflowTimeoutMs;
    while (nowFn() <= deadline) {
      if (generation !== activeRunGeneration) return null;
      const run = await githubRequest(`/repos/${owner}/${repo}/actions/runs/${runId}`);
      const jobsResp = await githubRequest(`/repos/${owner}/${repo}/actions/runs/${runId}/jobs`);
      const jobs = Array.isArray(jobsResp?.jobs) ? jobsResp.jobs : [];

      const syncJob = jobs.find((j) => j.name === "sync") || jobs[0] || null;
      const deployJob = jobs.find((j) => j.name === "deploy") || null;

      if (run.status !== "completed") {
        const nextPhase =
          syncJob?.status === "completed" && syncJob.conclusion === "success" && deployJob
            ? "applying"
            : "syncing";
        const detail =
          nextPhase === "applying"
            ? "Applying update to GitHub Pages…"
            : "Syncing and validating Arcade-Engine snapshot…";
        saveInFlightSession({ ...sessionRecord, runId, runUrl: run.html_url || sessionRecord.runUrl, phase: nextPhase });
        setState({
          phase: nextPhase,
          message: nextPhase === "applying" ? "Applying update…" : "Syncing with Arcade-Engine…",
          detail,
          runUrl: run.html_url || state.runUrl,
        });
        await sleep(pollIntervalMs);
        continue;
      }

      if (run.conclusion !== "success") {
        const stepReason = findFailedStepName(jobs);
        const err = new Error(
          stepReason
            ? `Workflow failed at "${stepReason}".`
            : `Workflow ended with status "${run.conclusion || "failure"}".`,
        );
        err.runUrl = run.html_url || null;
        throw err;
      }

      if (run.head_branch && run.head_branch !== approvedDeployBranch) {
        const err = new Error(
          `Workflow ran on '${run.head_branch}', not the approved deployment branch '${approvedDeployBranch}'. Live site was not updated.`,
        );
        err.runUrl = run.html_url || null;
        throw err;
      }

      const alreadyUpToDateStep = (syncJob?.steps || []).find((s) => s.name === "Already up to date");
      const workflowSawNoChange = alreadyUpToDateStep?.conclusion === "success";
      return {
        run,
        jobs,
        workflowSawNoChange,
      };
    }
    throw new Error("Timed out waiting for the Arcade-Engine sync workflow to complete.");
  }

  async function readBranchUpstreamManifest() {
    const data = await githubRequest(
      `/repos/${owner}/${repo}/contents/vendor/arcade-engine/UPSTREAM.json?ref=${encodeURIComponent(targetBranch)}`,
    );
    if (!data?.content) {
      throw new Error("Repository is missing vendor/arcade-engine/UPSTREAM.json.");
    }
    const manifest = JSON.parse(decodeBase64Utf8(data.content));
    if (!manifest?.commit || !manifest?.files || typeof manifest.files !== "object") {
      throw new Error("Repository UPSTREAM.json manifest is invalid.");
    }
    return manifest;
  }

  async function verifyLiveDeployment(expectedManifest, { allowRetry = true, generation }) {
    const deployedBase = resolveDeployedBaseUrl(locationObj, deployedBaseUrlOverride);
    const engineUrlBase = `${deployedBase}vendor/arcade-engine/`;
    const deadline = allowRetry ? nowFn() + deployVerifyTimeoutMs : nowFn();
    let lastReason = "Deployed UPSTREAM.json was not reachable.";

    while (true) {
      if (generation !== activeRunGeneration) return null;
      try {
        const upstreamRes = await fetchFn(`${engineUrlBase}UPSTREAM.json`, { cache: "reload" });
        if (!upstreamRes.ok) {
          lastReason = `Deployed UPSTREAM.json returned HTTP ${upstreamRes.status}.`;
        } else {
          const liveManifest = await upstreamRes.json();
          if (liveManifest.commit !== expectedManifest.commit) {
            lastReason = `Deployed site is serving commit ${(liveManifest.commit || "unknown").slice(0, 7)}, expected ${expectedManifest.commit.slice(0, 7)}.`;
          } else if (
            liveManifest.sceneCount !== expectedManifest.sceneCount ||
            JSON.stringify(liveManifest.files) !== JSON.stringify(expectedManifest.files)
          ) {
            lastReason = "Deployed UPSTREAM.json file manifest does not match repository revision.";
          } else {
            const entries = Object.entries(expectedManifest.files);
            const checks = await Promise.all(
              entries.map(async ([rel, expectedSha]) => {
                const fileRes = await fetchFn(`${engineUrlBase}${rel}`, { cache: "reload" });
                if (!fileRes.ok) {
                  return `${rel} returned HTTP ${fileRes.status}`;
                }
                const buf = await fileRes.arrayBuffer();
                const actualSha = await sha256Hex(buf, cryptoObj);
                if (actualSha !== expectedSha) {
                  return `${rel} hash mismatch (expected ${expectedSha.slice(0, 8)}, got ${actualSha.slice(0, 8)})`;
                }
                return null;
              }),
            );
            const firstProblem = checks.find(Boolean);
            if (!firstProblem) {
              return liveManifest;
            }
            lastReason = `Deployed runtime verification failed: ${firstProblem}.`;
          }
        }
      } catch (err) {
        lastReason = `Could not verify deployed site: ${err?.message || err}`;
      }

      if (!allowRetry || nowFn() >= deadline) {
        throw new Error(lastReason);
      }
      await sleep(verifyIntervalMs);
    }
  }

  async function executeSyncFlow(
    { syncId, runId = null, alreadyDispatched = false, preSyncCommit = null, existingRunUrl = null },
    generation,
  ) {
    const sessionRecord = {
      syncId,
      runId,
      dispatched: Boolean(runId || alreadyDispatched),
      targetBranch,
      preSyncCommit,
      runUrl: existingRunUrl,
      phase: "syncing",
      startedAt: nowFn(),
    };
    saveInFlightSession(sessionRecord);

    try {
      let resolvedRunId = runId;
      let runUrl = existingRunUrl;

      if (!resolvedRunId) {
        setState({
          phase: "syncing",
          message: "Syncing with Arcade-Engine…",
          detail: alreadyDispatched
            ? "Locating active GitHub Actions sync run…"
            : "Dispatching GitHub Actions sync workflow…",
          runUrl: existingRunUrl,
          authPanelOpen: false,
        });
        if (!alreadyDispatched) {
          await dispatchWorkflow(syncId);
          sessionRecord.dispatched = true;
          saveInFlightSession(sessionRecord);
        }
        const run = await findRunBySyncId(syncId, generation);
        if (!run || generation !== activeRunGeneration) return getState();
        resolvedRunId = run.id;
        runUrl = run.html_url || null;
        sessionRecord.runId = resolvedRunId;
        sessionRecord.runUrl = runUrl;
        saveInFlightSession(sessionRecord);
      }

      const completion = await pollRunUntilComplete(resolvedRunId, sessionRecord, generation);
      if (!completion || generation !== activeRunGeneration) return getState();

      const { run, workflowSawNoChange } = completion;
      runUrl = run.html_url || runUrl;

      setState({
        phase: "applying",
        message: "Applying update…",
        detail: "Verifying deployed animation library on GitHub Pages…",
        runUrl,
      });
      saveInFlightSession({ ...sessionRecord, phase: "applying", runUrl });

      if (targetBranch !== approvedDeployBranch) {
        const err = new Error(
          `Target branch '${targetBranch}' is not the approved deployment branch '${approvedDeployBranch}'. Live deployment verification cannot pass for unapproved branches.`,
        );
        err.runUrl = runUrl;
        throw err;
      }

      const expectedManifest = await readBranchUpstreamManifest();
      if (generation !== activeRunGeneration) return getState();

      // Even if the repo snapshot was unchanged, verify live site parity before reporting up-to-date.
      let liveManifest;
      try {
        liveManifest = await verifyLiveDeployment(expectedManifest, {
          allowRetry: !workflowSawNoChange,
          generation,
        });
      } catch (verifyErr) {
        verifyErr.runUrl = runUrl;
        if (workflowSawNoChange) {
          const staleErr = new Error(
            `Repository is at ${expectedManifest.commit.slice(0, 7)}, but the deployed site is missing or stale: ${verifyErr.message}`,
          );
          staleErr.runUrl = runUrl;
          throw staleErr;
        }
        throw verifyErr;
      }

      if (!liveManifest || generation !== activeRunGeneration) return getState();

      clearInFlightSession();

      const genuinelyUpToDate =
        workflowSawNoChange &&
        preSyncCommit &&
        preSyncCommit === expectedManifest.commit &&
        state.installedCount === expectedManifest.sceneCount;

      if (genuinelyUpToDate) {
        setState({
          phase: "up-to-date",
          message: `Already up to date (${expectedManifest.sceneCount} animations)`,
          detail: `Verified live deployment at commit ${expectedManifest.commit.slice(0, 7)}.`,
          lastSyncedAt: liveManifest.syncedAt || state.lastSyncedAt,
          installedCommit: liveManifest.commit,
          runUrl,
          pendingCommit: null,
          pendingSceneCount: null,
        });
      } else {
        defaultStorageWrite(sessionStorageObj, RELOAD_CONFIRM_STORAGE_KEY, {
          expectedCommit: expectedManifest.commit,
          expectedSceneCount: expectedManifest.sceneCount,
          expectedScenes: expectedManifest.scenes || [],
          syncedAt: expectedManifest.syncedAt || null,
          syncId,
        });
        setState({
          phase: "complete",
          message: `Sync complete — ${expectedManifest.sceneCount} animations available`,
          detail: `Verified commit ${expectedManifest.commit.slice(0, 7)} on GitHub Pages. Reload Gallery to activate.`,
          lastSyncedAt: liveManifest.syncedAt || state.lastSyncedAt,
          pendingCommit: expectedManifest.commit,
          pendingSceneCount: expectedManifest.sceneCount,
          runUrl,
        });
      }
      return getState();
    } catch (error) {
      if (generation !== activeRunGeneration) return getState();
      clearInFlightSession();
      const friendly = formatSyncError(error, { workflowFile, targetBranch });
      setState({
        phase: "failed",
        message: "Sync failed",
        detail: friendly,
        runUrl: error?.runUrl || sessionRecord.runUrl || state.runUrl,
        authPanelOpen: error?.status === 401 || error?.status === 403 ? true : state.authPanelOpen,
      });
      return getState();
    }
  }

  async function startSync({ token } = {}) {
    if (SYNC_STAGES_IN_FLIGHT.has(state.phase)) return getState();
    if (typeof token === "string" && token.trim()) {
      ownerToken = token.trim();
    }
    if (!ownerToken) {
      setState({
        phase: "needs-auth",
        authPanelOpen: true,
        message: "Owner key required",
        detail: "Enter a scoped gallerytest Actions token (kept in memory for this tab only).",
      });
      return getState();
    }

    activeRunGeneration += 1;
    const generation = activeRunGeneration;
    const syncId = `sync-${randomHex(4)}`;
    const preSyncCommit = state.installedCommit;
    return executeSyncFlow({ syncId, preSyncCommit }, generation);
  }

  async function resumeIfNeeded() {
    const saved = defaultStorageRead(sessionStorageObj, SYNC_SESSION_STORAGE_KEY);
    if (!saved || !saved.syncId) return null;
    if (saved.startedAt && nowFn() - saved.startedAt > MAX_INFLIGHT_AGE_MS) {
      clearInFlightSession();
      return null;
    }
    if (!saved.runId && !saved.dispatched) {
      clearInFlightSession();
      return null;
    }
    activeRunGeneration += 1;
    const generation = activeRunGeneration;
    setState({
      phase: saved.phase === "applying" ? "applying" : "syncing",
      message: saved.phase === "applying" ? "Applying update…" : "Resuming sync status…",
      detail: "Reconnected to active GitHub Actions sync run…",
      runUrl: saved.runUrl || null,
    });
    return executeSyncFlow(
      {
        syncId: saved.syncId,
        runId: saved.runId || null,
        alreadyDispatched: Boolean(saved.dispatched),
        preSyncCommit: saved.preSyncCommit || state.installedCommit,
        existingRunUrl: saved.runUrl || null,
      },
      generation,
    );
  }

  async function confirmReloadIfPending({ installedCount = state.installedCount, installedScenes = state.installedScenes } = {}) {
    const pending = defaultStorageRead(sessionStorageObj, RELOAD_CONFIRM_STORAGE_KEY);
    if (!pending) return null;
    defaultStorageWrite(sessionStorageObj, RELOAD_CONFIRM_STORAGE_KEY, null);

    const manifest = await loadInstalledUpstream();
    const actualCommit = manifest?.commit || state.installedCommit;
    const countMatches = installedCount === pending.expectedSceneCount;
    const commitMatches = !pending.expectedCommit || actualCommit === pending.expectedCommit;

    if (countMatches && commitMatches) {
      setState({
        phase: "reloaded-confirmed",
        installedCount,
        installedScenes,
        installedCommit: actualCommit,
        lastSyncedAt: manifest?.syncedAt || pending.syncedAt || state.lastSyncedAt,
        message: `Gallery reloaded — ${installedCount} animations active`,
        detail: `Confirmed commit ${(actualCommit || "").slice(0, 7)} in active Gallery runtime.`,
        pendingCommit: null,
        pendingSceneCount: null,
      });
      return { confirmed: true, state: getState() };
    }

    setState({
      phase: "failed",
      installedCount,
      installedScenes,
      message: "Reload verification mismatch",
      detail: `Expected ${pending.expectedSceneCount} animations (${(pending.expectedCommit || "").slice(0, 7)}), but active runtime loaded ${installedCount} (${(actualCommit || "unknown").slice(0, 7)}). Retry or hard-refresh.`,
    });
    return { confirmed: false, state: getState() };
  }

  function triggerReload() {
    reloadFn();
  }

  return {
    getState,
    subscribe,
    setOwnerToken,
    clearOwnerToken,
    openAuthPanel,
    closeAuthPanel,
    loadInstalledUpstream,
    startSync,
    retry: () => startSync(),
    resumeIfNeeded,
    confirmReloadIfPending,
    triggerReload,
  };
}
