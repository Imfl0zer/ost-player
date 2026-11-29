import { tracks } from "./tracks.js";
import {
  MAX_HISTORY_ITEMS,
  THEMES,
  ACCENT_PRESETS,
  DEFAULT_SETTINGS,
  buildTrackLibrary,
  normalizeSettings,
  getThemeAccentDefault,
  getAvailableFavoritesCount,
  getFilteredTracks,
  pickRandomTrack,
  addHistoryEntry,
  clearHistoryEntries,
  serializeHistory,
  deserializeHistory,
  formatTime,
  formatClockTime,
  getGameInitials,
  getTrackYoutubeUrl,
  isPlaceholderYoutubeId,
  generateGameArtworkDataUrl,
  searchTracks,
  getTrackPlaybackSources,
  getTrackSearchLinks,
  getTrackSourceSummary,
  paginateItems
} from "./logic.js";

const FAVORITES_STORAGE_KEY = "game_ost_favorites_v1";
const HISTORY_STORAGE_KEY = "game_ost_history_v1";
const SETTINGS_STORAGE_KEY = "game_ost_settings_v1";

const isFileProtocol = window.location.protocol === "file:";
const trackLibrary = buildTrackLibrary(tracks);
const trackById = new Map(trackLibrary.map((track) => [track.id, track]));
const artworkCache = new Map();

function getTrackFallbackArtwork(track) {
  if (!track) return "";
  if (!artworkCache.has(track.game)) {
    artworkCache.set(track.game, generateGameArtworkDataUrl(track));
  }
  return artworkCache.get(track.game);
}

function setArtworkImage(imgEl, track) {
  if (!imgEl || !track) return;
  const fallback = getTrackFallbackArtwork(track);
  const primary = track.coverUrl && track.coverUrl.trim() !== "" ? track.coverUrl : fallback;

  imgEl.onerror = () => {
    imgEl.onerror = null;
    if (imgEl.src !== fallback) {
      imgEl.src = fallback;
    }
  };
  imgEl.src = primary;
}

function getContrastTextColor(hexColor) {
  if (typeof hexColor !== "string" || !hexColor.startsWith("#") || hexColor.length !== 7) {
    return "#080808";
  }
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 145 ? "#080808" : "#F4F4F6";
}

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveFavorites(favorites) {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...favorites]));
  } catch {
    // Игнорируем ограничения хранилища
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    return deserializeHistory(raw, trackLibrary);
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, serializeHistory(history));
  } catch {
    // Игнорируем ограничения хранилища
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    return normalizeSettings(raw ? JSON.parse(raw) : DEFAULT_SETTINGS);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Игнорируем ограничения хранилища
  }
}

const mobileMediaQuery = window.matchMedia("(max-width: 1119px)");

const ALL_TRACKS_PAGE_SIZE = 40;

const state = {
  currentTrack: null,
  currentSources: [],
  currentSourceIndex: 0,
  triedSourceIndices: new Set(),
  activeFilter: "all",
  activePanelTab: "history",
  allTracksVisibleCount: ALL_TRACKS_PAGE_SIZE,
  isPlaying: false,
  isManualPause: false,
  shuffle: true,
  volume: 75,
  isMuted: false,
  isSeeking: false,
  activeEngine: null,
  ytReady: false,
  ytFailed: false,
  ytPlayer: null,
  pendingYouTubeId: null,
  pendingAutoPlay: false,
  usedFallbackYt: false,
  scApiReady: false,
  scApiLoading: false,
  scWidget: null,
  scDurationSec: 0,
  scPositionSec: 0,
  pendingSoundCloudUrl: null,
  showVideo: false,
  recentRandomIds: [],
  playStack: [],
  history: loadHistory(),
  favorites: loadFavorites(),
  settings: loadSettings(),
  mobileDrawer: "none",
  settingsOpen: false,
  searchMatches: [],
  searchHighlightIndex: -1,
  consecutiveErrors: 0,
  bufferTimerId: null
};

