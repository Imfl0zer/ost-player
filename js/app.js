import { catalog, legacyIdMap } from "./tracks.js";
import {
  MAX_HISTORY_ITEMS,
  THEMES,
  ACCENT_PRESETS,
  DEFAULT_SETTINGS,
  normalizeSettings,
  isValidHexColor,
  getTrackExternalLinks,
  getTrackStatus,
  getTrackSourceSummary,
  migrateStoredIds,
  paginateItems,
  searchTracks,
  getFilteredTracks,
  getAvailableFavoritesCount,
  pickRandomTrack,
  addHistoryEntry,
  clearHistoryEntries,
  serializeHistory,
  deserializeHistory,
  formatTime,
  formatClockTime,
  getGameInitials,
  generateArtworkDataUrl
} from "./logic.js";

const trackLibrary = catalog.tracks;
const trackById = new Map(trackLibrary.map((t) => [t.id, t]));

const FAVORITES_KEY = "game_ost_favorites_v1";
const HISTORY_KEY = "game_ost_history_v1";
const SETTINGS_KEY = "game_ost_settings_v1";

const PAGE_SIZE = 40;
const artworkCache = new Map();

const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ */
/* Storage with legacy ID migration                                   */
/* ------------------------------------------------------------------ */

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return new Set();
    const migrated = migrateStoredIds(parsed, legacyIdMap);
    return new Set(migrated.filter((id) => trackById.has(id)));
  } catch {
    return new Set();
  }
}

