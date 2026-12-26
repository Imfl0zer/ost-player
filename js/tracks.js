import { GAME_METADATA } from "./data/game-metadata.js";
import { tracksCore } from "./data/tracks-core.js";
import { tracksBatch1 } from "./data/tracks-batch1.js";
import { tracksBatch2 } from "./data/tracks-batch2.js";
import { tracksBatch3 } from "./data/tracks-batch3.js";
import { tracksBatch4 } from "./data/tracks-batch4.js";
import { tracksBatch5 } from "./data/tracks-batch5.js";
import { tracksBatch6 } from "./data/tracks-batch6.js";
import { tracksBatch7 } from "./data/tracks-batch7.js";
import { tracksBatch8 } from "./data/tracks-batch8.js";
import { buildCatalog } from "./logic.js";

export { GAME_METADATA };

export const rawTracks = [
  ...tracksCore,
  ...tracksBatch1,
  ...tracksBatch2,
  ...tracksBatch3,
  ...tracksBatch4,
  ...tracksBatch5,
  ...tracksBatch6,
  ...tracksBatch7,
  ...tracksBatch8
];

export const catalog = buildCatalog(rawTracks, GAME_METADATA);
export const tracks = catalog.tracks;
export const legacyIdMap = catalog.legacyIdMap;
