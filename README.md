# Andrei Hair Studio — Radio Online 24/7

Player web modern (HTML/CSS/JS pur, fără build și fără dependențe) pentru **Andrei Hair Studio**, pregătit pentru găzduire **100% gratuită pe GitHub + Cloudflare Pages** (fără card, HTTPS automat, actualizare automată la fiecare schimbare).

## Ce include
- **Identitate Andrei Hair Studio** (temă *midnight indigo + warm gold*, copertă cu monograma **AHS**).
- **Redare stabilă** cu reconectare automată și link de backup (`fallbackStreamUrl`).
- **Nume piesă în timp real** („Now Playing”) — suport pentru Icecast (`status-json.xsl`), AzuraCast (`nowplaying`) și Zeno.fm SSE (opțional).
- **Istoric recent**, **Program 24/7** (`Smooth → Dance`) și panou **Licențe & Credite muzică** (`CC0 / CC BY`).
- **Vizualizator audio** pe canvas (sigur la CORS), **Media Session** (controale pe telefon/PC), **Timer oprire** (15/30/60 min), **Share**, **Copiere stream URL** și scurtături (`Space`, `M`, săgeți volum).

---

## Cum publici site-ul gratuit (GitHub + Cloudflare Pages)

### Pasul 1: Creează un repository gratuit pe GitHub
1. Intră pe [github.com](https://github.com) (creează cont gratuit dacă nu ai — nu cere card).
2. Apasă **New repository**, pune numele `andrei-hair-studio-radio` și apasă **Create repository**.
3. Încarcă fișierele din `c:\radio` (**Add file → Upload files**):
   - `index.html`
   - `styles.css`
   - `app.js`
   - `config.js`
   - `.gitignore`
   - `README.md`
   - folderul `assets/` (cu `cover.svg`)
   - *(alternativ, dacă instalezi Git pe PC, poți face `git push` direct).*

### Pasul 2: Conectează repo-ul la Cloudflare Pages
1. Intră pe [dash.cloudflare.com](https://dash.cloudflare.com) (cont gratuit, fără card).
2. Mergi la **Workers & Pages** → **Create** → **Pages** → **Import an existing Git repository**.
3. Alege repo-ul `andrei-hair-studio-radio`.
4. Setări de build (lasă fără build, e site static):
   - **Framework preset:** `None`
   - **Build command:** *(gol)*
   - **Build output directory:** `/` *(sau lasă gol)*
5. Apasă **Save and Deploy**.

Primești imediat un link live gratuit: `https://andrei-hair-studio-radio.pages.dev` (cu HTTPS automat).

### Cum modifici lucrurile pe parcurs
- Ori de câte ori schimbăm ceva (nume, culori, posturi/muzică, link-uri social etc.), actualizezi fișierul în repo-ul GitHub (sau dai `git push`).
- **Cloudflare Pages** detectează automat modificarea și republică site-ul live în ~20 de secunde.

---

## Configurarea sursei audio (`config.js`)

Deschide [`config.js`](./config.js) și editează:
- `streamUrl` — link-ul stream-ului tău (ex. server **Icecast / AzuraCast** propriu pe Oracle Cloud Always Free, sau stream **Caster.fm**).
- `credits` — artiștii și sursele cu licență **CC0 / CC BY** (ex. AudionautiX, Free Music Archive, ccMixter, Chosic).
- `links` — adaugă Instagram, TikTok, Discord, YouTube, WhatsApp (butoanele fără link rămân ascunse).
- `schedule` — programul afișat sub player.

> **Notă despre Zeno.fm:** Zeno.fm a retras planul gratuit permanent pentru conturi noi (acum oferă doar 7 zile trial cu card, apoi plan plătit). Pentru 0 €/lună 24/7 poți folosi **Oracle Cloud Always Free + AzuraCast** (server real, necesită card doar pentru verificare) sau un **playlist web sincronizat** cu piese **CC0 / CC BY**.

## Testare locală
Din folderul `c:\radio`:
```powershell
python -m http.server 8080
```
Apoi deschide `http://localhost:8080`.