function saveFavorites(set) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...set]));
  } catch {
    /* storage unavailable */
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migrated = parsed.map((entry) => ({
      ...entry,
      trackId: legacyIdMap.get(entry.trackId) || entry.trackId
    }));
    return deserializeHistory(JSON.stringify(migrated), trackLibrary);
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, serializeHistory(history));
  } catch {
    /* storage unavailable */
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return normalizeSettings(raw ? JSON.parse(raw) : DEFAULT_SETTINGS);
  } catch {
    return normalizeSettings(DEFAULT_SETTINGS);
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const state = {
  generation: 0,
  currentTrack: null,
  currentSources: [],
  currentSourceIndex: 0,
  triedIndices: new Set(),
  activeEngine: null,
  engine: null,
  isPlaying: false,
  isManualPause: false,
  pendingAutoPlay: false,
  isSeeking: false,
  shuffle: true,
  repeat: "off",
  volume: 75,
  isMuted: false,
  activeFilter: "all",
  activePanelTab: "history",
  visibleCount: PAGE_SIZE,
  recentRandomIds: [],
  playStack: [],
  history: loadHistory(),
  favorites: loadFavorites(),
  settings: loadSettings(),
  searchMatches: [],
  searchHighlight: -1,
  durationSec: 0,
  historyRecordedToken: -1,
  scApiLoading: false,
  scApiQueue: [],
  scApiReady: false,
  scWidget: null
};

/* ------------------------------------------------------------------ */
/* DOM refs                                                            */
/* ------------------------------------------------------------------ */

const dom = {
  search: $("search"),
  searchInput: $("searchInput"),
  searchClear: $("searchClear"),
  searchResults: $("searchResults"),
  settingsBtn: $("settingsBtn"),
  filters: $("filters"),
  libraryTitle: $("libraryTitle"),
  libraryCount: $("libraryCount"),
  libraryGrid: $("libraryGrid"),
  loadMore: $("loadMore"),
  nowPlaying: $("nowPlaying"),
  tabHistory: $("tabHistory"),
  tabQueue: $("tabQueue"),
  clearHistory: $("clearHistory"),
  sideCount: $("sideCount"),
  sideList: $("sideList"),
  playerbar: $("playerbar"),
  playerArt: $("playerArt"),
  playerTitle: $("playerTitle"),
  playerGame: $("playerGame"),
  favBtn: $("favBtn"),
  btnRepeat: $("btnRepeat"),
  btnPrev: $("btnPrev"),
  btnPlay: $("btnPlay"),
  btnNext: $("btnNext"),
  btnShuffle: $("btnShuffle"),
  progress: $("progress"),
  curTime: $("curTime"),
  totalTime: $("totalTime"),
  statusBadge: $("statusBadge"),
  externalLinks: $("externalLinks"),
  btnMute: $("btnMute"),
  volume: $("volume"),
  scHost: $("scHost"),
  bcHost: $("bcHost"),
  settingsDialog: $("settingsDialog"),
  settingsClose: $("settingsClose"),
  settingsDone: $("settingsDone"),
  resetSettings: $("resetSettings"),
  themeGrid: $("themeGrid"),
  accentSwatches: $("accentSwatches"),
  customAccent: $("customAccent"),
  animationsToggle: $("animationsToggle"),
  toasts: $("toasts"),
  audioEl: $("audio")
};

let manualEmbedEl = null;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "error" : ""}`;
  toast.textContent = message;
  dom.toasts.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.24s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}

function setArtwork(img, track) {
  if (!img || !track) return;
  const fallback = getFallbackArtwork(track);
  const primary = track.coverUrl && track.coverUrl.trim() ? track.coverUrl : fallback;
  img.onerror = () => {
    img.onerror = null;
    if (img.src !== fallback) img.src = fallback;
  };
  img.src = primary;
}

function getFallbackArtwork(track) {
  if (!artworkCache.has(track.id)) artworkCache.set(track.id, generateArtworkDataUrl(track));
  return artworkCache.get(track.id);
}

function setPlayStateUI(playing) {
  state.isPlaying = playing;
  dom.playerbar.classList.toggle("is-playing", playing);
  dom.btnPlay.setAttribute("aria-label", playing ? "Пауза" : "Играть");
}

function setStatus(badge, text) {
  if (badge === "direct") dom.statusBadge.className = "status badge badge-direct";
  else if (badge === "embed") dom.statusBadge.className = "status badge badge-embed";
  else if (badge === "external") dom.statusBadge.className = "status badge badge-external";
  else dom.statusBadge.className = "status";
  dom.statusBadge.textContent = text;
}

function setProgressUI(current, duration) {
  if (duration > 0) {
    dom.progress.value = String((current / duration) * 100);
    dom.totalTime.textContent = formatTime(duration);
  }
  dom.curTime.textContent = formatTime(current);
}

function applyVolume() {
  const vol = state.isMuted ? 0 : state.volume;
  if (state.engine) state.engine.setVolume(vol);
  dom.volume.value = String(vol);
  dom.btnMute.classList.toggle("is-active", state.isMuted);
}

function isInteractive(el) {
  const tag = el && el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A" || (el && el.isContentEditable);
}

/* ------------------------------------------------------------------ */
/* Engines (generation token guards against stale events)             */
/* ------------------------------------------------------------------ */

function createAudioEngine(source) {
  const gen = state.generation;
  const url = source.url;
  const audio = dom.audioEl;
  const ok = () => gen === state.generation && state.activeEngine === "audio";

  audio.src = url;
  audio.load();

  audio.onloadedmetadata = () => { if (ok()) { state.durationSec = audio.duration || 0; setProgressUI(0, state.durationSec); } };
  audio.ontimeupdate = () => { if (ok() && !state.isSeeking) setProgressUI(audio.currentTime || 0, audio.duration || 0); };
  audio.onplay = () => { if (ok()) onStartedPlaying(); };
  audio.onpause = () => { if (ok()) onPaused(); };
  audio.onended = () => { if (ok()) onEnded(); };
  audio.onerror = () => { if (ok() && audio.getAttribute("src")) onSourceError("Ошибка загрузки аудиофайла"); };

  return {
    type: "audio",
    canPause: true,
    canSeek: true,
    supportsAutoNext: true,
    manualControl: false,
    play() {
      const p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch((err) => {
          if (ok() && err && err.name !== "AbortError") onSourceError("Не удалось воспроизвести аудио");
        });
      }
    },
    pause() { audio.pause(); },
    seek(sec) { try { audio.currentTime = sec; } catch { /* ignore */ } },
    setVolume(v) { audio.volume = Math.max(0, Math.min(1, v / 100)); audio.muted = state.isMuted; },
    destroy() { audio.pause(); audio.removeAttribute("src"); audio.load(); }
  };
}

function createSoundCloudEngine(source) {
  const gen = state.generation;
  const url = source.url;
  const host = dom.scHost;
  host.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.title = "SoundCloud player";
  iframe.allow = "autoplay";
  iframe.src =
    `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}` +
    `&auto_play=false&buying=false&sharing=false&download=false&show_artwork=false` +
    `&show_comments=false&show_playcount=false&show_user=false&hide_related=true&visual=false`;
  host.appendChild(iframe);

  let widget = null;
  const ok = () => gen === state.generation && state.activeEngine === "soundcloud" && state.scWidget === widget;

  ensureSoundCloudApi(() => {
    if (gen !== state.generation || state.activeEngine !== "soundcloud") return;
    if (!window.SC || typeof window.SC.Widget !== "function") {
      if (ok()) onSourceError("SoundCloud Widget API недоступен");
      return;
    }
    widget = window.SC.Widget(iframe);
    state.scWidget = widget;

    widget.bind(window.SC.Widget.Events.READY, () => {
      if (!ok()) return;
      widget.getDuration((ms) => {
        if (ok()) { state.durationSec = (ms || 0) / 1000; setProgressUI(0, state.durationSec); }
      });
      applyVolume();
      if (state.pendingAutoPlay && !state.isManualPause) widget.play();
    });
    widget.bind(window.SC.Widget.Events.PLAY, () => { if (ok()) onStartedPlaying(); });
    widget.bind(window.SC.Widget.Events.PAUSE, () => { if (ok()) onPaused(); });
    widget.bind(window.SC.Widget.Events.FINISH, () => { if (ok()) onEnded(); });
    widget.bind(window.SC.Widget.Events.ERROR, () => { if (ok()) onSourceError("Ошибка воспроизведения SoundCloud"); });
    widget.bind(window.SC.Widget.Events.PLAY_PROGRESS, (data) => {
      if (ok() && !state.isSeeking) setProgressUI((data && data.currentPosition || 0) / 1000, state.durationSec);
    });
  });

  return {
    type: "soundcloud",
    canPause: true,
    canSeek: true,
    supportsAutoNext: true,
    manualControl: false,
    play() { if (widget) widget.play(); },
    pause() { if (widget) widget.pause(); },
    seek(sec) { if (widget) widget.seekTo(Math.max(0, sec * 1000)); },
    setVolume(v) { if (widget) widget.setVolume(v); },
    destroy() { state.scWidget = null; host.innerHTML = ""; }
  };
}

function createBandcampEngine(source) {
  const gen = state.generation;
  const host = dom.bcHost;
  host.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.title = "Bandcamp player";
  iframe.setAttribute("seamless", "");
  const accent = (state.settings.accentColor || "7c8cff").replace("#", "");
  iframe.src =
    `https://bandcamp.com/EmbeddedPlayer/track=${encodeURIComponent(source.trackId)}` +
    `/size=large/bgcol=18181b/linkcol=${encodeURIComponent(accent)}/tracklist=false/artwork=small/transparent=true/`;
  host.appendChild(iframe);

  if (manualEmbedEl) {
    manualEmbedEl.hidden = false;
    manualEmbedEl.appendChild(iframe);
  }

  return {
    type: "bandcamp",
    canPause: false,
    canSeek: false,
    supportsAutoNext: false,
    manualControl: true,
    play() { recordHistoryOnce(); setStatus("embed", "Управление внутри плеера Bandcamp"); },
    pause() {},
    seek() {},
    setVolume() {},
    destroy() { host.innerHTML = ""; if (manualEmbedEl) { manualEmbedEl.hidden = true; manualEmbedEl.innerHTML = ""; } }
  };
}

