import { GAME_METADATA } from "./tracks.js";

export const MAX_HISTORY_ITEMS = 25;

export const THEMES = {
  dark: {
    id: "dark",
    label: "Dark",
    description: "Матовый графит и металл",
    defaultAccent: "#B8B8B8",
    defaultOpacity: 0.64,
    defaultBlur: 30
  },
  amoled: {
    id: "amoled",
    label: "AMOLED",
    description: "Абсолютный чёрный фон",
    defaultAccent: "#C8C8C8",
    defaultOpacity: 0.72,
    defaultBlur: 24
  },
  light: {
    id: "light",
    label: "Light",
    description: "Светлое матовое стекло",
    defaultAccent: "#3F434A",
    defaultOpacity: 0.7,
    defaultBlur: 28
  },
  midnight: {
    id: "midnight",
    label: "Midnight Blue",
    description: "Глубокий тёмно-синий",
    defaultAccent: "#8AB4F8",
    defaultOpacity: 0.62,
    defaultBlur: 32
  },
  cyberpunk: {
    id: "cyberpunk",
    label: "Cyberpunk",
    description: "Холодный неон и обсидиан",
    defaultAccent: "#00E5FF",
    defaultOpacity: 0.62,
    defaultBlur: 30
  }
};

export const ACCENT_PRESETS = [
  { id: "silver", label: "Серебро", color: "#B8B8B8" },
  { id: "titanium", label: "Титан", color: "#E2E2E2" },
  { id: "champagne", label: "Шампань", color: "#D6C4AA" },
  { id: "ice", label: "Ледяной", color: "#8AB4F8" },
  { id: "emerald", label: "Изумруд", color: "#4ADE80" },
  { id: "cyber", label: "Неон", color: "#00E5FF" },
  { id: "crimson", label: "Рубин", color: "#F43F5E" }
];

export const DEFAULT_SETTINGS = {
  theme: "dark",
  accentColor: "#B8B8B8",
  useCustomAccent: false,
  panelOpacity: 0.64,
  glassBlur: 30,
  animationsEnabled: true,
  leftPanelOpen: true,
  rightPanelOpen: true
};

