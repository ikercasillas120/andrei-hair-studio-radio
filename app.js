(() => {
  "use strict";

  const cfg = window.RADIO_CONFIG || {};

  // Elements
  const audio = document.getElementById("audio");
  const playBtn = document.getElementById("playBtn");
  const muteBtn = document.getElementById("muteBtn");
  const skipBtn = document.getElementById("skipBtn");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumePct = document.getElementById("volumePct");
  const statusPill = document.getElementById("statusPill");
  const statusText = document.getElementById("statusText");
  const trackTitleEl = document.getElementById("trackTitle");
  const trackArtistEl = document.getElementById("trackArtist");
  const styleBadgeEl = document.getElementById("styleBadge");
  const syncLiveBtn = document.getElementById("syncLiveBtn");
  const npProgressWrap = document.getElementById("npProgressWrap");
  const npProgressFill = document.getElementById("npProgressFill");
  const npTimeCurrent = document.getElementById("npTimeCurrent");
  const npTimeTotal = document.getElementById("npTimeTotal");
  const npNextEl = document.getElementById("npNext");
  const channelTabsEl = document.getElementById("channelTabs");
  const setupBanner = document.getElementById("setupBanner");
  const sleepBtn = document.getElementById("sleepBtn");
  const sleepLabel = document.getElementById("sleepLabel");
  const shareBtn = document.getElementById("shareBtn");
  const copyStreamBtn = document.getElementById("copyStreamBtn");
  const historyList = document.getElementById("historyList");
  const scheduleList = document.getElementById("scheduleList");
  const schedulePanel = document.getElementById("schedulePanel");
  const creditsPanel = document.getElementById("creditsPanel");
  const creditsList = document.getElementById("creditsList");
  const socialRow = document.getElementById("socialRow");
  const toastEl = document.getElementById("toast");
  const canvas = document.getElementById("visualizer");
  const ctx = canvas.getContext("2d");

  // Source detection
  const streamUrls = [cfg.streamUrl, cfg.fallbackStreamUrl]
    .map((u) => (typeof u === "string" ? u.trim() : ""))
    .filter(Boolean);

  const rawPlaylist = Array.isArray(cfg.playlist)
    ? cfg.playlist.filter((t) => t && (t.url || t.file) && Number(t.duration) > 0)
    : [];

  const isPlaylistMode = streamUrls.length === 0 && rawPlaylist.length > 0;
  const playlistBaseUrl = typeof cfg.playlistBaseUrl === "string" ? cfg.playlistBaseUrl : "";

  const STYLE_META = {
    smooth: {
      label: "Smooth Lounge",
      stops: ["rgba(158, 124, 255, 0.85)", "rgba(224, 159, 78, 0.92)", "rgba(246, 213, 142, 0.96)"],
    },
    dance: {
      label: "UK Dance",
      stops: ["rgba(96, 175, 255, 0.88)", "rgba(158, 124, 255, 0.94)", "rgba(246, 213, 142, 0.92)"],
    },
    cuba: {
      label: "Cuba / Latin",
      stops: ["rgba(224, 92, 68, 0.9)", "rgba(242, 152, 74, 0.94)", "rgba(246, 218, 142, 0.96)"],
    },
  };

  const channels = Array.isArray(cfg.channels) && cfg.channels.length > 0
    ? cfg.channels
    : [{ id: "mix", label: "Mix 24/7", desc: "Smooth • Cuba • UK Dance" }];

  // State
  let desiredPlaying = false;
  let state = "idle"; // idle | loading | playing | error
  let activeUrlIndex = 0;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let toastTimer = null;
  let lastTrackKey = "";
  const history = [];
  const MAX_HISTORY = 6;

  // Playlist / synchronized radio state
  let activeChannelId = localStorage.getItem("radio_channel") || channels[0].id;
  if (!channels.some((c) => c.id === activeChannelId)) activeChannelId = channels[0].id;
  let activeTrackList = [];
  let currentTrackIndex = 0;
  let currentStyle = "smooth";
  let pendingSeekSec = null;
  let isDetachedFromLive = false;

  // Sleep timer state
  const SLEEP_OPTIONS = [0, 15, 30, 60];
  let sleepOptionIndex = 0;
  let sleepTimeout = null;
  let sleepInterval = null;
  let sleepEndsAt = 0;

  // Metadata handles (external stream mode)
  let zenoEventSource = null;
  let metadataPollTimer = null;

  // Visualizer handles
  let audioCtx = null;
  let analyser = null;
  let analyserData = null;
  let sourceNode = null;
  let usingRealAnalyser = false;
  const BAR_COUNT = 44;
  const barLevels = new Array(BAR_COUNT).fill(0.08);
  const barTargets = new Array(BAR_COUNT).fill(0.08);
  let rafId = null;

  // Hydrate station metadata
  const stationName = cfg.name || "Radio Online 24/7";
  document.title = stationName;
  document.getElementById("stationName").textContent = stationName;
  document.getElementById("footerName").textContent = stationName;
  document.getElementById("stationTagline").textContent = cfg.tagline || "";
  document.getElementById("genreTag").textContent = cfg.genre || "";
  document.getElementById("frequencyLabel").textContent = cfg.frequencyLabel || "LIVE • WEB";
  document.getElementById("stationDesc").textContent = cfg.description || "";
  if (cfg.artworkUrl) {
    document.getElementById("artwork").src = cfg.artworkUrl;
  }

  if (streamUrls.length === 0 && !isPlaylistMode) {
    setupBanner.hidden = false;
    trackTitleEl.textContent = "Așteaptă sursa audio";
    trackArtistEl.textContent = "Configurează playlist sau streamUrl în config.js";
  }

  renderSocialLinks();
  renderSchedule();
  renderCredits();

  // Volume initialization (persisted)
  const savedVol = parseFloat(localStorage.getItem("radio_volume"));
  const initialVolume = Number.isFinite(savedVol)
    ? Math.min(1, Math.max(0, savedVol))
    : typeof cfg.defaultVolume === "number"
      ? Math.min(1, Math.max(0, cfg.defaultVolume))
      : 0.8;

  setVolume(initialVolume, false);

  // Formatting helpers
  function formatTime(date) {
    return date.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
  }

  function formatDuration(sec) {
    const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  function setState(nextState, label) {
    state = nextState;
    statusPill.dataset.state = nextState;
    playBtn.dataset.state = nextState;
    document.body.classList.toggle("is-playing", nextState === "playing");

    const defaultLabels = {
      idle: "Oprit",
      loading: "Se conectează…",
      playing: "ON AIR",
      error: "Fără semnal",
    };
    statusText.textContent = label || defaultLabels[nextState] || "Pregătit";
    playBtn.setAttribute(
      "aria-label",
      nextState === "playing" || nextState === "loading" ? "Oprește redarea" : "Pornește redarea"
    );
  }

  function setVolume(value, save = true) {
    const v = Math.min(1, Math.max(0, value));
    audio.volume = v;
    volumeSlider.value = String(v);
    volumeSlider.style.setProperty("--vol", `${Math.round(v * 100)}%`);
    volumePct.textContent = `${Math.round(v * 100)}%`;
    muteBtn.classList.toggle("muted", audio.muted || v === 0);
    if (save) {
      localStorage.setItem("radio_volume", String(v));
    }
  }

  // Playlist helpers
  function getTracksForChannel(channelId) {
    if (channelId === "mix") return rawPlaylist.slice();
    const filtered = rawPlaylist.filter((t) => t.style === channelId);
    return filtered.length > 0 ? filtered : rawPlaylist.slice();
  }

  function getTrackUrl(track) {
    if (!track) return "";
    if (track.url) return track.url;
    return `${playlistBaseUrl}${encodeURIComponent(track.file)}`;
  }

  function getLiveSyncPosition(tracks) {
    const totalSec = tracks.reduce((sum, t) => sum + Number(t.duration || 0), 0);
    if (totalSec <= 0) return { index: 0, offset: 0 };
    const nowSec = Math.floor(Date.now() / 1000) % totalSec;
    let cursor = 0;
    for (let i = 0; i < tracks.length; i++) {
      const dur = Number(tracks[i].duration || 0);
      if (nowSec < cursor + dur) {
        return { index: i, offset: Math.max(0, nowSec - cursor) };
      }
      cursor += dur;
    }
    return { index: 0, offset: 0 };
  }

  function renderChannelTabs() {
    if (!isPlaylistMode) {
      channelTabsEl.hidden = true;
      skipBtn.hidden = true;
      npProgressWrap.hidden = true;
      styleBadgeEl.hidden = true;
      syncLiveBtn.hidden = true;
      return;
    }

    channelTabsEl.hidden = false;
    skipBtn.hidden = false;
    channelTabsEl.innerHTML = "";
    channels.forEach((ch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `channel-btn${ch.id === activeChannelId ? " active" : ""}`;
      btn.dataset.channel = ch.id;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(ch.id === activeChannelId));

      const label = document.createElement("span");
      label.className = "channel-label";
      label.textContent = ch.label;

      const desc = document.createElement("span");
      desc.className = "channel-desc";
      desc.textContent = ch.desc || "";

      btn.append(label, desc);
      btn.addEventListener("click", () => switchChannel(ch.id));
      channelTabsEl.appendChild(btn);
    });
  }

  function updateStyleUI(styleKey) {
    currentStyle = STYLE_META[styleKey] ? styleKey : "smooth";
    styleBadgeEl.hidden = false;
    styleBadgeEl.dataset.style = currentStyle;
    styleBadgeEl.textContent = STYLE_META[currentStyle].label;
  }

  function updatePlaylistPreviewUI(index, offsetSec) {
    if (!isPlaylistMode || activeTrackList.length === 0) return;
    const track = activeTrackList[index % activeTrackList.length];
    const nextTrack = activeTrackList[(index + 1) % activeTrackList.length];
    const styleLabel = (STYLE_META[track.style] || STYLE_META.smooth).label;
    const bpmText = track.bpm ? ` • ${track.bpm} BPM` : "";

    updateStyleUI(track.style);
    trackTitleEl.textContent = track.title;
    trackArtistEl.textContent = `${track.artist || stationName} • ${styleLabel}${bpmText}`;
    npProgressWrap.hidden = false;
    npNextEl.textContent = nextTrack ? `Urmează: ${nextTrack.title}` : "";
    npTimeCurrent.textContent = formatDuration(offsetSec);
    npTimeTotal.textContent = formatDuration(track.duration);
    const pct = track.duration > 0 ? Math.min(100, (offsetSec / track.duration) * 100) : 0;
    npProgressFill.style.width = `${pct.toFixed(1)}%`;
    syncLiveBtn.hidden = !isDetachedFromLive;
  }

  function switchChannel(channelId) {
    if (!isPlaylistMode || channelId === activeChannelId && !isDetachedFromLive) return;
    activeChannelId = channelId;
    localStorage.setItem("radio_channel", channelId);
    isDetachedFromLive = false;
    activeTrackList = getTracksForChannel(activeChannelId);
    renderChannelTabs();

    const ch = channels.find((c) => c.id === activeChannelId);
    const sync = getLiveSyncPosition(activeTrackList);
    currentTrackIndex = sync.index;

    if (desiredPlaying) {
      loadAndPlayTrack(sync.index, sync.offset);
      showToast(`Canal activ: ${ch ? ch.label : channelId}`);
    } else {
      updatePlaylistPreviewUI(sync.index, sync.offset);
      showToast(`Canal selectat: ${ch ? ch.label : channelId}`);
    }
  }

  function loadAndPlayTrack(index, seekSec = 0) {
    if (!isPlaylistMode || activeTrackList.length === 0) return;
    currentTrackIndex = ((index % activeTrackList.length) + activeTrackList.length) % activeTrackList.length;
    const track = activeTrackList[currentTrackIndex];
    const url = getTrackUrl(track);
    if (!url) return;

    desiredPlaying = true;
    clearTimeout(reconnectTimer);
    pendingSeekSec = seekSec > 1 ? seekSec : 0;

    setState("loading", "Se încarcă…");
    updatePlaylistPreviewUI(currentTrackIndex, pendingSeekSec);
    updateNowPlaying(track.title, track.artist || stationName, track.style);

    maybeSetupCorsAnalyser();
    audio.src = url;
    audio.load();

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (!desiredPlaying) return;
        console.warn("Track playback failed:", err);
        scheduleReconnect("Piesă indisponibilă");
      });
    }
  }

  function skipToNextTrack() {
    if (!isPlaylistMode || activeTrackList.length === 0) return;
    isDetachedFromLive = true;
    const nextIdx = (currentTrackIndex + 1) % activeTrackList.length;
    if (desiredPlaying) {
      loadAndPlayTrack(nextIdx, 0);
      showToast(`Urmează: ${activeTrackList[nextIdx].title}`);
    } else {
      currentTrackIndex = nextIdx;
      updatePlaylistPreviewUI(nextIdx, 0);
    }
  }

  function resyncLive() {
    if (!isPlaylistMode) return;
    isDetachedFromLive = false;
    activeTrackList = getTracksForChannel(activeChannelId);
    const sync = getLiveSyncPosition(activeTrackList);
    currentTrackIndex = sync.index;
    if (desiredPlaying) {
      loadAndPlayTrack(sync.index, sync.offset);
      showToast("Sincronizat live 24/7");
    } else {
      updatePlaylistPreviewUI(sync.index, sync.offset);
    }
  }

  if (isPlaylistMode) {
    activeTrackList = getTracksForChannel(activeChannelId);
    const initialSync = getLiveSyncPosition(activeTrackList);
    currentTrackIndex = initialSync.index;
    renderChannelTabs();
    updatePlaylistPreviewUI(initialSync.index, initialSync.offset);
    setState("idle", "Pregătit");
  }

  // Renderers
  function renderSocialLinks() {
    const labels = {
      website: "Site",
      instagram: "Instagram",
      tiktok: "TikTok",
      discord: "Discord",
      youtube: "YouTube",
      whatsappRequest: "Dedicații",
    };
    const entries = Object.entries(cfg.links || {}).filter(
      ([key, url]) => labels[key] && typeof url === "string" && url.trim()
    );
    if (entries.length === 0) return;

    socialRow.hidden = false;
    socialRow.innerHTML = "";
    entries.forEach(([key, url]) => {
      const a = document.createElement("a");
      a.className = "social-link";
      a.href = url.trim();
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = labels[key];
      socialRow.appendChild(a);
    });
  }

  function renderSchedule() {
    const items = Array.isArray(cfg.schedule) ? cfg.schedule : [];
    if (items.length === 0) {
      schedulePanel.hidden = true;
      return;
    }
    scheduleList.innerHTML = "";
    items.forEach((slot) => {
      const li = document.createElement("li");
      li.className = "schedule-item";
      const text = document.createElement("div");
      text.className = "schedule-text";
      const title = document.createElement("span");
      title.className = "schedule-title";
      title.textContent = slot.title || "";
      const host = document.createElement("span");
      host.className = "schedule-host";
      host.textContent = slot.host || "";
      text.append(title, host);
      const time = document.createElement("span");
      time.className = "schedule-time";
      time.textContent = slot.time || "";
      li.append(text, time);
      scheduleList.appendChild(li);
    });
  }

  function renderCredits() {
    const items = Array.isArray(cfg.credits) ? cfg.credits : [];
    if (items.length === 0) {
      creditsPanel.hidden = true;
      return;
    }
    creditsPanel.hidden = false;
    creditsList.innerHTML = "";
    items.forEach((entry) => {
      if (!entry || !entry.label) return;
      const li = document.createElement("li");
      const el = document.createElement(entry.url ? "a" : "span");
      el.className = "credit-chip";
      if (entry.url) {
        el.href = entry.url;
        el.target = "_blank";
        el.rel = "noopener noreferrer";
      }
      const nameSpan = document.createElement("span");
      nameSpan.textContent = entry.label;
      el.appendChild(nameSpan);
      if (entry.license) {
        const badge = document.createElement("span");
        badge.className = "credit-badge";
        badge.textContent = entry.license;
        el.appendChild(badge);
      }
      li.appendChild(el);
      creditsList.appendChild(li);
    });
  }

  function updateNowPlaying(title, artist, styleKey) {
    const cleanTitle = (title || "").trim();
    const cleanArtist = (artist || "").trim();
    if (!cleanTitle) return;

    trackTitleEl.textContent = cleanTitle;
    if (!isPlaylistMode) {
      trackArtistEl.textContent = cleanArtist || stationName;
    }
    document.title = cleanArtist
      ? `${cleanArtist} — ${cleanTitle} | ${stationName}`
      : `${cleanTitle} | ${stationName}`;

    updateMediaSession(cleanTitle, cleanArtist || stationName);

    const key = `${cleanArtist}::${cleanTitle}`.toLowerCase();
    if (key !== lastTrackKey) {
      lastTrackKey = key;
      const styleLabel = styleKey && STYLE_META[styleKey] ? STYLE_META[styleKey].label : "";
      history.unshift({
        title: cleanTitle,
        artist: styleLabel ? `${cleanArtist || stationName} • ${styleLabel}` : (cleanArtist || stationName),
        time: formatTime(new Date()),
      });
      if (history.length > MAX_HISTORY) history.pop();
      renderHistory();
    }
  }

  function renderHistory() {
    if (history.length === 0) return;
    historyList.innerHTML = "";
    history.forEach((item) => {
      const li = document.createElement("li");
      li.className = "history-item";
      const text = document.createElement("div");
      text.className = "history-text";
      const title = document.createElement("span");
      title.className = "history-title";
      title.textContent = item.title;
      const artist = document.createElement("span");
      artist.className = "history-artist";
      artist.textContent = item.artist;
      text.append(title, artist);
      const time = document.createElement("span");
      time.className = "history-time";
      time.textContent = item.time;
      li.append(text, time);
      historyList.appendChild(li);
    });
  }

  function parseCombinedTitle(raw) {
    const str = (raw || "").trim();
    if (!str) return null;
    const parts = str.split(" - ");
    if (parts.length >= 2) {
      return {
        artist: parts[0].trim(),
        title: parts.slice(1).join(" - ").trim(),
      };
    }
    return { artist: stationName, title: str };
  }

  // Media Session API (lock screen / OS controls)
  function updateMediaSession(title, artist) {
    if (!("mediaSession" in navigator)) return;
    try {
      const artSrc = new URL(cfg.artworkUrl || "assets/cover.svg", window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || stationName,
        artist: artist || cfg.tagline || "Live Stream",
        album: stationName,
        artwork: [{ src: artSrc, sizes: "512x512", type: "image/svg+xml" }],
      });
    } catch {
      // Ignore unsupported environments
    }
  }

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => startPlayback());
    navigator.mediaSession.setActionHandler("pause", () => stopPlayback());
    navigator.mediaSession.setActionHandler("stop", () => stopPlayback());
    if (isPlaylistMode) {
      navigator.mediaSession.setActionHandler("nexttrack", () => skipToNextTrack());
    }
  }

  // Audio playback with automatic reconnect
  function buildFreshStreamUrl(baseUrl) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}_t=${Date.now()}`;
  }

  function maybeSetupCorsAnalyser() {
    if (!cfg.enableCorsVisualizer || usingRealAnalyser) return;
    try {
      audio.crossOrigin = "anonymous";
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      if (!audioCtx) audioCtx = new AudioContextCls();
      if (audioCtx.state === "suspended") audioCtx.resume();
      if (!sourceNode) {
        sourceNode = audioCtx.createMediaElementSource(audio);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        sourceNode.connect(analyser);
        analyser.connect(audioCtx.destination);
        analyserData = new Uint8Array(analyser.frequencyBinCount);
      }
      usingRealAnalyser = true;
    } catch {
      usingRealAnalyser = false;
    }
  }

  function startPlayback() {
    if (isPlaylistMode) {
      if (isDetachedFromLive) {
        loadAndPlayTrack(currentTrackIndex, 0);
      } else {
        const sync = getLiveSyncPosition(activeTrackList);
        loadAndPlayTrack(sync.index, sync.offset);
      }
      return;
    }

    if (streamUrls.length === 0) {
      showToast("Configurează mai întâi sursa audio în config.js");
      setState("idle", "Neconfigurat");
      return;
    }

    desiredPlaying = true;
    clearTimeout(reconnectTimer);
    setState("loading", "Se conectează…");

    const baseUrl = streamUrls[activeUrlIndex];
    maybeSetupCorsAnalyser();
    audio.src = buildFreshStreamUrl(baseUrl);
    audio.load();

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (!desiredPlaying) return;
        console.warn("Playback failed:", err);
        scheduleReconnect("Nu pot porni stream-ul");
      });
    }
  }

  function stopPlayback() {
    desiredPlaying = false;
    pendingSeekSec = null;
    clearTimeout(reconnectTimer);
    reconnectAttempt = 0;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    setState("idle", "Oprit");
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "paused";
    }
  }

  function scheduleReconnect(reason) {
    if (!desiredPlaying) return;

    if (isPlaylistMode) {
      reconnectAttempt += 1;
      const delayMs = Math.min(8000, 1500 * reconnectAttempt);
      setState("loading", "Trec la următoarea piesă…");
      if (reason && reconnectAttempt === 1) {
        showToast(`${reason} — sar la următoarea`);
      }
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (desiredPlaying) loadAndPlayTrack(currentTrackIndex + 1, 0);
      }, delayMs);
      return;
    }

    if (streamUrls.length === 0) return;

    reconnectAttempt += 1;
    if (streamUrls.length > 1 && reconnectAttempt % 2 === 0) {
      activeUrlIndex = (activeUrlIndex + 1) % streamUrls.length;
    }
    const delayMs = Math.min(15000, 1500 * Math.pow(1.6, Math.min(reconnectAttempt - 1, 5)));
    setState("loading", `Reconectare (${Math.round(delayMs / 1000)}s)…`);
    if (reason && reconnectAttempt === 1) {
      showToast(`${reason} — reîncerc automat`);
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      if (desiredPlaying) startPlayback();
    }, delayMs);
  }

  // Audio events
  audio.addEventListener("loadedmetadata", () => {
    if (!isPlaylistMode || pendingSeekSec === null) return;
    const target = pendingSeekSec;
    pendingSeekSec = null;
    if (target > 0 && Number.isFinite(audio.duration) && audio.duration > 4) {
      try {
        audio.currentTime = Math.min(target, audio.duration - 2);
      } catch {
        // Ignore seek errors on browsers that restrict pre-play seeking
      }
    }
  });

  audio.addEventListener("timeupdate", () => {
    if (!isPlaylistMode || activeTrackList.length === 0) return;
    const track = activeTrackList[currentTrackIndex % activeTrackList.length];
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track.duration;
    const cur = audio.currentTime || 0;
    npTimeCurrent.textContent = formatDuration(cur);
    npTimeTotal.textContent = formatDuration(dur);
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    npProgressFill.style.width = `${pct.toFixed(1)}%`;
  });

  audio.addEventListener("playing", () => {
    if (!desiredPlaying) return;
    reconnectAttempt = 0;
    setState("playing", "ON AIR");
    if (!isPlaylistMode && trackTitleEl.textContent === "Apasă Play pentru a asculta") {
      trackTitleEl.textContent = cfg.tagline || stationName;
      trackArtistEl.textContent = "Live • 24/7";
      updateMediaSession(trackTitleEl.textContent, trackArtistEl.textContent);
    }
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "playing";
    }
  });

  audio.addEventListener("waiting", () => {
    if (desiredPlaying && state !== "loading") {
      setState("loading", "Buffering…");
    }
  });

  audio.addEventListener("error", () => {
    if (!desiredPlaying) return;
    scheduleReconnect(isPlaylistMode ? "Piesă indisponibilă" : "Conexiune întreruptă");
  });

  audio.addEventListener("ended", () => {
    if (!desiredPlaying) return;
    if (isPlaylistMode) {
      if (isDetachedFromLive) {
        loadAndPlayTrack(currentTrackIndex + 1, 0);
      } else {
        const sync = getLiveSyncPosition(activeTrackList);
        loadAndPlayTrack(sync.index === currentTrackIndex ? currentTrackIndex + 1 : sync.index, sync.index === currentTrackIndex ? 0 : sync.offset);
      }
      return;
    }
    scheduleReconnect("Stream reinițializat");
  });

  // Controls
  playBtn.addEventListener("click", () => {
    if (desiredPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });

  skipBtn.addEventListener("click", skipToNextTrack);
  syncLiveBtn.addEventListener("click", resyncLive);

  volumeSlider.addEventListener("input", () => {
    const val = parseFloat(volumeSlider.value);
    if (audio.muted && val > 0) audio.muted = false;
    setVolume(val);
  });

  muteBtn.addEventListener("click", () => {
    audio.muted = !audio.muted;
    muteBtn.classList.toggle("muted", audio.muted || audio.volume === 0);
  });

  copyStreamBtn.addEventListener("click", async () => {
    const url = streamUrls[0] || window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast(streamUrls[0] ? "Link stream copiat" : "Link radio copiat");
    } catch {
      showToast(url);
    }
  });

  shareBtn.addEventListener("click", async () => {
    const shareData = {
      title: stationName,
      text: `Ascultă live ${stationName} — Smooth Lounge • UK Dance • Cuba!`,
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link-ul site-ului a fost copiat");
    } catch {
      showToast("Copiază adresa din bara browserului");
    }
  });

  // Sleep timer
  function clearSleepTimer() {
    clearTimeout(sleepTimeout);
    clearInterval(sleepInterval);
    sleepTimeout = null;
    sleepInterval = null;
    sleepEndsAt = 0;
    sleepBtn.classList.remove("active");
    sleepLabel.textContent = "Timer";
  }

  function updateSleepLabel() {
    const remainingMs = Math.max(0, sleepEndsAt - Date.now());
    const mins = Math.ceil(remainingMs / 60000);
    sleepLabel.textContent = mins > 0 ? `${mins}m` : "Timer";
  }

  sleepBtn.addEventListener("click", () => {
    sleepOptionIndex = (sleepOptionIndex + 1) % SLEEP_OPTIONS.length;
    const minutes = SLEEP_OPTIONS[sleepOptionIndex];
    clearSleepTimer();
    if (minutes === 0) {
      showToast("Timer oprit");
      return;
    }
    sleepEndsAt = Date.now() + minutes * 60000;
    sleepBtn.classList.add("active");
    updateSleepLabel();
    sleepInterval = setInterval(updateSleepLabel, 15000);
    sleepTimeout = setTimeout(() => {
      stopPlayback();
      clearSleepTimer();
      sleepOptionIndex = 0;
      showToast("Radio oprit automat (timer)");
    }, minutes * 60000);
    showToast(`Oprire automată peste ${minutes} min`);
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    if (e.code === "Space") {
      e.preventDefault();
      playBtn.click();
    } else if (e.key.toLowerCase() === "m") {
      muteBtn.click();
    } else if (e.key.toLowerCase() === "n" && isPlaylistMode) {
      skipToNextTrack();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setVolume(audio.volume + 0.05);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setVolume(audio.volume - 0.05);
    }
  });

  // Metadata integration (external stream mode only)
  function extractZenoId(url) {
    if (!url) return "";
    const match = url.match(/stream\.zeno\.fm\/([a-zA-Z0-9_-]+)/i);
    return match ? match[1] : "";
  }

  function initMetadata() {
    if (isPlaylistMode) return;
    if (zenoEventSource) {
      zenoEventSource.close();
      zenoEventSource = null;
    }
    clearInterval(metadataPollTimer);

    const mode = (cfg.metadataMode || "auto").toLowerCase();
    if (mode === "none") return;

    const primaryStream = streamUrls[0] || "";
    const zenoId = (cfg.zenoMountId || "").trim() || extractZenoId(primaryStream);

    if (mode === "zeno" || (mode === "auto" && zenoId)) {
      if (!zenoId) return;
      startZenoSSE(zenoId);
      return;
    }

    if (mode === "icecast" && cfg.metadataUrl) {
      fetchIcecastMetadata(cfg.metadataUrl);
      metadataPollTimer = setInterval(() => fetchIcecastMetadata(cfg.metadataUrl), 15000);
      return;
    }

    if (mode === "azuracast" && cfg.metadataUrl) {
      fetchAzuraCastMetadata(cfg.metadataUrl);
      metadataPollTimer = setInterval(() => fetchAzuraCastMetadata(cfg.metadataUrl), 12000);
    }
  }

  function startZenoSSE(mountId) {
    if (typeof EventSource === "undefined") return;
    const url = `https://api.zeno.fm/mounts/metadata/subscribe/${encodeURIComponent(mountId)}`;
    try {
      zenoEventSource = new EventSource(url);
      zenoEventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const rawTitle = data.streamTitle || data.title || "";
          const parsed = parseCombinedTitle(rawTitle);
          if (parsed) updateNowPlaying(parsed.title, parsed.artist);
        } catch {
          // Ignore malformed event payloads
        }
      };
      zenoEventSource.onerror = () => {};
    } catch {
      // Ignore SSE errors
    }
  }

  async function fetchIcecastMetadata(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const source = data?.icestats?.source;
      const active = Array.isArray(source) ? source[0] : source;
      if (!active) return;
      const parsed = parseCombinedTitle(active.title || active.yp_currently_playing);
      if (parsed) updateNowPlaying(parsed.title, parsed.artist);
    } catch {
      // CORS or offline
    }
  }

  async function fetchAzuraCastMetadata(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const song = data?.now_playing?.song;
      if (!song) return;
      if (song.title) updateNowPlaying(song.title, song.artist || stationName);
      if (song.art && !cfg.artworkUrl) document.getElementById("artwork").src = song.art;
    } catch {
      // Ignore fetch errors
    }
  }

  initMetadata();

  // Keep preview clock synced while idle in playlist mode
  setInterval(() => {
    if (!isPlaylistMode || desiredPlaying || isDetachedFromLive) return;
    const sync = getLiveSyncPosition(activeTrackList);
    currentTrackIndex = sync.index;
    updatePlaylistPreviewUI(sync.index, sync.offset);
  }, 15000);

  // Visualizer loop (real FFT if CORS enabled, graceful reactive animation otherwise)
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function drawVisualizer(ts) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    ctx.clearRect(0, 0, width, height);

    const isPlaying = state === "playing";
    const isLoading = state === "loading";
    const volScale = audio.muted ? 0.12 : 0.35 + audio.volume * 0.65;

    let hasRealSignal = false;
    if (usingRealAnalyser && isPlaying && analyser && analyserData) {
      analyser.getByteFrequencyData(analyserData);
      for (let i = 0; i < analyserData.length; i++) {
        if (analyserData[i] > 0) {
          hasRealSignal = true;
          break;
        }
      }
    }

    const gap = 4;
    const totalGap = gap * (BAR_COUNT - 1);
    const barW = Math.max(2, (width - 24 - totalGap) / BAR_COUNT);
    const startX = (width - (barW * BAR_COUNT + totalGap)) / 2;
    const t = ts * 0.001;

    const palette = (STYLE_META[currentStyle] || STYLE_META.smooth).stops;
    const grad = ctx.createLinearGradient(0, height, 0, 8);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(0.55, palette[1]);
    grad.addColorStop(1, palette[2]);

    const idleGrad = ctx.createLinearGradient(0, height, 0, 12);
    idleGrad.addColorStop(0, "rgba(158, 124, 255, 0.2)");
    idleGrad.addColorStop(1, "rgba(246, 213, 142, 0.22)");

    const energy = currentStyle === "dance" ? 1.08 : currentStyle === "cuba" ? 0.98 : 0.86;

    for (let i = 0; i < BAR_COUNT; i++) {
      const centerDist = Math.abs(i - (BAR_COUNT - 1) / 2) / (BAR_COUNT / 2);
      const envelope = 1 - centerDist * 0.55;

      if (hasRealSignal) {
        const idx = Math.min(analyserData.length - 1, Math.floor((i / BAR_COUNT) * analyserData.length * 0.8));
        barTargets[i] = Math.max(0.08, (analyserData[idx] / 255) * 0.95);
      } else if (isPlaying) {
        const speed = currentStyle === "dance" ? 1.2 : currentStyle === "cuba" ? 1.05 : 0.85;
        const wave =
          0.32 +
          0.28 * Math.sin(t * 4.2 * speed + i * 0.45) +
          0.22 * Math.sin(t * 7.1 * speed - i * 0.31) +
          0.16 * Math.cos(t * 2.5 * speed + i * 0.85);
        const jitter = Math.sin(t * 13.7 + i * 3.1) * 0.08;
        barTargets[i] = Math.min(0.94, Math.max(0.09, (wave + jitter) * envelope * volScale * energy));
      } else if (isLoading) {
        barTargets[i] = 0.12 + 0.2 * Math.max(0, Math.sin(t * 5 - i * 0.28));
      } else {
        barTargets[i] = 0.08 + 0.04 * Math.sin(t * 1.4 + i * 0.35) * envelope;
      }

      barLevels[i] += (barTargets[i] - barLevels[i]) * (isPlaying ? 0.24 : 0.09);

      const barH = Math.max(3, barLevels[i] * (height - 14));
      const x = startX + i * (barW + gap);
      const y = (height - barH) / 2;

      ctx.fillStyle = isPlaying ? grad : idleGrad;
      ctx.beginPath();
      const r = Math.min(barW / 2, barH / 2);
      ctx.roundRect(x, y, barW, barH, r);
      ctx.fill();
    }

    rafId = requestAnimationFrame(drawVisualizer);
  }

  rafId = requestAnimationFrame(drawVisualizer);

  // Clean up on page unload
  window.addEventListener("beforeunload", () => {
    if (zenoEventSource) zenoEventSource.close();
    clearInterval(metadataPollTimer);
    if (rafId) cancelAnimationFrame(rafId);
  });
})();
