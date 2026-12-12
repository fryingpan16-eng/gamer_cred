/**
 * igdb-proxy request/response contract (the proxy fronts IGDB *and* RAWG).
 *
 * Shared by the Deno Edge Function and the Expo app (the app imports these as
 * types/constants only). Keep this file dependency-free so it runs on both
 * runtimes unchanged.
 */

export type ApiEnvelope<T> = { success: true; data: T; error?: undefined } | { success: false; data?: undefined; error: string };

/**
 * - `games`     → IGDB /games (full-text `search`)
 * - `companies` → IGDB /companies (studios & publishers; name match)
 * - `creators`  → RAWG /creators (directors, writers, composers, …). IGDB v4
 *                 has no people/credits data, so people come from RAWG.
 */
export type IgdbEntityType = 'games' | 'companies' | 'creators';

export const IGDB_ENTITY_TYPES: readonly IgdbEntityType[] = ['games', 'companies', 'creators'];

export const IGDB_SEARCH_LIMITS = {
  minQueryLength: 2,
  maxQueryLength: 80,
  defaultLimit: 20,
  maxLimit: 50,
} as const;

export type IgdbSearchRequest = {
  /** Defaults to 'search'. */
  action?: 'search';
  entity_type: IgdbEntityType;
  query: string;
  limit?: number;
};

/**
 * Batch lookup of games by IGDB id (Now Playing slots, reviews, game pages).
 * Each game is cached individually, so repeated lookups rarely reach IGDB.
 */
export type IgdbLookupRequest = {
  action: 'lookup';
  entity_type: 'games';
  ids: number[];
};

export const IGDB_LOOKUP_MAX_IDS = 50;

/** Full game page record (IGDB metadata + RAWG PC requirements when available). */
export type IgdbDetailRequest = {
  action: 'detail';
  entity_type: 'games';
  id: number;
};

export type GameReleaseDate = {
  platform: string;
  /** ISO date, or null when only a vague date ("Q3 2026", "TBD") is known. */
  date: string | null;
  /** IGDB's human-readable form, e.g. "Nov 16, 2004" or "TBD". */
  human: string;
};

/** One requirement row; `label` is null for free-form lines. */
export type SystemRequirementLine = { label: string | null; value: string };

export type SystemRequirements = {
  minimum: SystemRequirementLine[];
  recommended: SystemRequirementLine[];
  source: 'rawg';
  /** RAWG page used, for attribution links. */
  sourceUrl: string;
};

/** A company credited on a game, linkable to its studio page. */
export type CompanyRef = { id: number; name: string };

/** A remaster of a game. Not a catalogue entry: it shares its original's page, ratings and reviews. */
export type GameRemaster = {
  id: number;
  name: string;
  year: number | null;
  /** Platform abbreviations, e.g. "PS4". */
  platforms: string[];
  /** IGDB platform ids (the game page's "Remastered for Gen 8"). Missing on records cached before 000051. */
  platformIds?: number[];
};

/** Average play times in seconds (IGDB player submissions); a missing tier is null. */
export type GameTimeToBeat = {
  /** To the credits, few extras ("Main story"). */
  main: number | null;
  /** Story plus some extras ("Main + extras"). */
  extras: number | null;
  /** Everything ("Completionist"). */
  complete: number | null;
  /** How many players submitted times. */
  count: number;
};

export type IgdbGameDetail = IgdbGameResult & {
  summary: string | null;
  storyline: string | null;
  screenshotIds: string[];
  artworkIds: string[];
  themes: string[];
  gameModes: string[];
  perspectives: string[];
  publishers: string[];
  engines: string[];
  franchises: string[];
  releaseDates: GameReleaseDate[];
  /** Critic aggregate 0–100 and its source count. */
  criticRating: number | null;
  criticRatingCount: number;
  /** IGDB user rating 0–100 and its vote count. */
  userRating: number | null;
  userRatingCount: number;
  systemRequirements: SystemRequirements | null;
  /** Developers / publishers with ids, for links to their studio pages (same order as the name lists). */
  developerCompanies: CompanyRef[];
  publisherCompanies: CompanyRef[];
  /** Remasters of this game, oldest first (empty for most games). */
  remasters: GameRemaster[];
  /** Other versions folded into this game (Director's Cut…), oldest first. Missing on older cached pages. */
  versions?: GameRemaster[];
  /** How long to beat; null when nobody has submitted times. Missing on older cached pages. */
  timeToBeat?: GameTimeToBeat | null;
  /** Remakes: the launch platforms of the game it remakes (000051). Missing on pages cached before that. */
  remakeOfLaunchPlatformIds?: number[];
};

