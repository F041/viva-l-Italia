import { getCollection, type CollectionEntry } from 'astro:content';
import { marked } from 'marked';

export type Notizia = CollectionEntry<'notizie'>;

/** Articoli pubblicati, dal più recente al più vecchio. */
export async function getNotizie(): Promise<Notizia[]> {
  const tutte = await getCollection('notizie', ({ data }) => !data.draft);
  return tutte.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const urlNotizia = (notizia: Notizia) => `/notizie/${notizia.id}.html`;

/** Es. "6 ottobre 2025" */
export const formattaData = (data: Date) =>
  new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(data);

/** Primi ~350 caratteri dell'articolo (senza i titoli iniziali), in Markdown. */
function estrattoMarkdown(corpo: string, maxChars = 350): string {
  const pulito = corpo.trim().replace(/^(#+\s*.*?\n*)+/g, '');
  if (pulito.length <= maxChars) return pulito;
  let troncato = pulito.substring(0, maxChars);
  troncato = troncato.substring(0, troncato.lastIndexOf(' '));
  return `${troncato}...`;
}

/** Estratto in HTML per la lista delle notizie. */
export const estrattoHtml = (notizia: Notizia) => marked.parse(estrattoMarkdown(notizia.body ?? ''), { async: false });

/** Descrizione in testo semplice (max ~160 caratteri) per Google e anteprime social. */
export function descrizione(notizia: Notizia): string {
  if (notizia.data.description) return notizia.data.description;
  const testo = estrattoHtml(notizia)
    .replace(/<\/(p|h\d|li|blockquote)>|<br\s*\/?>/g, ' ') // spazio tra un blocco (o riga) e l'altro
    .replace(/<[^>]+>/g, '') // i tag in linea (<em>, <strong>...) spariscono senza spazi
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (testo.length <= 160) return testo;
  return `${testo.substring(0, testo.lastIndexOf(' ', 157))}...`;
}
