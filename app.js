(() => {
  "use strict";

  const cfg = window.RADIO_CONFIG || {};

  // Dual-deck audio engine for seamless 24/7 radio crossfade
  const deckA = document.getElementById("audio");
  const deckB = new Audio();
  deckA.preload = "auto";
  deckB.preload = "auto";

  const CROSSFADE_SEC = Number(cfg.crossfadeSec) > 0 ? Number(cfg.crossfadeSec) : 4.5;
  const PRELOAD_LEAD_SEC = 18;

  // UI Elements
  const playBtn = document.getElementById("playBtn");
  const muteBtn = document.getElementById("muteBtn");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumePct = document.getElementById("volumePct");
  const statusPill = document.getElementById("statusPill");
  const statusText = document.getElementById("statusText");
  const heroHint = document.getElementById("heroHint");
  const trackTitleEl = document.getElementById("trackTitle");
  const trackArtistEl = document.getElementById("trackArtist");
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

  // Source detection (single unified 24/7 radio channel — no skip/next controls)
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
  let sessionCounter = 0;

  // Dual-deck mixer state
  let activeDeck = deckA;
  let standbyDeck = deckB;
  let masterVolume = 0.85;
  let isMuted = false;
  let crossfadeTimer = null;
  let isCrossfading = false;
  let activeDeckGain = 1;
  let standbyDeckGain = 0;
  let preloadedIndex = -1;
  let crossfadeStartedForIndex = -1;
  const pendingSeekMap = new WeakMap();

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
  const stationName = cfg.name || "Palm Island Radio";
  document.title = stationName;
  const stationNameEl = document.getElementById("stationName");
  if (stationNameEl && !stationNameEl.classList.contains("neon-sign")) {
    stationNameEl.textContent = stationName;
  }
  document.getElementById("stationLocation").textContent = cfg.location || "România • 24/7";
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

  function applyDeckVolumes() {
    const effectiveMaster = isMuted ? 0 : masterVolume;
    activeDeck.volume = Math.min(1, Math.max(0, effectiveMaster * activeDeckGain));
    standbyDeck.volume = Math.min(1, Math.max(0, effectiveMaster * standbyDeckGain));
    deckA.muted = isMuted;
    deckB.muted = isMuted;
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
      idle: "Pregătit",
      loading: "Se conectează…",
      playing: "ON AIR",
      error: "Fără semnal",
    };
    statusText.textContent = label || defaultLabels[nextState] || "Pregătit";
    if (heroHint) {
      heroHint.textContent =
        nextState === "playing"
          ? "Radio live continuu • mix automat"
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
    masterVolume = Math.min(1, Math.max(0, value));
    applyDeckVolumes();
    volumeSlider.value = String(masterVolume);
    volumeSlider.style.setProperty("--vol", `${Math.round(masterVolume * 100)}%`);
    volumePct.textContent = `${Math.round(masterVolume * 100)}%`;
    muteBtn.classList.toggle("muted", isMuted || masterVolume === 0);
    if (save) localStorage.setItem("radio_volume", String(masterVolume));
  }

  function getTrackUrl(track) {
    if (!track) return "";
    if (track.url) return track.url;
    return `${playlistBaseUrl}${encodeURIComponent(track.file)}`;
  }

  function getEffectiveStepSec(track) {
    const dur = Number(track.duration || 0);
    if (dur <= CROSSFADE_SEC + 8) return Math.max(10, dur);
    return dur - CROSSFADE_SEC;
  }

  function getLiveSyncPosition(tracks) {
    const totalSec = tracks.reduce((sum, t) => sum + getEffectiveStepSec(t), 0);
    if (totalSec <= 0) return { index: 0, offset: 0 };
    const nowSec = Math.floor(Date.now() / 1000) % totalSec;
    let cursor = 0;
    for (let i = 0; i < tracks.length; i++) {
      const step = getEffectiveStepSec(tracks[i]);
      if (nowSec < cursor + step) {
        return { index: i, offset: Math.max(0, nowSec - cursor) };
      }
      cursor += step;
    }
    return { index: 0, offset: 0 };
  }

  function updatePlaylistUI(index, offsetSec) {
    if (!isPlaylistMode || playlist.length === 0) return;
    const safeIndex = ((index % playlist.length) + playlist.length) % playlist.length;
    const track = playlist[safeIndex];
    const nextTrack = playlist[(safeIndex + 1) % playlist.length];

    trackTitleEl.textContent = track.title;
    trackArtistEl.textContent = track.artist || stationName;

    npProgressWrap.hidden = false;
    npNextEl.textContent = nextTrack ? `Urmează: ${nextTrack.title}` : "";
    npTimeCurrent.textContent = formatDuration(offsetSec);
    npTimeTotal.textContent = formatDuration(track.duration);
    const pct = track.duration > 0 ? Math.min(100, (offsetSec / track.duration) * 100) : 0;
    npProgressFill.style.width = `${pct.toFixed(1)}%`;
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

  function clearCrossfade() {
    if (crossfadeTimer) {
      clearInterval(crossfadeTimer);
      crossfadeTimer = null;
    }
    isCrossfading = false;
  }

  function resetDeck(deck) {
    pendingSeekMap.delete(deck);
    deck.pause();
    deck.removeAttribute("src");
    deck.load();
  }

  function preloadNextTrack(nextIdx) {
    if (!isPlaylistMode || playlist.length === 0 || isCrossfading) return;
    const safeIdx = ((nextIdx % playlist.length) + playlist.length) % playlist.length;
    if (preloadedIndex === safeIdx) return;
    const url = getTrackUrl(playlist[safeIdx]);
    if (!url) return;
    preloadedIndex = safeIdx;
    standbyDeck.src = url;
    standbyDeck.load();
  }

  function startTrackOnActiveDeck(index, seekSec = 0) {
    if (!isPlaylistMode || playlist.length === 0) return;
    clearCrossfade();
    resetDeck(standbyDeck);
    preloadedIndex = -1;
    crossfadeStartedForIndex = -1;

    currentTrackIndex = ((index % playlist.length) + playlist.length) % playlist.length;
    const track = playlist[currentTrackIndex];
    const url = getTrackUrl(track);
    if (!url) return;

    const mySession = ++sessionCounter;
    desiredPlaying = true;
    clearTimeout(reconnectTimer);
    pendingSeekMap.set(activeDeck, seekSec > 1 ? seekSec : 0);
    activeDeckGain = 1;
    standbyDeckGain = 0;
    applyDeckVolumes();

    setState("loading", "Se încarcă…");
    updatePlaylistUI(currentTrackIndex, seekSec > 1 ? seekSec : 0);
    document.title = `${track.artist || stationName} — ${track.title} | ${stationName}`;
    updateMediaSession(track.title, track.artist || stationName);

    activeDeck.src = url;
    activeDeck.load();

    const playPromise = activeDeck.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (!desiredPlaying || mySession !== sessionCounter) return;
        console.warn("Track playback failed:", err);
        scheduleReconnect("Piesă indisponibilă");
      });
    }
  }

  function beginCrossfadeToNext() {
    if (!isPlaylistMode || playlist.length === 0 || !desiredPlaying || isCrossfading) return;
    const nextIdx = (currentTrackIndex + 1) % playlist.length;
    const nextTrack = playlist[nextIdx];
    const nextUrl = getTrackUrl(nextTrack);
    if (!nextUrl) return;

    crossfadeStartedForIndex = currentTrackIndex;
    isCrossfading = true;

    const outgoing = activeDeck;
    const incoming = standbyDeck;
    const mySession = ++sessionCounter;

    if (preloadedIndex !== nextIdx) {
      incoming.src = nextUrl;
      incoming.load();
    }
    preloadedIndex = -1;
    pendingSeekMap.delete(incoming);

    try {
      incoming.currentTime = 0;
    } catch {
      // Ignore if metadata not loaded yet
    }

    // Incoming becomes the primary deck for UI/progress immediately when fade starts
    activeDeck = incoming;
    standbyDeck = outgoing;
    currentTrackIndex = nextIdx;

    activeDeckGain = 0;
    standbyDeckGain = 1;
    applyDeckVolumes();

    updatePlaylistUI(currentTrackIndex, 0);
    document.title = `${nextTrack.artist || stationName} — ${nextTrack.title} | ${stationName}`;
    updateMediaSession(nextTrack.title, nextTrack.artist || stationName);

    const playPromise = incoming.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (!desiredPlaying || mySession !== sessionCounter) return;
        console.warn("Crossfade track failed:", err);
        clearCrossfade();
        activeDeckGain = 1;
        standbyDeckGain = 0;
        applyDeckVolumes();
        resetDeck(outgoing);
        scheduleReconnect("Piesă indisponibilă");
      });
    }

    const fadeMs = CROSSFADE_SEC * 1000;
    const startedAt = Date.now();
    crossfadeTimer = setInterval(() => {
      if (!desiredPlaying || mySession !== sessionCounter) {
        clearCrossfade();
        return;
      }
      const progress = Math.min(1, (Date.now() - startedAt) / fadeMs);
      // Equal-power DJ crossfade curve
      activeDeckGain = Math.sin(progress * Math.PI * 0.5);
      standbyDeckGain = Math.cos(progress * Math.PI * 0.5);
      applyDeckVolumes();

      if (progress >= 1) {
        clearCrossfade();
        activeDeckGain = 1;
        standbyDeckGain = 0;
        applyDeckVolumes();
        resetDeck(outgoing);
        crossfadeStartedForIndex = -1;
      }
    }, 60);
  }

  if (isPlaylistMode) {
    const initialSync = getLiveSyncPosition(playlist);
    currentTrackIndex = initialSync.index;
    updatePlaylistUI(initialSync.index, initialSync.offset);
    setState("idle", "Pregătit");
  }

  function startPlayback() {
    if (isPlaylistMode) {
      const sync = getLiveSyncPosition(playlist);
      startTrackOnActiveDeck(sync.index, sync.offset);
      return;
    }

    if (streamUrls.length === 0) {
      showToast("Configurează mai întâi sursa audio în config.js");
      setState("idle", "Neconfigurat");
      return;
    }

    const mySession = ++sessionCounter;
    desiredPlaying = true;
    clearTimeout(reconnectTimer);
    activeDeckGain = 1;
    standbyDeckGain = 0;
    applyDeckVolumes();
    setState("loading", "Se conectează…");
    const baseUrl = streamUrls[activeUrlIndex];
    const sep = baseUrl.includes("?") ? "&" : "?";
    activeDeck.src = `${baseUrl}${sep}_t=${Date.now()}`;
    activeDeck.load();

    const playPromise = activeDeck.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (!desiredPlaying || mySession !== sessionCounter) return;
        console.warn("Playback failed:", err);
        scheduleReconnect("Nu pot porni stream-ul");
      });
    }
  }

  function stopPlayback() {
    sessionCounter += 1;
    desiredPlaying = false;
    clearCrossfade();
    clearTimeout(reconnectTimer);
    reconnectAttempt = 0;
    preloadedIndex = -1;
    crossfadeStartedForIndex = -1;
    resetDeck(deckA);
    resetDeck(deckB);
    activeDeck = deckA;
    standbyDeck = deckB;
    activeDeckGain = 1;
    standbyDeckGain = 0;
    applyDeckVolumes();
    setState("idle", "Oprit");
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "paused";
    }
  }

  function scheduleReconnect(reason) {
    if (!desiredPlaying) return;

    if (isPlaylistMode) {
      reconnectAttempt += 1;
      const delayMs = Math.min(8000, 1200 * reconnectAttempt);
      setState("loading", "Continui transmisia…");
      if (reason && reconnectAttempt === 1) {
        showToast(`${reason} — se trece automat`);
      }
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (desiredPlaying) startTrackOnActiveDeck(currentTrackIndex + 1, 0);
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

  // Bind audio events to both decks (handlers ignore inactive/standby deck where appropriate)
  function attachDeckEvents(deck) {
    deck.addEventListener("loadedmetadata", () => {
      const pendingSeek = pendingSeekMap.get(deck);
      if (isPlaylistMode && pendingSeek && pendingSeek > 0) {
        const target = Math.min(pendingSeek, Math.max(0, (deck.duration || pendingSeek) - 2));
        try {
          deck.currentTime = target;
        } catch {
          // Ignore seek errors
        }
        pendingSeekMap.delete(deck);
      }
    });

    deck.addEventListener("playing", () => {
      if (deck !== activeDeck) return;
      reconnectAttempt = 0;
      setState("playing", "ON AIR");
      if ("mediaSession" in navigator) {
        navigator.mediaSession.playbackState = "playing";
      }
    });

    deck.addEventListener("waiting", () => {
      if (deck !== activeDeck || !desiredPlaying) return;
      setState("loading", "Buffering…");
    });

    deck.addEventListener("stalled", () => {
      if (deck !== activeDeck || !desiredPlaying || state !== "playing") return;
      setState("loading", "Se reîncarcă…");
    });

    deck.addEventListener("timeupdate", () => {
      if (deck !== activeDeck || !isPlaylistMode || playlist.length === 0 || !desiredPlaying) return;
      const track = playlist[currentTrackIndex];
      const total = Number.isFinite(deck.duration) && deck.duration > 0 ? deck.duration : track.duration;
      const cur = deck.currentTime || 0;
      npTimeCurrent.textContent = formatDuration(cur);
      npTimeTotal.textContent = formatDuration(total);
      const pct = total > 0 ? Math.min(100, (cur / total) * 100) : 0;
      npProgressFill.style.width = `${pct.toFixed(1)}%`;

      const remaining = total - cur;
      if (Number.isFinite(remaining) && remaining > 0) {
        if (remaining <= PRELOAD_LEAD_SEC && !isCrossfading) {
          preloadNextTrack(currentTrackIndex + 1);
        }
        if (
          remaining <= CROSSFADE_SEC &&
          !isCrossfading &&
          crossfadeStartedForIndex !== currentTrackIndex &&
          cur > 2
        ) {
          beginCrossfadeToNext();
        }
      }
    });

    deck.addEventListener("ended", () => {
      if (deck !== activeDeck || !desiredPlaying) return;
      if (isPlaylistMode) {
        if (!isCrossfading) {
          beginCrossfadeToNext();
        }
      } else {
        scheduleReconnect("Stream întrerupt");
      }
    });

    deck.addEventListener("error", () => {
      if (!desiredPlaying) return;
      if (deck === standbyDeck) {
        // Standby preload failed — clear so next transition tries fresh or skips cleanly
        preloadedIndex = -1;
        return;
      }
      scheduleReconnect("Conexiune pierdută");
    });
  }

  attachDeckEvents(deckA);
  attachDeckEvents(deckB);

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

  creditsToggleBtn.addEventListener("click", () => {
    creditsPanel.hidden = !creditsPanel.hidden;
  });
  creditsCloseBtn.addEventListener("click", () => {
    creditsPanel.hidden = true;
  });

  muteBtn.addEventListener("click", () => {
    isMuted = !isMuted;
    setVolume(parseFloat(volumeSlider.value), false);
    showToast(isMuted ? "Sunet oprit" : "Sunet activat");
  });

  volumeSlider.addEventListener("input", (e) => {
    isMuted = false;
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

  // Keyboard shortcuts (pure live radio: play/pause, mute, volume — no skip)
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.code === "Space") {
      e.preventDefault();
      playBtn.click();
    } else if (e.key === "m" || e.key === "M") {
      muteBtn.click();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      isMuted = false;
      setVolume(masterVolume + 0.05, true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      isMuted = false;
      setVolume(masterVolume - 0.05, true);
    }
  });

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => startPlayback());
    navigator.mediaSession.setActionHandler("pause", () => stopPlayback());
    navigator.mediaSession.setActionHandler("stop", () => stopPlayback());
  }

  window.addEventListener("beforeunload", () => {
    clearCrossfade();
    if (zenoEventSource) zenoEventSource.close();
    clearInterval(metadataPollTimer);
  });
})();