export function isValidHexColor(value) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function getThemeAccentDefault(themeId) {
  return (THEMES[themeId] || THEMES.dark).defaultAccent;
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

  const rawOpacity = Number(input.panelOpacity);
  const panelOpacity = Number.isFinite(rawOpacity)
    ? Math.min(0.92, Math.max(0.2, Math.round(rawOpacity * 100) / 100))
    : DEFAULT_SETTINGS.panelOpacity;

  const rawBlur = Number(input.glassBlur);
  const glassBlur = Number.isFinite(rawBlur)
    ? Math.min(48, Math.max(0, Math.round(rawBlur)))
    : DEFAULT_SETTINGS.glassBlur;

  return {
    theme,
    accentColor,
    useCustomAccent,
    panelOpacity,
    glassBlur,
    animationsEnabled:
      typeof input.animationsEnabled === "boolean"
        ? input.animationsEnabled
        : DEFAULT_SETTINGS.animationsEnabled,
    leftPanelOpen:
      typeof input.leftPanelOpen === "boolean"
        ? input.leftPanelOpen
        : DEFAULT_SETTINGS.leftPanelOpen,
    rightPanelOpen:
      typeof input.rightPanelOpen === "boolean"
        ? input.rightPanelOpen
        : DEFAULT_SETTINGS.rightPanelOpen
  };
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

export function isPlaceholderYoutubeId(id) {
  if (!id || typeof id !== "string") return true;
  const clean = id.trim();
  return clean === "" || clean.includes("ЗАМЕНИТЕ") || clean.includes("PLACEHOLDER");
}

export function getTrackPlaybackSources(track) {
  if (!track || typeof track !== "object") return [];
  const sources = [];
  const seenKeys = new Set();

  const pushSource = (key, entry) => {
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    sources.push(entry);
  };

  if (isValidHttpUrl(track.audio)) {
    const url = track.audio.trim();
    pushSource(`audio:${url}`, {
      type: "audio",
      url,
      externalUrl: url,
      label: "HTML5 Audio"
    });
  }

  if (!isPlaceholderYoutubeId(track.youtubeId)) {
    const id = track.youtubeId.trim();
    pushSource(`yt:${id}`, {
      type: "youtube",
      id,
      externalUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
      label: "YouTube Audio"
    });
  }

  if (!isPlaceholderYoutubeId(track.fallbackYoutubeId)) {
    const id = track.fallbackYoutubeId.trim();
    pushSource(`yt:${id}`, {
      type: "youtube",
      id,
      externalUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
      label: "YouTube (резерв)"
    });
  }

  if (isValidHttpUrl(track.soundcloudUrl)) {
    const url = track.soundcloudUrl.trim();
    pushSource(`sc:${url}`, {
      type: "soundcloud",
      url,
      externalUrl: url,
      label: "SoundCloud"
    });
  }

  if (track.bandcampTrackId && /^\d+$/.test(String(track.bandcampTrackId).trim())) {
    const trackId = String(track.bandcampTrackId).trim();
    const externalUrl = isValidHttpUrl(track.bandcampUrl)
      ? track.bandcampUrl.trim()
      : `https://bandcamp.com/search?q=${encodeURIComponent(`${track.game} ${track.title}`)}`;
    pushSource(`bc:${trackId}`, {
      type: "bandcamp",
      trackId,
      url: externalUrl,
      externalUrl,
      label: "Bandcamp"
    });
  }

  return sources;
}

export function getTrackSearchLinks(track) {
  const query = track ? `${track.game || ""} ${track.title || ""} OST`.trim() : "Video Game OST";
  const encoded = encodeURIComponent(query);
  return {
    youtube: `https://www.youtube.com/results?search_query=${encoded}`,
    soundcloud: `https://soundcloud.com/search?q=${encoded}`,
    bandcamp: `https://bandcamp.com/search?q=${encoded}`
  };
}

export function getTrackSourceSummary(track) {
  const sources = Array.isArray(track?.sources) ? track.sources : getTrackPlaybackSources(track);
  if (sources.length === 0) {
    return "Только поиск (YouTube / Bandcamp / SoundCloud)";
  }
  const uniqueLabels = [];
  const seenTypes = new Set();
  for (const s of sources) {
    const label = s.type === "youtube" ? "YouTube" : s.type === "soundcloud" ? "SoundCloud" : s.type === "bandcamp" ? "Bandcamp" : "MP3 Audio";
    if (!seenTypes.has(label)) {
      seenTypes.add(label);
      uniqueLabels.push(label);
    }
  }
  const statusText =
    track.sourceVerification === "verified"
      ? "проверен"
      : track.sourceVerification === "unverified"
        ? "не проверен"
        : "поиск";
  return `${uniqueLabels.join(" · ")} (${statusText})`;
}

export function getGameMetadata(gameName) {
  const entry = GAME_METADATA[gameName];
  if (entry) return entry;
  return {
    genre: "Video Game OST",
    description: "Оригинальный саундтрек из видеоигры, создающий неповторимую атмосферу игрового мира.",
    motif: "orbit",
    coverUrl: ""
  };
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

export function buildTrackLibrary(rawTracks) {
  return deduplicateTracks(rawTracks).map((track, idx) => {
    const meta = getGameMetadata(track.game);
    const sources = getTrackPlaybackSources(track);
    const sourceVerification =
      track.sourceVerification ||
      (sources.length === 0 ? "search_only" : "unverified");

    return {
      ...track,
      id: track.id || `${track.game}::${track.title}::${idx}`,
      genre: track.genre || meta.genre,
      description: track.description || meta.description,
      motif: track.motif || meta.motif,
      coverUrl: track.coverUrl || meta.coverUrl || "",
      sources,
      hasBackupSource: sources.length > 1,
      sourceVerification
    };
  });
}

export function getLibraryStats(library) {
  const list = Array.isArray(library) ? library : [];
  const games = new Set();
  let verifiedPrimaryCount = 0;
  let unverifiedCount = 0;
  let backupSourceCount = 0;
  let searchOnlyCount = 0;

  for (const track of list) {
    if (track.game) games.add(track.game);
    if (track.sources && track.sources.length === 0) {
      searchOnlyCount += 1;
    } else if (track.sourceVerification === "verified") {
      verifiedPrimaryCount += 1;
    } else {
      unverifiedCount += 1;
    }
    if (track.hasBackupSource) {
      backupSourceCount += 1;
    }
  }

  return {
    totalTracks: list.length,
    verifiedPrimaryCount,
    unverifiedCount,
    backupSourceCount,
    searchOnlyCount,
    uniqueGamesCount: games.size
  };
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

    let matchesAll = true;
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        matchesAll = false;
        break;
      }
    }
    if (!matchesAll) continue;

    let score = 0;
    if (title === normalized) score += 120;
    else if (title.startsWith(normalized)) score += 80;
    else if (title.includes(normalized)) score += 50;

    if (game === normalized) score += 100;
    else if (game.startsWith(normalized)) score += 65;
    else if (game.includes(normalized)) score += 40;

    if (composer.includes(normalized)) score += 25;
    if (genre.includes(normalized)) score += 10;

    scored.push({ track, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.track.title.localeCompare(b.track.title);
  });

  return scored.slice(0, Math.max(1, limit)).map((entry) => entry.track);
}

