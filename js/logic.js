// Pure catalog and playback logic. No DOM, no network, no data imports.

export const MAX_HISTORY_ITEMS = 25;

export const THEMES = {
  dark: { id: "dark", label: "Dark", accent: "#7c8cff" },
  light: { id: "light", label: "Light", accent: "#4f46e5" },
  amoled: { id: "amoled", label: "AMOLED", accent: "#9aa5ff" },
  midnight: { id: "midnight", label: "Midnight", accent: "#7dd3fc" },
  cyberpunk: { id: "cyberpunk", label: "Cyberpunk", accent: "#22d3ee" }
};

export const ACCENT_PRESETS = [
  { id: "indigo", label: "Индиго", color: "#7c8cff" },
  { id: "cyan", label: "Неон", color: "#22d3ee" },
  { id: "emerald", label: "Изумруд", color: "#34d399" },
  { id: "amber", label: "Янтарь", color: "#fbbf24" },
  { id: "rose", label: "Роза", color: "#fb7185" }
];

export const DEFAULT_SETTINGS = {
  theme: "dark",
  accentColor: "#7c8cff",
  useCustomAccent: false,
  animationsEnabled: true,
  volume: 75,
  shuffle: true,
  repeat: "off"
};

export const ENGINE_CAPABILITIES = Object.freeze({
  audio: Object.freeze({ canPause: true, canSeek: true, supportsAutoNext: true, manualControl: false }),
  soundcloud: Object.freeze({ canPause: true, canSeek: true, supportsAutoNext: true, manualControl: false }),
  bandcamp: Object.freeze({ canPause: false, canSeek: false, supportsAutoNext: false, manualControl: true })
});

export function isValidHexColor(value) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function getThemeAccentDefault(themeId) {
  return (THEMES[themeId] || THEMES.dark).accent;
}

export function normalizeSettings(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const theme = Object.prototype.hasOwnProperty.call(THEMES, input.theme)
    ? input.theme
    : DEFAULT_SETTINGS.theme;
  const useCustomAccent = Boolean(input.useCustomAccent);
  const accentColor = useCustomAccent && isValidHexColor(input.accentColor)
    ? input.accentColor.trim().toUpperCase()
    : getThemeAccentDefault(theme);
  const rawVolume = Number(input.volume);
  const volume = Number.isFinite(rawVolume)
    ? Math.min(100, Math.max(0, Math.round(rawVolume)))
    : DEFAULT_SETTINGS.volume;
  const repeat = ["off", "all", "one"].includes(input.repeat) ? input.repeat : DEFAULT_SETTINGS.repeat;
  return {
    theme,
    accentColor,
    useCustomAccent,
    animationsEnabled:
      typeof input.animationsEnabled === "boolean"
        ? input.animationsEnabled
        : DEFAULT_SETTINGS.animationsEnabled,
    volume,
    shuffle:
      typeof input.shuffle === "boolean" ? input.shuffle : DEFAULT_SETTINGS.shuffle,
    repeat
  };
}

