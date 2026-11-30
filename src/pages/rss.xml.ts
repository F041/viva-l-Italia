import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getNotizie, urlNotizia, descrizione } from '../lib/notizie';

// Feed RSS delle notizie: https://viva-litalia.com/rss.xml
export async function GET(context: APIContext) {
  const notizie = await getNotizie();
  return rss({
    title: "Viva l'Italia - Notizie",
    description: "Notizie e aggiornamenti sullo sviluppo di VIVA L'ITALIA, un gioco tattico sulla Resistenza italiana.",
    site: context.site!,
    items: notizie.map((notizia) => ({
      title: notizia.data.title,
      pubDate: notizia.data.date,
      description: descrizione(notizia),
      link: urlNotizia(notizia),
    })),
    customData: '<language>it-it</language>',
  });
}