export function getAvailableFavoritesCount(library, favoritesSet) {
  return library.filter((t) => favoritesSet.has(t.id)).length;
}

export function getFilteredTracks(library, activeFilter, favoritesSet) {
  if (activeFilter === "all") return library;
  if (activeFilter === "favorites") {
    return library.filter((t) => favoritesSet.has(t.id));
  }
  return library.filter((t) => t.game === activeFilter);
}

export function pickRandomTrack(pool, recentIds = [], excludeId = null, rng = Math.random) {
  if (!Array.isArray(pool) || pool.length === 0) return { track: null, nextRecentIds: [...recentIds] };
  if (pool.length === 1) return { track: pool[0], nextRecentIds: [...recentIds] };

  const memoryLimit = Math.max(1, Math.min(8, pool.length - 1));
  const blocked = new Set(recentIds.slice(-memoryLimit));
  if (excludeId) blocked.add(excludeId);

  let candidates = pool.filter((t) => !blocked.has(t.id));
  if (candidates.length === 0) {
    candidates = pool.filter((t) => t.id !== excludeId);
  }
  if (candidates.length === 0) candidates = pool;

  const picked = candidates[Math.floor(rng() * candidates.length)];
  const nextRecentIds = [...recentIds, picked.id].slice(-20);
  return { track: picked, nextRecentIds };
}

export function addHistoryEntry(history, track, playedAt = Date.now(), maxItems = MAX_HISTORY_ITEMS) {
  if (!track || !track.id) return Array.isArray(history) ? [...history] : [];
  const list = Array.isArray(history) ? history : [];
  const entry = {
    trackId: track.id,
    playedAt: Number.isFinite(playedAt) ? playedAt : Date.now()
  };
  return [entry, ...list.filter((item) => item && item.trackId !== track.id)].slice(0, maxItems);
}

export function clearHistoryEntries() {
  return [];
}

