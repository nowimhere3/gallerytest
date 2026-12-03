// Canonical runtime order: the nine preserved originals, then the scenes
// authored here in their own modules.
import { ARCADE_SCENES } from './arcade-scenes.js';
import { PINBALL_PANIC_SCENE } from './pinball-panic.js';
import { MISSION_CONTROL_SCENE } from './mission-control.js';
import { THE_HACKER_SCENE } from './the-hacker.js';
import { BODHI_TREE_SCENE } from './bodhi-tree.js';
import { DRAGONS_LAIR_SCENE } from './dragons-lair.js';
import { PIRATES_COVE_SCENE } from './pirates-cove.js';
import { SAMURAI_SCENE } from './samurai.js';

export const SCENE_LIBRARY = Object.freeze([
  ...ARCADE_SCENES, PINBALL_PANIC_SCENE, MISSION_CONTROL_SCENE, THE_HACKER_SCENE, BODHI_TREE_SCENE,
  DRAGONS_LAIR_SCENE, PIRATES_COVE_SCENE, SAMURAI_SCENE,
]);
