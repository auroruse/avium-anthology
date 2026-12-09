import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const episodes = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/episodes' }),
  schema: z.object({
    title: z.string(),
    series: z.string(),
    season: z.number().optional(),
    episode: z.number().optional(),
    authors: z.array(z.string()).default([]),     // nations, as the Talopedia bylines them
    nation: z.union([z.string(), z.array(z.string())]).optional(),   // whose story it is, when not the writer's own nation: one, or one for each writer
    posted: z.string(),                           // the day it went up, YYYY-MM-DD
    ic_dates: z.array(z.string()).default([]),    // every in-world date its scene headers name
    set_from: z.string().optional(),              // when it is set, flashbacks and epilogues aside
    set_to: z.string().optional(),
    tags: z.array(z.string()).default([]),
    banner: z.string().optional(),
    cast: z.array(z.string()).default([]),        // speakers, in order of first line
    words: z.number().default(0),
    discord: z.string().optional(),               // the forum thread it was imported from
    format: z.number().optional(),                // 2: saved by the editor, and read by the letter (src/lib/remark-script.mjs)
    as: z.record(z.string()).optional(),
    roster: z.array(z.object({ name: z.string(), bracket: z.string(), face: z.string().optional(), is: z.string().optional() })).optional(),   // its cast, as the editor set it: the name each speaks under, the bracket their lines are typed under, their face here, and who they are when the name is not their own          // a name someone speaks under here, and who they are: { "The Maiden in White": "Cassandra Conway" }
  }),
});

const series = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/series' }),
  schema: z.object({
    name: z.string(),
    kind: z.enum(['main', 'side', 'backstory', 'standalone', 'meeting', 'war']).default('side'),   // where it stands in the Compendium
    owner: z.string().optional(),                 // the nation whose writer it belongs to (src/lib/rules.mjs); a shelf of many writers' stories has none
    cover: z.string().optional(),                 // the still on its book; a piece of its own cover when it has one, else this, else the first episode's banner
    cloth: z.string().optional(),                 // its book's cloth colour; a cover of its own overrides it
    planned: z.number().int().positive().optional(),   // how many episodes it will have: the ones not yet out stand in its list, and open nothing
    working: z.array(z.string()).optional(),      // the working titles of its episodes, in order (the first is episode 1's); '' where there is none yet
    spine: z.object({                             // how its name is set on the spine
      face: z.enum(['literata', 'caslon', 'grotesk', 'mono', 'cardo', 'gothic']).default('literata'),
      ink: z.string().optional(), caps: z.boolean().default(false), italic: z.boolean().default(false),
      track: z.number().default(0), place: z.enum(['top', 'middle']).default('top'),
    }).optional(),
  }),
});

const orders = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/orders' }),
  schema: z.object({
    name: z.string(),
    entries: z.array(z.object({
      series: z.string().optional(), season: z.number().optional(), from: z.number().optional(), to: z.number().optional(),
      episode: z.string().optional(), title: z.string().optional(), kind: z.string().optional(),
      side: z.boolean().default(false), note: z.string().optional(),
      section: z.string().optional(),               // opens a part of the reading order
      tier: z.enum(['required', 'recommended', 'optional']).optional(),   // how far a newcomer needs it
    })),
  }),
});

export const collections = { episodes, series, orders };