const dom = {
  headerSearch: document.getElementById("headerSearch"),
  trackSearchInput: document.getElementById("trackSearchInput"),
  searchClearBtn: document.getElementById("searchClearBtn"),
  searchResultsPanel: document.getElementById("searchResultsPanel"),

  fileProtocolBanner: document.getElementById("fileProtocolBanner"),
  closeEnvBanner: document.getElementById("closeEnvBanner"),
  workspace: document.getElementById("workspace"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  leftPanelSlot: document.getElementById("leftPanelSlot"),
  rightPanelSlot: document.getElementById("rightPanelSlot"),
  toggleLeftPanelBtn: document.getElementById("toggleLeftPanelBtn"),
  toggleRightPanelBtn: document.getElementById("toggleRightPanelBtn"),
  toggleBothPanelsBtn: document.getElementById("toggleBothPanelsBtn"),
  toggleBothLabel: document.getElementById("toggleBothLabel"),
  collapseLeftBtn: document.getElementById("collapseLeftBtn"),
  collapseRightBtn: document.getElementById("collapseRightBtn"),

  artworkFrame: document.getElementById("artworkFrame"),
  infoArtwork: document.getElementById("infoArtwork"),
  infoGame: document.getElementById("infoGame"),
  infoTrack: document.getElementById("infoTrack"),
  infoComposer: document.getElementById("infoComposer"),
  infoYear: document.getElementById("infoYear"),
  infoGenre: document.getElementById("infoGenre"),
  infoSources: document.getElementById("infoSources"),
  infoDescription: document.getElementById("infoDescription"),

  playerCard: document.getElementById("playerCard"),
  trackMeta: document.getElementById("trackMeta"),
  vinylInitials: document.getElementById("vinylInitials"),
  vinylYear: document.getElementById("vinylYear"),
  trackGame: document.getElementById("trackGame"),
  trackTitle: document.getElementById("trackTitle"),
  trackComposer: document.getElementById("trackComposer"),
  sourceLabel: document.getElementById("sourceLabel"),
  eqStatus: document.getElementById("eqStatus"),
  switchSourceBtn: document.getElementById("switchSourceBtn"),
  toggleVideoBtn: document.getElementById("toggleVideoBtn"),
  openYoutubeLink: document.getElementById("openYoutubeLink"),
  ytHost: document.getElementById("ytHost"),
  embedHost: document.getElementById("embedHost"),
  fallbackSearchBox: document.getElementById("fallbackSearchBox"),
  fallbackSearchMsg: document.getElementById("fallbackSearchMsg"),
  fallbackSearchYt: document.getElementById("fallbackSearchYt"),
  fallbackSearchBc: document.getElementById("fallbackSearchBc"),
  fallbackSearchSc: document.getElementById("fallbackSearchSc"),
  favBtn: document.getElementById("favBtn"),
  progressSlider: document.getElementById("progressSlider"),
  currentTimeLabel: document.getElementById("currentTimeLabel"),
  totalTimeLabel: document.getElementById("totalTimeLabel"),
  playPauseBtn: document.getElementById("playPauseBtn"),
  playIcon: document.getElementById("playIcon"),
  pauseIcon: document.getElementById("pauseIcon"),
  prevBtn: document.getElementById("prevBtn"),
  nextBtn: document.getElementById("nextBtn"),
  shuffleBtn: document.getElementById("shuffleBtn"),
  randomBtn: document.getElementById("randomBtn"),
  muteBtn: document.getElementById("muteBtn"),
  volumeHighIcon: document.getElementById("volumeHighIcon"),
  volumeMuteIcon: document.getElementById("volumeMuteIcon"),
  volumeSlider: document.getElementById("volumeSlider"),
  gameFilters: document.getElementById("gameFilters"),

  tabHistory: document.getElementById("tabHistory"),
  tabAllTracks: document.getElementById("tabAllTracks"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),
  historySubtitle: document.getElementById("historySubtitle"),
  historyCount: document.getElementById("historyCount"),
  historyList: document.getElementById("historyList"),
  loadMoreTracksBtn: document.getElementById("loadMoreTracksBtn"),

  openSettingsBtn: document.getElementById("openSettingsBtn"),
  settingsBackdrop: document.getElementById("settingsBackdrop"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  doneSettingsBtn: document.getElementById("doneSettingsBtn"),
  resetSettingsBtn: document.getElementById("resetSettingsBtn"),
  themeGrid: document.getElementById("themeGrid"),
  accentSwatches: document.getElementById("accentSwatches"),
  customAccentInput: document.getElementById("customAccentInput"),
  panelOpacitySlider: document.getElementById("panelOpacitySlider"),
  panelOpacityValue: document.getElementById("panelOpacityValue"),
  glassBlurSlider: document.getElementById("glassBlurSlider"),
  glassBlurValue: document.getElementById("glassBlurValue"),
  animationsSwitch: document.getElementById("animationsSwitch"),
  leftPanelSwitch: document.getElementById("leftPanelSwitch"),
  rightPanelSwitch: document.getElementById("rightPanelSwitch"),

  toastContainer: document.getElementById("toastContainer"),
  audioEl: document.getElementById("htmlAudioPlayer")
};

function updateSliderVisual(slider, percent) {
  const clamped = Math.max(0, Math.min(100, percent));
  slider.style.setProperty("--value-percent", `${clamped}%`);
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "toast-error" : ""}`;
  const msgSpan = document.createElement("span");
  msgSpan.textContent = message;
  toast.appendChild(msgSpan);
  dom.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "opacity 0.24s ease, transform 0.24s ease";
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}

function clearBufferingWatchdog() {
  if (state.bufferTimerId) {
    clearTimeout(state.bufferTimerId);
    state.bufferTimerId = null;
  }
}

function startBufferingWatchdog() {
  clearBufferingWatchdog();
  state.bufferTimerId = setTimeout(() => {
    if (state.isManualPause || !state.pendingAutoPlay || state.isPlaying) return;
    if (state.activeEngine === "youtube" || state.activeEngine === "soundcloud") {
      tryNextSourceOnCurrentTrack("Источник отвечает слишком долго");
    }
  }, 11000);
}

function applySettingsToDOM() {
  const s = state.settings;
  const root = document.documentElement;
  root.setAttribute("data-theme", s.theme);
  root.style.setProperty("--accent", s.accentColor);
  root.style.setProperty("--accent-contrast", getContrastTextColor(s.accentColor));
  root.style.setProperty("--panel-alpha", String(s.panelOpacity));
  root.style.setProperty("--glass-blur", `${s.glassBlur}px`);

  document.body.classList.toggle("no-animations", !s.animationsEnabled);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
}

function applyPanelStateToDOM() {
  const isMobile = mobileMediaQuery.matches;
  const leftOpen = isMobile ? state.mobileDrawer === "left" : state.settings.leftPanelOpen;
  const rightOpen = isMobile ? state.mobileDrawer === "right" : state.settings.rightPanelOpen;

  dom.leftPanelSlot.classList.toggle("is-collapsed", !leftOpen);
  dom.rightPanelSlot.classList.toggle("is-collapsed", !rightOpen);

  dom.workspace.dataset.leftOpen = String(leftOpen);
  dom.workspace.dataset.rightOpen = String(rightOpen);

  dom.toggleLeftPanelBtn.classList.toggle("is-active", leftOpen);
  dom.toggleLeftPanelBtn.setAttribute("aria-expanded", String(leftOpen));

  dom.toggleRightPanelBtn.classList.toggle("is-active", rightOpen);
  dom.toggleRightPanelBtn.setAttribute("aria-expanded", String(rightOpen));

  const bothHidden = !leftOpen && !rightOpen;
  dom.toggleBothPanelsBtn.classList.toggle("is-active", bothHidden);
  dom.toggleBothPanelsBtn.setAttribute("aria-pressed", String(bothHidden));
  if (dom.toggleBothLabel) {
    dom.toggleBothLabel.textContent = bothHidden ? "Показать обе" : "Скрыть обе";
  }

  if (dom.drawerBackdrop) {
    const showBackdrop = isMobile && (leftOpen || rightOpen);
    dom.drawerBackdrop.classList.toggle("is-visible", showBackdrop);
  }
}

function toggleLeftPanel() {
  if (mobileMediaQuery.matches) {
    state.mobileDrawer = state.mobileDrawer === "left" ? "none" : "left";
    applyPanelStateToDOM();
    return;
  }
  state.settings.leftPanelOpen = !state.settings.leftPanelOpen;
  saveSettings(state.settings);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
}

function toggleRightPanel() {
  if (mobileMediaQuery.matches) {
    state.mobileDrawer = state.mobileDrawer === "right" ? "none" : "right";
    applyPanelStateToDOM();
    return;
  }
  state.settings.rightPanelOpen = !state.settings.rightPanelOpen;
  saveSettings(state.settings);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
}

function toggleBothPanels() {
  if (mobileMediaQuery.matches) {
    state.mobileDrawer = "none";
    applyPanelStateToDOM();
    return;
  }
  const shouldOpen = !state.settings.leftPanelOpen && !state.settings.rightPanelOpen;
  state.settings.leftPanelOpen = shouldOpen;
  state.settings.rightPanelOpen = shouldOpen;
  saveSettings(state.settings);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
}

function openSettingsModal() {
  state.settingsOpen = true;
  dom.settingsBackdrop.classList.add("is-open");
  dom.settingsBackdrop.setAttribute("aria-hidden", "false");
  syncSettingsControlsUI();
  dom.closeSettingsBtn.focus();
}

function closeSettingsModal() {
  state.settingsOpen = false;
  dom.settingsBackdrop.classList.remove("is-open");
  dom.settingsBackdrop.setAttribute("aria-hidden", "true");
  dom.openSettingsBtn.focus();
}

function renderSettingsStaticOptions() {
  const themeSwatches = {
    dark: "linear-gradient(135deg, #242424, #080808)",
    amoled: "linear-gradient(135deg, #141416, #000000)",
    light: "linear-gradient(135deg, #ffffff, #dcdfe6)",
    midnight: "linear-gradient(135deg, #18294f, #050914)",
    cyberpunk: "linear-gradient(135deg, #29184a, #070510)"
  };

  dom.themeGrid.innerHTML = "";
  Object.values(THEMES).forEach((theme) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-option";
    btn.dataset.themeId = theme.id;

    const swatch = document.createElement("span");
    swatch.className = "theme-swatch";
    swatch.style.background = themeSwatches[theme.id] || themeSwatches.dark;
    swatch.style.setProperty("--swatch-accent", theme.defaultAccent);

    const textWrap = document.createElement("span");
    textWrap.className = "theme-option-text";

    const nameEl = document.createElement("span");
    nameEl.className = "theme-option-name";
    nameEl.textContent = theme.label;

    const descEl = document.createElement("span");
    descEl.className = "theme-option-desc";
    descEl.textContent = theme.description;

    textWrap.appendChild(nameEl);
    textWrap.appendChild(descEl);
    btn.appendChild(swatch);
    btn.appendChild(textWrap);

    btn.addEventListener("click", () => {
      state.settings.theme = theme.id;
      if (!state.settings.useCustomAccent) {
        state.settings.accentColor = getThemeAccentDefault(theme.id);
      }
      saveSettings(state.settings);
      applySettingsToDOM();
    });

    dom.themeGrid.appendChild(btn);
  });

  dom.accentSwatches.innerHTML = "";
  ACCENT_PRESETS.forEach((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "accent-swatch-btn";
    btn.dataset.color = preset.color;
    btn.style.backgroundColor = preset.color;
    btn.setAttribute("aria-label", `Акцентный цвет: ${preset.label}`);
    btn.title = preset.label;

    btn.addEventListener("click", () => {
      state.settings.useCustomAccent = true;
      state.settings.accentColor = preset.color;
      saveSettings(state.settings);
      applySettingsToDOM();
    });

    dom.accentSwatches.appendChild(btn);
  });
}

function syncSettingsControlsUI() {
  const s = state.settings;

  dom.themeGrid.querySelectorAll(".theme-option").forEach((el) => {
    const active = el.dataset.themeId === s.theme;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-pressed", String(active));
  });

  dom.accentSwatches.querySelectorAll(".accent-swatch-btn").forEach((el) => {
    const active = el.dataset.color.toUpperCase() === s.accentColor.toUpperCase();
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-pressed", String(active));
  });

  dom.customAccentInput.value = s.accentColor;

  const opacityPct = Math.round(s.panelOpacity * 100);
  dom.panelOpacitySlider.value = String(opacityPct);
  dom.panelOpacityValue.textContent = `${opacityPct}%`;
  updateSliderVisual(dom.panelOpacitySlider, ((opacityPct - 20) / 72) * 100);

  dom.glassBlurSlider.value = String(s.glassBlur);
  dom.glassBlurValue.textContent = `${s.glassBlur} px`;
  updateSliderVisual(dom.glassBlurSlider, (s.glassBlur / 48) * 100);

  dom.animationsSwitch.classList.toggle("is-on", s.animationsEnabled);
  dom.animationsSwitch.setAttribute("aria-checked", String(s.animationsEnabled));

  dom.leftPanelSwitch.classList.toggle("is-on", s.leftPanelOpen);
  dom.leftPanelSwitch.setAttribute("aria-checked", String(s.leftPanelOpen));

  dom.rightPanelSwitch.classList.toggle("is-on", s.rightPanelOpen);
  dom.rightPanelSwitch.setAttribute("aria-checked", String(s.rightPanelOpen));
}

function renderFilters() {
  const countsByGame = new Map();
  for (const track of trackLibrary) {
    countsByGame.set(track.game, (countsByGame.get(track.game) || 0) + 1);
  }
  const favCount = getAvailableFavoritesCount(trackLibrary, state.favorites);

  const chips = [
    { key: "all", label: "Все игры", count: trackLibrary.length },
    { key: "favorites", label: "Избранное", count: favCount },
    ...Array.from(countsByGame.entries()).map(([game, count]) => ({
      key: game,
      label: game,
      count
    }))
  ];

  dom.gameFilters.innerHTML = "";
  chips.forEach((chip) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `filter-chip ${state.activeFilter === chip.key ? "is-active" : ""}`;
    btn.setAttribute("aria-pressed", String(state.activeFilter === chip.key));

    const labelSpan = document.createElement("span");
    labelSpan.textContent = chip.label;
    const countSpan = document.createElement("span");
    countSpan.className = "chip-count";
    countSpan.textContent = String(chip.count);

    btn.appendChild(labelSpan);
    btn.appendChild(countSpan);

    btn.addEventListener("click", () => {
      if (state.activeFilter === chip.key) return;
      if (chip.key === "favorites" && favCount === 0) {
        showToast("В избранном пока нет треков — нажмите на сердечко у любого трека.");
        return;
      }
      state.activeFilter = chip.key;
      state.allTracksVisibleCount = ALL_TRACKS_PAGE_SIZE;
      renderFilters();
      renderSidePanel();

      const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
      if (pool.length > 0 && (!state.currentTrack || !pool.some((t) => t.id === state.currentTrack.id))) {
        let nextTrack = pool[0];
        if (state.shuffle) {
          const picked = pickRandomTrack(pool, state.recentRandomIds);
          nextTrack = picked.track;
          state.recentRandomIds = picked.nextRecentIds;
        }
        loadTrack(nextTrack, { autoPlay: state.isPlaying, addToStack: true, recordHistory: true });
      }
    });

    dom.gameFilters.appendChild(btn);
  });
}

function recordTrackInHistory(track) {
  if (!track) return;
  state.history = addHistoryEntry(state.history, track, Date.now(), MAX_HISTORY_ITEMS);
  saveHistory(state.history);
  renderSidePanel();
}

function createTrackRowElement(track, playedAt = null) {
  const li = document.createElement("li");
  const isCurrent = state.currentTrack && state.currentTrack.id === track.id;
  li.className = `track-list-row ${isCurrent ? "is-current" : ""}`;

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = "history-item-btn";
  playBtn.setAttribute("aria-label", `Включить ${track.title} из ${track.game}`);

  const thumbWrap = document.createElement("span");
  thumbWrap.className = "history-thumb-wrap";
  const thumbImg = document.createElement("img");
  thumbImg.className = "history-thumb";
  thumbImg.alt = `${track.game}`;
  thumbImg.loading = "lazy";
  thumbImg.decoding = "async";
  thumbImg.referrerPolicy = "no-referrer";
  setArtworkImage(thumbImg, track);
  thumbWrap.appendChild(thumbImg);

  const info = document.createElement("span");
  info.className = "history-info";

  const titleSpan = document.createElement("span");
  titleSpan.className = "history-title";
  titleSpan.textContent = track.title;

  const subSpan = document.createElement("span");
  subSpan.className = "history-sub";
  subSpan.textContent = track.game;

  info.appendChild(titleSpan);
  info.appendChild(subSpan);
  playBtn.appendChild(thumbWrap);
  playBtn.appendChild(info);

  if (playedAt !== null) {
    const timeSpan = document.createElement("span");
    timeSpan.className = "history-time";
    timeSpan.textContent = formatClockTime(playedAt);
    timeSpan.title = "Время прослушивания";
    playBtn.appendChild(timeSpan);
  }

  playBtn.addEventListener("click", () => {
    state.consecutiveErrors = 0;
    loadTrack(track, { autoPlay: true, addToStack: true, recordHistory: true });
    if (mobileMediaQuery.matches) {
      state.mobileDrawer = "none";
      applyPanelStateToDOM();
    }
  });

  const ytLink = document.createElement("a");
  ytLink.className = "row-yt-link";
  ytLink.href = getTrackYoutubeUrl(track);
  ytLink.target = "_blank";
  ytLink.rel = "noopener noreferrer";
  ytLink.title = `Открыть «${track.title}» на YouTube`;
  ytLink.setAttribute("aria-label", `Открыть ${track.title} на YouTube`);
  ytLink.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  `;

  li.appendChild(playBtn);
  li.appendChild(ytLink);
  return li;
}

function renderSidePanel() {
  const isAllTab = state.activePanelTab === "all";
  dom.tabHistory.classList.toggle("is-active", !isAllTab);
  dom.tabHistory.setAttribute("aria-selected", String(!isAllTab));
  dom.tabAllTracks.classList.toggle("is-active", isAllTab);
  dom.tabAllTracks.setAttribute("aria-selected", String(isAllTab));

  dom.clearHistoryBtn.style.display = isAllTab ? "none" : "inline-flex";
  dom.clearHistoryBtn.disabled = state.history.length === 0;

  if (isAllTab) {
    const items = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
    const page = paginateItems(items, state.allTracksVisibleCount);
    dom.historySubtitle.textContent = "Доступно в фильтре";
    dom.historyCount.textContent = `${page.visibleItems.length} / ${page.total}`;
    dom.historyList.innerHTML = "";

    if (items.length === 0) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = "В выбранном фильтре пока нет треков.";
      dom.historyList.appendChild(empty);
      if (dom.loadMoreTracksBtn) dom.loadMoreTracksBtn.hidden = true;
      return;
    }

    const fragment = document.createDocumentFragment();
    page.visibleItems.forEach((track) => {
      fragment.appendChild(createTrackRowElement(track, null));
    });
    dom.historyList.appendChild(fragment);

    if (dom.loadMoreTracksBtn) {
      dom.loadMoreTracksBtn.hidden = !page.hasMore;
      if (page.hasMore) {
        const nextBatch = Math.min(ALL_TRACKS_PAGE_SIZE, page.remaining);
        dom.loadMoreTracksBtn.textContent = `Показать ещё ${nextBatch} (осталось ${page.remaining})`;
      }
    }
    return;
  }

  if (dom.loadMoreTracksBtn) dom.loadMoreTracksBtn.hidden = true;
  dom.historySubtitle.textContent = "Последние треки";
  dom.historyCount.textContent = `${state.history.length} / ${MAX_HISTORY_ITEMS}`;
  dom.historyList.innerHTML = "";

  const resolvedHistory = state.history
    .map((entry) => ({
      track: trackById.get(entry.trackId),
      playedAt: entry.playedAt
    }))
    .filter((item) => Boolean(item.track));

  if (resolvedHistory.length === 0) {
    const empty = document.createElement("li");
    empty.className = "history-empty";
    empty.textContent = "История прослушивания пуста. Запустите любой саундтрек.";
    dom.historyList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  resolvedHistory.forEach(({ track, playedAt }) => {
    fragment.appendChild(createTrackRowElement(track, playedAt));
  });
  dom.historyList.appendChild(fragment);
}

function updateLeftInfoPanel(track) {
  if (!track) return;

  dom.artworkFrame.classList.add("is-updating");
  dom.infoArtwork.alt = `Обложка игры ${track.game}`;
  setArtworkImage(dom.infoArtwork, track);
  requestAnimationFrame(() => {
    setTimeout(() => dom.artworkFrame.classList.remove("is-updating"), 140);
  });

  dom.infoGame.textContent = track.game;
  dom.infoTrack.textContent = track.title;
  dom.infoComposer.textContent = track.composer || "Не указан";
  dom.infoYear.textContent = track.year ? String(track.year) : "—";
  dom.infoGenre.textContent = track.genre || "Video Game OST";
  if (dom.infoSources) {
    dom.infoSources.textContent = getTrackSourceSummary(track);
  }
  dom.infoDescription.textContent = track.description || "";
}

function updatePlayStateUI(isPlaying) {
  state.isPlaying = isPlaying;
  dom.playerCard.classList.toggle("is-playing", isPlaying);
  dom.playIcon.style.display = isPlaying ? "none" : "block";
  dom.pauseIcon.style.display = isPlaying ? "block" : "none";
  dom.eqStatus.textContent = isPlaying ? "Сейчас играет" : "На паузе";
}

function updateFavoriteButtonUI() {
  if (!state.currentTrack) return;
  const isFav = state.favorites.has(state.currentTrack.id);
  dom.favBtn.classList.toggle("is-favorite", isFav);
  dom.favBtn.setAttribute("aria-pressed", String(isFav));
  dom.favBtn.setAttribute("aria-label", isFav ? "Убрать из избранного" : "Добавить в избранное");
}

function updateVolumeUI() {
  const effectiveVol = state.isMuted ? 0 : state.volume;
  dom.volumeSlider.value = String(effectiveVol);
  updateSliderVisual(dom.volumeSlider, effectiveVol);

  const mutedNow = state.isMuted || state.volume === 0;
  dom.volumeHighIcon.style.display = mutedNow ? "none" : "block";
  dom.volumeMuteIcon.style.display = mutedNow ? "block" : "none";
  dom.muteBtn.setAttribute("aria-pressed", String(mutedNow));
}

function updateExternalLinkForSource(track, activeSource = null) {
  if (!dom.openYoutubeLink) return;
  const searchLinks = getTrackSearchLinks(track);
  const labelEl = dom.openYoutubeLink.querySelector("span");

  if (activeSource && activeSource.externalUrl) {
    dom.openYoutubeLink.href = activeSource.externalUrl;
    if (labelEl) {
      if (activeSource.type === "bandcamp") labelEl.textContent = "Открыть на Bandcamp ↗";
      else if (activeSource.type === "soundcloud") labelEl.textContent = "Открыть на SoundCloud ↗";
      else if (activeSource.type === "audio") labelEl.textContent = "Открыть аудиофайл ↗";
      else labelEl.textContent = "Слушать на YouTube ↗";
    }
    return;
  }

  dom.openYoutubeLink.href = getTrackYoutubeUrl(track) || searchLinks.youtube;
  if (labelEl) {
    labelEl.textContent = "Найти на YouTube ↗";
  }
}

function updateFallbackSearchBox(track, visible, customMessage = null) {
  if (!dom.fallbackSearchBox) return;
  dom.fallbackSearchBox.hidden = !visible;
  if (!visible || !track) return;

  const links = getTrackSearchLinks(track);
  if (dom.fallbackSearchMsg) {
    dom.fallbackSearchMsg.textContent =
      customMessage ||
      `Ни один встроенный источник не воспроизвёлся для «${track.title}». Откройте поиск трека в легальных сервисах:`;
  }
  if (dom.fallbackSearchYt) dom.fallbackSearchYt.href = links.youtube;
  if (dom.fallbackSearchBc) dom.fallbackSearchBc.href = links.bandcamp;
  if (dom.fallbackSearchSc) dom.fallbackSearchSc.href = links.soundcloud;
}

function updateSwitchSourceButton() {
  if (!dom.switchSourceBtn) return;
  const total = state.currentSources.length;
  if (total <= 1) {
    dom.switchSourceBtn.hidden = true;
    return;
  }
  dom.switchSourceBtn.hidden = false;
  const span = dom.switchSourceBtn.querySelector("span");
  if (span) {
    span.textContent = `Источник ${state.currentSourceIndex + 1}/${total}`;
  }
}

function updateTrackCardUI(track, activeSource = null) {
  dom.trackMeta.classList.remove("animate-enter");
  void dom.trackMeta.offsetWidth;
  dom.trackMeta.classList.add("animate-enter");

  dom.vinylInitials.textContent = getGameInitials(track.game);
  dom.vinylYear.textContent = String(track.year);
  dom.trackGame.textContent = track.game;
  dom.trackTitle.textContent = track.title;
  dom.trackComposer.textContent = `${track.composer} · ${track.year}`;

  if (activeSource) {
    dom.sourceLabel.textContent = activeSource.label;
  } else if (state.currentSources.length === 0) {
    dom.sourceLabel.textContent = "Только поиск";
  } else {
    dom.sourceLabel.textContent = "Подготовка источника";
  }

  updateExternalLinkForSource(track, activeSource);
  updateSwitchSourceButton();
  updateLeftInfoPanel(track);

  dom.progressSlider.value = "0";
  updateSliderVisual(dom.progressSlider, 0);
  dom.currentTimeLabel.textContent = "0:00";
  dom.totalTimeLabel.textContent = "0:00";

  updateFavoriteButtonUI();
  renderSidePanel();
}

function stopHtmlAudio() {
  dom.audioEl.pause();
  if (dom.audioEl.getAttribute("src")) {
    dom.audioEl.removeAttribute("src");
    dom.audioEl.load();
  }
}

function pauseYoutubeIfActive() {
  if (state.ytReady && state.ytPlayer && typeof state.ytPlayer.pauseVideo === "function") {
    try {
      state.ytPlayer.pauseVideo();
    } catch {
      // Игнорируем временную неготовность
    }
  }
}

function stopSoundCloudIfActive() {
  if (state.scWidget && typeof state.scWidget.pause === "function") {
    try {
      state.scWidget.pause();
    } catch {
      // Игнорируем временную неготовность
    }
  }
}

function clearEmbedHost() {
  state.scWidget = null;
  state.scDurationSec = 0;
  state.scPositionSec = 0;
  state.pendingSoundCloudUrl = null;
  if (dom.embedHost) {
    dom.embedHost.innerHTML = "";
    dom.embedHost.classList.remove("is-visible");
    dom.embedHost.hidden = true;
  }
}

function stopAllPlaybackEngines() {
  clearBufferingWatchdog();
  stopHtmlAudio();
  pauseYoutubeIfActive();
  clearEmbedHost();
}

function applyVolumeToActiveEngine() {
  const vol = state.isMuted ? 0 : state.volume;
  dom.audioEl.volume = vol / 100;
  dom.audioEl.muted = state.isMuted;

  if (state.ytReady && state.ytPlayer && typeof state.ytPlayer.setVolume === "function") {
    try {
      if (state.isMuted) {
        state.ytPlayer.mute();
      } else {
        state.ytPlayer.unMute();
        state.ytPlayer.setVolume(vol);
      }
    } catch {
      // Игнорируем временную неготовность
    }
  }

  if (state.scWidget && typeof state.scWidget.setVolume === "function") {
    try {
      state.scWidget.setVolume(vol);
    } catch {
      // Игнорируем
    }
  }
}

function ensureSoundCloudApi(onReady) {
  if (window.SC && typeof window.SC.Widget === "function") {
    state.scApiReady = true;
    onReady();
    return;
  }
  if (state.scApiLoading) {
    const check = setInterval(() => {
      if (window.SC && typeof window.SC.Widget === "function") {
        clearInterval(check);
        state.scApiReady = true;
        onReady();
      }
    }, 120);
    setTimeout(() => clearInterval(check), 8000);
    return;
  }

  state.scApiLoading = true;
  const script = document.createElement("script");
  script.src = "https://w.soundcloud.com/player/api.js";
  script.async = true;
  script.onload = () => {
    state.scApiReady = Boolean(window.SC && typeof window.SC.Widget === "function");
    state.scApiLoading = false;
    onReady();
  };
  script.onerror = () => {
    state.scApiLoading = false;
    state.scApiReady = false;
    onReady();
  };
  document.head.appendChild(script);
}

function getYoutubeErrorMessage(code) {
  switch (code) {
    case 2:
      return "некорректный ID видео на YouTube";
    case 5:
      return "ошибка HTML5-плеера YouTube";
    case 100:
      return "видео удалено или закрыто на YouTube";
    case 101:
    case 150:
      return "владелец запретил встраивание этого видео";
    case 153:
      return "YouTube заблокировал встроенный плеер";
    default:
      return `ошибка YouTube (${code ?? "неизвестно"})`;
  }
}

function tryNextSourceOnCurrentTrack(reasonText) {
  if (state.isManualPause) return;

  clearBufferingWatchdog();
  const track = state.currentTrack;
  if (!track) return;

  updatePlayStateUI(false);

  let nextIdx = -1;
  for (let i = 0; i < state.currentSources.length; i += 1) {
    if (!state.triedSourceIndices.has(i)) {
      nextIdx = i;
      break;
    }
  }

  if (nextIdx !== -1) {
    const nextSource = state.currentSources[nextIdx];
    showToast(`${reasonText} — переключаем на резервный источник (${nextSource.label}).`);
    activateTrackSource(track, nextIdx, state.pendingAutoPlay || true);
    return;
  }

  stopAllPlaybackEngines();
  state.activeEngine = "search_only";
  state.pendingAutoPlay = false;
  dom.sourceLabel.textContent = "Источники недоступны";
  dom.eqStatus.textContent = "Откройте поиск ниже";
  updateFallbackSearchBox(
    track,
    true,
    `${reasonText}. Ни один встроенный источник не сработал — найдите «${track.title}» в поиске:`
  );
  showToast(`Не удалось воспроизвести «${track.title}» ни из одного источника.`, "error");
}

function mountSoundCloudWidget(source, autoPlay) {
  if (!dom.embedHost) return;
  dom.embedHost.innerHTML = "";
  dom.embedHost.hidden = false;
  dom.embedHost.classList.toggle("is-visible", state.showVideo);

  const iframe = document.createElement("iframe");
  iframe.title = `SoundCloud: ${state.currentTrack ? state.currentTrack.title : "Audio"}`;
  iframe.allow = "autoplay; encrypted-media";
  iframe.src =
    `https://w.soundcloud.com/player/?url=${encodeURIComponent(source.url)}` +
    `&color=%23d9c6ab&auto_play=${autoPlay ? "true" : "false"}&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`;

  iframe.onerror = () => {
    if (state.activeEngine === "soundcloud") {
      tryNextSourceOnCurrentTrack("SoundCloud недоступен");
    }
  };

  dom.embedHost.appendChild(iframe);
  state.pendingSoundCloudUrl = source.url;

  ensureSoundCloudApi(() => {
    if (state.activeEngine !== "soundcloud" || state.pendingSoundCloudUrl !== source.url) return;
    if (!window.SC || typeof window.SC.Widget !== "function") {
      tryNextSourceOnCurrentTrack("SoundCloud Widget API недоступен");
      return;
    }

    const widget = window.SC.Widget(iframe);
    state.scWidget = widget;

    widget.bind(window.SC.Widget.Events.READY, () => {
      if (state.activeEngine !== "soundcloud") return;
      applyVolumeToActiveEngine();
      widget.getDuration((ms) => {
        state.scDurationSec = ms > 0 ? ms / 1000 : 0;
        if (state.scDurationSec > 0) {
          dom.totalTimeLabel.textContent = formatTime(state.scDurationSec);
        }
      });
      if (state.pendingAutoPlay && !state.isManualPause) {
        startBufferingWatchdog();
        widget.play();
      }
    });

    widget.bind(window.SC.Widget.Events.PLAY, () => {
      if (state.activeEngine !== "soundcloud") return;
      clearBufferingWatchdog();
      state.isManualPause = false;
      updatePlayStateUI(true);
    });

    widget.bind(window.SC.Widget.Events.PAUSE, () => {
      if (state.activeEngine !== "soundcloud") return;
      clearBufferingWatchdog();
      updatePlayStateUI(false);
    });

    widget.bind(window.SC.Widget.Events.PLAY_PROGRESS, (data) => {
      if (state.activeEngine !== "soundcloud" || state.isSeeking) return;
      const current = (data?.currentPosition || 0) / 1000;
      state.scPositionSec = current;
      const duration = state.scDurationSec;
      if (duration > 0) {
        const percent = (current / duration) * 100;
        dom.progressSlider.value = String(percent);
        updateSliderVisual(dom.progressSlider, percent);
        dom.currentTimeLabel.textContent = formatTime(current);
        dom.totalTimeLabel.textContent = formatTime(duration);
      }
    });

    widget.bind(window.SC.Widget.Events.FINISH, () => {
      if (state.activeEngine === "soundcloud") {
        playNextTrack(true);
      }
    });

    widget.bind(window.SC.Widget.Events.ERROR, () => {
      if (state.activeEngine === "soundcloud") {
        tryNextSourceOnCurrentTrack("Ошибка воспроизведения SoundCloud");
      }
    });
  });
}

function mountBandcampPlayer(source) {
  if (!dom.embedHost) return;
  dom.embedHost.innerHTML = "";
  dom.embedHost.hidden = false;
  dom.embedHost.classList.add("is-visible");

  const accentClean = (state.settings.accentColor || "#d9c6ab").replace("#", "");
  const iframe = document.createElement("iframe");
  iframe.title = `Bandcamp: ${state.currentTrack ? state.currentTrack.title : "Audio"}`;
  iframe.style.border = "0";
  iframe.style.width = "100%";
  iframe.style.height = "120px";
  iframe.setAttribute("seamless", "");
  iframe.src = `https://bandcamp.com/EmbeddedPlayer/track=${encodeURIComponent(source.trackId)}/size=large/bgcol=18181b/linkcol=${encodeURIComponent(accentClean)}/tracklist=false/artwork=small/transparent=true/`;

  iframe.onerror = () => {
    if (state.activeEngine === "bandcamp") {
      tryNextSourceOnCurrentTrack("Bandcamp плеер недоступен");
    }
  };

  dom.embedHost.appendChild(iframe);
  dom.eqStatus.textContent = "Нажмите Play в плеере Bandcamp";
}

function activateTrackSource(track, sourceIndex, autoPlay = false) {
  stopAllPlaybackEngines();
  updateFallbackSearchBox(track, false);

  const source = state.currentSources[sourceIndex];
  if (!source) {
    state.activeEngine = "search_only";
    state.pendingAutoPlay = false;
    updateTrackCardUI(track, null);
    dom.sourceLabel.textContent = "Только поиск";
    dom.eqStatus.textContent = "Внешний поиск";
    updateFallbackSearchBox(
      track,
      true,
      `Для «${track.title}» прямой встроенный источник пока не найден — откройте поиск в легальных сервисах:`
    );
    return;
  }

  state.currentSourceIndex = sourceIndex;
  state.triedSourceIndices.add(sourceIndex);
  state.pendingAutoPlay = autoPlay;
  state.isManualPause = !autoPlay;

  if (dom.ytHost) {
    dom.ytHost.classList.toggle("is-visible", state.showVideo && source.type === "youtube");
  }

  updateTrackCardUI(track, source);

  if (source.type === "audio") {
    state.activeEngine = "audio";
    state.pendingYouTubeId = null;
    dom.audioEl.src = source.url;
    applyVolumeToActiveEngine();

    if (autoPlay) {
      dom.eqStatus.textContent = "Загрузка аудио...";
      dom.audioEl
        .play()
        .then(() => {
          state.consecutiveErrors = 0;
          updatePlayStateUI(true);
        })
        .catch(() => {
          tryNextSourceOnCurrentTrack("Ошибка загрузки прямого аудиофайла");
        });
    }
    return;
  }

  if (source.type === "youtube") {
    state.activeEngine = "youtube";
    state.pendingYouTubeId = source.id;

    if (state.ytFailed) {
      tryNextSourceOnCurrentTrack("YouTube IFrame API недоступен");
      return;
    }

    if (state.ytReady && state.ytPlayer) {
      applyVolumeToActiveEngine();
      if (autoPlay) {
        dom.eqStatus.textContent = "Загрузка...";
        startBufferingWatchdog();
        state.ytPlayer.loadVideoById(source.id);
      } else {
        state.ytPlayer.cueVideoById(source.id);
      }
    } else if (autoPlay) {
      dom.eqStatus.textContent = "Подключаем YouTube...";
    }
    return;
  }

  if (source.type === "soundcloud") {
    state.activeEngine = "soundcloud";
    state.pendingYouTubeId = null;
    dom.eqStatus.textContent = autoPlay ? "Загрузка SoundCloud..." : "Готово (SoundCloud)";
    mountSoundCloudWidget(source, autoPlay);
    return;
  }

  if (source.type === "bandcamp") {
    state.activeEngine = "bandcamp";
    state.pendingYouTubeId = null;
    mountBandcampPlayer(source);
  }
}

function loadTrack(track, { autoPlay = false, addToStack = true, recordHistory = true } = {}) {
  if (!track) return;

  if (addToStack && state.currentTrack && state.currentTrack.id !== track.id) {
    state.playStack.push(state.currentTrack);
    if (state.playStack.length > 30) state.playStack.shift();
  }

  state.currentTrack = track;
  state.currentSources = getTrackPlaybackSources(track);
  state.currentSourceIndex = 0;
  state.triedSourceIndices = new Set();
  state.usedFallbackYt = false;
  updatePlayStateUI(false);

  if (recordHistory) {
    state.history = addHistoryEntry(state.history, track, Date.now(), MAX_HISTORY_ITEMS);
    saveHistory(state.history);
  }

  activateTrackSource(track, 0, autoPlay);
}

function togglePlayPause() {
  if (!state.currentTrack) return;

  if (!state.isPlaying) {
    state.isManualPause = false;
    recordTrackInHistory(state.currentTrack);
  }

  if (state.activeEngine === "search_only") {
    showToast("Для этого трека доступен только внешний поиск в легальных сервисах.");
    return;
  }

  if (state.activeEngine === "bandcamp") {
    showToast("Используйте кнопку Play во встроенном плеере Bandcamp.");
    return;
  }

  if (state.activeEngine === "audio") {
    if (dom.audioEl.paused) {
      state.isManualPause = false;
      dom.eqStatus.textContent = "Загрузка аудио...";
      dom.audioEl
        .play()
        .then(() => {
          state.consecutiveErrors = 0;
          updatePlayStateUI(true);
        })
        .catch(() => tryNextSourceOnCurrentTrack("Не удалось воспроизвести аудио"));
    } else {
      state.isManualPause = true;
      dom.audioEl.pause();
      updatePlayStateUI(false);
    }
    return;
  }

  if (state.activeEngine === "soundcloud") {
    if (!state.scWidget) return;
    if (state.isPlaying) {
      state.isManualPause = true;
      state.pendingAutoPlay = false;
      clearBufferingWatchdog();
      state.scWidget.pause();
      updatePlayStateUI(false);
    } else {
      state.isManualPause = false;
      state.pendingAutoPlay = true;
      dom.eqStatus.textContent = "Загрузка SoundCloud...";
      startBufferingWatchdog();
      state.scWidget.play();
    }
    return;
  }

  if (state.activeEngine === "youtube") {
    if (state.ytFailed) {
      tryNextSourceOnCurrentTrack("YouTube API недоступен");
      return;
    }

    if (!state.ytReady || !state.ytPlayer) {
      state.pendingAutoPlay = true;
      state.isManualPause = false;
      dom.eqStatus.textContent = "Подключаем YouTube...";
      showToast("YouTube-плеер подключается — трек запустится автоматически.");
      return;
    }

    if (state.isPlaying) {
      state.isManualPause = true;
      state.pendingAutoPlay = false;
      clearBufferingWatchdog();
      state.ytPlayer.pauseVideo();
      updatePlayStateUI(false);
    } else {
      state.isManualPause = false;
      state.pendingAutoPlay = true;
      dom.eqStatus.textContent = "Загрузка...";
      startBufferingWatchdog();

      const ytState = typeof state.ytPlayer.getPlayerState === "function"
        ? state.ytPlayer.getPlayerState()
        : -1;

      if (ytState === -1 && state.pendingYouTubeId) {
        state.ytPlayer.loadVideoById(state.pendingYouTubeId);
      } else {
        state.ytPlayer.playVideo();
      }
    }
  }
}

function playNextTrack(forceAutoPlay = true, recordHistory = true) {
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  if (pool.length === 0) return;

  let nextTrack = null;
  if (state.shuffle) {
    const picked = pickRandomTrack(pool, state.recentRandomIds, state.currentTrack ? state.currentTrack.id : null);
    nextTrack = picked.track;
    state.recentRandomIds = picked.nextRecentIds;
  } else {
    const idx = pool.findIndex((t) => state.currentTrack && t.id === state.currentTrack.id);
    nextTrack = pool[(idx + 1) % pool.length];
  }

  loadTrack(nextTrack, { autoPlay: forceAutoPlay, addToStack: true, recordHistory });
}

function playPreviousTrack() {
  if (state.playStack.length > 0) {
    const prevTrack = state.playStack.pop();
    state.consecutiveErrors = 0;
    loadTrack(prevTrack, { autoPlay: true, addToStack: false, recordHistory: true });
    return;
  }

  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  if (pool.length === 0) return;
  const idx = pool.findIndex((t) => state.currentTrack && t.id === state.currentTrack.id);
  const prevIdx = idx <= 0 ? pool.length - 1 : idx - 1;
  state.consecutiveErrors = 0;
  loadTrack(pool[prevIdx], { autoPlay: true, addToStack: false, recordHistory: true });
}

function playRandomTrack() {
  state.consecutiveErrors = 0;
  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  const picked = pickRandomTrack(pool, state.recentRandomIds, state.currentTrack ? state.currentTrack.id : null);
  state.recentRandomIds = picked.nextRecentIds;

  if (!picked.track) {
    showToast("В выбранном фильтре нет доступных треков.");
    return;
  }
  loadTrack(picked.track, { autoPlay: true, addToStack: true, recordHistory: true });
}

dom.audioEl.addEventListener("loadedmetadata", () => {
  if (state.activeEngine !== "audio") return;
  dom.totalTimeLabel.textContent = formatTime(dom.audioEl.duration);
});

dom.audioEl.addEventListener("timeupdate", () => {
  if (state.activeEngine !== "audio" || state.isSeeking) return;
  const duration = dom.audioEl.duration || 0;
  const current = dom.audioEl.currentTime || 0;
  const percent = duration > 0 ? (current / duration) * 100 : 0;

  dom.progressSlider.value = String(percent);
  updateSliderVisual(dom.progressSlider, percent);
  dom.currentTimeLabel.textContent = formatTime(current);
  if (duration > 0) {
    dom.totalTimeLabel.textContent = formatTime(duration);
  }
});

dom.audioEl.addEventListener("play", () => {
  if (state.activeEngine === "audio") {
    state.consecutiveErrors = 0;
    updatePlayStateUI(true);
  }
});

dom.audioEl.addEventListener("pause", () => {
  if (state.activeEngine === "audio") {
    updatePlayStateUI(false);
  }
});

dom.audioEl.addEventListener("ended", () => {
  if (state.activeEngine === "audio") {
    playNextTrack(true);
  }
});

dom.audioEl.addEventListener("error", () => {
  if (state.activeEngine === "audio" && dom.audioEl.getAttribute("src")) {
    tryNextSourceOnCurrentTrack("Ошибка загрузки аудиофайла");
  }
});

const ytApiLoadWatchdog = setTimeout(() => {
  if (!state.ytReady) {
    state.ytFailed = true;
    if (state.activeEngine === "youtube") {
      tryNextSourceOnCurrentTrack("YouTube API недоступен");
    }
  }
}, 9000);

window.onYouTubeIframeAPIReady = function () {
  const playerVars = {
    autoplay: 0,
    controls: 1,
    disablekb: 1,
    fs: 0,
    rel: 0,
    modestbranding: 1,
    playsinline: 1
  };

  if (!isFileProtocol && window.location.origin && window.location.origin !== "null") {
    playerVars.origin = window.location.origin;
  }

  state.ytPlayer = new window.YT.Player("ytPlayerMount", {
    height: "240",
    width: "240",
    host: "https://www.youtube.com",
    playerVars,
    events: {
      onReady: () => {
        clearTimeout(ytApiLoadWatchdog);
        state.ytReady = true;
        state.ytFailed = false;
        applyVolumeToActiveEngine();

        if (state.activeEngine === "youtube" && state.pendingYouTubeId) {
          const activeSource = state.currentSources[state.currentSourceIndex];
          dom.sourceLabel.textContent = activeSource ? activeSource.label : "YouTube Audio";
          if (state.pendingAutoPlay && !state.isManualPause) {
            dom.eqStatus.textContent = "Загрузка...";
            startBufferingWatchdog();
            state.ytPlayer.loadVideoById(state.pendingYouTubeId);
          } else {
            state.ytPlayer.cueVideoById(state.pendingYouTubeId);
          }
        }
      },
      onStateChange: (event) => {
        if (state.activeEngine !== "youtube") return;

        if (event.data === window.YT.PlayerState.PLAYING) {
          clearBufferingWatchdog();
          state.isManualPause = false;
          state.consecutiveErrors = 0;
          updatePlayStateUI(true);
        } else if (event.data === window.YT.PlayerState.BUFFERING) {
          dom.eqStatus.textContent = "Буферизация...";
          startBufferingWatchdog();
        } else if (event.data === window.YT.PlayerState.PAUSED) {
          clearBufferingWatchdog();
          updatePlayStateUI(false);
        } else if (event.data === window.YT.PlayerState.ENDED) {
          clearBufferingWatchdog();
          updatePlayStateUI(false);
          playNextTrack(true);
        }
      },
      onError: (event) => {
        if (state.activeEngine !== "youtube") return;
        const code = event ? event.data : null;
        tryNextSourceOnCurrentTrack(getYoutubeErrorMessage(code));
      }
    }
  });
};

(function loadYouTubeAPI() {
  const tag = document.createElement("script");
  tag.src = "https://www.youtube.com/iframe_api";
  tag.async = true;
  tag.onerror = () => {
    clearTimeout(ytApiLoadWatchdog);
    state.ytFailed = true;
    if (state.activeEngine === "youtube") {
      tryNextSourceOnCurrentTrack("YouTube API заблокирован");
    }
  };
  document.head.appendChild(tag);
})();

setInterval(() => {
  if (
    state.activeEngine !== "youtube" ||
    !state.ytReady ||
    !state.ytPlayer ||
    state.isSeeking
  ) {
    return;
  }

  if (typeof state.ytPlayer.getCurrentTime !== "function") return;
  const current = state.ytPlayer.getCurrentTime() || 0;
  const duration = state.ytPlayer.getDuration() || 0;

  if (duration > 0) {
    const percent = (current / duration) * 100;
    dom.progressSlider.value = String(percent);
    updateSliderVisual(dom.progressSlider, percent);
    dom.currentTimeLabel.textContent = formatTime(current);
    dom.totalTimeLabel.textContent = formatTime(duration);
  }
}, 250);

dom.playPauseBtn.addEventListener("click", togglePlayPause);
dom.nextBtn.addEventListener("click", () => {
  state.consecutiveErrors = 0;
  playNextTrack(true);
});
dom.prevBtn.addEventListener("click", playPreviousTrack);
dom.randomBtn.addEventListener("click", playRandomTrack);

dom.tabHistory.addEventListener("click", () => {
  state.activePanelTab = "history";
  renderSidePanel();
});

dom.tabAllTracks.addEventListener("click", () => {
  state.activePanelTab = "all";
  state.allTracksVisibleCount = ALL_TRACKS_PAGE_SIZE;
  renderSidePanel();
});

if (dom.loadMoreTracksBtn) {
  dom.loadMoreTracksBtn.addEventListener("click", () => {
    state.allTracksVisibleCount += ALL_TRACKS_PAGE_SIZE;
    renderSidePanel();
  });
}

dom.clearHistoryBtn.addEventListener("click", () => {
  state.history = clearHistoryEntries();
  saveHistory(state.history);
  renderSidePanel();
  showToast("История прослушивания очищена.");
});

if (dom.switchSourceBtn) {
  dom.switchSourceBtn.addEventListener("click", () => {
    if (!state.currentTrack || state.currentSources.length <= 1) return;
    const nextIndex = (state.currentSourceIndex + 1) % state.currentSources.length;
    state.isManualPause = false;
    activateTrackSource(state.currentTrack, nextIndex, true);
    const chosen = state.currentSources[nextIndex];
    if (chosen) {
      showToast(`Источник переключён: ${chosen.label}`);
    }
  });
}

dom.toggleLeftPanelBtn.addEventListener("click", toggleLeftPanel);
dom.collapseLeftBtn.addEventListener("click", toggleLeftPanel);
dom.toggleRightPanelBtn.addEventListener("click", toggleRightPanel);
dom.collapseRightBtn.addEventListener("click", toggleRightPanel);
dom.toggleBothPanelsBtn.addEventListener("click", toggleBothPanels);

dom.drawerBackdrop.addEventListener("click", () => {
  state.mobileDrawer = "none";
  applyPanelStateToDOM();
});

mobileMediaQuery.addEventListener("change", () => {
  if (!mobileMediaQuery.matches) {
    state.mobileDrawer = "none";
  }
  applyPanelStateToDOM();
});

dom.openSettingsBtn.addEventListener("click", openSettingsModal);
dom.closeSettingsBtn.addEventListener("click", closeSettingsModal);
dom.doneSettingsBtn.addEventListener("click", closeSettingsModal);
dom.settingsBackdrop.addEventListener("click", (event) => {
  if (event.target === dom.settingsBackdrop) {
    closeSettingsModal();
  }
});

dom.customAccentInput.addEventListener("input", () => {
  state.settings.useCustomAccent = true;
  state.settings.accentColor = dom.customAccentInput.value.toUpperCase();
  saveSettings(state.settings);
  applySettingsToDOM();
});

dom.panelOpacitySlider.addEventListener("input", () => {
  state.settings.panelOpacity = Number(dom.panelOpacitySlider.value) / 100;
  saveSettings(state.settings);
  applySettingsToDOM();
});

dom.glassBlurSlider.addEventListener("input", () => {
  state.settings.glassBlur = Number(dom.glassBlurSlider.value);
  saveSettings(state.settings);
  applySettingsToDOM();
});

dom.animationsSwitch.addEventListener("click", () => {
  state.settings.animationsEnabled = !state.settings.animationsEnabled;
  saveSettings(state.settings);
  applySettingsToDOM();
});

dom.leftPanelSwitch.addEventListener("click", () => {
  state.settings.leftPanelOpen = !state.settings.leftPanelOpen;
  saveSettings(state.settings);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
});

dom.rightPanelSwitch.addEventListener("click", () => {
  state.settings.rightPanelOpen = !state.settings.rightPanelOpen;
  saveSettings(state.settings);
  applyPanelStateToDOM();
  syncSettingsControlsUI();
});

dom.resetSettingsBtn.addEventListener("click", () => {
  state.settings = { ...DEFAULT_SETTINGS };
  saveSettings(state.settings);
  applySettingsToDOM();
  showToast("Настройки сброшены до стандартных.");
});

dom.toggleVideoBtn.addEventListener("click", () => {
  state.showVideo = !state.showVideo;
  dom.ytHost.classList.toggle("is-visible", state.showVideo);
  if (dom.embedHost && (state.activeEngine === "soundcloud" || state.activeEngine === "bandcamp")) {
    dom.embedHost.classList.toggle("is-visible", state.showVideo || state.activeEngine === "bandcamp");
  }
  dom.toggleVideoBtn.classList.toggle("is-active", state.showVideo);
  dom.toggleVideoBtn.setAttribute("aria-pressed", String(state.showVideo));
});

if (dom.closeEnvBanner) {
  dom.closeEnvBanner.addEventListener("click", () => {
    dom.fileProtocolBanner.classList.remove("is-visible");
  });
}

dom.shuffleBtn.addEventListener("click", () => {
  state.shuffle = !state.shuffle;
  dom.shuffleBtn.classList.toggle("is-active", state.shuffle);
  dom.shuffleBtn.setAttribute("aria-pressed", String(state.shuffle));
  showToast(state.shuffle ? "Случайный порядок включён" : "Последовательный порядок включён");
});

dom.favBtn.addEventListener("click", () => {
  if (!state.currentTrack) return;
  const id = state.currentTrack.id;

  if (state.favorites.has(id)) {
    state.favorites.delete(id);
    showToast(`Убрано из избранного: ${state.currentTrack.title}`);
  } else {
    state.favorites.add(id);
    showToast(`Добавлено в избранное: ${state.currentTrack.title}`);
  }

  saveFavorites(state.favorites);
  updateFavoriteButtonUI();
  renderFilters();

  if (state.activeFilter === "favorites" && getAvailableFavoritesCount(trackLibrary, state.favorites) === 0) {
    state.activeFilter = "all";
    renderFilters();
    renderSidePanel();
  }
});

dom.progressSlider.addEventListener("input", () => {
  state.isSeeking = true;
  const percent = Number(dom.progressSlider.value);
  updateSliderVisual(dom.progressSlider, percent);

  let duration = 0;
  if (state.activeEngine === "audio") {
    duration = dom.audioEl.duration || 0;
  } else if (state.activeEngine === "youtube" && state.ytReady && state.ytPlayer) {
    duration = state.ytPlayer.getDuration() || 0;
  } else if (state.activeEngine === "soundcloud") {
    duration = state.scDurationSec || 0;
  }
  if (duration > 0) {
    dom.currentTimeLabel.textContent = formatTime((percent / 100) * duration);
  }
});

dom.progressSlider.addEventListener("change", () => {
  const percent = Number(dom.progressSlider.value);

  if (state.activeEngine === "audio") {
    const duration = dom.audioEl.duration || 0;
    if (duration > 0) {
      dom.audioEl.currentTime = (percent / 100) * duration;
    }
  } else if (state.activeEngine === "youtube" && state.ytReady && state.ytPlayer) {
    const duration = state.ytPlayer.getDuration() || 0;
    if (duration > 0) {
      state.ytPlayer.seekTo((percent / 100) * duration, true);
    }
  } else if (state.activeEngine === "soundcloud" && state.scWidget && state.scDurationSec > 0) {
    state.scWidget.seekTo((percent / 100) * state.scDurationSec * 1000);
  }

  state.isSeeking = false;
});

dom.volumeSlider.addEventListener("input", () => {
  const val = Number(dom.volumeSlider.value);
  state.volume = val;
  state.isMuted = val === 0;
  applyVolumeToActiveEngine();
  updateVolumeUI();
});

dom.muteBtn.addEventListener("click", () => {
  state.isMuted = !state.isMuted;
  if (!state.isMuted && state.volume === 0) {
    state.volume = 50;
  }
  applyVolumeToActiveEngine();
  updateVolumeUI();
});

function closeSearchDropdown() {
  if (!dom.searchResultsPanel || !dom.trackSearchInput) return;
  dom.searchResultsPanel.hidden = true;
  dom.trackSearchInput.setAttribute("aria-expanded", "false");
  state.searchHighlightIndex = -1;
}

function selectSearchTrack(track) {
  if (!track) return;
  state.consecutiveErrors = 0;
  loadTrack(track, { autoPlay: true, addToStack: true, recordHistory: true });
  closeSearchDropdown();
}

function updateSearchHighlight() {
  if (!dom.searchResultsPanel) return;
  const items = dom.searchResultsPanel.querySelectorAll(".search-result-btn");
  items.forEach((btn, idx) => {
    const active = idx === state.searchHighlightIndex;
    btn.classList.toggle("is-highlighted", active);
    btn.setAttribute("aria-selected", String(active));
    if (active) {
      btn.scrollIntoView({ block: "nearest" });
    }
  });
}

function renderSearchResults(query) {
  if (!dom.searchResultsPanel || !dom.trackSearchInput || !dom.searchClearBtn) return;
  const trimmed = query.trim();
  dom.searchClearBtn.hidden = query.length === 0;

  if (!trimmed) {
    state.searchMatches = [];
    closeSearchDropdown();
    return;
  }

  const matches = searchTracks(trackLibrary, trimmed, 14);
  state.searchMatches = matches;
  state.searchHighlightIndex = matches.length > 0 ? 0 : -1;

  dom.searchResultsPanel.innerHTML = "";

  if (matches.length === 0) {
    const empty = document.createElement("div");
    empty.className = "search-empty";
    empty.textContent = `По запросу «${trimmed}» треков не найдено.`;
    dom.searchResultsPanel.appendChild(empty);
  } else {
    matches.forEach((track, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `search-result-btn ${idx === 0 ? "is-highlighted" : ""}`;
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === 0));

      const img = document.createElement("img");
      img.className = "search-result-thumb";
      img.alt = track.game;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      setArtworkImage(img, track);

      const info = document.createElement("span");
      info.className = "search-result-info";

      const titleSpan = document.createElement("span");
      titleSpan.className = "search-result-title";
      titleSpan.textContent = track.title;

      const subSpan = document.createElement("span");
      subSpan.className = "search-result-sub";
      subSpan.textContent = `${track.game} · ${track.composer}`;

      info.appendChild(titleSpan);
      info.appendChild(subSpan);

      const yearSpan = document.createElement("span");
      yearSpan.className = "search-result-year";
      yearSpan.textContent = track.year ? String(track.year) : "";

      btn.appendChild(img);
      btn.appendChild(info);
      btn.appendChild(yearSpan);

      btn.addEventListener("click", () => selectSearchTrack(track));
      dom.searchResultsPanel.appendChild(btn);
    });
  }

  dom.searchResultsPanel.hidden = false;
  dom.trackSearchInput.setAttribute("aria-expanded", "true");
}