function fnv1a(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function hashString(str) {
  const a = fnv1a(str, 0x811c9dc5).toString(16).padStart(8, "0");
  const b = fnv1a(str, 0x01000193).toString(16).padStart(8, "0");
  return a + b;
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function stableTrackId(game, title) {
  return `trk-${slugify(game)}-${slugify(title)}-${hashString(`${game.toLowerCase()}::${title.toLowerCase()}`)}`;
}

export function isValidHttpUrl(value) {
  if (!value || typeof value !== "string") return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isHttpsUrl(value) {
  if (!value || typeof value !== "string") return false;
  try {
    return new URL(value.trim()).protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidYoutubeId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id.trim());
}

export function isPlaceholderYoutubeId(id) {
  if (!id || typeof id !== "string") return true;
  const clean = id.trim();
  return clean === "" || clean.includes("ЗАМЕНИТЕ") || clean.includes("PLACEHOLDER");
}

export function getTrackPlaybackSources(track) {
  if (!track || typeof track !== "object") return [];
  const sources = [];

  if (isValidHttpUrl(track.audio)) {
    const url = track.audio.trim();
    sources.push({ type: "audio", url, externalUrl: url, label: "Direct MP3", ...ENGINE_CAPABILITIES.audio });
  }

  if (isValidHttpUrl(track.soundcloudUrl)) {
    const url = track.soundcloudUrl.trim();
    sources.push({ type: "soundcloud", url, externalUrl: url, label: "SoundCloud", ...ENGINE_CAPABILITIES.soundcloud });
  }

  if (typeof track.bandcampTrackId === "string" && /^\d+$/.test(track.bandcampTrackId.trim())) {
    const trackId = track.bandcampTrackId.trim();
    const bcUrl = isValidHttpUrl(track.bandcampUrl) ? track.bandcampUrl.trim() : null;
    sources.push({
      type: "bandcamp",
      trackId,
      url: bcUrl,
      externalUrl: bcUrl || `https://bandcamp.com/search?q=${encodeURIComponent(`${track.game} ${track.title}`)}`,
      label: "Bandcamp",
      ...ENGINE_CAPABILITIES.bandcamp
    });
  }

  return sources;
}

export function getTrackExternalLinks(track) {
  if (!track || typeof track !== "object") return [];
  const query = encodeURIComponent(`${track.game || ""} ${track.title || ""} OST`.trim());
  const links = [];
  if (isValidYoutubeId(track.youtubeId)) {
    links.push({ kind: "youtube", label: "Открыть на YouTube", url: `https://www.youtube.com/watch?v=${encodeURIComponent(track.youtubeId.trim())}` });
  }
  if (isValidYoutubeId(track.fallbackYoutubeId) && track.fallbackYoutubeId.trim() !== track.youtubeId?.trim()) {
    links.push({ kind: "youtube", label: "YouTube (резерв)", url: `https://www.youtube.com/watch?v=${encodeURIComponent(track.fallbackYoutubeId.trim())}` });
  }
  links.push({ kind: "search", label: "Поиск на YouTube", url: `https://www.youtube.com/results?search_query=${query}` });
  return links;
}

export function getTrackStatus(track) {
  const sources = Array.isArray(track.sources) ? track.sources : getTrackPlaybackSources(track);
  if (sources.some((s) => s.type === "audio")) return "direct";
  if (sources.length > 0) return "embed";
  return "external";
}

export function getTrackSourceSummary(track) {
  const sources = Array.isArray(track.sources) ? track.sources : getTrackPlaybackSources(track);
  const labels = [...new Set(sources.map((s) => s.label))];
  if (labels.length === 0) return "Только внешние ссылки";
  return labels.join(" · ");
}

export function deduplicateTracks(rawTracks) {
  const list = Array.isArray(rawTracks) ? rawTracks : [];
  const seen = new Set();
  const unique = [];
  for (const track of list) {
    if (!track || !track.title || !track.game) continue;
    const key = `${String(track.game).trim().toLowerCase()}::${String(track.title).trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(track);
  }
  return unique;
}

export function applySourceCleanup(rawTracks) {
  const list = Array.isArray(rawTracks) ? rawTracks : [];
  const primaryOwners = new Map();
  for (const t of list) {
    if (!isValidYoutubeId(t.youtubeId)) continue;
    const id = t.youtubeId.trim();
    if (!primaryOwners.has(id)) primaryOwners.set(id, new Set());
    primaryOwners.get(id).add(`${t.game}::${t.title}`);
  }

  const cleaned = list.map((t) => ({ ...t }));
  const removedList = [];
  for (const c of cleaned) {
    if (!isValidYoutubeId(c.fallbackYoutubeId)) continue;
    const fb = c.fallbackYoutubeId.trim();
    const ownKey = `${c.game}::${c.title}`;
    const primaryKeys = primaryOwners.get(fb) || new Set();
    const isOtherPrimary = [...primaryKeys].some((k) => k !== ownKey);
    const games = new Set();
    for (const t of list) {
      if (isValidYoutubeId(t.fallbackYoutubeId) && t.fallbackYoutubeId.trim() === fb) {
        games.add(t.game);
      }
    }
    const crossGame = games.size > 1;
    if (isOtherPrimary || crossGame) {
      c.fallbackYoutubeId = "";
      removedList.push({ game: c.game, title: c.title, fallbackYoutubeId: fb, reason: isOtherPrimary ? "shared-with-other-primary" : "shared-across-games" });
    }
  }
  return { tracks: cleaned, removedFallback: removedList.length, removedList };
}

export function computeSharedYoutubeIds(rawTracks) {
  const map = new Map();
  for (const t of rawTracks) {
    const roles = [];
    if (isValidYoutubeId(t.youtubeId)) roles.push(["primary", t.youtubeId.trim()]);
    if (isValidYoutubeId(t.fallbackYoutubeId)) roles.push(["fallback", t.fallbackYoutubeId.trim()]);
    for (const [role, id] of roles) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push({ game: t.game, title: t.title, role });
    }
  }
  const shared = [];
  for (const [id, entries] of map.entries()) {
    const unique = new Set(entries.map((e) => `${e.game}::${e.title}`));
    if (unique.size > 1) shared.push({ id, entries });
  }
  return shared;
}

export function buildCatalog(rawTracks, metadata) {
  const cleanup = applySourceCleanup(rawTracks);
  const list = deduplicateTracks(cleanup.tracks);
  const legacyIdMap = new Map();
  const tracks = list.map((t, idx) => {
    const legacyId = `${t.game}::${t.title}::${idx}`;
    const id = stableTrackId(t.game, t.title);
    legacyIdMap.set(legacyId, id);
    const meta = metadata && metadata[t.game] ? metadata[t.game] : {};
    const sources = getTrackPlaybackSources(t);
    return {
      id,
      legacyId,
      game: t.game,
      title: t.title,
      composer: t.composer,
      year: t.year,
      color: t.color,
      genre: t.genre || meta.genre || "Video Game OST",
      description: t.description || meta.description || "Оригинальный саундтрек из видеоигры.",
      coverUrl: t.coverUrl || meta.coverUrl || "",
      youtubeId: t.youtubeId,
      fallbackYoutubeId: t.fallbackYoutubeId,
      sources,
      externalLinks: getTrackExternalLinks(t),
      status: getTrackStatus({ ...t, sources }),
      hasPlayableSource: sources.length > 0,
      hasBackupSource: sources.length > 1
    };
  });
  const sharedYoutubeIds = computeSharedYoutubeIds(cleanup.tracks);
  const stats = getLibraryStats(tracks);
  return {
    tracks,
    legacyIdMap,
    stats,
    cleanupReport: { removedFallback: cleanup.removedFallback, removedList: cleanup.removedList },
    sharedYoutubeIds
  };
}

export function getLibraryStats(library) {
  const list = Array.isArray(library) ? library : [];
  const games = new Set();
  let directCount = 0;
  let embedCount = 0;
  let externalCount = 0;
  let backupSourceCount = 0;
  for (const t of list) {
    if (t.game) games.add(t.game);
    if (t.status === "direct") directCount += 1;
    else if (t.status === "embed") embedCount += 1;
    else externalCount += 1;
    if (t.hasBackupSource) backupSourceCount += 1;
  }
  return {
    totalTracks: list.length,
    directCount,
    embedCount,
    externalCount,
    backupSourceCount,
    uniqueGamesCount: games.size
  };
}

export function validateCatalog(catalog) {
  const errors = [];
  const warnings = [];
  const tracks = catalog.tracks || [];
  const ids = new Set();
  const keys = new Set();
  for (const t of tracks) {
    if (!t.id || ids.has(t.id)) errors.push(`non-unique or empty id: ${t.game}::${t.title}`);
    ids.add(t.id);
    const key = `${String(t.game).toLowerCase()}::${String(t.title).toLowerCase()}`;
    if (keys.has(key)) errors.push(`duplicate track key: ${key}`);
    keys.add(key);
    if (!t.game || !t.title || !t.composer || !Number.isFinite(t.year)) {
      errors.push(`bad required fields: ${t.game}::${t.title}`);
    }
    if (Object.prototype.hasOwnProperty.call(t, "sourceVerification")) {
      errors.push(`legacy sourceVerification leaked through: ${t.game}::${t.title}`);
    }
  }
  for (const shared of (catalog.sharedYoutubeIds || [])) {
    warnings.push(`shared YouTube id ${shared.id}: ${shared.entries.map((e) => `${e.game} / ${e.title} (${e.role})`).join(" | ")}`);
  }
  return { errors, warnings };
}

export function migrateStoredIds(values, legacyIdMap) {
  if (!Array.isArray(values)) return [];
  return values.map((v) => (legacyIdMap.get(v) || v));
}

export function paginateItems(items, visibleCount = 40) {
  const list = Array.isArray(items) ? items : [];
  const cap = Math.max(1, visibleCount);
  const visibleItems = list.slice(0, cap);
  return {
    visibleItems,
    total: list.length,
    remaining: Math.max(0, list.length - visibleItems.length),
    hasMore: list.length > visibleItems.length
  };
}

export function searchTracks(library, query, limit = 14) {
  if (!Array.isArray(library) || typeof query !== "string") return [];
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const scored = [];
  for (const track of library) {
    const title = (track.title || "").toLowerCase();
    const game = (track.game || "").toLowerCase();
    const composer = (track.composer || "").toLowerCase();
    const genre = (track.genre || "").toLowerCase();
    const year = track.year ? String(track.year) : "";
    const haystack = `${title} ${game} ${composer} ${genre} ${year}`;
    if (!tokens.every((token) => haystack.includes(token))) continue;
    let score = 0;
    for (const token of tokens) {
      if (title === token) score += 120;
      else if (title.startsWith(token)) score += 80;
      else if (title.includes(token)) score += 50;
      if (game === token) score += 100;
      else if (game.startsWith(token)) score += 65;
      else if (game.includes(token)) score += 40;
      if (composer.includes(token)) score += 25;
      if (genre.includes(token)) score += 10;
    }
    scored.push({ track, score });
  }
  scored.sort((a, b) => (b.score - a.score) || a.track.title.localeCompare(b.track.title));
  return scored.slice(0, Math.max(1, limit)).map((e) => e.track);
}

export function getAvailableFavoritesCount(library, favoritesSet) {
  return library.filter((t) => favoritesSet.has(t.id)).length;
}

export function getFilteredTracks(library, activeFilter, favoritesSet) {
  if (activeFilter === "all") return library;
  if (activeFilter === "favorites") return library.filter((t) => favoritesSet.has(t.id));
  return library.filter((t) => t.game === activeFilter);
}

export function pickRandomTrack(pool, recentIds = [], excludeId = null, rng = Math.random) {
  if (!Array.isArray(pool) || pool.length === 0) return { track: null, nextRecentIds: [...recentIds] };
  if (pool.length === 1) return { track: pool[0], nextRecentIds: [...recentIds] };
  const memoryLimit = Math.max(1, Math.min(8, pool.length - 1));
  const blocked = new Set(recentIds.slice(-memoryLimit));
  if (excludeId) blocked.add(excludeId);
  let candidates = pool.filter((t) => !blocked.has(t.id));
  if (candidates.length === 0) candidates = pool.filter((t) => t.id !== excludeId);
  if (candidates.length === 0) candidates = pool;
  const picked = candidates[Math.floor(rng() * candidates.length)];
  const nextRecentIds = [...recentIds, picked.id].slice(-20);
  return { track: picked, nextRecentIds };
}

export function addHistoryEntry(history, track, playedAt = Date.now(), maxItems = MAX_HISTORY_ITEMS) {
  if (!track || !track.id) return Array.isArray(history) ? [...history] : [];
  const list = Array.isArray(history) ? history : [];
  const entry = { trackId: track.id, playedAt: Number.isFinite(playedAt) ? playedAt : Date.now() };
  return [entry, ...list.filter((item) => item && item.trackId !== track.id)].slice(0, maxItems);
}

export function clearHistoryEntries() {
  return [];
}

export function serializeHistory(history) {
  return JSON.stringify((Array.isArray(history) ? history : []).map((item) => ({ trackId: item.trackId, playedAt: item.playedAt })));
}

export function deserializeHistory(rawJson, library) {
  if (!rawJson || !Array.isArray(library)) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set(library.map((t) => t.id));
    const seen = new Set();
    const result = [];
    for (const item of parsed) {
      if (!item || typeof item.trackId !== "string") continue;
      if (!validIds.has(item.trackId) || seen.has(item.trackId)) continue;
      seen.add(item.trackId);
      result.push({ trackId: item.trackId, playedAt: Number.isFinite(Number(item.playedAt)) ? Number(item.playedAt) : Date.now() });
      if (result.length >= MAX_HISTORY_ITEMS) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatClockTime(timestamp) {
  if (!Number.isFinite(timestamp)) return "--:--";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "--:--";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function getGameInitials(gameName) {
  if (!gameName || typeof gameName !== "string") return "OST";
  const stopWords = new Set(["the", "of", "and", "v", "iii"]);
  const words = gameName.replace(/[:\-–]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "OST";
  const meaningful = words.filter((w) => !stopWords.has(w.toLowerCase()));
  const source = meaningful.length >= 2 ? meaningful : words;
  if (source.length === 1) return source[0].slice(0, 3).toUpperCase();
  return source.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
}

export function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

export function generateArtworkDataUrl(track) {
  if (!track) return "";
  const color = isValidHexColor(track.color) ? track.color : "#7c8cff";
  const initials = escapeXml(getGameInitials(track.game));
  const year = escapeXml(String(track.year ?? ""));
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">',
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
    `<stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0b0b10"/>`,
    "</linearGradient></defs>",
    '<rect width="320" height="320" fill="#0f0f16"/>',
    '<rect width="320" height="320" fill="url(#g)" opacity="0.5"/>',
    `<circle cx="160" cy="142" r="92" fill="none" stroke="${color}" stroke-opacity="0.55" stroke-width="2"/>`,
    `<text x="160" y="152" text-anchor="middle" font-family="system-ui, sans-serif" font-size="60" font-weight="700" fill="#ffffff">${initials}</text>`,
    `<text x="160" y="202" text-anchor="middle" font-family="system-ui, sans-serif" font-size="18" fill="#cbd0dc">${year}</text>`,
    "</svg>"
  ].join("");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
