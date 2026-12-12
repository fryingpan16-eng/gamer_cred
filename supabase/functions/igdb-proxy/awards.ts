/**
 * Awards Night (migration 000064): the award history names each nominee by its
 * IGDB slug (from Wikidata). action 'awards' looks up the slugs not yet
 * matched (public.award_games), folds editions and other versions into the
 * catalogue entry they belong to, and saves each slug's game. Pure parts here.
 */

/** Slugs per IGDB request (keeps the query short; IGDB caps a page at 500 rows). */
export const AWARD_SLUG_PAGE = 100;

const SLUG = /^[a-z0-9-]{1,200}$/;

/** Only well-formed slugs reach IGDB (they are quoted into the query). */
export function cleanSlugs(slugs: readonly unknown[]): string[] {
  return [...new Set(slugs.filter((s): s is string => typeof s === 'string' && SLUG.test(s)))];
}

/** One page of slugs as an IGDB query. */
export function awardSlugQuery(fields: string, slugs: readonly string[]): string {
  const list = cleanSlugs(slugs);
  if (list.length === 0) throw new Error('no slugs');
  return `${fields} where slug = (${list.map((s) => `"${s}"`).join(',')}); limit 500;`;
}

/**
 * Each slug's catalogue entry: the game itself, or the original an edition
 * folds into; null when IGDB doesn't know the slug or curation dropped it
 * (DLC, fan games). Every asked slug gets an answer, so it isn't asked again.
 */
export function matchSlugs(
  asked: readonly string[],
  found: readonly { id: number; slug?: string }[],
  originals: ReadonlyMap<number, number>,
  kept: ReadonlySet<number>,
): { slug: string; igdbId: number | null }[] {
  const bySlug = new Map<string, number>();
  for (const g of found) {
    if (typeof g.slug !== 'string') continue;
    const target = originals.get(g.id) ?? g.id;
    if (kept.has(target)) bySlug.set(g.slug, target);
  }
  return asked.map((slug) => ({ slug, igdbId: bySlug.get(slug) ?? null }));
}
