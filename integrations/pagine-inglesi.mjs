// Integrazione Astro: dopo la build scrive i testi definitivi nelle pagine.
//
// 1. Pagine italiane (tutte, articoli compresi): il contenuto di ogni elemento con
//    data-i18n-key viene sostituito con il testo di public/static/lang/it.json.
//    Così fa fede solo it.json: il testo scritto dentro i file .astro è un semplice
//    segnaposto e non può restare indietro rispetto a quello che vede il visitatore.
// 2. Pagine inglesi in /en/ (elenco in src/i18n/pagine.mjs): stessa cosa con en.json,
//    più lingua, titolo, descrizione, URL canonico e link interni.
//
// È quello che translatePage() (public/static/js/script.js) fa nel browser, fatto in
// anticipo: Google trova i testi già scritti e i visitatori non vedono il cambio di testo.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { PAGINE_TRADOTTE, MAPPA_IT_EN } from '../src/i18n/pagine.mjs';

// --- Segnaposto: stessa logica di costruisciSegnaposto() in script.js ---

const formattaPrezzo = (valore, lang) => {
  const numero = valore.toFixed(2);
  return lang === 'en' ? `€${numero}` : `${numero.replace('.', ',')}€`;
};

const formattaImportoLivello = (valore, lang) => {
  let numero = `${valore}`;
  if (valore >= 5000) {
    const migliaia = valore / 1000;
    numero = `${Number.isInteger(migliaia) ? migliaia : migliaia.toFixed(1)}K`;
  }
  return lang === 'en' ? `€${numero}` : `${numero}€`;
};

function formattaDurataSviluppo(dataInizio, lang) {
  const inizio = new Date(dataInizio);
  if (Number.isNaN(inizio.getTime())) return null;
  const oggi = new Date();
  let mesiTotali = (oggi.getFullYear() - inizio.getFullYear()) * 12 + (oggi.getMonth() - inizio.getMonth());
  if (oggi.getDate() < inizio.getDate()) mesiTotali -= 1;
  if (mesiTotali < 0) mesiTotali = 0;
  const anni = Math.floor(mesiTotali / 12);
  const mesi = mesiTotali % 12;
  const en = lang === 'en';
  const conta = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
  const testoAnni = conta(anni, en ? 'year' : 'anno', en ? 'years' : 'anni');
  const testoMesi = conta(mesi, en ? 'month' : 'mese', en ? 'months' : 'mesi');
  if (anni === 0 && mesi === 0) return en ? 'less than a month' : 'meno di un mese';
  if (anni === 0) return testoMesi;
  if (mesi === 0) return testoAnni;
  return `${testoAnni} ${en ? 'and' : 'e'} ${testoMesi}`;
}

const formattaMeseAnno = (dataISO, lang) => {
  const data = new Date(dataISO);
  if (Number.isNaN(data.getTime())) return null;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'it-IT', { month: 'long', year: 'numeric' }).format(data);
};

function costruisciSegnaposto(config, lang) {
  const segnaposto = { year: new Date().getFullYear() };
  if (typeof config.prezzoContributo === 'number') segnaposto.prezzo_contributo = formattaPrezzo(config.prezzoContributo, lang);
  if (typeof config.prezzoFinale === 'number') segnaposto.prezzo_finale = formattaPrezzo(config.prezzoFinale, lang);
  if (typeof config.obiettivoFinale === 'number') segnaposto.obiettivo = formattaImportoLivello(config.obiettivoFinale, lang);
  for (const milestone of config.milestones ?? []) {
    if (milestone?.key && typeof milestone.target === 'number') {
      segnaposto[`${milestone.key}_importo`] = formattaImportoLivello(milestone.target, lang);
    }
  }
  if (config.dataInizioSviluppo) {
    const dataInizio = formattaMeseAnno(config.dataInizioSviluppo, lang);
    const durata = formattaDurataSviluppo(config.dataInizioSviluppo, lang);
    if (dataInizio) segnaposto.data_inizio_sviluppo = dataInizio;
    if (durata) segnaposto.durata_sviluppo = durata;
  }
  return segnaposto;
}

const sostituisciSegnaposto = (testo, segnaposto) =>
  testo.replace(/\{(\w+)\}/g, (originale, nome) => (Object.hasOwn(segnaposto, nome) ? String(segnaposto[nome]) : originale));

const escapeAttributo = (testo) => testo.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// --- Trasformazione di una pagina ---

// node-html-parser non conserva il doctype: lo togliamo e lo rimettiamo
function analizza(html) {
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? '<!doctype html>';
  return { doctype, radice: parse(html.slice(doctype.length), { comment: true }) };
}

// Testi: come translatePage() nel browser (le chiavi vuote o mancanti lasciano il testo com'è)
function applicaTesti(radice, traduzioni, segnaposto) {
  let chiaviMancanti = 0;
  for (const elemento of radice.querySelectorAll('[data-i18n-key]')) {
    const testo = traduzioni[elemento.getAttribute('data-i18n-key')];
    if (!testo) { chiaviMancanti++; continue; }
    elemento.set_content(sostituisciSegnaposto(testo, segnaposto));
  }
  // Testo alternativo delle immagini: <img data-i18n-alt="chiave">
  for (const immagine of radice.querySelectorAll('[data-i18n-alt]')) {
    const testo = traduzioni[immagine.getAttribute('data-i18n-alt')];
    if (!testo) { chiaviMancanti++; continue; }
    immagine.setAttribute('alt', escapeAttributo(sostituisciSegnaposto(testo, segnaposto)));
  }
  return chiaviMancanti;
}

function traduciPagina(html, pagina, traduzioni, segnaposto, site) {
  const { doctype, radice } = analizza(html);
  radice.querySelector('html')?.setAttribute('lang', 'en');
  const chiaviMancanti = applicaTesti(radice, traduzioni, segnaposto);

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
        const leggiJson = async (file) => JSON.parse(await readFile(path.join(radiceProgetto, file), 'utf8'));
        const config = await leggiJson('public/static/data/crowdfunding.json');

        // 1. Pagine italiane: testi da it.json (prima delle inglesi, che partono da queste)
        const it = await leggiJson('public/static/lang/it.json');
        const segnapostoIt = costruisciSegnaposto(config, 'it');
        const fileIt = (await readdir(cartellaDist, { recursive: true }))
          .filter((f) => f.endsWith('.html') && !f.split(path.sep).includes('en'));
        for (const file of fileIt) {
          const percorso = path.join(cartellaDist, file);
          const { doctype, radice } = analizza(await readFile(percorso, 'utf8'));
          if (!radice.querySelector('[data-i18n-key]')) continue;
          const mancanti = applicaTesti(radice, it, segnapostoIt);
          await writeFile(percorso, `${doctype}\n${radice.toString()}`);
          if (mancanti) logger.warn(`${file}: ${mancanti} testi senza voce in it.json`);
        }
        logger.info(`testi di it.json applicati a ${fileIt.length} pagine italiane`);

        // 2. Pagine inglesi
        const traduzioni = await leggiJson('public/static/lang/en.json');
        const segnaposto = costruisciSegnaposto(config, 'en');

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
