# Sito di Viva l'Italia

Sito statico costruito con [Astro](https://astro.build) e pubblicato su GitHub Pages (https://viva-litalia.com).
Ogni push su `main` ricompila e pubblica il sito in automatico in circa un minuto (`.github/workflows/deploy.yml`).

## Pubblicare una notizia

1. Crea un file in `src/content/notizie/` chiamato `AAAA-MM-GG-titolo-breve.md`, ad esempio `2026-12-01-nuova-demo.md`.
   Il nome del file diventa l'indirizzo della pagina: `https://viva-litalia.com/notizie/2026-12-01-nuova-demo.html`.
   Usa solo lettere minuscole, numeri e trattini, e **non rinominarlo dopo la pubblicazione**: i link già condivisi smetterebbero di funzionare.
2. In cima al file metti i dati dell'articolo (il blocco tra i due `---`):

   ```markdown
   ---
   title: "Titolo dell'articolo"
   date: 2026-12-01
   author: Il Team di Sviluppo
   description: "Una o due frasi per Google e per l'anteprima su social e chat"
   image: /media/notizie/nuova-demo.jpg
   draft: true
   ---

   Testo dell'articolo in Markdown...
   ```

   | Campo | Obbligatorio | Note |
   |---|---|---|
   | `title` | sì | Sempre tra virgolette doppie. Se il titolo contiene `"`, usa le virgolette singole: `'Il "secondo" risorgimento'` |
   | `date` | sì | Formato `AAAA-MM-GG`. Decide l'ordine nella lista (le più recenti in alto) |
   | `author` | no | Se manca: "Il Team di Sviluppo" |
   | `description` | no | Max ~160 caratteri. Se manca viene presa dall'inizio dell'articolo |
   | `image` | no | Anteprima social: meglio **JPG o PNG 1200×630** (il WebP non lo leggono tutti). Se manca si usa quella del sito |
   | `draft` | no | `true` = bozza, non viene pubblicata. Toglilo (o metti `false`) per pubblicare |

3. Fai commit e push su `main`: lista notizie, sitemap e feed RSS si aggiornano da soli.

### Scrivere il testo (Markdown)

```markdown
## Sottotitolo di sezione

Testo normale, *corsivo*, **grassetto**, [un link](https://esempio.it).

- elenco puntato
- secondo punto

> Citazione

![Descrizione dell'immagine](/media/notizie/foto.webp)
```

- Le immagini dentro gli articoli vanno in `public/media/notizie/` e si richiamano con il percorso che inizia da `/media/...`.
- Per andare a capo dentro lo stesso paragrafo, lascia due spazi a fine riga; una riga vuota inizia un nuovo paragrafo.
- Non serve ripetere il titolo come `# Titolo` nel testo: viene già mostrato in cima alla pagina.

### Vedere l'articolo prima di pubblicarlo

```sh
npm install      # solo la prima volta
npm run dev      # apri http://localhost:4321/notizie.html
```

Le bozze (`draft: true`) non compaiono nemmeno in locale: per vederle metti temporaneamente `draft: false` senza fare commit.
Se un campo obbligatorio manca o la data è scritta male, `npm run dev` / `npm run build` mostrano l'errore e il sito non viene pubblicato (quello online resta com'era).

## Altre cose da sapere

- **Pagine**: `src/pages/` (header e footer comuni in `src/components/`, `<head>` e anteprime social in `src/layouts/Base.astro`).
- **File statici** (CSS, JS, immagini, traduzioni, dati del crowdfunding): `public/`, serviti così come sono.
- **Testi e traduzioni IT/EN**: `public/static/lang/it.json` ed `en.json`, collegate agli elementi con `data-i18n-key`. Aggiorna sempre entrambi i file. Anche in italiano fa fede `it.json`: il testo scritto dentro le pagine `.astro` viene sostituito durante la build, quindi per cambiare una frase modifica il file di traduzione. Per il testo alternativo di un'immagine usa `data-i18n-alt="chiave"` sul tag `<img>`.
- **Pagine in inglese** (`/en/`, `/en/il-gioco.html`, …): non si scrivono a mano. Dopo la build `integrations/pagine-inglesi.mjs` copia le pagine italiane e ci mette i testi di `en.json`, così Google le indicizza già tradotte. L'elenco delle pagine tradotte (con titolo e descrizione inglesi) è in `src/i18n/pagine.mjs`: per tradurre una nuova pagina aggiungila lì. Gli articoli restano solo in italiano. Le pagine `/en/` esistono solo nella versione compilata (`npm run build && npm run preview`), non con `npm run dev`.
- **Lingua dei visitatori**: chi ha il browser in una lingua diversa dall'italiano viene portato sulla versione inglese; la scelta fatta con i link IT/EN nel footer viene ricordata. I motori di ricerca non vengono reindirizzati.
- **Cookie e Google Analytics**: Analytics parte solo se il visitatore clicca "Accetta" nel banner (`src/components/CookieBanner.astro`, `public/static/js/cookie.js`). La scelta è salvata nel browser (`consensoCookie`) e si cambia dal link "Preferenze cookie" nel footer. I testi del banner sono le chiavi `cookie_*` nei file di traduzione.
- **Niente risorse esterne**: font, video della home, icone e three.js stanno in `public/static/` (`fonts/`, `video/`, `img/`, `vendor/`), così l'IP dei visitatori non arriva a terzi. Non caricare nulla da altri domini; unica eccezione Google Analytics, dopo il consenso.
- **Galleria Media**: `src/data/media.json` + immagini in `public/media/` + didascalie in `public/static/lang/*.json`.
- **Donatori** (pagina "svizzeri"): `public/static/data/donors.json`.
- **Contributori**: `public/contributors.txt` è aggiornato ogni notte da `.github/workflows/update_stats.yml`, che poi fa ripartire il deploy.
- **Sitemap** (`/sitemap.xml`) e **feed RSS** (`/rss.xml`) sono generati in automatico: non vanno modificati a mano.

## Lavorare in locale

```sh
npm install
npm run dev      # sito su http://localhost:4321, si aggiorna mentre modifichi
npm run build    # compila in dist/
npm run preview  # prova la versione compilata
```