export function serializeHistory(history) {
  return JSON.stringify(
    (Array.isArray(history) ? history : []).map((item) => ({
      trackId: item.trackId,
      playedAt: item.playedAt
    }))
  );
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
      result.push({
        trackId: item.trackId,
        playedAt: Number.isFinite(Number(item.playedAt)) ? Number(item.playedAt) : Date.now()
      });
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
  const hours = String(date.getHours()).padStart(2, "0");
  const mins = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${mins}`;
}

export function getGameInitials(gameName) {
  if (!gameName || typeof gameName !== "string") return "OST";
  const stopWords = new Set(["the", "of", "and", "v", "iii"]);
  const words = gameName
    .replace(/[:\-–]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "OST";
  const meaningful = words.filter((w) => !stopWords.has(w.toLowerCase()));
  const source = meaningful.length >= 2 ? meaningful : words;

  if (source.length === 1) {
    return source[0].slice(0, 3).toUpperCase();
  }
  return source
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function getTrackYoutubeUrl(track, overrideId = null) {
  const id = overrideId || (track ? track.youtubeId : "");
  if (!isPlaceholderYoutubeId(id)) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(id.trim())}`;
  }
  if (track) {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.game} ${track.title} OST`)}`;
  }
  return "https://www.youtube.com";
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildMotifElements(motif, color) {
  switch (motif) {
    case "triforce":
      return `
        <polygon points="160,64 218,166 102,166" fill="none" stroke="${color}" stroke-width="2.2" opacity="0.82"/>
        <polygon points="160,64 189,115 131,115" fill="${color}" opacity="0.2"/>
        <polygon points="131,115 160,166 102,166" fill="${color}" opacity="0.28"/>
        <polygon points="189,115 218,166 160,166" fill="${color}" opacity="0.28"/>
      `;
    case "peaks":
      return `
        <path d="M24 226 L104 114 L154 176 L206 94 L296 226 Z" fill="${color}" opacity="0.18"/>
        <path d="M24 226 L104 114 L154 176 L206 94 L296 226" fill="none" stroke="${color}" stroke-width="2" opacity="0.72"/>
        <circle cx="222" cy="76" r="22" fill="${color}" opacity="0.24"/>
      `;
    case "spire":
      return `
        <path d="M160 52 L176 118 L210 198 L110 198 L144 118 Z" fill="none" stroke="#e4e4e7" stroke-width="1.8" opacity="0.55"/>
        <circle cx="160" cy="126" r="34" fill="${color}" opacity="0.22"/>
        <line x1="160" y1="40" x2="160" y2="216" stroke="${color}" stroke-width="1.5" opacity="0.55"/>
      `;
    case "cube":
      return `
        <polygon points="160,64 222,100 160,136 98,100" fill="${color}" opacity="0.34" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1.2"/>
        <polygon points="98,100 160,136 160,204 98,168" fill="${color}" opacity="0.18" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.2"/>
        <polygon points="222,100 160,136 160,204 222,168" fill="${color}" opacity="0.1" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1.2"/>
      `;
    case "blades":
      return `
        <line x1="88" y1="196" x2="226" y2="66" stroke="#f4f4f5" stroke-width="2.6" stroke-linecap="round" opacity="0.72"/>
        <line x1="232" y1="196" x2="94" y2="66" stroke="${color}" stroke-width="2.6" stroke-linecap="round" opacity="0.82"/>
        <circle cx="160" cy="131" r="44" fill="none" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 6" opacity="0.5"/>
      `;
    case "ring":
      return `
        <circle cx="160" cy="132" r="64" fill="none" stroke="${color}" stroke-width="2.6" opacity="0.75"/>
        <circle cx="160" cy="132" r="48" fill="none" stroke="#f4f4f5" stroke-width="1" opacity="0.4"/>
        <circle cx="160" cy="132" r="18" fill="${color}" opacity="0.28"/>
      `;
    case "shard":
      return `
        <polygon points="160,48 214,132 160,214 106,132" fill="${color}" opacity="0.24" stroke="${color}" stroke-width="2"/>
        <polygon points="160,78 190,132 160,186 130,132" fill="#ffffff" opacity="0.14"/>
      `;
    case "eclipse":
      return `
        <circle cx="160" cy="130" r="54" fill="#09090b" stroke="${color}" stroke-width="3" opacity="0.92"/>
        <circle cx="160" cy="130" r="68" fill="none" stroke="${color}" stroke-width="1" opacity="0.45"/>
      `;
    case "hex":
      return `
        <polygon points="160,64 218,98 218,166 160,200 102,166 102,98" fill="${color}" opacity="0.18" stroke="${color}" stroke-width="2"/>
        <polygon points="160,88 198,110 198,154 160,176 122,154 122,110" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1.2"/>
      `;
    case "grid":
      return `
        <g stroke="${color}" stroke-width="1" opacity="0.45">
          <line x1="40" y1="162" x2="280" y2="162"/>
          <line x1="20" y1="186" x2="300" y2="186"/>
          <line x1="0" y1="214" x2="320" y2="214"/>
          <line x1="160" y1="138" x2="160" y2="240"/>
          <line x1="135" y1="138" x2="72" y2="240"/>
          <line x1="185" y1="138" x2="248" y2="240"/>
        </g>
        <circle cx="160" cy="116" r="40" fill="${color}" opacity="0.3"/>
      `;
    case "soul":
      return `
        <path d="M160 184 C160 184 96 144 96 104 C96 82 114 68 134 68 C146 68 155 75 160 84 C165 75 174 68 186 68 C206 68 224 82 224 104 C224 144 160 184 160 184 Z" fill="${color}" opacity="0.28" stroke="${color}" stroke-width="2"/>
      `;
    case "prism":
      return `
        <polygon points="160,56 228,188 92,188" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2"/>
        <line x1="56" y1="136" x2="132" y2="126" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>
        <line x1="188" y1="126" x2="268" y2="148" stroke="${color}" stroke-width="4" opacity="0.75"/>
      `;
    case "horizon":
      return `
        <circle cx="160" cy="136" r="44" fill="${color}" opacity="0.32"/>
        <line x1="36" y1="158" x2="284" y2="158" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1.5"/>
        <line x1="68" y1="174" x2="252" y2="174" stroke="${color}" stroke-opacity="0.55" stroke-width="1.2"/>
      `;
    case "orbit":
    default:
      return `
        <ellipse cx="160" cy="132" rx="84" ry="30" transform="rotate(-22 160 132)" fill="none" stroke="${color}" stroke-width="1.8" opacity="0.7"/>
        <ellipse cx="160" cy="132" rx="84" ry="30" transform="rotate(28 160 132)" fill="none" stroke="#ffffff" stroke-opacity="0.32" stroke-width="1.2"/>
        <circle cx="160" cy="132" r="24" fill="${color}" opacity="0.32"/>
      `;
  }
}

