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
  const heroHint = document.getElementById("heroHint");
  const trackTitleEl = document.getElementById("trackTitle");
  const trackArtistEl = document.getElementById("trackArtist");
  const vocalBadgeEl = document.getElementById("vocalBadge");
  const syncLiveBtn = document.getElementById("syncLiveBtn");
  const npProgressWrap = document.getElementById("npProgressWrap");
  const npProgressFill = document.getElementById("npProgressFill");
  const npTimeCurrent = document.getElementById("npTimeCurrent");
  const npTimeTotal = document.getElementById("npTimeTotal");
  const npNextEl = document.getElementById("npNext");
  const setupBanner = document.getElementById("setupBanner");
  const sleepBtn = document.getElementById("sleepBtn");
  const sleepLabel = document.getElementById("sleepLabel");
  const shareBtn = document.getElementById("shareBtn");
  const copyStreamBtn = document.getElementById("copyStreamBtn");
  const creditsToggleBtn = document.getElementById("creditsToggleBtn");
  const creditsCloseBtn = document.getElementById("creditsCloseBtn");
  const creditsPanel = document.getElementById("creditsPanel");
  const creditsList = document.getElementById("creditsList");
  const socialRow = document.getElementById("socialRow");
  const localClockEl = document.getElementById("localClock");
  const toastEl = document.getElementById("toast");

  // Source detection (single unified 24/7 stream or playlist — no channel switcher)
  const streamUrls = [cfg.streamUrl, cfg.fallbackStreamUrl]
    .map((u) => (typeof u === "string" ? u.trim() : ""))
    .filter(Boolean);

  const playlist = Array.isArray(cfg.playlist)
    ? cfg.playlist.filter((t) => t && (t.url || t.file) && Number(t.duration) > 0)
    : [];

  const isPlaylistMode = streamUrls.length === 0 && playlist.length > 0;
  const playlistBaseUrl = typeof cfg.playlistBaseUrl === "string" ? cfg.playlistBaseUrl : "";

  // State
  let desiredPlaying = false;
  let state = "idle"; // idle | loading | playing | error
  let activeUrlIndex = 0;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let toastTimer = null;
  let currentTrackIndex = 0;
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

  // Hydrate station metadata
  const stationName = cfg.name || "Andrei Hair Studio";
  document.title = stationName;
  document.getElementById("stationName").textContent = stationName;
  document.getElementById("stationLocation").textContent = cfg.location || "România • 24/7";
  document.getElementById("genreTag").textContent = cfg.genre || "24/7";
  document.getElementById("frequencyLabel").textContent = cfg.frequencyLabel || "LIVE • WEB";

  if (streamUrls.length === 0 && !isPlaylistMode) {
    setupBanner.hidden = false;
    trackTitleEl.textContent = "Așteaptă sursa audio";
    trackArtistEl.textContent = "Configurează playlist sau streamUrl în config.js";
  }

  // Local clock (Radio Garden signature touch)
  function updateClock() {
    if (!localClockEl) return;
    localClockEl.textContent = new Date().toLocaleTimeString("ro-RO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  updateClock();
  setInterval(updateClock, 15000);

  renderSocialLinks();
  renderCredits();

  // Volume initialization
  const savedVol = parseFloat(localStorage.getItem("radio_volume"));
  const initialVolume = Number.isFinite(savedVol)
    ? Math.min(1, Math.max(0, savedVol))
    : typeof cfg.defaultVolume === "number"
      ? Math.min(1, Math.max(0, cfg.defaultVolume))
      : 0.85;
  setVolume(initialVolume, false);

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
      idle: "Pregătit",
      loading: "Se conectează…",
      playing: "ON AIR",
      error: "Fără semnal",
    };
    statusText.textContent = label || defaultLabels[nextState] || "Pregătit";
    if (heroHint) {
      heroHint.textContent =
        nextState === "playing"
          ? "Redare live activă"
          : nextState === "loading"
            ? "Se încarcă stream-ul…"
            : "Apasă Play pentru a asculta";
    }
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
    if (save) localStorage.setItem("radio_volume", String(v));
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

  function updatePlaylistUI(index, offsetSec) {
    if (!isPlaylistMode || playlist.length === 0) return;
    const track = playlist[index % playlist.length];
    const nextTrack = playlist[(index + 1) % playlist.length];

    trackTitleEl.textContent = track.title;
    trackArtistEl.textContent = track.artist || stationName;
    if (vocalBadgeEl) vocalBadgeEl.hidden = !track.vocal;

    npProgressWrap.hidden = false;
    skipBtn.hidden = false;
    npNextEl.textContent = nextTrack ? `Urmează: ${nextTrack.title}` : "";
    npTimeCurrent.textContent = formatDuration(offsetSec);
    npTimeTotal.textContent = formatDuration(track.duration);
    const pct = track.duration > 0 ? Math.min(100, (offsetSec / track.duration) * 100) : 0;
    npProgressFill.style.width = `${pct.toFixed(1)}%`;
    syncLiveBtn.hidden = !isDetachedFromLive;
  }

  function updateMediaSession(title, artist) {
    if (!("mediaSession" in navigator)) return;
    try {
      const artSrc = new URL(cfg.artworkUrl || "assets/cover.svg", window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || stationName,
        artist: artist || stationName,
        album: stationName,
        artwork: [{ src: artSrc, sizes: "512x512", type: "image/svg+xml" }],
      });
    } catch {
      // Ignore unsupported environments
    }
  }

  function loadAndPlayTrack(index, seekSec = 0) {
    if (!isPlaylistMode || playlist.length === 0) return;
    currentTrackIndex = ((index % playlist.length) + playlist.length) % playlist.length;
    const track = playlist[currentTrackIndex];
    const url = getTrackUrl(track);
    if (!url) return;

    desiredPlaying = true;
    clearTimeout(reconnectTimer);
    pendingSeekSec = seekSec > 1 ? seekSec : 0;

    setState("loading", "Se încarcă…");
    updatePlaylistUI(currentTrackIndex, pendingSeekSec);
    document.title = `${track.artist || stationName} — ${track.title} | ${stationName}`;
    updateMediaSession(track.title, track.artist || stationName);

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
    if (!isPlaylistMode || playlist.length === 0) return;
    isDetachedFromLive = true;
    const nextIdx = (currentTrackIndex + 1) % playlist.length;
    if (desiredPlaying) {
      loadAndPlayTrack(nextIdx, 0);
      showToast(`Urmează: ${playlist[nextIdx].title}`);
    } else {
      currentTrackIndex = nextIdx;
      updatePlaylistUI(nextIdx, 0);
    }
  }

  function resyncLive() {
    if (!isPlaylistMode) return;
    isDetachedFromLive = false;
    const sync = getLiveSyncPosition(playlist);
    currentTrackIndex = sync.index;
    if (desiredPlaying) {
      loadAndPlayTrack(sync.index, sync.offset);
      showToast("Sincronizat live 24/7");
    } else {
      updatePlaylistUI(sync.index, sync.offset);
    }
  }

  if (isPlaylistMode) {
    const initialSync = getLiveSyncPosition(playlist);
    currentTrackIndex = initialSync.index;
    updatePlaylistUI(initialSync.index, initialSync.offset);
    setState("idle", "Pregătit");
  }

  function startPlayback() {
    if (isPlaylistMode) {
      if (isDetachedFromLive) {
        loadAndPlayTrack(currentTrackIndex, 0);
      } else {
        const sync = getLiveSyncPosition(playlist);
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
    const sep = baseUrl.includes("?") ? "&" : "?";
    audio.src = `${baseUrl}${sep}_t=${Date.now()}`;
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
    setState("loading", `Reconectare (${reconnectAttempt})…`);
    if (reason && reconnectAttempt === 1) showToast(`${reason} — reconectare…`);
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      if (desiredPlaying) startPlayback();
    }, delayMs);
  }

  // Audio events
  audio.addEventListener("loadedmetadata", () => {
    if (isPlaylistMode && pendingSeekSec !== null && pendingSeekSec > 0) {
      const target = Math.min(pendingSeekSec, Math.max(0, (audio.duration || pendingSeekSec) - 2));
      try {
        audio.currentTime = target;
      } catch {
        // Ignore seek errors
      }
      pendingSeekSec = null;
    }
  });

  audio.addEventListener("playing", () => {
    reconnectAttempt = 0;
    setState("playing", "ON AIR");
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "playing";
    }
  });

  audio.addEventListener("waiting", () => {
    if (desiredPlaying) setState("loading", "Buffering…");
  });

  audio.addEventListener("stalled", () => {
    if (desiredPlaying && state === "playing") setState("loading", "Se reîncarcă…");
  });

  audio.addEventListener("timeupdate", () => {
    if (!isPlaylistMode || playlist.length === 0 || !desiredPlaying) return;
    const track = playlist[currentTrackIndex];
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track.duration;
    const cur = audio.currentTime || 0;
    npTimeCurrent.textContent = formatDuration(cur);
    npTimeTotal.textContent = formatDuration(total);
    const pct = total > 0 ? Math.min(100, (cur / total) * 100) : 0;
    npProgressFill.style.width = `${pct.toFixed(1)}%`;
  });

  audio.addEventListener("ended", () => {
    if (!desiredPlaying) return;
    if (isPlaylistMode) {
      loadAndPlayTrack(currentTrackIndex + 1, 0);
    } else {
      scheduleReconnect("Stream întrerupt");
    }
  });

  audio.addEventListener("error", () => {
    if (!desiredPlaying) return;
    scheduleReconnect("Conexiune pierdută");
  });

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

  function renderCredits() {
    const items = Array.isArray(cfg.credits) ? cfg.credits : [];
    if (items.length === 0) {
      creditsToggleBtn.hidden = true;
      return;
    }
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

  // UI Listeners
  playBtn.addEventListener("click", () => {
    if (desiredPlaying) stopPlayback();
    else startPlayback();
  });

  skipBtn.addEventListener("click", () => skipToNextTrack());
  syncLiveBtn.addEventListener("click", () => resyncLive());

  creditsToggleBtn.addEventListener("click", () => {
    creditsPanel.hidden = !creditsPanel.hidden;
  });
  creditsCloseBtn.addEventListener("click", () => {
    creditsPanel.hidden = true;
  });

  muteBtn.addEventListener("click", () => {
    audio.muted = !audio.muted;
    setVolume(parseFloat(volumeSlider.value), false);
    showToast(audio.muted ? "Sunet oprit" : "Sunet activat");
  });

  volumeSlider.addEventListener("input", (e) => {
    audio.muted = false;
    setVolume(parseFloat(e.target.value), true);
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
    sleepLabel.textContent = `${mins}m`;
  }

  sleepBtn.addEventListener("click", () => {
    sleepOptionIndex = (sleepOptionIndex + 1) % SLEEP_OPTIONS.length;
    const mins = SLEEP_OPTIONS[sleepOptionIndex];
    clearSleepTimer();
    if (mins === 0) {
      showToast("Timer oprit");
      return;
    }
    sleepEndsAt = Date.now() + mins * 60000;
    sleepBtn.classList.add("active");
    updateSleepLabel();
    sleepInterval = setInterval(updateSleepLabel, 15000);
    sleepTimeout = setTimeout(() => {
      clearSleepTimer();
      sleepOptionIndex = 0;
      if (desiredPlaying) {
        stopPlayback();
        showToast("Oprit automat (timer)");
      }
    }, mins * 60000);
    showToast(`Oprire automată peste ${mins} min`);
  });

  // Share & Copy
  shareBtn.addEventListener("click", async () => {
    const shareData = {
      title: stationName,
      text: `Ascultă ${stationName} live 24/7`,
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link copiat");
    } catch {
      showToast(window.location.href);
    }
  });

  copyStreamBtn.addEventListener("click", async () => {
    const target = streamUrls[0] || window.location.href;
    try {
      await navigator.clipboard.writeText(target);
      showToast("Link copiat în clipboard");
    } catch {
      showToast(target);
    }
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.code === "Space") {
      e.preventDefault();
      playBtn.click();
    } else if (e.key === "m" || e.key === "M") {
      muteBtn.click();
    } else if ((e.key === "n" || e.key === "N") && isPlaylistMode) {
      skipToNextTrack();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      audio.muted = false;
      setVolume(audio.volume + 0.05, true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      audio.muted = false;
      setVolume(audio.volume - 0.05, true);
    }
  });

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => startPlayback());
    navigator.mediaSession.setActionHandler("pause", () => stopPlayback());
    navigator.mediaSession.setActionHandler("stop", () => stopPlayback());
    if (isPlaylistMode) {
      navigator.mediaSession.setActionHandler("nexttrack", () => skipToNextTrack());
    }
  }

  window.addEventListener("beforeunload", () => {
    if (zenoEventSource) zenoEventSource.close();
    clearInterval(metadataPollTimer);
  });
})();
