import type { APIContext } from 'astro';
import { getNotizie, urlNotizia } from '../lib/notizie';
import { PAGINE_TRADOTTE } from '../i18n/pagine.mjs';

// Sitemap per Google: stesso indirizzo di prima (https://viva-litalia.com/sitemap.xml),
// quindi su Search Console non serve cambiare nulla. Gli articoli vengono aggiunti da soli.
const PAGINE = ['/', '/notizie.html', '/il-gioco.html', '/storia.html', '/media.html', '/minigioco.html', '/svizzeri.html', '/privacy.html', '/condizioni.html'];

const giorno = (data: Date) => data.toISOString().slice(0, 10);

export async function GET(context: APIContext) {
  const site = context.site!;
  const notizie = await getNotizie();
  const ultimaNotizia = notizie[0]?.data.date;

  const voci = [
    ...PAGINE.map((percorso) => ({
      loc: new URL(percorso, site).href,
      lastmod: percorso === '/notizie.html' ? ultimaNotizia : undefined,
    })),
    // Versioni inglesi (generate dopo la build in /en/)
    ...PAGINE_TRADOTTE.map((pagina) => ({
      loc: new URL(pagina.en, site).href,
      lastmod: pagina.it === '/notizie.html' ? ultimaNotizia : undefined,
    })),
    ...notizie.map((notizia) => ({ loc: new URL(urlNotizia(notizia), site).href, lastmod: notizia.data.date })),
  ];

  const righe = voci.map(({ loc, lastmod }) =>
    lastmod
      ? `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${giorno(lastmod)}</lastmod>\n  </url>`
      : `  <url>\n    <loc>${loc}</loc>\n  </url>`,
  );

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...righe,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