export type IgdbDetailResponse = {
  game: IgdbGameDetail;
  /**
   * Set when the requested id is another version folded into `game` (a
   * Director's Cut's old page): the app should switch to `game.id`.
   */
  movedFrom?: number;
  cached: boolean;
  fetchedAt: string;
};

/** Studio page: one company plus every catalogue game it developed or published. */
export type IgdbCompanyDetailRequest = {
  action: 'company';
  entity_type: 'companies';
  id: number;
};

/** Most games a studio page lists (developed first, then published). */
export const COMPANY_GAMES_MAX = 1000;

export type CompanyGameRole = 'developer' | 'publisher';

export type IgdbCompanyGame = IgdbGameResult & { roles: CompanyGameRole[] };

export type IgdbCompanyDetail = IgdbCompanyResult & {
  /** Parent company name (e.g. a publisher that owns the studio). */
  parentName: string | null;
  /** Newest first. */
  games: IgdbCompanyGame[];
  /** True when the company credits more than COMPANY_GAMES_MAX games. */
  gamesTruncated: boolean;
};

export type IgdbCompanyDetailResponse = {
  company: IgdbCompanyDetail;
  cached: boolean;
  fetchedAt: string;
};

/** Themed rounds (migration 000056): one console generation, or PC. */
export const RATE_RUSH_THEMES = ['3', '4', '5', '6', '7', '8', '9', 'pc'] as const;
export type RateRushTheme = (typeof RATE_RUSH_THEMES)[number];

/**
 * Rate Rush pool (migration 000055): make sure IGDB's most played games are
 * loaded; with a generation (000056), that generation's most rated games.
 */
export type RateRushPoolRequest = { action: 'popular'; entity_type: 'games'; generation?: RateRushTheme };

/** Awards Night (000064): igdb-proxy action 'awards'. */
export type AwardsMatchRequest = { action: 'awards'; entity_type: 'games' };

export type AwardsMatchResponse = {
  /** Nominees still to match after this call (0 once done). */
  pending: number;
  /** Nominees matched by this call, or null when there was nothing to do. */
  matched: number | null;
};

export type RateRushPoolResponse = {
  /** Games in the pool (0 = not built yet and the build failed). */
  size: number;
  /** When the pool was last rebuilt (ISO), null if never. */
  refreshedAt: string | null;
  /** True when a rebuild is running in the background. */
  refreshing: boolean;
};

export type IgdbLookupResponse = {
  entity_type: 'games';
  results: IgdbGameResult[];
  /** Requested ids IGDB does not know (deleted/merged games). */
  missing: number[];
  /**
   * Requested ids that are other versions folded into another game (requested
   * id → that game's id). The game's record is in `results`; saved data moves
   * to it server-side (migration 000042).
   */
  moved?: Record<string, number>;
  /** How many of the results were served from igdb_cache. */
  cachedCount: number;
};

/**
 * What kind of catalogue entry a game is (set by the curation filter,
 * supabase/functions/igdb-proxy/curation.ts). Every IGDB game shown in the app
 * is exactly one of these; editions, remasters, mods etc. are filtered out.
 */
export type EntryType = 'game' | 'remake' | 'collection' | 'expansion' | 'dlc';

export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  game: 'Game',
  remake: 'Remake',
  collection: 'Collection',
  expansion: 'Expansion',
  dlc: 'DLC',
};

/**
 * Entry types that count as "games" for rankings such as a top-100 list.
 * DLC, expansions and collections get their own categories instead.
 */
export const RANKABLE_ENTRY_TYPES: readonly EntryType[] = ['game', 'remake'];

