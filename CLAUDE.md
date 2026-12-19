# Note per Claude

Sito Astro statico (migrato da HTML a mano a novembre 2026). Leggi il README per la struttura e per come si pubblicano le notizie.

- Le pagine sono in `src/pages/*.astro`, non più `*.html` nella root. Header/footer/`<head>` sono in `src/components/` e `src/layouts/Base.astro`: modificali lì, una volta sola.
- I file statici sono in `public/` (es. `public/static/lang/it.json`, `public/static/data/crowdfunding.json`). Negli script JS usa percorsi assoluti (`/static/...`): le pagine articolo stanno in `/notizie/`.
- Gli URL devono restare `.html` (`build.format: 'file'`): non cambiarli, sono indicizzati su Google.
- `compressHTML: false` è voluto: la compressione toglieva gli spazi tra elementi in linea su righe diverse.
- Il compilatore Astro è più severo del browser: tag non chiusi o `{ }` nel testo rompono la build.
- Nel frontmatter delle notizie il `title` va tra virgolette (spesso contiene `:`), `date` in formato `AAAA-MM-GG`.
- Prima di dichiarare finita una modifica: `npm run build` deve passare. Il deploy parte da solo a ogni push su `main`.
- Testi: le traduzioni stanno in `public/static/lang/{it,en}.json`. Aggiorna sempre entrambe le lingue. Per gli elementi con `data-i18n-key` fa fede il JSON anche in italiano: la build sovrascrive con `it.json` il testo scritto nei `.astro` (che è solo un segnaposto per `npm run dev`). Per cambiare un testo modifica il JSON, non la pagina.
- Le pagine `/en/` sono generate dopo la build da `integrations/pagine-inglesi.mjs` (hook `astro:build:done`, riscrive l'HTML con `en.json`); l'elenco è in `src/i18n/pagine.mjs`. Non esistono con `npm run dev`: verificale con `npm run build && npm run preview`. Se aggiungi segnaposto `{...}` nei testi, implementali sia in `script.js` (`costruisciSegnaposto`) sia nell'integrazione.
- Google Analytics si carica solo dopo il consenso (`window.caricaAnalytics` in `Base.astro`, banner in `CookieBanner.astro` + `public/static/js/cookie.js`, chiave localStorage `consensoCookie`). Non reinserire il tag gtag direttamente nel `<head>`.
- Nessuna risorsa da altri domini (font, immagini, script, video): tutto in `public/static/`, per il GDPR. Unica eccezione Google Analytics dopo il consenso. Se cambia un trattamento di dati, aggiorna le chiavi `privacy_*` in entrambe le lingue.