function createEngine(source) {
  if (source.type === "audio") return createAudioEngine(source);
  if (source.type === "soundcloud") return createSoundCloudEngine(source);
  if (source.type === "bandcamp") return createBandcampEngine(source);
  return null;
}

function ensureSoundCloudApi(onReady) {
  if (window.SC && typeof window.SC.Widget === "function") {
    state.scApiReady = true;
    onReady();
    return;
  }
  state.scApiQueue.push(onReady);
  if (state.scApiLoading) return;
  state.scApiLoading = true;
  const script = document.createElement("script");
  script.src = "https://w.soundcloud.com/player/api.js";
  script.async = true;
  script.onload = () => {
    state.scApiLoading = false;
    state.scApiReady = true;
    const queue = state.scApiQueue;
    state.scApiQueue = [];
    queue.forEach((fn) => fn());
  };
  script.onerror = () => {
    state.scApiLoading = false;
    state.scApiReady = false;
    const queue = state.scApiQueue;
    state.scApiQueue = [];
    queue.forEach((fn) => fn());
  };
  document.head.appendChild(script);
}

/* ------------------------------------------------------------------ */
/* Playback state machine                                              */
/* ------------------------------------------------------------------ */

function clearEngine() {
  const engine = state.engine;
  state.engine = null;
  state.activeEngine = null;
  state.scWidget = null;
  if (engine) {
    try { engine.destroy(); } catch { /* ignore */ }
  }
  dom.scHost.innerHTML = "";
  dom.bcHost.innerHTML = "";
  if (manualEmbedEl) {
    manualEmbedEl.hidden = true;
    manualEmbedEl.innerHTML = "";
  }
}

function recordHistoryOnce() {
  if (!state.currentTrack) return;
  if (state.historyRecordedToken === state.generation) return;
  state.historyRecordedToken = state.generation;
  state.history = addHistoryEntry(state.history, state.currentTrack);
  saveHistory(state.history);
  renderSide();
}

function onStartedPlaying() {
  state.isPlaying = true;
  state.isManualPause = false;
  state.pendingAutoPlay = true;
  setPlayStateUI(true);
  recordHistoryOnce();
}

function onPaused() {
  state.isPlaying = false;
  state.isManualPause = true;
  state.pendingAutoPlay = false;
  setPlayStateUI(false);
}

