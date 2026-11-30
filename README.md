# Sito di Viva l'Italia

Sito statico costruito con [Astro](https://astro.build) e pubblicato su GitHub Pages (https://viva-litalia.com).
Ogni push su `main` ricompila e pubblica il sito in automatico (`.github/workflows/deploy.yml`).

## Pubblicare una notizia

1. Crea un file in `src/content/notizie/`, ad esempio `2026-12-01-nuova-demo.md`.
   Il nome del file diventa l'indirizzo: `https://viva-litalia.com/notizie/2026-12-01-nuova-demo.html`.
2. In cima al file metti i dati dell'articolo:

   ```markdown
   ---
   title: "Titolo dell'articolo"
   date: 2026-12-01
   author: Il Team di Sviluppo        # facoltativo
   description: "Testo breve per Google e per le anteprime social"   # facoltativo
   image: /media/ss1.webp             # facoltativo, immagine dell'anteprima social
   draft: true                        # facoltativo, true = non pubblicato
   ---

   Testo dell'articolo in Markdown...
   ```

   Metti il titolo tra virgolette se contiene i due punti (`:`).
3. Fai commit e push: lista notizie, sitemap e feed RSS si aggiornano da soli.

## Altre cose da sapere

- **Pagine**: `src/pages/` (header e footer comuni in `src/components/`, `<head>` in `src/layouts/Base.astro`).
- **File statici** (CSS, JS, immagini, traduzioni, dati del crowdfunding): `public/`, serviti così come sono.
- **Galleria Media**: `src/data/media.json` + immagini in `public/media/` + didascalie in `public/static/lang/*.json`.
- **Donatori** (pagina "svizzeri"): `public/static/data/donors.json`.
- **Contributori**: `public/contributors.txt` è aggiornato ogni notte da `.github/workflows/update_stats.yml`.

## Lavorare in locale

```sh
npm install
npm run dev      # sito su http://localhost:4321, si aggiorna mentre modifichi
npm run build    # compila in dist/
npm run preview  # prova la versione compilata
```