export function generateGameArtworkDataUrl(track) {
  if (!track) return "";
  const color = isValidHexColor(track.color) ? track.color : "#B8B8B8";
  const initials = escapeXml(getGameInitials(track.game));
  const year = escapeXml(track.year || "");
  const motif = track.motif || getGameMetadata(track.game).motif;
  const motifSvg = buildMotifElements(motif, color);

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#222226"/>
      <stop offset="55%" stop-color="#121215"/>
      <stop offset="100%" stop-color="#08080a"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="55%">
      <stop offset="0%" stop-color="${color}" stop-opacity="0.42"/>
      <stop offset="65%" stop-color="${color}" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#08080a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="35%" stop-color="#ffffff" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="320" height="320" fill="url(#bg)"/>
  <rect width="320" height="320" fill="url(#glow)"/>
  <circle cx="160" cy="132" r="106" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1"/>
  ${motifSvg}
  <rect x="0" y="0" width="320" height="320" fill="url(#sheen)"/>
  <text x="24" y="274" fill="#f0f0f0" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="700" letter-spacing="2">${initials}</text>
  <text x="296" y="274" text-anchor="end" fill="#b8b8b8" font-family="ui-monospace, monospace" font-size="14" font-weight="600" letter-spacing="1.5">${year}</text>
  <line x1="24" y1="290" x2="296" y2="290" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"/>
</svg>`.trim();

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