if (dom.trackSearchInput) {
  dom.trackSearchInput.addEventListener("input", () => {
    renderSearchResults(dom.trackSearchInput.value);
  });

  dom.trackSearchInput.addEventListener("focus", () => {
    if (dom.trackSearchInput.value.trim() !== "") {
      renderSearchResults(dom.trackSearchInput.value);
    }
  });

  dom.trackSearchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearchDropdown();
      dom.trackSearchInput.blur();
      return;
    }

    if (dom.searchResultsPanel.hidden || state.searchMatches.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      state.searchHighlightIndex = (state.searchHighlightIndex + 1) % state.searchMatches.length;
      updateSearchHighlight();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      state.searchHighlightIndex =
        (state.searchHighlightIndex - 1 + state.searchMatches.length) % state.searchMatches.length;
      updateSearchHighlight();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const idx = state.searchHighlightIndex >= 0 ? state.searchHighlightIndex : 0;
      selectSearchTrack(state.searchMatches[idx]);
    }
  });
}

if (dom.searchClearBtn) {
  dom.searchClearBtn.addEventListener("click", () => {
    dom.trackSearchInput.value = "";
    dom.searchClearBtn.hidden = true;
    state.searchMatches = [];
    closeSearchDropdown();
    dom.trackSearchInput.focus();
  });
}

