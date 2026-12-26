import test from "node:test";
import assert from "node:assert/strict";
import { catalog, tracks, rawTracks, legacyIdMap } from "../js/tracks.js";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  stableTrackId,
  isValidYoutubeId,
  getTrackStatus,
  getTrackSourceSummary,
  applySourceCleanup,
  buildCatalog,
  validateCatalog,
  migrateStoredIds,
  paginateItems,
  searchTracks,
  getFilteredTracks,
  pickRandomTrack,
  addHistoryEntry,
  serializeHistory,
  deserializeHistory,
  formatTime,
  generateArtworkDataUrl
} from "../js/logic.js";

test("catalog has 500 unique tracks with stable unique IDs", () => {
  assert.equal(tracks.length, 500);
  const ids = new Set(tracks.map((t) => t.id));
  assert.equal(ids.size, 500);
  for (const t of tracks) assert.ok(t.id.startsWith("trk-"));
});

test("stable IDs are deterministic and independent of order", () => {
  const t = tracks[0];
  assert.equal(stableTrackId(t.game, t.title), t.id);
  const reversed = [...rawTracks].reverse();
  const rebuilt = buildCatalog(reversed, {});
  assert.equal(rebuilt.tracks.length, 500);
  assert.equal(rebuilt.tracks.find((x) => x.game === t.game && x.title === t.title).id, t.id);
});

test("legacy IDs migrate to new stable IDs", () => {
  assert.equal(legacyIdMap.size, 500);
  for (const t of tracks) {
    assert.equal(legacyIdMap.get(t.legacyId), t.id);
  }
  const migrated = migrateStoredIds([tracks[0].legacyId, "unknown-id"], legacyIdMap);
  assert.equal(migrated[0], tracks[0].id);
  assert.equal(migrated[1], "unknown-id");
});

test("honest source classification: no legacy verified flag", () => {
  for (const t of tracks) {
    assert.ok(!Object.prototype.hasOwnProperty.call(t, "sourceVerification"));
    assert.ok(["direct", "embed", "external"].includes(t.status));
  }
  assert.equal(catalog.stats.directCount, 12);
  assert.equal(catalog.stats.embedCount, 94);
  assert.equal(catalog.stats.externalCount, 394);
  assert.equal(catalog.stats.uniqueGamesCount, 213);
});

test("playable sources carry capability flags", () => {
  const direct = tracks.find((t) => t.status === "direct");
  const sources = direct.sources;
  assert.ok(sources.some((s) => s.type === "audio" && s.canPause && s.canSeek && s.supportsAutoNext));
  const bandcamp = tracks.find((t) => t.sources.some((s) => s.type === "bandcamp"));
  const bc = bandcamp.sources.find((s) => s.type === "bandcamp");
  assert.equal(bc.canPause, false);
  assert.equal(bc.supportsAutoNext, false);
  assert.equal(bc.manualControl, true);
});

test("cleanup removes fallbacks shared with another track's primary", () => {
  assert.ok(catalog.cleanupReport.removedFallback > 0);
  const primaryOwners = new Map();
  for (const t of tracks) if (isValidYoutubeId(t.youtubeId)) primaryOwners.set(t.youtubeId, t.id);
  for (const t of tracks) {
    if (!isValidYoutubeId(t.fallbackYoutubeId)) continue;
    const owner = primaryOwners.get(t.fallbackYoutubeId);
    assert.ok(!owner || owner === t.id, `fallback ${t.fallbackYoutubeId} of ${t.id} points at another track's primary`);
  }
});

test("catalog validator reports errors only for genuinely broken data", () => {
  const report = validateCatalog(catalog);
  assert.deepEqual(report.errors, []);
  assert.ok(catalog.sharedYoutubeIds.length > 0);
  assert.ok(report.warnings.length > 0);

  const broken = {
    tracks: [
      { id: "dup", game: "A", title: "One", composer: "C", year: 2000, status: "external" },
      { id: "dup", game: "A", title: "One", composer: "C", year: 2000, status: "external", sourceVerification: "verified" }
    ],
    sharedYoutubeIds: []
  };
  const brokenReport = validateCatalog(broken);
  assert.ok(brokenReport.errors.length >= 2);
});

test("search, filter, pagination and random pick behave", () => {
  const hits = searchTracks(tracks, "Bury the Light");
  assert.equal(hits[0].title, "Bury the Light");

  const favs = new Set([tracks[0].id, tracks[1].id]);
  assert.equal(getFilteredTracks(tracks, "favorites", favs).length, 2);
  assert.equal(getFilteredTracks(tracks, "Hollow Knight", favs).length > 0, true);

  const page = paginateItems(tracks, 40);
  assert.equal(page.visibleItems.length, 40);
  assert.equal(page.hasMore, true);

  const { track } = pickRandomTrack(tracks, [tracks[0].id], tracks[0].id, () => 0);
  assert.notEqual(track.id, tracks[0].id);
});

test("history serialization, formatting and artwork", () => {
  const history = addHistoryEntry([], tracks[0], 1000);
  const restored = deserializeHistory(serializeHistory(history), tracks);
  assert.equal(restored[0].trackId, tracks[0].id);

  assert.equal(formatTime(125), "2:05");
  assert.ok(generateArtworkDataUrl(tracks[0]).startsWith("data:image/svg+xml;charset=utf-8,"));
});

test("settings normalize and clamp", () => {
  const s = normalizeSettings({ theme: "cyberpunk", volume: 500, repeat: "one", shuffle: false });
  assert.equal(s.theme, "cyberpunk");
  assert.equal(s.volume, 100);
  assert.equal(s.repeat, "one");
  assert.equal(s.shuffle, false);
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
});
