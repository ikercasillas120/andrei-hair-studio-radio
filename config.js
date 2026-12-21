/**
 * Configurația radioului tău online (un singur canal 24/7).
 * Editează doar acest fișier ca să personalizezi numele, stream-ul și creditele CC.
 */
window.RADIO_CONFIG = {
  // Identitate radio (schimbă numele oricând dorești)
  name: "Andrei Hair Studio",
  tagline: "Smooth Lounge by day • Deep Dance by night",
  genre: "Smooth Jazz • Lounge • Deep House • Dance",
  frequencyLabel: "ANDREI HAIR STUDIO • 24/7",
  description:
    "Smooth Lounge ziua, Deep House & Dance seara — difuzat non-stop 24/7, exclusiv cu muzică cu licență deschisă (CC0 / CC BY).",

  // URL-ul stream-ului audio (MP3 / AAC).
  // Exemplu Zeno.fm: "https://stream.zeno.fm/CODUL_TAU"
  // Lasă gol ("") până îți creezi contul pe Zeno.fm / Caster.fm.
  streamUrl: "",

  // Opțional: link de rezervă (backup) dacă primul nu răspunde
  fallbackStreamUrl: "",

  // Sursa pentru titlul piesei ("Now Playing"):
  //   "auto"      -> detectează automat Zeno.fm din streamUrl
  //   "zeno"      -> folosește Zeno.fm SSE (api.zeno.fm)
  //   "icecast"   -> citește status-json.xsl de la un server Icecast
  //   "azuracast" -> citește API-ul nowplaying AzuraCast
  //   "none"      -> nu interoghează metadata, afișează tagline-ul
  metadataMode: "auto",

  // Opțional: ID-ul Zeno.fm dacă e diferit de codul din streamUrl
  zenoMountId: "",

  // Opțional: URL complet pentru metadata Icecast / AzuraCast
  metadataUrl: "",

  // Coperta afișată în player și în controalele telefonului/PC
  artworkUrl: "assets/cover.svg",

  // Volum inițial (0.0 – 1.0)
  defaultVolume: 0.8,

  // Activează analizor audio FFT real (doar dacă stream-ul permite CORS).
  // Păstrează false pentru Zeno.fm / Caster.fm ca redarea să meargă mereu fără blocaje.
  enableCorsVisualizer: false,

  demoLabel: "Mod previzualizare (nu ai setat încă streamUrl în config.js)",

  // Link-uri utile (lasă "" pentru butoanele pe care vrei să le ascunzi)
  links: {
    website: "",
    instagram: "",
    tiktok: "",
    discord: "",
    youtube: "",
    whatsappRequest: "",
  },

  // Program 24/7 pe un singur canal (Smooth → Groove → Deep Dance)
  schedule: [
    { time: "00:00 – 08:00", title: "After Hours Lounge", host: "Downtempo & Chillout" },
    { time: "08:00 – 12:00", title: "Morning Smooth", host: "Smooth Jazz & Nu-Jazz" },
    { time: "12:00 – 18:00", title: "Daytime Groove", host: "Soulful Lounge & Chill House" },
    { time: "18:00 – 00:00", title: "Evening Dance Flow", host: "Deep House & Electronic" },
  ],

  // Credite artiști și surse cu licență deschisă (CC0 / CC BY).
  // Adaugă aici sursele/artiștii pe care îi încarci în AutoDJ ca să respecți atribuirea CC BY.
  credits: [
    {
      label: "AudionautiX (Jason Shaw)",
      license: "CC BY 4.0",
      url: "https://audionautix.com",
    },
    {
      label: "Free Music Archive",
      license: "CC0 / CC BY",
      url: "https://freemusicarchive.org",
    },
    {
      label: "ccMixter",
      license: "CC BY",
      url: "https://ccmixter.org",
    },
    {
      label: "Chosic",
      license: "CC0 / CC BY",
      url: "https://www.chosic.com/free-music/all/",
    },
  ],
};