function onEnded() {
  state.isPlaying = false;
  setPlayStateUI(false);
  if (state.repeat === "one") {
    activateSource(0, true);
    return;
  }
  next();
}

function onSourceError(reason) {
  if (state.isManualPause) return;
  tryNextSource(reason);
}

function tryNextSource(reason) {
  const track = state.currentTrack;
  if (!track) return;
  const wantAutoPlay = state.pendingAutoPlay;
  let next = -1;
  for (let i = 0; i < state.currentSources.length; i += 1) {
    if (!state.triedIndices.has(i)) { next = i; break; }
  }
  if (next !== -1) {
    showToast(`${reason} — пробуем другой источник.`);
    activateSource(next, wantAutoPlay);
    return;
  }
  clearEngine();
  setStatus("external", "Источники недоступны");
  showToast(`Не удалось воспроизвести «${track.title}» ни из одного источника.`, "error");
  renderExternalLinks(track);
}

function activateSource(index, autoplay) {
  const source = state.currentSources[index];
  if (!source) {
    clearEngine();
    setStatus("external", "Только внешние ссылки");
    renderExternalLinks(state.currentTrack);
    return;
  }

  clearEngine();

  state.currentSourceIndex = index;
  state.triedIndices.add(index);
  state.pendingAutoPlay = autoplay;
  state.isManualPause = !autoplay;
  state.activeEngine = source.type;

  state.engine = createEngine(source);
  if (!state.engine) {
    state.activeEngine = null;
    setStatus("external", "Источник не поддерживается");
    renderExternalLinks(state.currentTrack);
    return;
  }

  state.engine.setVolume(state.isMuted ? 0 : state.volume);

  if (source.manualControl) {
    setStatus("embed", "Управление внутри плеера Bandcamp");
    if (autoplay) recordHistoryOnce();
  } else if (autoplay) {
    setStatus("embed", "Загрузка…");
    state.engine.play();
  } else {
    setStatus("embed", "Готово к воспроизведению");
  }
}

function loadTrack(track, { autoplay = true } = {}) {
  if (!track) return;
  if (state.currentTrack && state.currentTrack.id !== track.id) {
    state.playStack.push(state.currentTrack);
    if (state.playStack.length > 30) state.playStack.shift();
  }
  state.generation += 1;
  state.currentTrack = track;
  state.currentSources = track.sources;
  state.currentSourceIndex = 0;
  state.triedIndices = new Set();
  state.isPlaying = false;
  state.isManualPause = !autoplay;
  state.pendingAutoPlay = autoplay;
  state.durationSec = 0;
  state.historyRecordedToken = -1;
  setPlayStateUI(false);
  setProgressUI(0, 0);
  updatePlayerUI(track);
  updateNowPlaying(track);
  renderLibrary();
  activateSource(0, autoplay);
}

function togglePlay() {
  if (!state.currentTrack) return;
  if (state.activeEngine === "bandcamp" || (state.engine && state.engine.manualControl)) {
    recordHistoryOnce();
    setStatus("embed", "Управление внутри плеера Bandcamp");
    showToast("Используйте кнопку Play внутри плеера Bandcamp.");
    return;
  }
  if (!state.engine) {
    showToast("Для этого трека доступны только внешние ссылки.");
    return;
  }
  if (state.isPlaying) {
    state.isManualPause = true;
    state.pendingAutoPlay = false;
    state.engine.pause();
    setPlayStateUI(false);
  } else {
    state.isManualPause = false;
    state.pendingAutoPlay = true;
    setStatus("embed", "Загрузка…");
    state.engine.play();
  }
}

function next() {
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  if (!pool.length) return;
  let track;
  if (state.shuffle) {
    const picked = pickRandomTrack(pool, state.recentRandomIds, state.currentTrack ? state.currentTrack.id : null);
    track = picked.track;
    state.recentRandomIds = picked.nextRecentIds;
  } else {
    const idx = pool.findIndex((t) => state.currentTrack && t.id === state.currentTrack.id);
    track = pool[(idx + 1) % pool.length];
  }
  if (track) loadTrack(track, { autoplay: true });
}

function prev() {
  if (state.playStack.length) {
    const track = state.playStack.pop();
    loadTrack(track, { autoplay: true });
    return;
  }
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  if (!pool.length) return;
  const idx = pool.findIndex((t) => state.currentTrack && t.id === state.currentTrack.id);
  const prevIdx = idx <= 0 ? pool.length - 1 : idx - 1;
  loadTrack(pool[prevIdx], { autoplay: true });
}

function randomTrack() {
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  if (!pool.length) return;
  const picked = pickRandomTrack(pool, state.recentRandomIds, state.currentTrack ? state.currentTrack.id : null);
  state.recentRandomIds = picked.nextRecentIds;
  if (picked.track) loadTrack(picked.track, { autoplay: true });
}

