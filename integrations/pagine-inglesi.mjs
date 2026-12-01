// Integrazione Astro: dopo la build genera le pagine inglesi in /en/.
//
// Per ogni pagina elencata in src/i18n/pagine.mjs prende l'HTML italiano già compilato
// e fa in anticipo, sul server, quello che translatePage() (public/static/js/script.js)
// fa nel browser: sostituisce il contenuto di ogni elemento con data-i18n-key con il testo
// di public/static/lang/en.json, segnaposto inclusi ({prezzo_contributo}, {year}, ...).
// In più aggiorna lingua, titolo, descrizione, URL canonico e link interni.
//
// Così Google trova la versione inglese già scritta, e i visitatori non vedono il cambio di lingua.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { PAGINE_TRADOTTE, MAPPA_IT_EN } from '../src/i18n/pagine.mjs';

const LINGUA = 'en';

// --- Segnaposto: stessa logica di costruisciSegnaposto() in script.js ---

const formattaPrezzo = (valore) => `€${valore.toFixed(2)}`;

const formattaImportoLivello = (valore) => {
  if (valore >= 5000) {
    const migliaia = valore / 1000;
    return `€${Number.isInteger(migliaia) ? migliaia : migliaia.toFixed(1)}K`;
  }
  return `€${valore}`;
};

function formattaDurataSviluppo(dataInizio) {
  const inizio = new Date(dataInizio);
  if (Number.isNaN(inizio.getTime())) return null;
  const oggi = new Date();
  let mesiTotali = (oggi.getFullYear() - inizio.getFullYear()) * 12 + (oggi.getMonth() - inizio.getMonth());
  if (oggi.getDate() < inizio.getDate()) mesiTotali -= 1;
  if (mesiTotali < 0) mesiTotali = 0;
  const anni = Math.floor(mesiTotali / 12);
  const mesi = mesiTotali % 12;
  const conta = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
  if (anni === 0 && mesi === 0) return 'less than a month';
  if (anni === 0) return conta(mesi, 'month', 'months');
  if (mesi === 0) return conta(anni, 'year', 'years');
  return `${conta(anni, 'year', 'years')} and ${conta(mesi, 'month', 'months')}`;
}

const formattaMeseAnno = (dataISO) => {
  const data = new Date(dataISO);
  if (Number.isNaN(data.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(data);
};

function costruisciSegnaposto(config) {
  const segnaposto = { year: new Date().getFullYear() };
  if (typeof config.prezzoContributo === 'number') segnaposto.prezzo_contributo = formattaPrezzo(config.prezzoContributo);
  if (typeof config.prezzoFinale === 'number') segnaposto.prezzo_finale = formattaPrezzo(config.prezzoFinale);
  if (typeof config.obiettivoFinale === 'number') segnaposto.obiettivo = formattaImportoLivello(config.obiettivoFinale);
  for (const milestone of config.milestones ?? []) {
    if (milestone?.key && typeof milestone.target === 'number') {
      segnaposto[`${milestone.key}_importo`] = formattaImportoLivello(milestone.target);
    }
  }
  if (config.dataInizioSviluppo) {
    const dataInizio = formattaMeseAnno(config.dataInizioSviluppo);
    const durata = formattaDurataSviluppo(config.dataInizioSviluppo);
    if (dataInizio) segnaposto.data_inizio_sviluppo = dataInizio;
    if (durata) segnaposto.durata_sviluppo = durata;
  }
  return segnaposto;
}

const sostituisciSegnaposto = (testo, segnaposto) =>
  testo.replace(/\{(\w+)\}/g, (originale, nome) => (Object.hasOwn(segnaposto, nome) ? String(segnaposto[nome]) : originale));

const escapeAttributo = (testo) => testo.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// --- Trasformazione di una pagina ---

function traduciPagina(html, pagina, traduzioni, segnaposto, site) {
  // node-html-parser non conserva il doctype: lo togliamo e lo rimettiamo
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? '<!doctype html>';
  const radice = parse(html.slice(doctype.length), { comment: true });

  radice.querySelector('html')?.setAttribute('lang', LINGUA);

  // Testi: come translatePage() nel browser (le chiavi vuote o mancanti lasciano il testo italiano)
  let chiaviMancanti = 0;
  for (const elemento of radice.querySelectorAll('[data-i18n-key]')) {
    const testo = traduzioni[elemento.getAttribute('data-i18n-key')];
    if (!testo) { chiaviMancanti++; continue; }
    elemento.set_content(sostituisciSegnaposto(testo, segnaposto));
  }

  // <head>: titolo, descrizione, anteprime social, URL canonico
  const urlEn = new URL(pagina.en, site).href;
  const imposta = (selettore, attributo, valore) => radice.querySelector(selettore)?.setAttribute(attributo, escapeAttributo(valore));
  radice.querySelector('title')?.set_content(pagina.titolo.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  imposta('meta[name="description"]', 'content', pagina.descrizione);
  imposta('meta[property="og:title"]', 'content', pagina.titolo);
  imposta('meta[property="og:description"]', 'content', pagina.descrizione);
  imposta('meta[property="og:url"]', 'content', urlEn);
  imposta('meta[property="og:locale"]', 'content', 'en_US');
  imposta('link[rel="canonical"]', 'href', urlEn);

  // Link interni verso pagine tradotte -> versione inglese (il selettore IT | EN resta com'è)
  for (const link of radice.querySelectorAll('a[href]')) {
    if (link.hasAttribute('data-lang')) continue;
    const href = link.getAttribute('href');
    const [percorso, ancora] = href.split('#');
    if (Object.hasOwn(MAPPA_IT_EN, percorso)) {
      link.setAttribute('href', MAPPA_IT_EN[percorso] + (ancora !== undefined ? `#${ancora}` : ''));
    }
  }

  return { html: `${doctype}\n${radice.toString()}`, chiaviMancanti };
}

export default function pagineInglesi() {
  let site;
  return {
    name: 'viva-litalia:pagine-inglesi',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = config.site;
      },
      'astro:build:done': async ({ dir, logger }) => {
        const cartellaDist = fileURLToPath(dir);
        const radiceProgetto = path.resolve(fileURLToPath(import.meta.url), '../..');
        const traduzioni = JSON.parse(await readFile(path.join(radiceProgetto, 'public/static/lang/en.json'), 'utf8'));
        const config = JSON.parse(await readFile(path.join(radiceProgetto, 'public/static/data/crowdfunding.json'), 'utf8'));
        const segnaposto = costruisciSegnaposto(config);

        for (const pagina of PAGINE_TRADOTTE) {
          const html = await readFile(path.join(cartellaDist, pagina.file), 'utf8');
          const risultato = traduciPagina(html, pagina, traduzioni, segnaposto, site);
          const destinazione = path.join(cartellaDist, 'en', pagina.file);
          await mkdir(path.dirname(destinazione), { recursive: true });
          await writeFile(destinazione, risultato.html);
          const nota = risultato.chiaviMancanti ? ` (${risultato.chiaviMancanti} testi senza traduzione, restano in italiano)` : '';
          logger.info(`${pagina.en}${nota}`);
        }
      },
    },
  };
}
