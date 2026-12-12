/**
 * Industry quizzes (migration 000066): the facts each game record carries for
 * Engine Room, Dev or Publisher and Made Where?. igdb-proxy saves them to
 * public.games (engines, publishers) and public.studio_countries. Pure.
 */

type Engines = { game_engines?: { name?: string }[] };

type RawIndustry = Engines & {
  /** Remasters and other versions fold into this game (remasters.ts): their engines count too, the original's first. */
  remasters?: (Engines | number)[];
  expanded_games?: (Engines | number)[];
  involved_companies?: { developer?: boolean; publisher?: boolean; company?: { id: number; name?: string; country?: number } }[];
};

export type IndustryFacts = {
  /** The original's engines first, then its remasters' and other versions'. */
  engineNames: string[];
  publisherNames: string[];
  /** Developers with a known country (ISO 3166-1 numeric). */
  studioCountries: { name: string; country: number }[];
};

const named = (name: unknown): name is string => typeof name === 'string' && name.trim() !== '';

export function industryFacts(g: RawIndustry): IndustryFacts {
  const companies = g.involved_companies ?? [];
  return {
    engineNames: [
      ...new Set(
        [g, ...(g.remasters ?? []), ...(g.expanded_games ?? [])]
          .flatMap((v) => (typeof v === 'number' ? [] : (v.game_engines ?? [])))
          .map((e) => e.name)
          .filter(named),
      ),
    ],
    publisherNames: [...new Set(companies.filter((ic) => ic.publisher).map((ic) => ic.company?.name).filter(named))],
    studioCountries: [
      ...new Map(
        companies.flatMap((ic) => {
          const c = ic.company;
          return ic.developer && c && named(c.name) && Number.isInteger(c.country) && c.country! > 0 && c.country! < 1000
            ? [[c.name, { name: c.name, country: c.country! }] as const]
            : [];
        }),
      ).values(),
    ],
  };
}
