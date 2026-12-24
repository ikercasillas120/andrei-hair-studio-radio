#!/usr/bin/env node
/**
 * Palm Island Radio — 24/7 Radio Curator Bot ("Robotul de Radio")
 *
 * Ce face automat (ca un om de radio):
 * 1. Caută piese noi EDM, Vocal House, Dance Pop & Lounge cu licență Creative Commons
 *    comercială (CC BY / CC BY-SA / CC BY-ND / CC0 — fără NC) pe Archive.org (Jamendo).
 * 2. Filtrează automat genurile nepotrivite pentru salon (clasică, metal, horror, podcast etc.)
 *    și verifică fiecare link MP3 (HTTP 200, tip audio valid, durată 2–8 min, fără duplicate).
 * 3. Opțional (--verify-existing) verifică și piesele existente și le elimină pe cele moarte.
 * 4. Rearanjează playlist-ul în stil „Radio Clockwheel” (prioritate piese cu voce + EDM,
 *    intercalare stiluri și evitare repetiții artist consecutiv).
 * 5. Actualizează config.js + lista de credite CC.
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, "config.js");

const args = process.argv.slice(2);
const argSet = new Set(args);
const maxNewArg = args.find((a) => a.startsWith("--max-new="));
const MAX_NEW_TRACKS = Number(maxNewArg ? maxNewArg.split("=")[1] : process.env.BOT_MAX_NEW || 45);
const MAX_TRACKS_PER_ALBUM = Number(process.env.BOT_MAX_PER_ALBUM || 3);
const VERIFY_EXISTING = argSet.has("--verify-existing");
const REBALANCE = argSet.has("--rebalance");
const DRY_RUN = argSet.has("--dry-run");

// Archive.org stochează licențele comerciale Jamendo în câmpul licenseurl (http/https).
const COMMERCIAL_CC_CLAUSE =
  'licenseurl:("http://creativecommons.org/licenses/by/3.0/" OR "http://creativecommons.org/licenses/by/2.0/" OR "http://creativecommons.org/licenses/by-sa/3.0/" OR "http://creativecommons.org/licenses/by-sa/2.0/" OR "http://creativecommons.org/licenses/by-nd/3.0/" OR "http://creativecommons.org/licenses/by/4.0/" OR "https://creativecommons.org/licenses/by/3.0/" OR "https://creativecommons.org/licenses/by/4.0/" OR "http://creativecommons.org/publicdomain/zero/1.0/")';

const SEARCH_QUERIES = [
  `identifier:jamendo-* AND ${COMMERCIAL_CC_CLAUSE} AND ("vocal house" OR "edm" OR "eurodance" OR "dance pop")`,
  `identifier:jamendo-* AND ${COMMERCIAL_CC_CLAUSE} AND ("deep house" OR "electro house" OR "tropical house" OR "future house" OR "nu disco")`,
  `identifier:jamendo-* AND ${COMMERCIAL_CC_CLAUSE} AND ("house" OR "trance" OR "techno" OR "club") AND ("vocal" OR "mix" OR "pop")`,
  `identifier:jamendo-* AND ${COMMERCIAL_CC_CLAUSE} AND ("vocal" OR "lyrics") AND ("dance" OR "electronic" OR "pop")`,
  `identifier:jamendo-* AND ${COMMERCIAL_CC_CLAUSE} AND ("house" OR "dance" OR "edm" OR "synthpop")`,
];

const VOCAL_HINT_RE =
  /\b(vocal|vocals|feat\.?|ft\.?|singer|lyrics|sung|voice|club mix|vocal mix|radio edit|edm mix|house mix|pop|love|heart|night|dream|dreams|baby|tonight|dance with|feel|feeling|fire|sun|summer|sky|forever|stay|believe|together|shine|fly|run|hold|closer|alive|paradise|stars|touch|kiss|you|your|me|my|we|alone|away|light|lights|time|life|world|go)\b/i;

const INSTRUMENTAL_HINT_RE =
  /\b(instrumental|karaoke|no voice|no vocal|no vocals|backing track|beat only|acapella|ambient drone|sfx|sound effect|loop pack|sample pack)\b/i;

const EDM_HINT_RE =
  /\b(edm|house|trance|techno|electro|eurodance|club|dubstep|drum\s*&\s*bass|dnb|synthpop|rave|progressive|tropical|future house|deep house|nu disco|dance|electronic|remix|mix|dj|beat|bass)\b/i;

const EXCLUDED_HINT_RE =
  /\b(bach|mozart|beethoven|chopin|vivaldi|symphony|classical|orchestra|piano solo|organ|violin|cello|opera|choir|bhajan|mantra|devotional|gospel|quran|hymn|christmas|carol|metal|death|black metal|thrash|punk|hardcore|grunge|horror|zombie|scary|corpse|dark ambient|noise|podcast|audiobook|interview|speech|lecture|sermon|meditation|sleep|rain|white noise|lullaby|kids|nursery|comedy|type beat|free beat|for cars|weeknd|drake|taylor swift|rihanna|eminem|billie eilish|dua lipa|ed sheeran|coldplay|david guetta|calvin harris|martin garrix|avicii|tiesto|alan walker|marshmello|skrillex)\b/i;

function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(raw, sandbox, { filename: "config.js" });
  if (!sandbox.window || !sandbox.window.RADIO_CONFIG) {
    throw new Error("Nu am putut citi window.RADIO_CONFIG din config.js");
  }
  return sandbox.window.RADIO_CONFIG;
}

function normalizeKey(title, artist) {
  return `${String(artist || "").toLowerCase().trim()}::${String(title || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()}`;
}

function parseDuration(lenVal) {
  if (typeof lenVal === "number" && Number.isFinite(lenVal)) return Math.round(lenVal);
  const str = String(lenVal || "").trim();
  if (!str) return 0;
  if (/^\d+(\.\d+)?$/.test(str)) return Math.round(Number(str));
  const parts = str.split(":").map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function isCommercialCC(licenseUrl) {
  if (!licenseUrl) return false;
  const u = String(licenseUrl).toLowerCase();
  if (u.includes("by-nc")) return false;
  return (
    u.includes("creativecommons.org/licenses/by") ||
    u.includes("creativecommons.org/publicdomain/zero")
  );
}

function formatLicenseLabel(licenseUrl) {
  const u = String(licenseUrl || "").toLowerCase();
  if (u.includes("publicdomain/zero")) return "CC0 1.0";
  const m = u.match(/licenses\/(by(?:-[a-z]+)*)\/([0-9.]+)/);
  if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
  return "CC BY";
}

function sanitizeText(str) {
  return String(str || "")
    .replace(/\u0097|\u0096/g, "—")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTrackTitle(fileName, metaTitle, artist) {
  let title = "";
  if (metaTitle && sanitizeText(metaTitle).length > 1) {
    title = sanitizeText(metaTitle);
  } else {
    title = sanitizeText(
      String(fileName || "")
        .replace(/\.mp3$/i, "")
        .replace(/^\d+-\d+-/, "")
        .replace(/^[^-]+-/, "")
        .replace(/_/g, " ")
    );
  }

  // Elimină prefixul redundant "Artist - Title" / "Artist — Title" și numere de pistă (ex. "02 Buchfink")
  const artistClean = sanitizeText(artist);
  if (artistClean) {
    const escaped = artistClean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    title = title.replace(new RegExp(`^${escaped}\\s*[-–—:|]+\\s*`, "i"), "").trim();
  }
  title = title.replace(/^\d{1,2}\s+(?=[A-Za-zÀ-ÿ])/, "").trim();
  return title.replace(/^[-–—\s]+|[-–—\s]+$/g, "").trim();
}

async function fetchJson(url, timeoutMs = 14000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "PalmIslandRadio-Bot/1.0" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function checkAudioUrl(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": "PalmIslandRadio-Bot/1.0" },
    });
    if (!res.ok) return false;
    const type = String(res.headers.get("content-type") || "").toLowerCase();
    if (type && !type.includes("audio") && !type.includes("octet-stream")) return false;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > 0 && len < 150_000) return false;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function getArtistCountMap(tracks) {
  const counts = new Map();
  for (const t of tracks) {
    const k = String(t.artist || "").toLowerCase().trim();
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return counts;
}

async function discoverNewTracks(existingTracks) {
  const seenKeys = new Set(existingTracks.map((t) => normalizeKey(t.title, t.artist)));
  const seenUrls = new Set(existingTracks.map((t) => t.url || t.file));
  const seenAlbums = new Set();
  for (const t of existingTracks) {
    const m = String(t.url || "").match(/\/download\/(jamendo-\d+)\//i);
    if (m) seenAlbums.add(m[1].toLowerCase());
  }
  const artistCounts = getArtistCountMap(existingTracks);

  const candidates = [];
  const newCredits = [];

  for (const query of SEARCH_QUERIES) {
    if (candidates.length >= MAX_NEW_TRACKS) break;
    const searchUrl =
      "https://archive.org/advancedsearch.php?" +
      new URLSearchParams({
        q: query,
        "fl[]": "identifier,title,creator,subject,licenseurl",
        "sort[]": "downloads desc",
        rows: "24",
        output: "json",
      }).toString();

    let docs = [];
    try {
      const data = await fetchJson(searchUrl);
      docs = data?.response?.docs || [];
    } catch (err) {
      console.warn(`[RadioBot] Search failed (${query.slice(0, 60)}...):`, err.message);
      continue;
    }

    for (const doc of docs) {
      if (candidates.length >= MAX_NEW_TRACKS) break;
      const id = doc.identifier;
      if (!id || seenAlbums.has(id.toLowerCase())) continue;

      const docTitle = sanitizeText(doc.title || "");
      const docSubject = Array.isArray(doc.subject)
        ? doc.subject.join(" ")
        : sanitizeText(doc.subject || "");
      if (EXCLUDED_HINT_RE.test(`${docTitle} ${docSubject}`)) continue;

      let meta;
      try {
        meta = await fetchJson(`https://archive.org/metadata/${encodeURIComponent(id)}`);
      } catch {
        continue;
      }

      const licenseUrl = meta?.metadata?.licenseurl || doc.licenseurl;
      if (!isCommercialCC(licenseUrl)) continue;

      const rawCreator = Array.isArray(meta?.metadata?.creator)
        ? meta.metadata.creator[0]
        : meta?.metadata?.creator || doc.creator || "Independent Artist";
      const artist = sanitizeText(rawCreator) || "Independent Artist";

      // Evită să încărcăm același artist cu zeci de piese
      if ((artistCounts.get(artist.toLowerCase()) || 0) >= 6) continue;

      const albumTitle = sanitizeText(meta?.metadata?.title || doc.title || "");
      const subjectText = Array.isArray(meta?.metadata?.subject)
        ? meta.metadata.subject.join(" ")
        : sanitizeText(meta?.metadata?.subject || "");
      const albumContext = `${albumTitle} ${subjectText}`;

      if (EXCLUDED_HINT_RE.test(`${artist} ${albumContext}`)) continue;

      const mp3Files = (meta?.files || []).filter((f) => {
        if (!f?.name || !f.name.toLowerCase().endsWith(".mp3")) return false;
        if (f.name.includes("_64kb") || f.name.includes("_128kb")) return false;
        if (f.source && f.source !== "original") return false;
        const dur = parseDuration(f.length);
        return dur >= 120 && dur <= 450;
      });

      if (mp3Files.length === 0) continue;

      let addedFromAlbum = 0;
      for (const f of mp3Files) {
        if (candidates.length >= MAX_NEW_TRACKS || addedFromAlbum >= MAX_TRACKS_PER_ALBUM) break;
        const title = cleanTrackTitle(f.name, f.title, artist);
        if (!title || title.length < 2) continue;
        const key = normalizeKey(title, artist);
        const url = `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(f.name).replace(/%2F/g, "/")}`;

        if (seenKeys.has(key) || seenUrls.has(url)) continue;

        const textToClassify = `${title} ${albumContext}`;
        if (INSTRUMENTAL_HINT_RE.test(textToClassify) || EXCLUDED_HINT_RE.test(textToClassify)) {
          continue;
        }

        const isEdm = EDM_HINT_RE.test(textToClassify);
        const isVocal = VOCAL_HINT_RE.test(textToClassify) || /vocal|pop|singer|song/i.test(albumContext);
        if (!isEdm && !isVocal) continue;

        const ok = await checkAudioUrl(url);
        if (!ok) continue;

        seenKeys.add(key);
        seenUrls.add(url);
        addedFromAlbum += 1;
        artistCounts.set(artist.toLowerCase(), (artistCounts.get(artist.toLowerCase()) || 0) + 1);

        candidates.push({
          title,
          artist,
          style: isEdm ? "edm" : "dance",
          duration: parseDuration(f.length),
          vocal: Boolean(isVocal),
          url,
        });
        console.log(
          `[RadioBot] + [${isEdm ? "EDM" : "DANCE"}${isVocal ? " • VOCAL" : ""}] ${artist} — ${title} (${formatLicenseLabel(licenseUrl)})`
        );
      }

      if (addedFromAlbum > 0) {
        seenAlbums.add(id.toLowerCase());
        newCredits.push({
          label: artist,
          license: formatLicenseLabel(licenseUrl),
          url: `https://archive.org/details/${id}`,
        });
      }
    }
  }

  return { candidates, newCredits };
}

/**
 * Pick next track from a pool preferring an artist not played recently.
 */
