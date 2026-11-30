// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Dominio pubblico: serve per gli URL assoluti (canonical, og:url, sitemap, RSS)
  site: 'https://viva-litalia.com',

  // Gli URL restano identici al vecchio sito: /notizie.html, /il-gioco.html, ...
  // Così Google e i link già condivisi continuano a funzionare.
  build: {
    format: 'file',
  },
});
