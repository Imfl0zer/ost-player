import test from "node:test";
import assert from "node:assert/strict";
import { tracks } from "../js/tracks.js";
import {
  DEFAULT_SETTINGS,
  THEMES,
  buildTrackLibrary,
  deduplicateTracks,
  getTrackPlaybackSources,
  getTrackSearchLinks,
  getTrackSourceSummary,
  getLibraryStats,
  paginateItems,
  normalizeSettings,
  getFilteredTracks,
  pickRandomTrack,
  searchTracks,
  addHistoryEntry,
  clearHistoryEntries,
  serializeHistory,
  deserializeHistory,
  formatTime,
  formatClockTime,
  getGameInitials,
  generateGameArtworkDataUrl
} from "../js/logic.js";

test("buildTrackLibrary preserves all 500 unique tracks and attaches verified sources and coverUrl", () => {
  const library = buildTrackLibrary(tracks);
  const stats = getLibraryStats(library);
  assert.equal(library.length, 500);
  assert.equal(stats.totalTracks, 500);
  assert.equal(stats.verifiedPrimaryCount, 500);
  assert.equal(stats.searchOnlyCount, 0);
  assert.ok(stats.backupSourceCount >= 400);
  assert.equal(stats.uniqueGamesCount, 213);

  const uniqueKeys = new Set();
  for (const track of library) {
    assert.ok(track.id);
    assert.ok(track.genre.length > 0);
    assert.ok(track.description.length > 0);
    assert.ok(track.sources.length >= 1, `No playback sources for ${track.game} - ${track.title}`);
    assert.ok(track.coverUrl.startsWith("https://"), `Missing coverUrl for ${track.game}`);
    const key = `${track.game.toLowerCase()}::${track.title.toLowerCase()}`;
    assert.ok(!uniqueKeys.has(key), `Duplicate track: ${key}`);
    uniqueKeys.add(key);
  }
});

test("multi-source resolution, deduplication, fallback links, and pagination work correctly", () => {
  const customTrack = {
    title: "Test Track",
    game: "Portal 2",
    audio: "https://media.steampowered.com/apps/portal2/soundtrack/01/mp3/01_Science_is_Fun.mp3",
    youtubeId: "abc123def45",
    fallbackYoutubeId: "abc123def45",
    soundcloudUrl: "https://soundcloud.com/c418/sweden",
    bandcampTrackId: "123456",
    bandcampUrl: "https://c418.bandcamp.com/track/sweden",
    sourceVerification: "verified"
  };
  const sources = getTrackPlaybackSources(customTrack);
  assert.equal(sources.length, 4);
  assert.deepEqual(
    sources.map((s) => s.type),
    ["audio", "youtube", "soundcloud", "bandcamp"]
  );
  assert.ok(getTrackSourceSummary({ ...customTrack, sources }).includes("проверен"));

  const links = getTrackSearchLinks(customTrack);
  assert.ok(links.youtube.includes("Portal%202%20Test%20Track%20OST"));
  assert.ok(links.soundcloud.includes("Portal%202%20Test%20Track%20OST"));
  assert.ok(links.bandcamp.includes("Portal%202%20Test%20Track%20OST"));

  const deduped = deduplicateTracks([customTrack, { ...customTrack }, { title: "Other", game: "Portal 2" }]);
  assert.equal(deduped.length, 2);

  const page = paginateItems(Array.from({ length: 500 }, (_, i) => i), 40);
  assert.equal(page.visibleItems.length, 40);
  assert.equal(page.hasMore, true);
  assert.equal(page.remaining, 460);
  assert.equal(page.total, 500);
});

test("searchTracks finds and ranks matches by track, game, composer, and handles empty queries", () => {
  const library = buildTrackLibrary(tracks);

  assert.deepEqual(searchTracks(library, ""), []);
  assert.deepEqual(searchTracks(library, "   "), []);

  const byTitle = searchTracks(library, "Bury the Light");
  assert.ok(byTitle.length >= 1);
  assert.equal(byTitle[0].title, "Bury the Light");
  assert.equal(byTitle[0].game, "Devil May Cry 5");

  const byGame = searchTracks(library, "Cyberpunk");
  assert.ok(byGame.length >= 2);
  assert.equal(byGame[0].game, "Cyberpunk 2077");
  assert.ok(byGame.every((t) => t.game.includes("Cyberpunk") || t.genre.includes("Cyberpunk")));

  const byComposer = searchTracks(library, "Jeremy Soule");
  assert.ok(byComposer.length >= 4);

  const limited = searchTracks(library, "the", 5);
  assert.equal(limited.length, 5);
});

test("normalizeSettings enforces defaults, bounds, and theme accents", () => {
  const defaults = normalizeSettings(null);
  assert.deepEqual(defaults, DEFAULT_SETTINGS);

  const custom = normalizeSettings({
    theme: "cyberpunk",
    useCustomAccent: false,
    accentColor: "#123456",
    panelOpacity: 5,
    glassBlur: -10,
    animationsEnabled: false,
    leftPanelOpen: false,
    rightPanelOpen: true
  });
  assert.equal(custom.theme, "cyberpunk");
  assert.equal(custom.accentColor, THEMES.cyberpunk.defaultAccent);
  assert.equal(custom.panelOpacity, 0.92);
  assert.equal(custom.glassBlur, 0);
  assert.equal(custom.animationsEnabled, false);
  assert.equal(custom.leftPanelOpen, false);
  assert.equal(custom.rightPanelOpen, true);

  const withCustomAccent = normalizeSettings({
    theme: "light",
    useCustomAccent: true,
    accentColor: "#ff5500"
  });
  assert.equal(withCustomAccent.accentColor, "#FF5500");
});

test("history operations deduplicate, cap, serialize, deserialize, and clear", () => {
  const library = buildTrackLibrary(tracks);
  let history = [];
  history = addHistoryEntry(history, library[0], 1000, 3);
  history = addHistoryEntry(history, library[1], 2000, 3);
  history = addHistoryEntry(history, library[2], 3000, 3);
  history = addHistoryEntry(history, library[0], 4000, 3);

  assert.equal(history.length, 3);
  assert.equal(history[0].trackId, library[0].id);
  assert.equal(history[0].playedAt, 4000);

  const raw = serializeHistory(history);
  const restored = deserializeHistory(raw, library);
  assert.deepEqual(restored, history);

  const cleared = clearHistoryEntries();
  assert.deepEqual(cleared, []);
});

test("filtering and random track selection avoid immediate repeats", () => {
  const library = buildTrackLibrary(tracks);
  const favs = new Set([library[0].id, library[3].id]);

  assert.equal(getFilteredTracks(library, "all", favs).length, 500);
  assert.equal(getFilteredTracks(library, "favorites", favs).length, 2);
  assert.ok(getFilteredTracks(library, "Hollow Knight", favs).length >= 11);

  const { track } = pickRandomTrack(library, [library[0].id], library[0].id, () => 0);
  assert.ok(track);
  assert.notEqual(track.id, library[0].id);
});

test("formatting and SVG artwork generation work cleanly", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(125), "2:05");
  assert.equal(formatClockTime(new Date(2026, 0, 1, 9, 5).getTime()), "09:05");
  assert.equal(getGameInitials("The Legend of Zelda: Breath of the Wild"), "LZB");

  const library = buildTrackLibrary(tracks);
  const svgUrl = generateGameArtworkDataUrl(library[0]);
  assert.ok(svgUrl.startsWith("data:image/svg+xml;charset=utf-8,"));
});
