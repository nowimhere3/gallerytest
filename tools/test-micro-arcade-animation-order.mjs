import { readFileSync } from "node:fs";
import { installFakeIndexedDB } from "./lib/browser-test-env.mjs";
import {
  ARCADE_ORDER_SEQUENTIAL,
  ARCADE_ORDER_SERIES_SEQUENTIAL,
  ARCADE_ORDER_SERIES_SHUFFLE,
  ARCADE_ORDER_SHUFFLE,
  ARCADE_ORDER_SHUFFLE_PLUS_SERIES,
  createArcadeSceneSelector,
  getArcadeAnimationOrderHelper,
  renderArcadeAnimationOrderHelper,
} from "../src/runtime/micro-arcade-selector.js";

let assertions = 0;
function assert(condition, label) {
  if (!condition) throw new Error(label);
  assertions += 1;
}

function takeNames(next, count) {
  return Array.from({ length: count }, () => next().name);
}

function assertNames(actual, expected, label) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), label);
}

const scenes = [
  { name: "starfighter" },
  { name: "pirates-cove" },
  { name: "projector" },
  { name: "samurai" },
  { name: "deep-sea-diver" },
  { name: "ufo-abduction" },
  { name: "future-series-10" },
  { name: "starfighter-3" },
  { name: "pirate-2" },
  { name: "samurai-2" },
  { name: "deep-sea-diver-2" },
  { name: "ufo-abduction-2" },
  { name: "future-series-2" },
  { name: "starfighter-2" },
  { name: "starfighter-station" },
  { name: "launch", seriesId: "missions", episode: 2 },
  { name: "liftoff", seriesId: "missions", episode: 1 },
];
const series = [
  ["starfighter", "starfighter-2", "starfighter-3"],
  ["pirates-cove", "pirate-2"],
  ["projector"],
  ["samurai", "samurai-2"],
  ["deep-sea-diver", "deep-sea-diver-2"],
  ["ufo-abduction", "ufo-abduction-2"],
  ["future-series-2", "future-series-10"],
  ["starfighter-station"],
  ["liftoff", "launch"],
];
const libraryNames = scenes.map((scene) => scene.name);

let sequentialIndex = 1;
const nextSequential = createArcadeSceneSelector({
  scenes,
  order: ARCADE_ORDER_SEQUENTIAL,
  readIndex: () => sequentialIndex,
  writeIndex: (index) => { sequentialIndex = index; },
});
assertNames(takeNames(nextSequential, scenes.length), [...libraryNames.slice(1), libraryNames[0]], "Sequential resumes the saved index and wraps in library order");
assert(sequentialIndex === 1, "Sequential persists the next position");

const nextShuffled = createArcadeSceneSelector({ scenes, order: ARCADE_ORDER_SHUFFLE, random: () => 0 });
const firstCycle = takeNames(nextShuffled, scenes.length);
const secondCycle = takeNames(nextShuffled, scenes.length);
assertNames([...firstCycle].sort(), [...libraryNames].sort(), "Shuffle visits each scene once");
assertNames([...secondCycle].sort(), [...libraryNames].sort(), "Shuffle starts a full new cycle");
assert(firstCycle.at(-1) !== secondCycle[0], "Shuffle avoids an immediate repeat at the cycle boundary");

const nextSeries = createArcadeSceneSelector({ scenes, order: ARCADE_ORDER_SERIES_SEQUENTIAL });
assertNames(takeNames(nextSeries, scenes.length), series.flat(), "Series Sequential groups episodes and orders them numerically");
assert(nextSeries().name === "starfighter", "Series Sequential cycles back to the first series");

const nextShuffledSeries = createArcadeSceneSelector({ scenes, order: ARCADE_ORDER_SERIES_SHUFFLE, random: () => 0 });
const shuffledSeries = takeNames(nextShuffledSeries, scenes.length);
assertNames([...shuffledSeries].sort(), [...libraryNames].sort(), "Series Shuffle visits all scenes exactly once per cycle");
assert(shuffledSeries[0] !== series[0][0], "Series Shuffle shuffles the series order");
for (const episodes of series) {
  const indices = episodes.map((name) => shuffledSeries.indexOf(name)).sort((a, b) => a - b);
  assert(indices.at(-1) - indices[0] + 1 === episodes.length, "Series Shuffle completes a series before starting another");
}
const shuffledStarfighter = shuffledSeries.filter((name) => series[0].includes(name));
assert(shuffledStarfighter[0] !== series[0][0], "Series Shuffle also shuffles episodes within a series");
assert(createArcadeSceneSelector({ scenes: [] })() === null, "An empty registry has no next scene");
const nextStandalone = createArcadeSceneSelector({ scenes: [scenes[2]], order: ARCADE_ORDER_SERIES_SHUFFLE });
assertNames(takeNames(nextStandalone, 2), ["projector", "projector"], "A single standalone scene wraps safely");

