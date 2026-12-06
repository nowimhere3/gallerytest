export const ARCADE_ORDER_SEQUENTIAL = "sequential";
export const ARCADE_ORDER_SHUFFLE = "shuffle";
export const ARCADE_ORDER_SERIES_SEQUENTIAL = "series-sequential";
export const ARCADE_ORDER_SERIES_SHUFFLE = "series-shuffle";
export const ARCADE_ORDER_SHUFFLE_PLUS_SERIES = "shuffle-plus-series";
export const DEFAULT_ARCADE_ANIMATION_ORDER = ARCADE_ORDER_SHUFFLE;

const ORDER_HELPERS = new Map([
  [ARCADE_ORDER_SEQUENTIAL, "Plays animations in library order."],
  [ARCADE_ORDER_SHUFFLE, "Plays each animation once before reshuffling."],
  [ARCADE_ORDER_SERIES_SEQUENTIAL, "Plays each series in episode order before moving on."],
  [ARCADE_ORDER_SERIES_SHUFFLE, "Shuffles series and their episodes. Each series plays through before the next one starts."],
  [ARCADE_ORDER_SHUFFLE_PLUS_SERIES, "Shuffles all animations. Picking any episode plays its whole series in order."],
]);

export function normalizeArcadeAnimationOrder(value) {
  // Both legacy shuffle modes now use the single no-repeat Shuffle option.
  return ORDER_HELPERS.has(value) ? value : DEFAULT_ARCADE_ANIMATION_ORDER;
}

export function getArcadeAnimationOrderHelper(order) {
  return ORDER_HELPERS.get(normalizeArcadeAnimationOrder(order));
}

export function renderArcadeAnimationOrderHelper(element, order) {
  element.textContent = getArcadeAnimationOrderHelper(order);
}

const SERIES_ALIASES = new Map([
  ["pirates-cove", "pirate"],
  ["the-samurai", "samurai"],
]);

function groupSeries(scenes) {
  const groups = new Map();
  for (const scene of scenes) {
    // Use optional authored metadata when available. Existing v1 scenes use
    // their stable slug, with a numeric suffix for later episodes.
    const numbered = /^(.*?)(?:-(?:episode|part))?-([1-9]\d*)$/.exec(scene.name);
    const base = numbered?.[1] ?? scene.name;
    const seriesId = scene.seriesId || SERIES_ALIASES.get(base) || base;
    const episode = Number.isSafeInteger(scene.episode) && scene.episode > 0
      ? scene.episode
      : Number(numbered?.[2] ?? 1);

    if (!groups.has(seriesId)) groups.set(seriesId, []);
    groups.get(seriesId).push({ scene, episode });
  }
  return Array.from(groups.values(), (episodes) =>
    episodes.sort((a, b) => a.episode - b.episode).map(({ scene }) => scene),
  );
}

function shuffle(items, random, previous = null) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (shuffled.length > 1 && shuffled[0] === previous) {
    const j = 1 + Math.floor(random() * (shuffled.length - 1));
    [shuffled[0], shuffled[j]] = [shuffled[j], shuffled[0]];
  }
  return shuffled;
}

function* playGroups(groups, order, random) {
  let previous = null;
  while (true) {
    const cycle = order === ARCADE_ORDER_SERIES_SEQUENTIAL ? groups : shuffle(groups, random, previous);
    for (const group of cycle) {
      yield* (order === ARCADE_ORDER_SERIES_SHUFFLE ? shuffle(group, random) : group);
      previous = group;
    }
  }
}

function* shuffleWithSeries(scenes, groups, random) {
  const episodesByScene = new Map();
  for (const group of groups) {
    for (const scene of group) episodesByScene.set(scene.name, group);
  }

  while (true) {
    const played = new Set();
    for (const scene of shuffle(scenes, random)) {
      if (played.has(scene.name)) continue;
      const episodes = episodesByScene.get(scene.name);
      yield* episodes;
      for (const episode of episodes) played.add(episode.name);
    }
  }
}

export function createArcadeSceneSelector({
  scenes,
  order: preference,
  random = Math.random,
  readIndex = () => 0,
  writeIndex = () => {},
}) {
  if (scenes.length === 0) return () => null;

  const order = normalizeArcadeAnimationOrder(preference);
  if (order === ARCADE_ORDER_SEQUENTIAL) {
    let index = readIndex();
    return () => {
      const scene = scenes[index];
      index = (index + 1) % scenes.length;
      writeIndex(index);
      return scene;
    };
  }

  const groups = order === ARCADE_ORDER_SHUFFLE ? scenes.map((scene) => [scene]) : groupSeries(scenes);
  const playback = order === ARCADE_ORDER_SHUFFLE_PLUS_SERIES
    ? shuffleWithSeries(scenes, groups, random)
    : playGroups(groups, order, random);
  return () => playback.next().value;
}