/* ------------------------------------------------------------------ */
/* Rendering: library, filters, side, now-playing                      */
/* ------------------------------------------------------------------ */

function statusBadgeClass(status) {
  if (status === "direct") return "badge badge-direct";
  if (status === "embed") return "badge badge-embed";
  return "badge badge-external";
}

function statusBadgeLabel(status) {
  if (status === "direct") return "Direct";
  if (status === "embed") return "Embed";
  return "External";
}

function renderLibrary() {
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  const page = paginateItems(pool, state.visibleCount);
  dom.libraryTitle.textContent = state.activeFilter === "all"
    ? "Все треки"
    : state.activeFilter === "favorites" ? "Избранное" : state.activeFilter;
  dom.libraryCount.textContent = `${page.visibleItems.length} / ${page.total}`;
  dom.libraryGrid.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const track of page.visibleItems) frag.appendChild(renderTrackCard(track));
  dom.libraryGrid.appendChild(frag);
  dom.loadMore.hidden = !page.hasMore;
  if (page.hasMore) dom.loadMore.textContent = `Показать ещё ${Math.min(PAGE_SIZE, page.remaining)}`;
}

function renderTrackCard(track) {
  const card = document.createElement("div");
  card.className = `track-card ${state.currentTrack && state.currentTrack.id === track.id ? "is-current" : ""}`;

  const art = document.createElement("div");
  art.className = "art";
  const img = document.createElement("img");
  img.alt = track.game;
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  setArtwork(img, track);
  art.appendChild(img);

  const veil = document.createElement("div");
  veil.className = "veil";
  const playMini = document.createElement("button");
  playMini.className = "play-mini";
  playMini.setAttribute("aria-label", `Играть ${track.title}`);
  playMini.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  playMini.addEventListener("click", () => loadTrack(track, { autoplay: true }));
  veil.appendChild(playMini);
  art.appendChild(veil);

  const body = document.createElement("div");
  body.className = "body";
  const title = document.createElement("div");
  title.className = "title";
  title.textContent = track.title;
  const game = document.createElement("div");
  game.className = "game";
  game.textContent = track.game;
  body.appendChild(title);
  body.appendChild(game);

  const meta = document.createElement("div");
  meta.className = "meta";
  const year = document.createElement("span");
  year.className = "year";
  year.textContent = track.year || "";
  const favMini = document.createElement("button");
  favMini.className = `fav-mini ${state.favorites.has(track.id) ? "is-fav" : ""}`;
  favMini.textContent = state.favorites.has(track.id) ? "♥" : "♡";
  favMini.setAttribute("aria-label", "В избранное");
  favMini.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleFavorite(track.id);
  });
  meta.appendChild(year);
  meta.appendChild(favMini);
  body.appendChild(meta);

  card.appendChild(art);
  card.appendChild(body);
  card.addEventListener("click", () => loadTrack(track, { autoplay: true }));
  return card;
}

function renderFilters() {
  const counts = new Map();
  for (const t of trackLibrary) counts.set(t.game, (counts.get(t.game) || 0) + 1);
  const favCount = getAvailableFavoritesCount(trackLibrary, state.favorites);
  const chips = [
    { key: "all", label: "Все", count: trackLibrary.length },
    { key: "favorites", label: "Избранное", count: favCount },
    ...Array.from(counts.entries()).map(([game, count]) => ({ key: game, label: game, count }))
  ];
  dom.filters.innerHTML = "";
  for (const chip of chips) {
    const btn = document.createElement("button");
    btn.className = `chip ${state.activeFilter === chip.key ? "is-active" : ""}`;
    btn.setAttribute("aria-pressed", String(state.activeFilter === chip.key));
    btn.innerHTML = `<span>${escapeHtml(chip.label)}</span><span class="n">${chip.count}</span>`;
    btn.addEventListener("click", () => {
      if (state.activeFilter === chip.key) return;
      if (chip.key === "favorites" && favCount === 0) {
        showToast("В избранном пока нет треков.");
        return;
      }
      state.activeFilter = chip.key;
      state.visibleCount = PAGE_SIZE;
      renderFilters();
      renderLibrary();
      renderSide();
    });
    dom.filters.appendChild(btn);
  }
}

function renderNowPlayingShell() {
  dom.nowPlaying.innerHTML = `
    <div class="np-art"><img id="npArt" alt="" /></div>
    <div class="np-game" id="npGame">—</div>
    <div class="np-title" id="npTitle">Ничего не играет</div>
    <div class="np-composer" id="npComposer">Выберите трек из библиотеки</div>
    <div class="np-meta" id="npMeta"></div>
    <div class="np-desc" id="npDesc"></div>
    <div class="manual-embed" id="manualEmbed" hidden></div>
    <div class="np-links" id="npLinks"></div>
  `;
  manualEmbedEl = $("manualEmbed");
}