function pickFromPool(pool, recentArtists) {
  if (pool.length === 0) return null;
  let bestIdx = 0;
  let bestScore = Infinity;

  for (let i = 0; i < Math.min(pool.length, 40); i++) {
    const artistKey = String(pool[i].artist || "").toLowerCase();
    const lastPos = recentArtists.lastIndexOf(artistKey);
    // -1 means not played recently (ideal). Smaller penalty for older artists.
    const recencyPenalty = lastPos === -1 ? 0 : 100 - (recentArtists.length - 1 - lastPos) * 8;
    const score = recencyPenalty + i * 0.05;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return pool.splice(bestIdx, 1)[0];
}

/**
 * Radio Clockwheel: intercalează piesele ca un DJ de radio real:
 * - ~70–75% piese cu voce atunci când există disponibile (3 vocal -> 1 instrumental)
 * - Alternează stilurile EDM -> Dance -> Smooth/Cuba
 * - Evită același artist consecutiv și distribuie echilibrat toate albumele
 */
function buildRadioClockwheel(tracks) {
  const vocalEdm = tracks.filter((t) => t.vocal && (t.style === "edm" || t.style === "dance"));
  const vocalOther = tracks.filter((t) => t.vocal && t.style !== "edm" && t.style !== "dance");
  const instrumental = tracks.filter((t) => !t.vocal);

  // Răsfiră piesele din același album/artist în interiorul fiecărui pool
  const spreadPool = (arr) => {
    const buckets = new Map();
    for (const t of arr) {
      const a = String(t.artist || "").toLowerCase();
      if (!buckets.has(a)) buckets.set(a, []);
      buckets.get(a).push(t);
    }
    const groups = [...buckets.values()].sort((a, b) => b.length - a.length);
    const out = [];
    let added = true;
    while (added) {
      added = false;
      for (const g of groups) {
        if (g.length > 0) {
          out.push(g.shift());
          added = true;
        }
      }
    }
    return out;
  };

  const pVocalEdm = spreadPool(vocalEdm);
  const pVocalOther = spreadPool(vocalOther);
  const pInst = spreadPool(instrumental);

  // Secvență radio: Vocal EDM/Dance, Vocal Smooth/Cuba, Vocal EDM/Dance, Instrumental
  const slotOrder = ["vocalEdm", "vocalOther", "vocalEdm", "inst"];
  const result = [];
  const recentArtists = [];
  let slot = 0;

  while (pVocalEdm.length || pVocalOther.length || pInst.length) {
    const want = slotOrder[slot % slotOrder.length];
    let pool = null;

    if (want === "vocalEdm") {
      pool = pVocalEdm.length ? pVocalEdm : pVocalOther.length ? pVocalOther : pInst;
    } else if (want === "vocalOther") {
      pool = pVocalOther.length ? pVocalOther : pVocalEdm.length ? pVocalEdm : pInst;
    } else {
      pool = pInst.length ? pInst : pVocalEdm.length ? pVocalEdm : pVocalOther;
    }

    const chosen = pickFromPool(pool, recentArtists);
    if (!chosen) break;
    result.push(chosen);

    recentArtists.push(String(chosen.artist || "").toLowerCase());
    if (recentArtists.length > 10) recentArtists.shift();
    slot += 1;
  }

  return result;
}

function serializeConfig(cfg) {
  const totalTracks = cfg.playlist.length;
  const vocalCount = cfg.playlist.filter((t) => t.vocal).length;
  const edmCount = cfg.playlist.filter((t) => t.style === "edm").length;
  const totalHours = (
    cfg.playlist.reduce((s, t) => s + Number(t.duration || 0), 0) / 3600
  ).toFixed(1);

  cfg.crossfadeSec = Number(cfg.crossfadeSec) > 0 ? Number(cfg.crossfadeSec) : 4.5;
  cfg.tagline = "EDM • Vocal House • Smooth Lounge • Cuba";
  cfg.genre = `${totalTracks} piese • ${vocalCount} cu voce • ${edmCount} EDM • ~${totalHours}h nonstop`;

  const header = `/**
 * Configurația radioului tău online (Palm Island Radio — 24/7).
 * ${totalTracks} piese unice (~${totalHours} ore rotație fără repetiții): ${vocalCount} piese cu voce + ${totalTracks - vocalCount} instrumentale (${edmCount} EDM),
 * 100% legal (CC BY / CC BY-SA / CC BY-ND / CC0) pentru difuzare în salon.
 * Actualizat automat de Robotul de Radio (scripts/radio-bot.mjs).
 */
window.RADIO_CONFIG = `;

  return `${header}${JSON.stringify(cfg, null, 2)};\n`;
}

async function main() {
  console.log("[RadioBot] Pornesc curatorul 24/7...");
  const cfg = loadConfig();
  let playlist = Array.isArray(cfg.playlist) ? [...cfg.playlist] : [];
  const baseUrl = cfg.playlistBaseUrl || "";

  if (VERIFY_EXISTING) {
    console.log(`[RadioBot] Verific sănătatea a ${playlist.length} piese existente...`);
    const alive = [];
    for (const track of playlist) {
      const url = track.url || `${baseUrl}${encodeURIComponent(track.file)}`;
      const ok = await checkAudioUrl(url);
      if (ok) alive.push(track);
      else console.warn(`[RadioBot] Eliminat link mort: ${track.artist} - ${track.title}`);
    }
    playlist = alive;
  }

  console.log("[RadioBot] Caut piese noi EDM & cu voce pe Archive.org (Jamendo CC comercial)...");
  const { candidates, newCredits } = await discoverNewTracks(playlist);
  console.log(`[RadioBot] Piese noi verificate găsite: ${candidates.length}`);

  if (candidates.length > 0 || VERIFY_EXISTING || REBALANCE) {
    const merged = [...playlist, ...candidates];
    cfg.playlist = buildRadioClockwheel(merged);

    const creditUrls = new Set((cfg.credits || []).map((c) => c.url));
    cfg.credits = [...(cfg.credits || [])];
    for (const cr of newCredits) {
      if (!creditUrls.has(cr.url)) {
        creditUrls.add(cr.url);
        cfg.credits.push(cr);
      }
    }

    const out = serializeConfig(cfg);
    if (DRY_RUN) {
      const edmCount = cfg.playlist.filter((t) => t.style === "edm").length;
      const vocalCount = cfg.playlist.filter((t) => t.vocal).length;
      console.log(
        `[RadioBot] DRY RUN — total: ${cfg.playlist.length} piese (${vocalCount} vocal, ${edmCount} EDM)`
      );
    } else {
      fs.writeFileSync(CONFIG_PATH, out, "utf8");
      const edmCount = cfg.playlist.filter((t) => t.style === "edm").length;
      const vocalCount = cfg.playlist.filter((t) => t.vocal).length;
      console.log(
        `[RadioBot] config.js actualizat! Total: ${cfg.playlist.length} piese (${vocalCount} vocal, ${edmCount} EDM).`
      );
    }
  } else {
    console.log("[RadioBot] Nicio modificare necesară.");
  }
}

main().catch((err) => {
  console.error("[RadioBot] Eroare:", err);
  process.exit(1);
});