document.addEventListener("click", (event) => {
  if (dom.headerSearch && !dom.headerSearch.contains(event.target)) {
    closeSearchDropdown();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (state.settingsOpen) {
      event.preventDefault();
      closeSettingsModal();
      return;
    }
    if (mobileMediaQuery.matches && state.mobileDrawer !== "none") {
      event.preventDefault();
      state.mobileDrawer = "none";
      applyPanelStateToDOM();
      return;
    }
  }

  if (state.settingsOpen) return;

  const tag = event.target ? event.target.tagName : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return;
  }

  if (event.code === "Space") {
    event.preventDefault();
    if (tag === "BUTTON") {
      event.target.blur();
    }
    togglePlayPause();
  } else if (event.code === "ArrowRight") {
    event.preventDefault();
    state.consecutiveErrors = 0;
    playNextTrack(true);
  } else if (event.code === "ArrowLeft") {
    event.preventDefault();
    playPreviousTrack();
  } else if (event.code === "KeyR" && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    playRandomTrack();
  }
});

function initApp() {
  if (isFileProtocol && dom.fileProtocolBanner) {
    dom.fileProtocolBanner.classList.add("is-visible");
  }

  renderSettingsStaticOptions();
  applySettingsToDOM();
  updateVolumeUI();
  renderFilters();
  renderSidePanel();

  const pool = getFilteredTracks(trackLibrary, state.activeFilter, state.favorites);
  const picked = pickRandomTrack(pool, state.recentRandomIds);
  state.recentRandomIds = picked.nextRecentIds;

  if (picked.track) {
    loadTrack(picked.track, { autoPlay: false, addToStack: false, recordHistory: false });
  }
}

initApp();