function updateNowPlaying(track) {
  const npArt = $("npArt");
  const npGame = $("npGame");
  const npTitle = $("npTitle");
  const npComposer = $("npComposer");
  const npMeta = $("npMeta");
  const npDesc = $("npDesc");
  const npLinks = $("npLinks");
  if (!npArt || !track) return;
  setArtwork(npArt, track);
  npGame.textContent = track.game;
  npTitle.textContent = track.title;
  npComposer.textContent = `${track.composer || "Композитор не указан"} · ${track.year || "—"}`;
  npMeta.innerHTML = `
    <span class="${statusBadgeClass(track.status)}">${statusBadgeLabel(track.status)}</span>
    <span class="badge badge-embed">${escapeHtml(getTrackSourceSummary(track))}</span>
  `;
  npDesc.textContent = track.description || "";
  renderExternalLinks(track, npLinks);
}

function renderExternalLinks(track, target) {
  const links = track ? getTrackExternalLinks(track) : [];
  const container = target || dom.externalLinks;
  if (!container) return;
  container.innerHTML = "";
  for (const link of links) {
    const a = document.createElement("a");
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = link.label;
    container.appendChild(a);
  }
}

function updatePlayerUI(track) {
  setArtwork(dom.playerArt, track);
  dom.playerTitle.textContent = track.title;
  dom.playerGame.textContent = track.game;
  dom.favBtn.classList.toggle("is-fav", state.favorites.has(track.id));
  dom.favBtn.setAttribute("aria-pressed", String(state.favorites.has(track.id)));
  const status = getTrackStatus(track);
  if (status === "direct") setStatus("direct", "Direct MP3");
  else if (status === "embed") setStatus("embed", "Embed");
  else setStatus("external", "Внешняя ссылка");
  renderExternalLinks(track);
}

function renderSide() {
  const isHistory = state.activePanelTab === "history";
  dom.tabHistory.classList.toggle("is-active", isHistory);
  dom.tabQueue.classList.toggle("is-active", !isHistory);
  dom.tabHistory.setAttribute("aria-selected", String(isHistory));
  dom.tabQueue.setAttribute("aria-selected", String(!isHistory));
  dom.clearHistory.style.display = isHistory ? "" : "none";
  dom.clearHistory.disabled = !state.history.length;

  dom.sideList.innerHTML = "";
  if (isHistory) {
    dom.sideCount.textContent = `${state.history.length} / ${MAX_HISTORY_ITEMS}`;
    if (!state.history.length) {
      dom.sideList.innerHTML = '<li class="empty">История пуста. Запустите трек.</li>';
      return;
    }
    for (const entry of state.history) {
      const track = trackById.get(entry.trackId);
      if (!track) continue;
      dom.sideList.appendChild(renderRow(track, formatClockTime(entry.playedAt)));
    }
  } else {
    const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
    dom.sideCount.textContent = `Очередь: ${pool.length}`;
    if (!pool.length) {
      dom.sideList.innerHTML = '<li class="empty">Очередь пуста.</li>';
      return;
    }
    for (const track of pool.slice(0, 100)) dom.sideList.appendChild(renderRow(track, null));
  }
}

function renderRow(track, timeText) {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.className = `row ${state.currentTrack && state.currentTrack.id === track.id ? "is-current" : ""}`;
  const img = document.createElement("img");
  img.alt = track.game;
  img.loading = "lazy";
  setArtwork(img, track);
  const info = document.createElement("span");
  info.className = "info";
  const rt = document.createElement("span");
  rt.className = "rt";
  rt.textContent = track.title;
  const rs = document.createElement("span");
  rs.className = "rs";
  rs.textContent = track.game;
  info.appendChild(rt);
  info.appendChild(rs);
  btn.appendChild(img);
  btn.appendChild(info);
  if (timeText) {
    const time = document.createElement("span");
    time.className = "time";
    time.textContent = timeText;
    btn.appendChild(time);
  }
  btn.addEventListener("click", () => loadTrack(track, { autoplay: true }));
  li.appendChild(btn);
  return li;
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

let searchTimer = null;

function renderSearchResults() {
  const query = dom.searchInput.value.trim();
  dom.searchClear.hidden = query.length === 0;
  if (!query) {
    state.searchMatches = [];
    dom.searchResults.hidden = true;
    dom.searchInput.setAttribute("aria-expanded", "false");
    return;
  }
  const matches = searchTracks(trackLibrary, query, 12);
  state.searchMatches = matches;
  state.searchHighlight = matches.length ? 0 : -1;
  dom.searchResults.innerHTML = "";
  if (!matches.length) {
    dom.searchResults.innerHTML = '<div class="search-empty">Ничего не найдено.</div>';
  } else {
    matches.forEach((track, i) => {
      const btn = document.createElement("button");
      btn.className = `search-result ${i === 0 ? "is-highlighted" : ""}`;
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(i === 0));
      const img = document.createElement("img");
      img.alt = track.game;
      img.loading = "lazy";
      setArtwork(img, track);
      const info = document.createElement("span");
      info.innerHTML = `<span class="t">${escapeHtml(track.title)}</span><br><span class="s">${escapeHtml(track.game)} · ${escapeHtml(track.composer || "")}</span>`;
      const year = document.createElement("span");
      year.className = "y";
      year.textContent = track.year || "";
      btn.appendChild(img);
      btn.appendChild(info);
      btn.appendChild(year);
      btn.addEventListener("click", () => {
        loadTrack(track, { autoplay: true });
        closeSearch();
      });
      dom.searchResults.appendChild(btn);
    });
  }
  dom.searchResults.hidden = false;
  dom.searchInput.setAttribute("aria-expanded", "true");
}

