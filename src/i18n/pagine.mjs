// Pagine che hanno anche la versione inglese in /en/.
// La versione inglese viene generata in fase di build (integrations/pagine-inglesi.mjs)
// applicando alla pagina italiana i testi di public/static/lang/en.json.
//
// Per tradurre una nuova pagina: aggiungila qui (titolo e descrizione inglesi per Google
// e per le anteprime social) e assicurati che i suoi testi abbiano un data-i18n-key.
//
// Le notizie restano solo in italiano.

/** @typedef {{ it: string, en: string, file: string, titolo: string, descrizione: string }} PaginaTradotta */

/** @type {PaginaTradotta[]} */
export const PAGINE_TRADOTTE = [
  {
    it: '/',
    en: '/en/',
    file: 'index.html',
    titolo: "Viva l'Italia - Official Website",
    descrizione:
      "Official website of VIVA L'ITALIA, a tactical game about the Italian Resistance. Discover the gameplay, the history and support the development.",
  },
  {
    it: '/notizie.html',
    en: '/en/notizie.html',
    file: 'notizie.html',
    titolo: "News - Viva l'Italia",
    descrizione:
      "Latest news and development updates on VIVA L'ITALIA, a tactical video game about the Italian Resistance.",
  },
  {
    it: '/il-gioco.html',
    en: '/en/il-gioco.html',
    file: 'il-gioco.html',
    titolo: "The Game - Viva l'Italia",
    descrizione:
      "Discover VIVA L'ITALIA: a historically respectful approach, the gameplay mechanics and the PC system requirements.",
  },
  {
    it: '/storia.html',
    en: '/en/storia.html',
    file: 'storia.html',
    titolo: "The Story - Viva l'Italia",
    descrizione:
      "Explore the historical background of VIVA L'ITALIA: a timeline of the key events of the Italian Resistance between 1943 and 1945.",
  },
  {
    it: '/media.html',
    en: '/en/media.html',
    file: 'media.html',
    titolo: "Media - Viva l'Italia",
    descrizione:
      "Browse images and screenshots of VIVA L'ITALIA and step into the atmosphere of the partisan guerrilla war.",
  },
  {
    it: '/svizzeri.html',
    en: '/en/svizzeri.html',
    file: 'svizzeri.html',
    titolo: "The \"Swiss\" - Viva l'Italia",
    descrizione:
      "A special thanks to the backers who, like the \"Swiss\" of the Resistance, make the development of VIVA L'ITALIA possible.",
  },
  {
    it: '/privacy.html',
    en: '/en/privacy.html',
    file: 'privacy.html',
    titolo: "Privacy Policy - Viva l'Italia",
    descrizione:
      "Privacy policy of the official VIVA L'ITALIA website: what data is collected and how it is processed.",
  },
];

/** Percorso italiano -> percorso inglese, es. { '/storia.html': '/en/storia.html' } */
export const MAPPA_IT_EN = Object.fromEntries(PAGINE_TRADOTTE.map((p) => [p.it, p.en]));

/** La pagina tradotta che corrisponde a un percorso italiano (es. "/storia.html"), se esiste */
export const paginaTradotta = (percorsoIt) => PAGINE_TRADOTTE.find((p) => p.it === percorsoIt);
