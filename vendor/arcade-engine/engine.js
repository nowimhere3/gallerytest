// Public, host-independent runtime API for static ES-module consumers.
export const ENGINE_API_VERSION = 1;
export { SCENE_LIBRARY } from './scene-library.js';
export {
  ARCADE_WIDTH,
  ARCADE_HEIGHT,
  ARCADE_FRAME_MS,
  ARCADE_BG,
  ARCADE_INK,
  paintArcadeFrame,
  resetSceneBackground,
} from './arcade-scenes.js';
