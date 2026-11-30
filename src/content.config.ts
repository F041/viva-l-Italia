import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Ogni file .md in src/content/notizie diventa un articolo.
// Il nome del file (senza .md) è l'URL: /notizie/<nome-file>.html
const notizie = defineCollection({
  loader: glob({ base: './src/content/notizie', pattern: '**/[^_]*.md' }),
  schema: z.object({
    title: z.string(),
    // Formato AAAA-MM-GG, es. 2025-10-06
    date: z.coerce.date(),
    author: z.string().default('Il Team di Sviluppo'),
    // Facoltativa: testo per Google e per l'anteprima social. Se manca, viene generata dall'articolo.
    description: z.string().optional(),
    // Facoltativa: immagine per l'anteprima social, percorso dentro public/
    // (meglio JPG/PNG 1200x630, es. /media/notizie/nuova-demo.jpg)
    image: z.string().optional(),
    // true = articolo non pubblicato (bozza)
    draft: z.boolean().default(false),
  }),
});

export const collections = { notizie };
