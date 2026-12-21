(() => {
  "use strict";

  const cfg = window.RADIO_CONFIG || {};

  // Elements
  const audio = document.getElementById("audio");
  const playBtn = document.getElementById("playBtn");
  const muteBtn = document.getElementById("muteBtn");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumePct = document.getElementById("volumePct");
  const statusPill = document.getElementById("statusPill");
  const statusText = document.getElementById("statusText");
  const trackTitleEl = document.getElementById("trackTitle");
  const trackArtistEl = document.getElementById("trackArtist");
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

  // Sleep timer state
  const SLEEP_OPTIONS = [0, 15, 30, 60];
  let sleepOptionIndex = 0;
  let sleepTimeout = null;
  let sleepInterval = null;
  let sleepEndsAt = 0;

  // Metadata handles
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

  const streamUrls = [cfg.streamUrl, cfg.fallbackStreamUrl]
    .map((u) => (typeof u === "string" ? u.trim() : ""))
    .filter(Boolean);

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

  if (streamUrls.length === 0) {
    setupBanner.hidden = false;
    trackTitleEl.textContent = "Așteaptă link-ul stream-ului";
    trackArtistEl.textContent = cfg.demoLabel || "Configurează streamUrl în config.js";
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

  // UI helpers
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

  function formatTime(date) {
    return date.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
  }

  function updateNowPlaying(title, artist) {
    const cleanTitle = (title || "").trim();
    const cleanArtist = (artist || "").trim();
    if (!cleanTitle) return;

    trackTitleEl.textContent = cleanTitle;
    trackArtistEl.textContent = cleanArtist || stationName;
    document.title = cleanArtist
      ? `${cleanArtist} — ${cleanTitle} | ${stationName}`
      : `${cleanTitle} | ${stationName}`;

    updateMediaSession(cleanTitle, cleanArtist || stationName);

    const key = `${cleanArtist}::${cleanTitle}`.toLowerCase();
    if (key !== lastTrackKey) {
      lastTrackKey = key;
      history.unshift({
        title: cleanTitle,
        artist: cleanArtist || stationName,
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
    if (streamUrls.length === 0) {
      showToast("Setează mai întâi streamUrl în config.js");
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
    if (!desiredPlaying || streamUrls.length === 0) return;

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
  audio.addEventListener("playing", () => {
    if (!desiredPlaying) return;
    reconnectAttempt = 0;
    setState("playing", "ON AIR");
    if (trackTitleEl.textContent === "Apasă Play pentru a asculta") {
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
    scheduleReconnect("Conexiune întreruptă");
  });

  audio.addEventListener("ended", () => {
    if (!desiredPlaying) return;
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
    const url = streamUrls[0];
    if (!url) {
      showToast("Nu există încă un link de stream în config.js");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link stream copiat");
    } catch {
      showToast(url);
    }
  });

  shareBtn.addEventListener("click", async () => {
    const shareData = {
      title: stationName,
      text: `Ascultă live ${stationName}!`,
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
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setVolume(audio.volume + 0.05);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setVolume(audio.volume - 0.05);
    }
  });

  // Metadata integration (Zeno.fm SSE / Icecast / AzuraCast)
  function extractZenoId(url) {
    if (!url) return "";
    const match = url.match(/stream\.zeno\.fm\/([a-zA-Z0-9_-]+)/i);
    return match ? match[1] : "";
  }

  function initMetadata() {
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
          if (parsed) {
            updateNowPlaying(parsed.title, parsed.artist);
          }
        } catch {
          // Ignore malformed event payloads
        }
      };
      zenoEventSource.onerror = () => {
        // Browser EventSource retries automatically
      };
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
      if (parsed) {
        updateNowPlaying(parsed.title, parsed.artist);
      }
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
      if (song.title) {
        updateNowPlaying(song.title, song.artist || stationName);
      }
      if (song.art && !cfg.artworkUrl) {
        document.getElementById("artwork").src = song.art;
      }
    } catch {
      // Ignore fetch errors
    }
  }

  initMetadata();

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

    const grad = ctx.createLinearGradient(0, height, 0, 8);
    grad.addColorStop(0, "rgba(158, 124, 255, 0.85)");
    grad.addColorStop(0.55, "rgba(224, 159, 78, 0.92)");
    grad.addColorStop(1, "rgba(246, 213, 142, 0.96)");

    const idleGrad = ctx.createLinearGradient(0, height, 0, 12);
    idleGrad.addColorStop(0, "rgba(158, 124, 255, 0.2)");
    idleGrad.addColorStop(1, "rgba(246, 213, 142, 0.22)");

    for (let i = 0; i < BAR_COUNT; i++) {
      const centerDist = Math.abs(i - (BAR_COUNT - 1) / 2) / (BAR_COUNT / 2);
      const envelope = 1 - centerDist * 0.55;

      if (hasRealSignal) {
        const idx = Math.min(analyserData.length - 1, Math.floor((i / BAR_COUNT) * analyserData.length * 0.8));
        barTargets[i] = Math.max(0.08, (analyserData[idx] / 255) * 0.95);
      } else if (isPlaying) {
        const wave =
          0.32 +
          0.28 * Math.sin(t * 4.2 + i * 0.45) +
          0.22 * Math.sin(t * 7.1 - i * 0.31) +
          0.16 * Math.cos(t * 2.5 + i * 0.85);
        const jitter = Math.sin(t * 13.7 + i * 3.1) * 0.08;
        barTargets[i] = Math.min(0.92, Math.max(0.09, (wave + jitter) * envelope * volScale));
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
