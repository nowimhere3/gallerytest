import { MediaRuntime } from "../src/runtime/media-runtime.js";
import { installFakeIndexedDB } from "./lib/browser-test-env.mjs";
import {
  SHUFFLE_MODE_LOOP,
  SHUFFLE_MODE_TRUE_SHUFFLE,
} from "../src/runtime/shuffle-selector.js";

let assertions = 0;
function assert(condition, label) {
  if (!condition) throw new Error(label);
  assertions += 1;
}

let nextTimerId = 0;
const timers = new Map();
globalThis.window = {
  setTimeout(callback, delay) {
    const id = ++nextTimerId;
    timers.set(id, { callback, delay });
    return id;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
};

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeMedia(count, prefix = "scan") {
  return Array.from({ length: count }, (_, index) => {
    const kind = index % 3 === 1 ? "video" : "image";
    const ext = index % 3 === 0 ? "jpg" : index % 3 === 1 ? "mp4" : "gif";
    return {
      id: `${prefix}-${index}`,
      relativePath: `folder/media-${index}.${ext}`,
      name: `media-${index}.${ext}`,
      kind,
      mediaType: kind,
      url: `blob:${prefix}-${index}`,
      isFavorite: index % 5 === 0,
      isHidden: false,
      userTags: index % 4 === 0 ? ["summer"] : [],
    };
  });
}

function createTrueShuffleRuntime(items, seed = 42, source = "fsa:lib-1") {
  const runtime = new MediaRuntime({ random: seededRandom(seed) });
  runtime.setShuffle(true);
  runtime.setShuffleMode(SHUFFLE_MODE_TRUE_SHUFFLE);
  runtime.setShuffleSource(source);
  runtime.load(items);
  return runtime;
}

// 1. 4,100-item full cycle: zero repeats across photos, videos, and GIFs,
//    plus cycle-boundary non-repeat when Loop is ON.
{
  const items = makeMedia(4100);
  const runtime = createTrueShuffleRuntime(items, 9911);
  const seenKeys = new Set();
  const seenKinds = new Set();
  const seenExts = new Set();

  const recordCurrent = () => {
    const cur = runtime.getState().currentItem;
    assert(cur != null, "currentItem exists during 4,100-item cycle");
    seenKeys.add(cur.relativePath);
    seenKinds.add(cur.kind);
    seenExts.add(cur.name.split(".").pop());
  };

  recordCurrent();
  for (let step = 1; step < 4100; step += 1) {
    // Exercise preloading ahead without counting planned items as seen
    if (step % 250 === 0) runtime.getPlannedItems(6);
    runtime.next();
    recordCurrent();
  }

  assert(seenKeys.size === 4100, `4,100-item full cycle had zero repeats (got ${seenKeys.size})`);
  assert(seenKinds.has("image") && seenKinds.has("video"), "cycle includes both image and video");
  assert(seenExts.has("jpg") && seenExts.has("mp4") && seenExts.has("gif"), "cycle includes jpg, mp4, and gif");

  const lastOfCycle1 = runtime.getState().currentItem.relativePath;
  runtime.next();
  const firstOfCycle2 = runtime.getState().currentItem.relativePath;
  assert(firstOfCycle2 !== lastOfCycle1, "cycle boundary avoids immediate repeat when Loop is ON");
}

// 2. Loop OFF stops at cycle exhaustion; Loop ON resumes new cycle without immediate repeat.
{
  const items = makeMedia(5);
  const runtime = createTrueShuffleRuntime(items, 7);
  runtime.setLoop(false);
  runtime.play();

  const visited = [runtime.getState().currentItem.relativePath];
  for (let i = 0; i < 4; i += 1) {
    runtime.next();
    visited.push(runtime.getState().currentItem.relativePath);
  }
  assert(new Set(visited).size === 5, "Loop OFF visits all 5 items once");
  assert(runtime.getState().isPlaying === true, "still playing on the 5th item before advancing past end");

  const lastBeforeExhaustion = runtime.getState().currentItem.relativePath;
  runtime.next();
  assert(runtime.getState().isPlaying === false, "Loop OFF stops playback upon cycle exhaustion");
  assert(runtime.getState().currentItem.relativePath === lastBeforeExhaustion, "Loop OFF stays on last item at exhaustion");

  runtime.setLoop(true);
  runtime.next();
  assert(runtime.getState().currentItem.relativePath !== lastBeforeExhaustion, "enabling Loop resumes with a non-repeating pick");
}

// 3. Next / Previous / Next replays history without changing remaining unseen pool.
{
  const items = makeMedia(6);
  const runtime = createTrueShuffleRuntime(items, 123);
  const first = runtime.getState().currentItem.relativePath;
  runtime.next();
  const second = runtime.getState().currentItem.relativePath;
  runtime.next();
  const third = runtime.getState().currentItem.relativePath;

  runtime.previous();
  assert(runtime.getState().currentItem.relativePath === second, "Previous steps back to second item");
  runtime.previous();
  assert(runtime.getState().currentItem.relativePath === first, "Previous steps back to first item");
  runtime.next();
  assert(runtime.getState().currentItem.relativePath === second, "Next replays forward history to second");
  runtime.next();
  assert(runtime.getState().currentItem.relativePath === third, "Next replays forward history to third");

  const fullVisited = new Set([first, second, third]);
  for (let i = 0; i < 3; i += 1) {
    runtime.next();
    fullVisited.add(runtime.getState().currentItem.relativePath);
  }
  assert(fullVisited.size === 6, "history replay did not drop or repeat remaining unseen items");
}

// 4. Preloading does NOT count as seen; manual gallery jump DOES count as seen.
{
  const items = makeMedia(5);
  const runtime = createTrueShuffleRuntime(items, 55);
  runtime.setLoop(false);
  const start = runtime.getState().currentItem;

  const planned = runtime.getPlannedItems(4);
  assert(planned.length === 4, "planned ahead 4 items");

  // Jump manually to an unvisited item NOT at the start of planned if possible,
  // or verify planned items still appear later when Loop OFF runs to exhaustion.
  const jumpTargetIndex = items.findIndex((it) => it.relativePath !== start.relativePath && it.relativePath !== planned[0].relativePath);
  runtime.setCurrentIndex(jumpTargetIndex);
  const manualPick = runtime.getState().currentItem.relativePath;

  const seen = new Set([start.relativePath, manualPick]);
  for (let i = 0; i < 3; i += 1) {
    runtime.next();
    seen.add(runtime.getState().currentItem.relativePath);
  }
  assert(seen.size === 5, "all 5 items (including previously planned and manually jumped) complete once with no repeats");

  // Next after exhaustion must stop because manual jump counted as seen
  runtime.play();
  runtime.next();
  assert(runtime.getState().isPlaying === false, "manual jump counted as seen so cycle finishes at 5");
}

// 5. Favorites, tags, hiding/unhiding, filter changes, and same-source reloads preserve seen history.
{
  const items1 = makeMedia(8, "scan1");
  const runtime = createTrueShuffleRuntime(items1, 314);
  runtime.setLoop(false);

  const visited = new Set([runtime.getState().currentItem.relativePath]);
  runtime.next();
  visited.add(runtime.getState().currentItem.relativePath);
  runtime.next();
  visited.add(runtime.getState().currentItem.relativePath);

  // Favorite & tag change causes same-source reload with new scan IDs
  const currentRel = runtime.getState().currentItem.relativePath;
  const items2 = makeMedia(8, "scan2");
  const preservedItem = items2.find((it) => it.relativePath === currentRel);
  preservedItem.isFavorite = true;
  preservedItem.userTags = ["new-tag"];
  runtime.load(items2, { preserveId: preservedItem.id });
  assert(runtime.getState().currentItem.relativePath === currentRel, "same-source reload preserves current item");

  // Hide an unseen item, then filter reload, then unhide it
  const hiddenTarget = items2.find((it) => !visited.has(it.relativePath));
  hiddenTarget.isHidden = true;

  // Subset filter (simulate Favorites/Tag filter) then restore full list
  const subset = items2.filter((it) => !visited.has(it.relativePath) && !it.isHidden);
  runtime.load(subset);
  visited.add(runtime.getState().currentItem.relativePath);

  // Restore full list with unhide
  const items3 = makeMedia(8, "scan3");
  runtime.load(items3);
  visited.add(runtime.getState().currentItem.relativePath);

  // Advance until Loop OFF stops
  runtime.play();
  for (let i = 0; i < 10 && runtime.getState().isPlaying; i += 1) {
    runtime.next();
    visited.add(runtime.getState().currentItem.relativePath);
  }
  assert(visited.size === 8, `seen history survived reload/filter/hide/unhide and finished all 8 items (got ${visited.size})`);
}

// 6. Added and removed media: added files enter current cycle; removed files do not break playback.
{
  const items = makeMedia(4, "base");
  const runtime = createTrueShuffleRuntime(items, 88);
  runtime.setLoop(false);
  const visited = new Set([runtime.getState().currentItem.relativePath]);

  runtime.next();
  visited.add(runtime.getState().currentItem.relativePath);

  // Remove the current item via removeItemById
  const removedId = runtime.getState().currentItem.id;
  assert(runtime.removeItemById(removedId) === true, "removeItemById succeeds for current item");
  visited.add(runtime.getState().currentItem.relativePath);

  // Add a brand new file via same-source reload
  const withAdded = makeMedia(5, "base-plus").filter((it) => it.relativePath !== `folder/media-${removedId.split("-")[1]}.${removedId.endsWith("1") ? "mp4" : "jpg"}`);
  runtime.load(withAdded);
  visited.add(runtime.getState().currentItem.relativePath);

  runtime.play();
  for (let i = 0; i < 10 && runtime.getState().isPlaying; i += 1) {
    runtime.next();
    visited.add(runtime.getState().currentItem.relativePath);
  }
  assert(visited.has("folder/media-4.mp4"), "newly added file joined the active cycle without resetting prior seen items");
}

// 7. New browsing session / new source gives fresh shuffle history.
{
  const itemsA = makeMedia(3, "a");
  const runtime = createTrueShuffleRuntime(itemsA, 21, "fsa:folder-a");
  runtime.setLoop(false);
  runtime.next();
  runtime.next();

  // Switch to new source
  runtime.setShuffleSource("fsa:folder-b");
  const itemsB = makeMedia(3, "b");
  runtime.load(itemsB);
  const visitedB = new Set([runtime.getState().currentItem.relativePath]);
  runtime.next();
  visitedB.add(runtime.getState().currentItem.relativePath);
  runtime.next();
  visitedB.add(runtime.getState().currentItem.relativePath);
  assert(visitedB.size === 3, "new source gets fresh shuffle history");
}

// 8. Preferences default to True Shuffle (including unexplicit legacy records),
//    and explicit Legacy Shuffle / True Shuffle selections persist round-trip.
{
  const env = installFakeIndexedDB();
  const Preferences = await import("../src/storage/app-preferences.js");
  let prefs = await Preferences.loadPreferences();
  assert(prefs.playback.shuffleMode === SHUFFLE_MODE_TRUE_SHUFFLE, "default shuffleMode is true-shuffle");

  // Simulate an existing user record from before the dropdown existed (no shuffleModeExplicit)
  await Preferences.savePlaybackPreferences({ intervalSeconds: 9 });
  prefs = await Preferences.loadPreferences();
  assert(prefs.playback.shuffleMode === SHUFFLE_MODE_TRUE_SHUFFLE, "sibling playback save keeps true-shuffle default");

  await Preferences.savePlaybackPreferences({ shuffleMode: SHUFFLE_MODE_LOOP });
  prefs = await Preferences.loadPreferences();
  assert(prefs.playback.shuffleMode === SHUFFLE_MODE_LOOP, "explicit Legacy Shuffle persists across reload");

  await Preferences.savePlaybackPreferences({ shuffleMode: SHUFFLE_MODE_TRUE_SHUFFLE });
  prefs = await Preferences.loadPreferences();
  assert(prefs.playback.shuffleMode === SHUFFLE_MODE_TRUE_SHUFFLE, "explicit True Shuffle persists across reload");

  // Verify disabling master Shuffle disables whichever mode is active
  const rt = createTrueShuffleRuntime(makeMedia(4), 11);
  rt.setShuffle(false);
  assert(rt.usesTrueShuffle === false, "master Shuffle off disables True Shuffle");
  rt.setShuffle(true);
  assert(rt.usesTrueShuffle === true, "master Shuffle on re-enables True Shuffle");
  void env;
}

console.log(`true shuffle: ${assertions} assertions passed`);