function updateSearchHighlight() {
  const items = dom.searchResults.querySelectorAll(".search-result");
  items.forEach((el, i) => {
    const active = i === state.searchHighlight;
    el.classList.toggle("is-highlighted", active);
    el.setAttribute("aria-selected", String(active));
  });
}

function closeSearch() {
  state.searchMatches = [];
  state.searchHighlight = -1;
  dom.searchResults.hidden = true;
  dom.searchInput.setAttribute("aria-expanded", "false");
}

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */

function toggleFavorite(id) {
  if (state.favorites.has(id)) {
    state.favorites.delete(id);
  } else {
    state.favorites.add(id);
  }
  saveFavorites(state.favorites);
  updatePlayerUI(state.currentTrack);
  renderLibrary();
  renderFilters();
  renderSide();
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function applySettings() {
  const s = state.settings;
  document.documentElement.setAttribute("data-theme", s.theme);
  document.documentElement.style.setProperty("--accent", s.accentColor);
  document.body.classList.toggle("no-animations", !s.animationsEnabled);
  state.volume = s.volume;
  state.shuffle = s.shuffle;
  state.repeat = s.repeat;
  dom.animationsToggle.checked = s.animationsEnabled;
  dom.customAccent.value = s.accentColor;
  dom.btnShuffle.classList.toggle("is-active", state.shuffle);
  dom.btnRepeat.classList.toggle("is-active", state.repeat !== "off");
  applyVolume();
}

function renderSettings() {
  dom.themeGrid.innerHTML = "";
  for (const theme of Object.values(THEMES)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `theme-opt ${state.settings.theme === theme.id ? "is-active" : ""}`;
    btn.innerHTML = `<span class="dot" style="background:${theme.accent}"></span>${escapeHtml(theme.label)}`;
    btn.addEventListener("click", () => {
      state.settings.theme = theme.id;
      if (!state.settings.useCustomAccent) state.settings.accentColor = theme.accent;
      saveSettings(state.settings);
      applySettings();
      renderSettings();
    });
    dom.themeGrid.appendChild(btn);
  }

  dom.accentSwatches.innerHTML = "";
  for (const preset of ACCENT_PRESETS) {
    const sw = document.createElement("button");
    sw.type = "button";
    sw.className = `swatch ${state.settings.accentColor.toUpperCase() === preset.color.toUpperCase() ? "is-active" : ""}`;
    sw.style.background = preset.color;
    sw.title = preset.label;
    sw.setAttribute("aria-label", preset.label);
    sw.addEventListener("click", () => {
      state.settings.useCustomAccent = true;
      state.settings.accentColor = preset.color;
      saveSettings(state.settings);
      applySettings();
      renderSettings();
    });
    dom.accentSwatches.appendChild(sw);
  }
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */

function onKeydown(e) {
  if (dom.settingsDialog.open) return;
  if (isInteractive(e.target)) return;
  if (e.repeat) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlay();
  } else if (e.code === "ArrowRight") {
    e.preventDefault();
    next();
  } else if (e.code === "ArrowLeft") {
    e.preventDefault();
    prev();
  } else if (e.code === "KeyR") {
    e.preventDefault();
    randomTrack();
  }
}

/* ------------------------------------------------------------------ */
/* Utils                                                               */
/* ------------------------------------------------------------------ */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ------------------------------------------------------------------ */
/* Bind events                                                         */
/* ------------------------------------------------------------------ */

function bindEvents() {
  dom.settingsBtn.addEventListener("click", () => dom.settingsDialog.showModal());
  dom.settingsClose.addEventListener("click", () => dom.settingsDialog.close());
  dom.settingsDone.addEventListener("click", () => dom.settingsDialog.close());
  dom.resetSettings.addEventListener("click", () => {
    state.settings = normalizeSettings(DEFAULT_SETTINGS);
    saveSettings(state.settings);
    applySettings();
    renderSettings();
  });
  dom.animationsToggle.addEventListener("change", () => {
    state.settings.animationsEnabled = dom.animationsToggle.checked;
    saveSettings(state.settings);
    applySettings();
  });
  dom.customAccent.addEventListener("input", () => {
    if (!isValidHexColor(dom.customAccent.value)) return;
    state.settings.useCustomAccent = true;
    state.settings.accentColor = dom.customAccent.value.toUpperCase();
    saveSettings(state.settings);
    applySettings();
    renderSettings();
  });

  dom.btnPlay.addEventListener("click", togglePlay);
  dom.btnNext.addEventListener("click", next);
  dom.btnPrev.addEventListener("click", prev);
  dom.btnShuffle.addEventListener("click", () => {
    state.shuffle = !state.shuffle;
    state.settings.shuffle = state.shuffle;
    saveSettings(state.settings);
    dom.btnShuffle.classList.toggle("is-active", state.shuffle);
    showToast(state.shuffle ? "Перемешивание включено" : "Перемешивание выключено");
  });
  dom.btnRepeat.addEventListener("click", () => {
    state.repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
    state.settings.repeat = state.repeat;
    saveSettings(state.settings);
    dom.btnRepeat.classList.toggle("is-active", state.repeat !== "off");
    showToast(state.repeat === "off" ? "Повтор выключен" : state.repeat === "all" ? "Повтор плейлиста" : "Повтор одного трека");
  });
  dom.favBtn.addEventListener("click", () => {
    if (state.currentTrack) toggleFavorite(state.currentTrack.id);
  });

  dom.progress.addEventListener("input", () => {
    state.isSeeking = true;
    const pct = Number(dom.progress.value);
    dom.curTime.textContent = formatTime((pct / 100) * state.durationSec);
  });
  dom.progress.addEventListener("change", () => {
    const pct = Number(dom.progress.value);
    if (state.engine && state.engine.canSeek && state.durationSec > 0) {
      state.engine.seek((pct / 100) * state.durationSec);
    }
    state.isSeeking = false;
  });

  dom.volume.addEventListener("input", () => {
    state.volume = Number(dom.volume.value);
    state.isMuted = state.volume === 0;
    state.settings.volume = state.volume;
    saveSettings(state.settings);
    applyVolume();
  });
  dom.btnMute.addEventListener("click", () => {
    state.isMuted = !state.isMuted;
    if (!state.isMuted && state.volume === 0) state.volume = 50;
    applyVolume();
  });

  dom.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderSearchResults, 140);
  });
  dom.searchInput.addEventListener("focus", () => {
    if (dom.searchInput.value.trim()) renderSearchResults();
  });
  dom.searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeSearch(); dom.searchInput.blur(); return; }
    if (dom.searchResults.hidden || !state.searchMatches.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      state.searchHighlight = (state.searchHighlight + 1) % state.searchMatches.length;
      updateSearchHighlight();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      state.searchHighlight = (state.searchHighlight - 1 + state.searchMatches.length) % state.searchMatches.length;
      updateSearchHighlight();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const track = state.searchMatches[state.searchHighlight] || state.searchMatches[0];
      if (track) loadTrack(track, { autoplay: true });
      closeSearch();
    }
  });
  dom.searchClear.addEventListener("click", () => {
    dom.searchInput.value = "";
    closeSearch();
    dom.searchInput.focus();
  });
  document.addEventListener("click", (e) => {
    if (dom.search && !dom.search.contains(e.target)) closeSearch();
  });

  dom.tabHistory.addEventListener("click", () => { state.activePanelTab = "history"; renderSide(); });
  dom.tabQueue.addEventListener("click", () => { state.activePanelTab = "queue"; renderSide(); });
  dom.clearHistory.addEventListener("click", () => {
    state.history = clearHistoryEntries();
    saveHistory(state.history);
    renderSide();
    showToast("История очищена.");
  });
  dom.loadMore.addEventListener("click", () => {
    state.visibleCount += PAGE_SIZE;
    renderLibrary();
  });

  document.addEventListener("keydown", onKeydown);
}

/* ------------------------------------------------------------------ */
/* Init                                                                */
/* ------------------------------------------------------------------ */

function init() {
  applySettings();
  renderSettings();
  renderNowPlayingShell();
  renderFilters();
  renderLibrary();
  renderSide();
  bindEvents();
}

init();