export function isRankableEntry(entryType: EntryType): boolean {
  return RANKABLE_ENTRY_TYPES.includes(entryType);
}

/** Collections (same-series sets or developer compilations) get their own lists. */
export function isCollectionEntry(entryType: EntryType): boolean {
  return entryType === 'collection';
}

/** Add-on entries that belong to another game. */
export function isAddOnEntry(entryType: EntryType): boolean {
  return entryType === 'dlc' || entryType === 'expansion';
}

export type IgdbGameResult = {
  kind: 'game';
  id: number;
  name: string;
  entryType: EntryType;
  /** For DLC / expansions: the game they belong to (IGDB `parent_game`). */
  parentGame: { id: number; name: string } | null;
  /** For collections: the distinct base games inside (empty otherwise). */
  collectionGames: { id: number; name: string }[];
  slug: string | null;
  /** IGDB image id; build URLs with igdbImageUrl(). */
  coverImageId: string | null;
  releaseYear: number | null;
  /** 0–100 aggregate (critics + users). */
  rating: number | null;
  platforms: string[];
  /**
   * IGDB platform ids in release order (earliest first). The app defaults a
   * rating's "played on" platform to the first one in its catalog. May be
   * missing on records cached before it existed.
   */
  releasePlatformIds?: number[];
  /**
   * The platforms it launched on (releases within 90 days of the first). The
   * generation badge (000051) is worked out from these. Missing on older records.
   */
  launchPlatformIds?: number[];
  genres: string[];
  developers: string[];
  /** IGDB series ("collections"). Missing on records cached before the quiz games (000062). */
  collections?: string[];
  /** Industry quizzes (000066): engines, publishers and the developers' countries (ISO 3166-1 numeric). Missing on older records. */
  engineNames?: string[];
  publisherNames?: string[];
  studioCountries?: { name: string; country: number }[];
  /** Remasters of this game (not entries of their own) and their release years, ascending. */
  remasterCount: number;
  remasterYears: number[];
  /**
   * Short names of other versions folded into this game ("Director's Cut"), at
   * most 3. Missing on records cached before versions were folded.
   */
  versionNames?: string[];
};

export type IgdbCompanyResult = {
  kind: 'company';
  id: number;
  name: string;
  slug: string | null;
  logoImageId: string | null;
  foundedYear: number | null;
  description: string | null;
  developedCount: number;
  publishedCount: number;
};

/** A game-industry person from RAWG. */
export type CreatorResult = {
  kind: 'creator';
  source: 'rawg';
  id: number;
  name: string;
  slug: string | null;
  /** Absolute (already resized) image URL, or null. */
  imageUrl: string | null;
  gamesCount: number;
  /** Roles, e.g. ["director", "writer"]. */
  positions: string[];
  /** A few notable game titles credited to this person. */
  knownFor: string[];
};

export type IgdbResultFor<E extends IgdbEntityType> = E extends 'games'
  ? IgdbGameResult
  : E extends 'companies'
    ? IgdbCompanyResult
    : E extends 'creators'
      ? CreatorResult
      : never;

/** Upstream provider per entity (drives attribution in the UI). */
export const SEARCH_PROVIDER: Record<IgdbEntityType, 'igdb' | 'rawg'> = {
  games: 'igdb',
  companies: 'igdb',
  creators: 'rawg',
};

export type IgdbSearchResponse<E extends IgdbEntityType = IgdbEntityType> = {
  entity_type: E;
  /** Normalized query actually searched (trimmed, collapsed whitespace, lowercased). */
  query: string;
  results: IgdbResultFor<E>[];
  /** True when served from the igdb_cache table (which caches IGDB and RAWG responses). */
  cached: boolean;
  /** ISO timestamp of the upstream IGDB fetch. */
  fetchedAt: string;
};

export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export type IgdbImageSize = 'thumb' | 'micro' | 'cover_small' | 'cover_big' | 'logo_med' | 'screenshot_med' | '720p';

export function igdbImageUrl(imageId: string, size: IgdbImageSize, retina = false): string {
  return `https://images.igdb.com/igdb/image/upload/t_${size}${retina ? '_2x' : ''}/${imageId}.jpg`;
}
