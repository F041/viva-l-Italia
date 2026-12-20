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
      "VIVA L'ITALIA, a first-person tactical game about partisan guerrilla warfare in Piedmont (1943-1945). Demo on itch.io, development news and how to support it.",
  },
  {
    it: '/notizie.html',
    en: '/en/notizie.html',
    file: 'notizie.html',
    titolo: "News - Viva l'Italia",
    descrizione:
      "Development updates on VIVA L'ITALIA and articles on the history behind the game, from the Garibaldi Brigades to the sources we used.",
  },
  {
    it: '/il-gioco.html',
    en: '/en/il-gioco.html',
    file: 'il-gioco.html',
    titolo: "The Game - Viva l'Italia",
    descrizione:
      "How VIVA L'ITALIA plays, what it keeps from history and what it adapts for gameplay, and the PC system requirements.",
  },
  {
    it: '/storia.html',
    en: '/en/storia.html',
    file: 'storia.html',
    titolo: "The Story - Viva l'Italia",
    descrizione:
      "The historical background of VIVA L'ITALIA: from the armistice of 8 September 1943 to the Republic of Ossola and the Liberation in April 1945.",
  },
  {
    it: '/media.html',
    en: '/en/media.html',
    file: 'media.html',
    titolo: "Media - Viva l'Italia",
    descrizione:
      "Screenshots of VIVA L'ITALIA: the hideout, the map, a checkpoint and the Breda Mod.30 machine gun.",
  },
  {
    it: '/minigioco.html',
    en: '/en/minigioco.html',
    file: 'minigioco.html',
    titolo: "Minigame - Viva l'Italia",
    descrizione:
      "Play the VIVA L'ITALIA minigame in your browser: sneak in at night, use the shadows and eliminate the guards without being spotted. On a computer, free.",
  },
  {
    it: '/svizzeri.html',
    en: '/en/svizzeri.html',
    file: 'svizzeri.html',
    titolo: "The \"Swiss\" - Viva l'Italia",
    descrizione:
      "The backers of VIVA L'ITALIA. We call them the Swiss, after those who raised funds for the partisans from Switzerland.",
  },
  {
    it: '/privacy.html',
    en: '/en/privacy.html',
    file: 'privacy.html',
    titolo: "Privacy Policy - Viva l'Italia",
    descrizione:
      "Privacy policy of the official VIVA L'ITALIA website: what data is collected and how it is processed.",
  },
  {
    it: '/condizioni.html',
    en: '/en/condizioni.html',
    file: 'condizioni.html',
    titolo: "Contribution terms - Viva l'Italia",
    descrizione:
      "What you get if you contribute to VIVA L'ITALIA, how the money is used, the risks and when a refund is due.",
  },
];

/** Percorso italiano -> percorso inglese, es. { '/storia.html': '/en/storia.html' } */
export const MAPPA_IT_EN = Object.fromEntries(PAGINE_TRADOTTE.map((p) => [p.it, p.en]));

/** La pagina tradotta che corrisponde a un percorso italiano (es. "/storia.html"), se esiste */
export const paginaTradotta = (percorsoIt) => PAGINE_TRADOTTE.find((p) => p.it === percorsoIt);
