// @ts-check
import { defineConfig } from 'astro/config';
import pagineInglesi from './integrations/pagine-inglesi.mjs';

export default defineConfig({
  // Dominio pubblico: serve per gli URL assoluti (canonical, og:url, sitemap, RSS)
  site: 'https://viva-litalia.com',

  // Niente compressione dell'HTML: toglierebbe gli spazi tra elementi su righe diverse
  // (es. "<strong>Etichetta:</strong>" a capo "<span>valore</span>" diventerebbe "Etichetta:valore")
  compressHTML: false,

  // Gli URL restano identici al vecchio sito: /notizie.html, /il-gioco.html, ...
  // Così Google e i link già condivisi continuano a funzionare.
  build: {
    format: 'file',
  },

  // Dopo la build genera le pagine inglesi in /en/ (vedi src/i18n/pagine.mjs).
  // Nota: esistono solo nella build, non con "npm run dev" (usa "npm run build && npm run preview").
  integrations: [pagineInglesi()],
});
