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
import { STARFIGHTER_2_SCENE } from './starfighter-2.js';
import { DEEP_SEA_DIVER_2_SCENE } from './deep-sea-diver-2.js';
import { STARFIGHTER_3_SCENE } from './starfighter-3.js';
import { SAMURAI_2_SCENE } from './samurai-2.js';
import { PIRATE_2_SCENE } from './pirate-2.js';
import { SAMURAI_3_SCENE } from './samurai-3.js';
import { PIRATE_3_SCENE } from './pirate-3.js';
import { RECORD_PLAYER_SCENE } from './record-player.js';
import { GUNSLINGER_SCENE } from './gunslinger.js';
import { FISHERMAN_SCENE } from './fisherman.js';
import { UFO_ABDUCTION_SCENE } from './ufo-abduction.js';
import { UFO_ABDUCTION_2_SCENE } from './ufo-abduction-2.js';
import { SASQUATCH_SCENE } from './sasquatch.js';

export const SCENE_LIBRARY = Object.freeze([
  ...ARCADE_SCENES, PINBALL_PANIC_SCENE, MISSION_CONTROL_SCENE, THE_HACKER_SCENE, BODHI_TREE_SCENE,
  DRAGONS_LAIR_SCENE, PIRATES_COVE_SCENE, SAMURAI_SCENE, STARFIGHTER_2_SCENE,
  DEEP_SEA_DIVER_2_SCENE, STARFIGHTER_3_SCENE, SAMURAI_2_SCENE,
  PIRATE_2_SCENE, SAMURAI_3_SCENE, PIRATE_3_SCENE, RECORD_PLAYER_SCENE,
  GUNSLINGER_SCENE, FISHERMAN_SCENE, UFO_ABDUCTION_SCENE, UFO_ABDUCTION_2_SCENE,
  SASQUATCH_SCENE,
]);
