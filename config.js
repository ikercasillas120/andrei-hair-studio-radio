/**
 * Configurația radioului tău online (Andrei Hair Studio — 24/7).
 * Combină 3 stiluri într-un singur radio web sincronizat, 100% legal (CC BY 4.0):
 *   • Smooth Lounge (inspiratie Vanilla Radio Smooth)
 *   • UK Dance / Groove (house, disco-house, club electronic)
 *   • Cuba & Latin (salsa, Latin jazz, bossa & percuție tropicală)
 */
window.RADIO_CONFIG = {
  name: "Andrei Hair Studio",
  tagline: "Smooth Lounge • UK Dance • Cuba Vibes",
  genre: "Smooth • UK Dance • Cuba",
  frequencyLabel: "ANDREI HAIR STUDIO • 24/7",
  description:
    "Mix continuu 24/7 cu Smooth Lounge relaxant, UK Dance energic și ritmuri calde din Cuba & America Latină — 100% legal, fără reclame, licență deschisă CC BY 4.0.",

  // Opțional: dacă vrei vreodată să treci pe un server extern (AzuraCast / Icecast),
  // completează streamUrl. Cât timp e gol, playerul rulează playlist-ul sincronizat de mai jos.
  streamUrl: "",
  fallbackStreamUrl: "",
  metadataMode: "auto",
  zenoMountId: "",
  metadataUrl: "",

  // Baza URL pentru fișierele audio CC BY 4.0 (Incompetech — acceptă căutare live pe secundă)
  playlistBaseUrl: "https://incompetech.com/music/royalty-free/mp3-royaltyfree/",

  // Canale / Moduri disponibile direct în player
  channels: [
    { id: "mix", label: "Mix 24/7", desc: "Smooth • Cuba • UK Dance" },
    { id: "smooth", label: "Smooth", desc: "Smooth Lounge & Jazz" },
    { id: "dance", label: "UK Dance", desc: "House, Disco & Groove" },
    { id: "cuba", label: "Cuba", desc: "Salsa, Latin Jazz & Bossa" },
  ],

  // 30 de piese (~2 ore rotație fără repetiții), intercalate Smooth → Cuba → UK Dance
  playlist: [
    { title: "Airport Lounge", artist: "Kevin MacLeod", style: "smooth", duration: 308, bpm: 129, file: "Airport Lounge.mp3" },
    { title: "Cuban Sandwich", artist: "Kevin MacLeod", style: "cuba", duration: 195, bpm: 80, file: "Cuban Sandwich.mp3" },
    { title: "Brain Dance", artist: "Kevin MacLeod", style: "dance", duration: 215, bpm: 124, file: "Brain Dance.mp3" },
    { title: "Backbay Lounge", artist: "Kevin MacLeod", style: "smooth", duration: 267, bpm: 120, file: "Backbay Lounge.mp3" },
    { title: "No Frills Salsa", artist: "Kevin MacLeod", style: "cuba", duration: 167, bpm: 144, file: "No Frills Salsa.mp3" },
    { title: "Disco Lounge", artist: "Kevin MacLeod", style: "dance", duration: 253, bpm: 109, file: "Disco Lounge.mp3" },
    { title: "Smooth Lovin", artist: "Kevin MacLeod", style: "smooth", duration: 259, bpm: 75, file: "Smooth Lovin.mp3" },
    { title: "Arroz Con Pollo", artist: "Kevin MacLeod", style: "cuba", duration: 162, bpm: 200, file: "Arroz Con Pollo.mp3" },
    { title: "Realizer", artist: "Kevin MacLeod", style: "dance", duration: 310, bpm: 125, file: "Realizer.mp3" },
    { title: "Vibing Over Venus", artist: "Kevin MacLeod", style: "smooth", duration: 411, bpm: 94, file: "Vibing Over Venus.mp3" },
    { title: "Electro Cabello", artist: "Kevin MacLeod", style: "cuba", duration: 191, bpm: 117, file: "Electro Cabello.mp3" },
    { title: "Disco Medusae", artist: "Kevin MacLeod", style: "dance", duration: 221, bpm: 115, file: "Disco Medusae.mp3" },
    { title: "Jazz Brunch", artist: "Kevin MacLeod", style: "smooth", duration: 323, bpm: 100, file: "Jazz Brunch.mp3" },
    { title: "Latin Industries", artist: "Kevin MacLeod", style: "cuba", duration: 201, bpm: 122, file: "Latin Industries.mp3" },
    { title: "Disco con Tutti", artist: "Kevin MacLeod", style: "dance", duration: 236, bpm: 115, file: "Disco con Tutti.mp3" },
    { title: "Ultralounge", artist: "Kevin MacLeod", style: "smooth", duration: 317, bpm: 100, file: "Ultralounge.mp3" },
    { title: "Notanico Merengue", artist: "Kevin MacLeod", style: "cuba", duration: 181, bpm: 120, file: "Notanico Merengue.mp3" },
    { title: "Cloud Dancer", artist: "Kevin MacLeod", style: "dance", duration: 220, bpm: 214, file: "Cloud Dancer.mp3" },
    { title: "Night in Venice", artist: "Kevin MacLeod", style: "smooth", duration: 218, bpm: 114, file: "Night in Venice.mp3" },
    { title: "Samba Isobel", artist: "Kevin MacLeod", style: "cuba", duration: 250, bpm: 95, file: "Samba Isobel.mp3" },
    { title: "Hypnothis", artist: "Kevin MacLeod", style: "dance", duration: 283, bpm: 104, file: "Hypnothis.mp3" },
    { title: "On Hold for You", artist: "Kevin MacLeod", style: "smooth", duration: 218, bpm: 115, file: "On Hold for You.mp3" },
    { title: "Modern Jazz Samba", artist: "Kevin MacLeod", style: "cuba", duration: 249, bpm: 85, file: "Modern Jazz Samba.mp3" },
    { title: "Overcast", artist: "Kevin MacLeod", style: "dance", duration: 228, bpm: 120, file: "Overcast.mp3" },
    { title: "Chill Wave", artist: "Kevin MacLeod", style: "smooth", duration: 240, bpm: 100, file: "Chill Wave.mp3" },
    { title: "Casa Bossa Nova", artist: "Kevin MacLeod", style: "cuba", duration: 242, bpm: 116, file: "Casa Bossa Nova.mp3" },
    { title: "Chill", artist: "Kevin MacLeod", style: "dance", duration: 231, bpm: 120, file: "Chill.mp3" },
    { title: "Lobby Time", artist: "Kevin MacLeod", style: "smooth", duration: 193, bpm: 128, file: "Lobby Time.mp3" },
    { title: "Bossa Antigua", artist: "Kevin MacLeod", style: "cuba", duration: 283, bpm: 70, file: "Bossa Antigua.mp3" },
    { title: "Funky Chunk", artist: "Kevin MacLeod", style: "dance", duration: 239, bpm: 115, file: "Funky Chunk.mp3" },
  ],

  artworkUrl: "assets/cover.svg",
  defaultVolume: 0.8,

  // Păstrează false pentru compatibilitate CORS garantată pe toate browserele/telefoanele
  enableCorsVisualizer: false,

  // Link-uri utile (lasă "" pentru butoanele pe care vrei să le ascunzi)
  links: {
    website: "",
    instagram: "",
    tiktok: "",
    discord: "",
    youtube: "",
    whatsappRequest: "",
  },

  // Program 24/7 afișat sub player
  schedule: [
    { time: "00:00 – 08:00", title: "Midnight Smooth & Havana", host: "Smooth Lounge • Bossa • Downtempo" },
    { time: "08:00 – 12:00", title: "Morning Smooth", host: "Smooth Jazz & Chill Café" },
    { time: "12:00 – 17:00", title: "Cuba & Lounge Blend", host: "Salsa • Latin Jazz • Smooth" },
    { time: "17:00 – 00:00", title: "UK Dance & Tropical Flow", host: "House Groove • Dance • Cuba" },
  ],

  // Atribuire legală CC BY 4.0 (pentru difuzare comercială legală în salon)
  credits: [
    {
      label: "Kevin MacLeod (incompetech.com)",
      license: "CC BY 4.0",
      url: "https://incompetech.com/music/royalty-free/",
    },
    {
      label: "Creative Commons Attribution 4.0",
      license: "CC BY 4.0",
      url: "https://creativecommons.org/licenses/by/4.0/",
    },
  ],
};