const mixedPool = ["starfighter-3", "projector", "starfighter-2", "starfighter", "pirate-2", "pirates-cove"]
  .map((name) => scenes.find((scene) => scene.name === name));
const nextMixed = createArcadeSceneSelector({
  scenes: mixedPool,
  order: ARCADE_ORDER_SHUFFLE_PLUS_SERIES,
  random: () => 0.999,
});
const mixedCycle = ["starfighter", "starfighter-2", "starfighter-3", "projector", "pirates-cove", "pirate-2"];
assertNames(takeNames(nextMixed, mixedPool.length), mixedCycle, "A later episode triggers the full series, then shuffle resumes without replaying its episodes");
assertNames(takeNames(nextMixed, mixedPool.length), mixedCycle, "All episodes become eligible again in the next cycle");
const nextMixedShuffle = createArcadeSceneSelector({
  scenes: mixedPool,
  order: ARCADE_ORDER_SHUFFLE_PLUS_SERIES,
  random: () => 0,
});
assert(nextMixedShuffle().name === "projector", "The shuffled pool can select a standalone scene first");
assertNames(takeNames(nextMixedShuffle, 3), mixedCycle.slice(0, 3), "A standalone returns to the general pool");

const helper = { textContent: "" };
const orders = [ARCADE_ORDER_SEQUENTIAL, ARCADE_ORDER_SHUFFLE, ARCADE_ORDER_SERIES_SEQUENTIAL, ARCADE_ORDER_SERIES_SHUFFLE, ARCADE_ORDER_SHUFFLE_PLUS_SERIES];
const helpers = new Set();
for (const order of orders) {
  renderArcadeAnimationOrderHelper(helper, order);
  assert(helper.textContent === getArcadeAnimationOrderHelper(order), "Selection immediately updates the helper");
  helpers.add(helper.textContent);
}
assert(helpers.size === orders.length, "Each order has distinct helper text");

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert((html.match(/>Arcade animations</g) || []).length === 1, "UI has one Arcade animations heading");
assert(!html.includes('<h3 class="profile-sync-heading">Playback</h3>'), "Advanced Settings has no Playback heading");
const orderSelectMarkup = html.match(/<select id="arcade-animation-order-select"[\s\S]*?<\/select>/)?.[0] || "";
const optionValues = [...orderSelectMarkup.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]);
assertNames(optionValues, orders, "Animation order dropdown exposes the five supported modes");

installFakeIndexedDB();
const Preferences = await import("../src/storage/app-preferences.js");
let preferences = await Preferences.loadPreferences();
assert(preferences.microArcade.animationOrder === ARCADE_ORDER_SHUFFLE, "Animation order defaults to Shuffle");
const playbackBefore = { ...preferences.playback };
for (const order of orders) {
  await Preferences.saveMicroArcadePreferences({ animationOrder: order });
  preferences = await Preferences.loadPreferences();
  assert(preferences.microArcade.animationOrder === order, "Selected order persists");
}
for (const [stored, expected] of [
  [{ animationOrder: "true-random" }, ARCADE_ORDER_SHUFFLE],
  [{ animationOrder: "shuffle-loop" }, ARCADE_ORDER_SHUFFLE],
  [{ animationOrder: "invalid" }, ARCADE_ORDER_SHUFFLE],
  [{ animationOrder: undefined, shuffle: true }, ARCADE_ORDER_SHUFFLE],
  [{ animationOrder: undefined, shuffle: false }, ARCADE_ORDER_SEQUENTIAL],
]) {
  await Preferences.saveMicroArcadePreferences(stored);
  preferences = await Preferences.loadPreferences();
  assert(preferences.microArcade.animationOrder === expected, "Legacy and invalid values migrate to a supported order");
}
assert(JSON.stringify(preferences.playback) === JSON.stringify(playbackBefore), "Media Playback preferences are unaffected");

console.log("micro arcade animation order: " + assertions + " assertions passed");
