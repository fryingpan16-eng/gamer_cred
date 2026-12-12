/**
 * igdb-proxy — server-side catalogue search with PostgreSQL caching.
 *   games / companies → IGDB      creators (people) → RAWG
 *
 * Request (either form):
 *   GET  /functions/v1/igdb-proxy?entity_type=games&query=half-life&limit=20
 *   POST /functions/v1/igdb-proxy   { "entity_type": "games", "query": "half-life" }
 *
 *   POST … { "action": "lookup", "entity_type": "games", "ids": [1942, 7346] }
 *   GET  …?action=lookup&entity_type=games&ids=1942,7346
 *
 *   POST … { "action": "detail", "entity_type": "games", "id": 1942 }
 *
 *   POST … { "action": "company", "entity_type": "companies", "id": 6037 }   (studio page)
 *
 *   POST … { "action": "popular", "entity_type": "games" }   (Rate Rush pool, weekly; migration 000055)
 *   POST … { "action": "popular", "entity_type": "games", "generation": "8" }   (themed rounds, weekly; 000056)
 *   POST … { "action": "awards", "entity_type": "games" }   (Awards Night: match nominees to games; 000064)
 *
 * Response: ApiEnvelope<IgdbSearchResponse | IgdbLookupResponse | IgdbDetailResponse | IgdbCompanyDetailResponse>
 *
 * Secrets (supabase secrets set …): IGDB_CLIENT_ID, IGDB_CLIENT_SECRET, RAWG_API_KEY
 * Auto-injected by Supabase:        SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * The service-role client is used ONLY for igdb_cache reads/writes; RLS keeps
 * that table read-only for app users. Twitch tokens are never persisted (the
 * cache table is publicly readable) — they live in isolate memory only.
 */
import { createClient } from '@supabase/supabase-js';

import { createConcurrencyLimiter } from './concurrency.ts';
import { rateLimitVerdict } from './rate_limit.ts';

import {
  COMPANY_GAMES_MAX,
  IGDB_ENTITY_TYPES,
  IGDB_LOOKUP_MAX_IDS,
  IGDB_SEARCH_LIMITS,
  normalizeSearchQuery,
  SEARCH_PROVIDER,
  type ApiEnvelope,
  type CompanyRef,
  type IgdbCompanyDetail,
  type IgdbCompanyDetailResponse,
  type IgdbCompanyResult,
  type IgdbEntityType,
  type GameReleaseDate,
  type IgdbDetailResponse,
  type IgdbGameDetail,
  type IgdbGameResult,
  type IgdbLookupResponse,
  type IgdbSearchResponse,
  type AwardsMatchResponse,
  type RateRushPoolResponse,
  type RateRushTheme,
} from '../_shared/igdb-contract.ts';

import { AWARD_SLUG_PAGE, awardSlugQuery, cleanSlugs, matchSlugs } from './awards.ts';

import {
  collectionsFromChildren,
  COLLECTION_CHILD_FIELDS,
  COLLECTION_CHILD_GAME_TYPES,
  curateGames,
  CURATION_FIELDS,
  foldedVersions,
  parentGameOf,
  SEARCH_CANDIDATE_LIMIT,
  searchWhereClause,
  type BundleChild,
  type CollectionInfo,
  type CuratedGame,
  type CurationDeps,
  type OverrideAction,
} from './curation.ts';
import { cacheFreshness, computeRulesVersion, runInBackground, SEARCH_REFRESH_AFTER_MS } from './cache_policy.ts';
import * as curationModule from './curation.ts';
import { rankCompanies, rankGames } from './ranking.ts';
import { launchPlatforms, releasePlatformOrder, type RawReleaseDate } from './platform_order.ts';
import { chunk, companyGameIds, IGDB_PAGE_MAX, tagCompanyGames } from './company_games.ts';
import { industryFacts } from './industry.ts';
import * as rankingModule from './ranking.ts';
import * as remastersModule from './remasters.ts';
import { mapTimeToBeat, TIME_TO_BEAT_FIELDS, type RawTimeToBeat } from './time_to_beat.ts';
import {
  mapRemasters,
  mapVersions,
  REMASTER_DETAIL_FIELDS,
  REMASTER_RESULT_FIELDS,
  remasterOriginals,
  summarizeRemasters,
  VERSION_DETAIL_FIELDS,
  VERSION_RESULT_FIELDS,
  versionNames,
  type RawRemaster,
} from './remasters.ts';
import { fetchRawgPcRequirements, RawgError, searchRawgCreators } from './rawg.ts';
import {
  isPoolTheme,
  pickPopularityType,
  POOL_CANDIDATES,
  POOL_MIN_SIZE,
  POOL_PAGE,
  POOL_POPULARITY_NAME,
  POOL_TTL_MS,
  poolIsCurrent,
  poolOriginalOf,
  rankPool,
  THEME_POOL_CANDIDATES,
  THEME_POOL_MIN_SIZE,
  THEME_POOL_SIZE,
  themePoolQuery,
} from './popular_pool.ts';

// -----------------------------------------------------------------------------
// Config
// -----------------------------------------------------------------------------

const HOUR_MS = 60 * 60 * 1000;
/** How long a cached search counts as fresh. People/credits change rarely, and RAWG's free tier is metered monthly. */
const CACHE_TTL_MS: Record<IgdbEntityType, number> = {
  games: 24 * HOUR_MS,
  companies: 7 * 24 * HOUR_MS,
  creators: 14 * 24 * HOUR_MS,
};
const STALE_MAX_MS = 60 * 24 * HOUR_MS; // serve stale up to 60d if the upstream is down
/** Individual game records (titles, covers) barely change. */
const GAME_RECORD_TTL_MS = 7 * 24 * HOUR_MS;
/** Full game pages (incl. time to beat, which changes slowly). */
const GAME_DETAIL_TTL_MS = 14 * 24 * HOUR_MS;
/** Bundle → "is a real collection" results (curation.ts) rarely change. */
const BUNDLE_CHECK_TTL_MS = 30 * 24 * HOUR_MS;
/** How long an isolate reuses game_overrides before re-reading the table. */
const OVERRIDES_TTL_MS = 5 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 8000;
/** Ids / pages IGDB doesn't have (or curation drops) are remembered this long, so they aren't refetched on every request. */
const MISSING_TTL_MS = 24 * HOUR_MS;
/** Most IGDB calls one isolate queues before answering "busy" (each waits its 250 ms turn). */
const IGDB_MAX_QUEUED = 32;
const CACHE_VERSION = 'v3'; // bump when result shapes, ranking or curation change (v3: curation filter + entryType)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
} as const;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The caller's account was deleted (chargeUpstream's 401): never answer it from stale cache. */
function isAccountGone(error: unknown): boolean {
  return error instanceof HttpError && error.status === 401;
}

function respond<T>(status: number, body: ApiEnvelope<T>, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, `Server misconfigured: ${name} is not set`);
  return value;
}

// -----------------------------------------------------------------------------
// Request parsing & validation
// -----------------------------------------------------------------------------

type ParsedSearch = { action: 'search'; entityType: IgdbEntityType; query: string; limit: number };
type ParsedLookup = { action: 'lookup'; ids: number[] };
type ParsedDetail = { action: 'detail'; id: number };
type ParsedCompany = { action: 'company'; id: number };
type ParsedPopular = { action: 'popular'; theme: RateRushTheme | null };
type ParsedAwards = { action: 'awards' };
type ParsedRequest = ParsedSearch | ParsedLookup | ParsedDetail | ParsedCompany | ParsedPopular | ParsedAwards;

function isEntityType(value: unknown): value is IgdbEntityType {
  return typeof value === 'string' && (IGDB_ENTITY_TYPES as readonly string[]).includes(value);
}

async function parseRequest(req: Request): Promise<ParsedRequest> {
  let raw: Record<string, unknown>;
  if (req.method === 'GET') {
    raw = Object.fromEntries(new URL(req.url).searchParams);
  } else if (req.method === 'POST') {
    try {
      const body: unknown = await req.json();
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error();
      raw = body as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'Request body must be a JSON object');
    }
  } else {
    throw new HttpError(405, `Method ${req.method} not allowed`);
  }

  const action = raw.action ?? 'search';
  if (action === 'lookup') return parseLookup(raw);
  if (action === 'detail') return parseDetail(raw);
  if (action === 'company') return parseCompany(raw);
  if (action === 'popular') {
    if (raw.entity_type !== 'games') throw new HttpError(400, "popular supports entity_type 'games' only");
    if (raw.generation !== undefined && raw.generation !== null && !isPoolTheme(raw.generation)) {
      throw new HttpError(400, 'generation must be one of 3–9 or pc');
    }
    return { action: 'popular', theme: isPoolTheme(raw.generation) ? raw.generation : null };
  }
  if (action === 'awards') {
    if (raw.entity_type !== 'games') throw new HttpError(400, "awards supports entity_type 'games' only");
    return { action: 'awards' };
  }
  if (action !== 'search') throw new HttpError(400, "action must be 'search', 'lookup', 'detail', 'company', 'popular' or 'awards'");

  if (!isEntityType(raw.entity_type)) {
    throw new HttpError(400, `entity_type must be one of: ${IGDB_ENTITY_TYPES.join(', ')}`);
  }
  if (typeof raw.query !== 'string') throw new HttpError(400, 'query must be a string');

  const query = normalizeSearchQuery(raw.query);
  if (query.length < IGDB_SEARCH_LIMITS.minQueryLength) {
    throw new HttpError(400, `query must be at least ${IGDB_SEARCH_LIMITS.minQueryLength} characters`);
  }
  if (query.length > IGDB_SEARCH_LIMITS.maxQueryLength) {
    throw new HttpError(400, `query must be at most ${IGDB_SEARCH_LIMITS.maxQueryLength} characters`);
  }

  const limitRaw = raw.limit === undefined ? IGDB_SEARCH_LIMITS.defaultLimit : Number(raw.limit);
  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > IGDB_SEARCH_LIMITS.maxLimit) {
    throw new HttpError(400, `limit must be an integer between 1 and ${IGDB_SEARCH_LIMITS.maxLimit}`);
  }

  return { action: 'search', entityType: raw.entity_type, query, limit: limitRaw };
}

function parseDetail(raw: Record<string, unknown>): ParsedDetail {
  if (raw.entity_type !== 'games') throw new HttpError(400, "detail supports entity_type 'games' only");
  const id = Number(raw.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'id must be a positive IGDB game id');
  return { action: 'detail', id };
}

function parseCompany(raw: Record<string, unknown>): ParsedCompany {
  if (raw.entity_type !== 'companies') throw new HttpError(400, "company supports entity_type 'companies' only");
  const id = Number(raw.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'id must be a positive IGDB company id');
  return { action: 'company', id };
}

function parseLookup(raw: Record<string, unknown>): ParsedLookup {
  if (raw.entity_type !== 'games') throw new HttpError(400, "lookup supports entity_type 'games' only");
  // GET passes "1,2,3"; POST passes [1,2,3].
  const list: unknown[] = typeof raw.ids === 'string' ? raw.ids.split(',') : Array.isArray(raw.ids) ? raw.ids : [];
  const ids = [...new Set(list.filter((v) => v !== '').map((v) => Number(v)))];
  if (ids.length === 0) throw new HttpError(400, 'ids must be a non-empty list of IGDB game ids');
  if (ids.length > IGDB_LOOKUP_MAX_IDS) throw new HttpError(400, `ids may contain at most ${IGDB_LOOKUP_MAX_IDS} entries`);
  if (!ids.every((id) => Number.isSafeInteger(id) && id > 0)) throw new HttpError(400, 'ids must be positive integers');
  return { action: 'lookup', ids };
}

// -----------------------------------------------------------------------------
// Twitch OAuth (client credentials) — cached per isolate, refreshed on expiry/401
// -----------------------------------------------------------------------------

let cachedToken: { value: string; expiresAt: number } | null = null;
let tokenRequest: Promise<string> | null = null;

async function fetchTwitchToken(): Promise<string> {
  const params = new URLSearchParams({
    client_id: requireEnv('IGDB_CLIENT_ID'),
    client_secret: requireEnv('IGDB_CLIENT_SECRET'),
    grant_type: 'client_credentials',
  });
  const res = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: params,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) throw new HttpError(502, `Twitch auth failed (${res.status})`);

  const json = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof json.access_token !== 'string' || typeof json.expires_in !== 'number') {
    throw new HttpError(502, 'Twitch auth returned an unexpected response');
  }
  // Refresh a minute early to avoid racing expiry mid-request.
  cachedToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in - 60) * 1000 };
  return json.access_token;
}

function getTwitchToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now()) return Promise.resolve(cachedToken.value);
  // Deduplicate concurrent refreshes within the isolate.
  tokenRequest ??= fetchTwitchToken().finally(() => {
    tokenRequest = null;
  });
  return tokenRequest;
}

// -----------------------------------------------------------------------------
// IGDB
// -----------------------------------------------------------------------------

/**
 * IGDB allows ~4 requests/second and 8 open requests. Every IGDB call goes
 * through this per-isolate limiter: requests start at most every 250 ms and no
 * more than 8 run at once.
 */
const IGDB_MIN_INTERVAL_MS = 250;
const IGDB_MAX_CONCURRENT = 8;
let igdbNextSlot = 0;
const igdbLimiter = createConcurrencyLimiter(IGDB_MAX_CONCURRENT);

function withIgdbRateLimit<T>(task: () => Promise<T>): Promise<T> {
  // A full queue would only make every caller wait longer than its own timeout.
  if (igdbLimiter.waiting >= IGDB_MAX_QUEUED) {
    return Promise.reject(new HttpError(503, 'The game database is busy. Try again in a moment.'));
  }
  return igdbLimiter.run(async () => {
    const now = Date.now();
    const start = Math.max(now, igdbNextSlot);
    igdbNextSlot = start + IGDB_MIN_INTERVAL_MS;
    if (start > now) await new Promise((r) => setTimeout(r, start - now));
    return await task();
  });
}

function igdbRequest<T>(endpoint: string, body: string, retried = false): Promise<T> {
  return withIgdbRateLimit(() => igdbRequestOnce<T>(endpoint, body, retried));
}

async function igdbRequestOnce<T>(endpoint: string, body: string, retried = false): Promise<T> {
  const token = await getTwitchToken(retried);
  const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: {
      'Client-ID': requireEnv('IGDB_CLIENT_ID'),
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'text/plain',
    },
    body,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (res.status === 401 && !retried) {
    cachedToken = null;
    return igdbRequestOnce<T>(endpoint, body, true);
  }
  if (res.status === 429) throw new HttpError(429, 'IGDB rate limit reached. Try again in a moment.');
  if (!res.ok) throw new HttpError(502, `IGDB request failed (${res.status})`);
  return (await res.json()) as T;
}

/** Apicalypse string literals cannot be escaped reliably; strip quote/backslash characters. */
function apicalypseLiteral(value: string): string {
  return value.replace(/["\\]/g, '').trim();
}

type RawGame = {
  id: number;
  name?: string;
  slug?: string;
  cover?: { image_id?: string };
  first_release_date?: number; // unix seconds
  total_rating?: number;
  total_rating_count?: number;
  /** Curation inputs (curation.ts). */
  game_type?: number;
  version_parent?: number | null;
  parent_game?: { id: number; name?: string } | number | null;
  platforms?: { id?: number; abbreviation?: string; name?: string }[];
  /** Only date + platform id here; the detail query adds the platform names. */
  release_dates?: { date?: number; human?: string; platform?: { id?: number; abbreviation?: string; name?: string } }[];
  genres?: { name?: string }[];
  /** IGDB series (quiz games, 000062). */
  collections?: { name?: string }[];
  /** Industry quizzes (000066). */
  game_engines?: { name?: string }[];
  involved_companies?: { developer?: boolean; publisher?: boolean; company?: { id: number; name?: string; country?: number } }[];
  external_games?: { external_game_source?: number }[];
  remasters?: (RawRemaster | number)[];
  /** Other versions (Director's Cut…) folded into this game (remasters.ts). */
  expanded_games?: (RawRemaster | number)[];
};

type RawCompany = {
  id: number;
  name?: string;
  slug?: string;
  logo?: { image_id?: string };
  start_date?: number; // unix seconds
  description?: string;
  developed?: number[];
  published?: number[];
};

function yearFromUnix(seconds: number | undefined): number | null {
  return typeof seconds === 'number' ? new Date(seconds * 1000).getUTCFullYear() : null;
}

function compact(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && v.length > 0))];
}

// CURATION_FIELDS already includes total_rating_count, external games and involved companies.
const GAME_FIELDS = [
  `fields name,slug,cover.image_id,total_rating,${CURATION_FIELDS},`,
  `platforms.id,platforms.abbreviation,platforms.name,release_dates.date,release_dates.platform.id,genres.name,collections.name,${REMASTER_RESULT_FIELDS},${VERSION_RESULT_FIELDS},`,
  // Industry quizzes (000066); remasters' and other versions' engines count for the whole game.
  'game_engines.name,remasters.game_engines.name,expanded_games.game_engines.name,involved_companies.company.country;',
].join(' ');

async function searchGames(query: string, limit: number): Promise<IgdbGameResult[]> {
  const q = apicalypseLiteral(query);
  // Pre-filter at IGDB and fetch a wide pool: for broad terms IGDB's own ranking
  // puts fan games first, so official titles only appear deeper in the results.
  // Curation then drops the rest and ranking.ts orders by title match + popularity.
  // Remasters are fetched too, only so their names can find the original (remasters.ts);
  // so are other versions (Director's Cut…), which curation folds into theirs.
  const raw = await igdbRequest<RawGame[]>(
    'games',
    [
      `search "${q}";`,
      GAME_FIELDS,
      `where ${searchWhereClause(await getOverrides(), { withRemasters: true })};`,
      `limit ${SEARCH_CANDIDATE_LIMIT};`,
    ].join(' '),
  );
  const aliases = remasterOriginals(raw);
  const present = new Set(raw.map((g) => g.id));
  const missing = [...aliases.keys()].filter((id) => !present.has(id));
  const originals =
    missing.length > 0
      ? await igdbRequest<RawGame[]>('games', `${GAME_FIELDS} where id = (${missing.join(',')}); limit ${missing.length};`)
      : [];
  const { kept } = await curateGames([...raw, ...originals], curationDeps);
  // A version an override keeps as its own entry doesn't also find its original.
  const keptIds = new Set(kept.map((g) => g.id));
  const keptAliases = remasterOriginals(raw.filter((g) => !keptIds.has(g.id)));
  const withAliases = kept.map((g) => ({ ...g, aliases: keptAliases.get(g.id) ?? [] }));
  return mapGames(rankGames(withAliases, query, limit));
}

type RawGameDetail = Omit<RawGame, 'involved_companies' | 'parent_game'> & {
  summary?: string;
  storyline?: string;
  screenshots?: { image_id?: string }[];
  artworks?: { image_id?: string }[];
  themes?: { name?: string }[];
  game_modes?: { name?: string }[];
  player_perspectives?: { name?: string }[];
  franchises?: { name?: string }[];
  involved_companies?: { developer?: boolean; publisher?: boolean; company?: { id: number; name?: string; country?: number } }[];
  aggregated_rating?: number;
  aggregated_rating_count?: number;
  rating?: number;
  rating_count?: number;
  /** Remakes: the original's release data (its launch platforms feed the generation badge, 000051). */
  parent_game?: { id: number; name?: string; release_dates?: RawReleaseDate[]; platforms?: number[] } | number | null;
};

const DETAIL_FIELDS = [
  GAME_FIELDS.replace(/;$/, ','),
  'summary,storyline,screenshots.image_id,artworks.image_id,themes.name,game_modes.name,',
  'player_perspectives.name,franchises.name,',
  'release_dates.date,release_dates.human,release_dates.platform.abbreviation,release_dates.platform.name,',
  'parent_game.release_dates.date,parent_game.release_dates.platform,parent_game.platforms,',
  `aggregated_rating,aggregated_rating_count,rating,rating_count,${REMASTER_DETAIL_FIELDS},${VERSION_DETAIL_FIELDS};`,
].join(' ');

const PC_PLATFORM_NAMES = new Set(['PC', 'Mac', 'Linux', 'PC (Microsoft Windows)']);

/** Thrown inside a detail fetch when the id is another version folded into `to`. */
class MovedError extends Error {
  constructor(readonly to: number) {
    super(`Game folded into ${to}`);
  }
}

async function fetchGameDetail(
  id: number,
  reuse: { requirements: IgdbGameDetail['systemRequirements'] } | undefined,
  allowRawg: () => Promise<boolean>,
): Promise<IgdbGameDetail | null> {
  const raw = await igdbRequest<RawGameDetail[]>('games', `${DETAIL_FIELDS} where id = ${id}; limit 1;`);
  const { kept, dropped } = await curateGames(raw, curationDeps);
  const movedTo = foldedVersions(dropped).get(id);
  if (movedTo !== undefined) throw new MovedError(movedTo);
  const g = kept[0];
  if (!g) return null; // unknown id, or not a catalogue entry (edition, remaster, mod, …)
  const [base] = mapGames([g]);
  if (!base) return null;

  const names = (list: { name?: string }[] | undefined) => compact((list ?? []).map((x) => x.name));
  const images = (list: { image_id?: string }[] | undefined) => compact((list ?? []).map((x) => x.image_id));
  const round = (n: number | undefined) => (typeof n === 'number' ? Math.round(n) : null);
  // One entry per company id, in IGDB's credit order.
  const companies = (role: 'developer' | 'publisher'): CompanyRef[] => [
    ...new Map(
      (g.involved_companies ?? [])
        .filter((ic) => ic[role] && typeof ic.company?.id === 'number' && typeof ic.company.name === 'string')
        .map((ic) => [ic.company!.id, { id: ic.company!.id, name: ic.company!.name! }] as const),
    ).values(),
  ];

  const releaseDates: GameReleaseDate[] = (g.release_dates ?? [])
    .filter((r) => r.human || r.date)
    .map((r) => ({
      platform: r.platform?.abbreviation ?? r.platform?.name ?? 'Unknown',
      date: typeof r.date === 'number' ? new Date(r.date * 1000).toISOString().slice(0, 10) : null,
      human: r.human ?? (typeof r.date === 'number' ? new Date(r.date * 1000).toISOString().slice(0, 10) : 'TBD'),
    }))
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));

  const detail: IgdbGameDetail = {
    ...base,
    summary: g.summary ?? null,
    storyline: g.storyline ?? null,
    screenshotIds: images(g.screenshots).slice(0, 12),
    artworkIds: images(g.artworks).slice(0, 6),
    themes: names(g.themes),
    gameModes: names(g.game_modes),
    perspectives: names(g.player_perspectives),
    publishers: compact((g.involved_companies ?? []).filter((ic) => ic.publisher).map((ic) => ic.company?.name)),
    engines: names(g.game_engines),
    franchises: names(g.franchises),
    releaseDates,
    criticRating: round(g.aggregated_rating),
    criticRatingCount: g.aggregated_rating_count ?? 0,
    userRating: round(g.rating),
    userRatingCount: g.rating_count ?? 0,
    systemRequirements: null,
    developerCompanies: companies('developer'),
    publisherCompanies: companies('publisher'),
    remasters: mapRemasters(g.remasters),
    versions: mapVersions(g.expanded_games),
    timeToBeat: null,
    remakeOfLaunchPlatformIds:
      g.entryType === 'remake' && g.parent_game && typeof g.parent_game === 'object'
        ? launchPlatforms(g.parent_game.release_dates, g.parent_game.platforms)
        : [],
  };

  // How long to beat is best-effort too: no times, or an IGDB error, just hides the row.
  try {
    const [ttb] = await igdbRequest<RawTimeToBeat[]>('game_time_to_beats', `${TIME_TO_BEAT_FIELDS} where game_id = ${id}; limit 1;`);
    detail.timeToBeat = mapTimeToBeat(ttb);
  } catch (error) {
    detail.timeToBeat = null;
    console.warn('[igdb-proxy] time to beat unavailable', error instanceof Error ? error.message : error);
  }

  // PC requirements are best-effort: a RAWG outage or missing key never breaks the page.
  const apiKey = Deno.env.get('RAWG_API_KEY');
  if (reuse) {
    detail.systemRequirements = reuse.requirements;
  } else if (apiKey && detail.platforms.some((p) => PC_PLATFORM_NAMES.has(p)) && (await allowRawg())) {
    try {
      detail.systemRequirements = await fetchRawgPcRequirements(detail.slug, detail.name, apiKey, {
        timeoutMs: UPSTREAM_TIMEOUT_MS,
      });
    } catch (error) {
      console.warn('[igdb-proxy] RAWG requirements unavailable', error instanceof Error ? error.message : error);
    }
  }
  return detail;
}

/** Games by id, plus the ids that are other versions folded into another game (id → that game). */
async function fetchGamesByIds(ids: number[]): Promise<{ games: IgdbGameResult[]; moved: Map<number, number> }> {
  const raw = await igdbRequest<RawGame[]>('games', `${GAME_FIELDS} where id = (${ids.join(',')}); limit ${ids.length};`);
  // Ids that fail curation are simply not returned (they show up as `missing`).
  const { kept, dropped } = await curateGames(raw, curationDeps);
  return { games: mapGames(kept), moved: foldedVersions(dropped) };
}

function mapGames(raw: CuratedGame<RawGame>[]): IgdbGameResult[] {
  return raw
    .filter((g) => typeof g.name === 'string')
    .map((g) => ({
      kind: 'game' as const,
      id: g.id,
      name: g.name!,
      entryType: g.entryType,
      parentGame: parentGameOf(g),
      collectionGames: g.collectionGames,
      slug: g.slug ?? null,
      coverImageId: g.cover?.image_id ?? null,
      releaseYear: yearFromUnix(g.first_release_date),
      rating: typeof g.total_rating === 'number' ? Math.round(g.total_rating) : null,
      platforms: compact((g.platforms ?? []).map((p) => p.abbreviation ?? p.name)),
      releasePlatformIds: releasePlatformOrder(g.release_dates, g.platforms),
      launchPlatformIds: launchPlatforms(g.release_dates, g.platforms),
      genres: compact((g.genres ?? []).map((x) => x.name)),
      developers: compact((g.involved_companies ?? []).filter((ic) => ic.developer).map((ic) => ic.company?.name)),
      collections: compact((g.collections ?? []).map((x) => x.name)),
      ...industryFacts(g),
      ...summarizeRemasters(g.remasters),
      versionNames: versionNames(g.expanded_games, g.name),
    }));
}

async function searchCompanies(query: string, limit: number): Promise<IgdbCompanyResult[]> {
  const q = apicalypseLiteral(query);
  // /companies has no full-text `search`; use case-insensitive substring match,
  // over-fetch, then rank locally (exact → prefix → substring, then catalogue size).
  const raw = await igdbRequest<RawCompany[]>(
    'companies',
    [
      'fields name,slug,logo.image_id,start_date,description,developed,published;',
      `where name ~ *"${q}"*;`,
      `limit ${Math.min(limit * 3, 150)};`,
    ].join(' '),
  );

  const companies = raw
    .filter((c) => typeof c.name === 'string')
    .map((c) => ({
      kind: 'company' as const,
      id: c.id,
      name: c.name!,
      slug: c.slug ?? null,
      logoImageId: c.logo?.image_id ?? null,
      foundedYear: yearFromUnix(c.start_date),
      description: c.description ? c.description.slice(0, 280) : null,
      developedCount: c.developed?.length ?? 0,
      publishedCount: c.published?.length ?? 0,
    }));
  return rankCompanies(companies, query, limit);
}

type RawCompanyDetail = RawCompany & { parent?: { name?: string } | number | null };

/** Studio page: the company record plus every curated game it developed or published. */
async function fetchCompanyDetail(id: number): Promise<IgdbCompanyDetail | null> {
  const [c] = await igdbRequest<RawCompanyDetail[]>(
    'companies',
    `fields name,slug,logo.image_id,start_date,description,developed,published,parent.name; where id = ${id}; limit 1;`,
  );
  if (!c || typeof c.name !== 'string') return null;

  const { ids, truncated } = companyGameIds(c.developed, c.published, COMPANY_GAMES_MAX);
  const where = searchWhereClause(await getOverrides());
  const pages = await Promise.all(
    chunk(ids, IGDB_PAGE_MAX).map((page) =>
      igdbRequest<RawGame[]>('games', `${GAME_FIELDS} where id = (${page.join(',')}) & (${where}); limit ${IGDB_PAGE_MAX};`),
    ),
  );
  const { kept } = await curateGames(pages.flat(), curationDeps);

  return {
    kind: 'company',
    id: c.id,
    name: c.name,
    slug: c.slug ?? null,
    logoImageId: c.logo?.image_id ?? null,
    foundedYear: yearFromUnix(c.start_date),
    description: c.description ?? null,
    developedCount: c.developed?.length ?? 0,
    publishedCount: c.published?.length ?? 0,
    parentName: typeof c.parent === 'object' && c.parent ? (c.parent.name ?? null) : null,
    games: tagCompanyGames(mapGames(kept), c.developed, c.published),
    gamesTruncated: truncated,
  };
}

async function fetchUpstream(entityType: IgdbEntityType, query: string, limit: number, caller: Caller): Promise<unknown[]> {
  switch (entityType) {
    case 'games':
      return searchGames(query, limit);
    case 'companies':
      return searchCompanies(query, limit);
    case 'creators':
      if (!(await caller.allowRawg())) throw new HttpError(429, 'Too many people searches. Try again later.');
      try {
        return await searchRawgCreators(query, limit, requireEnv('RAWG_API_KEY'), { timeoutMs: UPSTREAM_TIMEOUT_MS });
      } catch (error) {
        if (error instanceof RawgError) throw new HttpError(error.status, error.message);
        throw error;
      }
  }
}

// -----------------------------------------------------------------------------
// Cache (igdb_cache — shared by IGDB and RAWG; keys are namespaced by entity)
// -----------------------------------------------------------------------------

/** `rulesVersion` is set on IGDB-derived payloads only (RAWG data is unstamped). */
type CachedPayload = { results: unknown[]; fetchedAt: string; rulesVersion?: string };

/**
 * Fingerprint of everything that shapes IGDB results: the curation + ranking
 * modules and this file's query fields / mapping. A deploy that changes any of
 * it expires older cache entries automatically (cache_policy.ts).
 */
let rulesVersionPromise: Promise<string> | null = null;
function getRulesVersion(): Promise<string> {
  rulesVersionPromise ??= computeRulesVersion([
    curationModule,
    rankingModule,
    remastersModule,
    GAME_FIELDS,
    DETAIL_FIELDS,
    mapGames,
    searchGames,
    searchCompanies,
    fetchGameDetail,
  ]);
  return rulesVersionPromise;
}

function cacheClient() {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readCache(
  db: ReturnType<typeof cacheClient>,
  key: string,
): Promise<{ payload: CachedPayload; ageMs: number } | null> {
  const { data, error } = await db.from('igdb_cache').select('data, updated_at').eq('cache_key', key).maybeSingle();
  if (error) {
    console.error('[igdb-proxy] cache read failed', error.message);
    return null;
  }
  if (!data) return null;
  const payload = data.data as CachedPayload | null;
  if (!payload || !Array.isArray(payload.results)) return null;
  return { payload, ageMs: Date.now() - new Date(data.updated_at as string).getTime() };
}

async function writeCache(db: ReturnType<typeof cacheClient>, key: string, payload: CachedPayload): Promise<void> {
  const { error } = await db
    .from('igdb_cache')
    .upsert({ cache_key: key, data: payload, updated_at: new Date().toISOString() }, { onConflict: 'cache_key' });
  if (error) console.error('[igdb-proxy] cache write failed', error.message);
}

/**
 * Collapses identical concurrent cache misses within this isolate into a single
 * upstream call (e.g. several users typing the same popular name at once).
 */
const inflightFetches = new Map<string, Promise<CachedPayload>>();

function fetchAndCacheOnce(
  db: ReturnType<typeof cacheClient>,
  cacheKey: string,
  fetcher: () => Promise<unknown[]>,
  options: { stampRules: boolean },
): Promise<CachedPayload> {
  const existing = inflightFetches.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const payload: CachedPayload = {
      results: await fetcher(),
      fetchedAt: new Date().toISOString(),
      ...(options.stampRules ? { rulesVersion: await getRulesVersion() } : {}),
    };
    await writeCache(db, cacheKey, payload); // empty result sets are cached too
    return payload;
  })().finally(() => inflightFetches.delete(cacheKey));

  inflightFetches.set(cacheKey, task);
  return task;
}

// -----------------------------------------------------------------------------
// Handler
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Curation dependencies: overrides (game_overrides) + collection checks
// -----------------------------------------------------------------------------

let overridesCache: { at: number; map: ReadonlyMap<number, OverrideAction> } | null = null;

async function getOverrides(): Promise<ReadonlyMap<number, OverrideAction>> {
  if (overridesCache && Date.now() - overridesCache.at < OVERRIDES_TTL_MS) return overridesCache.map;
  const { data, error } = await cacheClient().from('game_overrides').select('igdb_id, action');
  if (error) {
    // Keep serving the last known overrides rather than failing every request.
    console.error('[igdb-proxy] overrides read failed', error.message);
    return overridesCache?.map ?? new Map();
  }
  const map = new Map((data ?? []).map((r) => [Number(r.igdb_id), r.action as OverrideAction]));
  overridesCache = { at: Date.now(), map };
  return map;
}

const bundleCheckKey = (bundleId: number) => `bundle-check:${CACHE_VERSION}:igdb:${bundleId}`;

/**
 * bundle id → is a real collection. Cached per bundle in igdb_cache (30 days);
 * every uncached bundle in a request is resolved with ONE IGDB query.
 */
async function checkCollections(bundleIds: number[]): Promise<ReadonlyMap<number, CollectionInfo>> {
  const db = cacheClient();
  const result = new Map<number, CollectionInfo>();
  const { data: rows } = await db
    .from('igdb_cache')
    .select('cache_key, data, updated_at')
    .in('cache_key', bundleIds.map(bundleCheckKey));
  const rulesVersion = await getRulesVersion();
  for (const row of rows ?? []) {
    const age = Date.now() - new Date(row.updated_at as string).getTime();
    const cached = (row.data as ({ bundleId?: number; rulesVersion?: string } & Partial<CollectionInfo>) | null) ?? {};
    if (
      cacheFreshness({ ageMs: age, ttlMs: BUNDLE_CHECK_TTL_MS, refreshAfterMs: null, rulesVersion: cached.rulesVersion, currentRulesVersion: rulesVersion }) !== 'expired' &&
      typeof cached.bundleId === 'number' &&
      typeof cached.isCollection === 'boolean' &&
      Array.isArray(cached.games)
    ) {
      result.set(cached.bundleId, { isCollection: cached.isCollection, basis: cached.basis ?? null, games: cached.games });
    }
  }

  const unchecked = bundleIds.filter((id) => !result.has(id));
  if (unchecked.length === 0) return result;

  const children = await igdbRequest<BundleChild[]>(
    'games',
    `fields ${COLLECTION_CHILD_FIELDS}; where bundles = (${unchecked.join(',')}) & version_parent = null & game_type = (${COLLECTION_CHILD_GAME_TYPES.join(',')}); limit 500;`,
  );
  const fresh = collectionsFromChildren(unchecked, children);
  const now = new Date().toISOString();
  const { error } = await db.from('igdb_cache').upsert(
    [...fresh].map(([bundleId, info]) => ({ cache_key: bundleCheckKey(bundleId), data: { bundleId, rulesVersion, ...info }, updated_at: now })),
    { onConflict: 'cache_key' },
  );
  if (error) console.error('[igdb-proxy] bundle check cache write failed', error.message);
  for (const [id, value] of fresh) result.set(id, value);
  return result;
}

const curationDeps: CurationDeps = { getOverrides, checkCollections };

/** Overrides added after something was cached still win: re-check excludes on cached results. */
async function withoutExcluded<T extends { id: number }>(games: T[]): Promise<T[]> {
  const overrides = await getOverrides();
  return games.filter((g) => overrides.get(g.id) !== 'exclude');
}

/** Fields only the game page needs; per-game lookup records leave them out. */
const DETAIL_ONLY_KEYS = [
  'summary', 'storyline', 'screenshotIds', 'artworkIds', 'themes', 'gameModes', 'perspectives', 'publishers',
  'engines', 'franchises', 'releaseDates', 'criticRating', 'criticRatingCount', 'userRating', 'userRatingCount',
  'systemRequirements', 'developerCompanies', 'publisherCompanies', 'remasters', 'versions',
  'timeToBeat',
  'remakeOfLaunchPlatformIds',
] as const satisfies readonly Exclude<keyof IgdbGameDetail, keyof IgdbGameResult>[];
// Compile-time check that the list above names every detail-only field.
const _detailKeysComplete: Exclude<Exclude<keyof IgdbGameDetail, keyof IgdbGameResult>, (typeof DETAIL_ONLY_KEYS)[number]> extends never
  ? true
  : never = true;
const DETAIL_ONLY = new Set<string>(DETAIL_ONLY_KEYS);

function gameRecordOf(detail: IgdbGameDetail): IgdbGameResult {
  return Object.fromEntries(Object.entries(detail).filter(([key]) => !DETAIL_ONLY.has(key))) as IgdbGameResult;
}

/** An empty cache row: "IGDB has nothing here (or curation drops it)", fresh for MISSING_TTL_MS. */
async function writeMissing(db: ReturnType<typeof cacheClient>, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const now = new Date().toISOString();
  const rulesVersion = await getRulesVersion();
  const { error } = await db.from('igdb_cache').upsert(
    keys.map((key) => ({ cache_key: key, data: { results: [], fetchedAt: now, rulesVersion }, updated_at: now })),
    { onConflict: 'cache_key' },
  );
  if (error) console.error('[igdb-proxy] missing-marker write failed', error.message);
}

function isFreshMissing(payload: CachedPayload | null | undefined, ageMs: number, rulesVersion: string): boolean {
  return (
    !!payload &&
    Array.isArray(payload.results) &&
    payload.results.length === 0 &&
    ageMs < MISSING_TTL_MS &&
    payload.rulesVersion === rulesVersion
  );
}

function gameCacheKey(id: number): string {
  return `game:${CACHE_VERSION}:igdb:${id}`;
}

async function cacheGameRecords(
  db: ReturnType<typeof cacheClient>,
  games: IgdbGameResult[],
  fetchedAt: string,
): Promise<void> {
  if (games.length === 0) return;
  const rulesVersion = await getRulesVersion();
  const { error } = await db.from('igdb_cache').upsert(
    games.map((game) => ({ cache_key: gameCacheKey(game.id), data: { results: [game], fetchedAt, rulesVersion }, updated_at: fetchedAt })),
    { onConflict: 'cache_key' },
  );
  if (error) console.error('[igdb-proxy] game record cache write failed', error.message);

  // Durable metadata for the Stats page (migration 000014). igdb_cache is
  // disposable; public.games keeps what the stats_* SQL functions join on.
  const { error: gamesError } = await db.from('games').upsert(
    games.map((game) => ({
      igdb_id: game.id,
      name: game.name,
      release_year: game.releaseYear,
      community_rating: game.rating,
      genres: game.genres,
      developers: game.developers,
      entry_type: game.entryType,
      // Quiz games (000062): the cover Zoom Out shows, the series Odd One Out and Series Order use.
      cover_image_id: game.coverImageId,
      collections: game.collections ?? [],
      // Generation badge inputs (000051).
      release_platform_ids: game.releasePlatformIds ?? [],
      launch_platform_ids: game.launchPlatformIds ?? [],
      remake_of: game.entryType === 'remake' ? (game.parentGame?.id ?? null) : null,
      updated_at: fetchedAt,
    })),
    { onConflict: 'igdb_id' },
  );
  if (gamesError) console.error('[igdb-proxy] games table write failed', gamesError.message);

  // Industry quizzes (000066): only records fetched with these fields (an older cached record never blanks them).
  const withFacts = games.filter((g) => g.engineNames !== undefined && g.publisherNames !== undefined);
  if (withFacts.length > 0) {
    const { error: factsError } = await db.from('games').upsert(
      withFacts.map((g) => ({ igdb_id: g.id, name: g.name, engines: g.engineNames, publishers: g.publisherNames })),
      { onConflict: 'igdb_id' },
    );
    if (factsError) console.error('[igdb-proxy] engines / publishers write failed', factsError.message);
  }
  const countries = [...new Map(games.flatMap((g) => g.studioCountries ?? []).map((s) => [s.name, s])).values()];
  if (countries.length > 0) {
    const { error: countryError } = await db
      .from('studio_countries')
      .upsert(countries.map((s) => ({ name: s.name, country: s.country, updated_at: fetchedAt })), { onConflict: 'name' });
    if (countryError) console.error('[igdb-proxy] studio countries write failed', countryError.message);
  }
}

/**
 * Batch game lookup: serve every fresh per-game cache row, fetch only the
 * misses from IGDB in one request, and cache each game individually.
 *
 * Other versions folded into another game (game_merges, 000042) answer with
 * that game's record and are listed in `moved`. A newly found one is recorded
 * first, which moves its saved data over (merge_game_version).
 */
async function handleLookup(ids: number[], caller: Caller): Promise<Response> {
  const db = cacheClient();
  const known = await readMerges(db, ids);
  const first = await lookupGames(db, [...new Set(ids.map((id) => known.get(id) ?? id))], caller);
  await recordMerges(db, first.moved);
  const late = [...new Set(first.moved.values())].filter((id) => !first.games.has(id));
  const second = late.length > 0 ? await lookupGames(db, late, caller) : null;
  const games = new Map([...first.games, ...(second?.games ?? [])]);
  const moved = new Map([...known, ...first.moved]);

  const results: IgdbGameResult[] = [];
  const missing: number[] = [];
  const seen = new Set<number>();
  for (const id of ids) {
    const game = games.get(moved.get(id) ?? id);
    if (!game) missing.push(id);
    else if (!seen.has(game.id)) {
      seen.add(game.id);
      results.push(game);
    }
  }
  const movedOut = Object.fromEntries([...moved].filter(([from, to]) => ids.includes(from) && games.has(to)).map(([f, t]) => [String(f), t]));
  const cachedCount = first.cachedCount + (second?.cachedCount ?? 0);
  const data: IgdbLookupResponse = { entity_type: 'games', results, missing, cachedCount, moved: movedOut };
  return respond(200, { success: true, data }, { 'X-Cache': first.fetchedAny || second?.fetchedAny ? (cachedCount > 0 ? 'PARTIAL' : 'MISS') : 'HIT' });
}

/** Folded versions among `ids` (game_merges): id → the game it belongs to. */
async function readMerges(db: ReturnType<typeof cacheClient>, ids: readonly number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db.from('game_merges').select('from_id, to_id').in('from_id', [...ids]);
  if (error) console.error('[igdb-proxy] game_merges read failed', error.message);
  return new Map((data ?? []).map((r) => [Number(r.from_id), Number(r.to_id)]));
}

/** Records newly found folded versions; each call moves that id's saved data to its game (000042). */
async function recordMerges(db: ReturnType<typeof cacheClient>, moved: ReadonlyMap<number, number>): Promise<void> {
  for (const [from, to] of moved) {
    const { data, error } = await db.rpc('merge_game_version', { p_from: from, p_to: to });
    if (error) console.error(`[igdb-proxy] merge ${from} → ${to} failed`, error.message);
    else if (typeof data === 'number' && data > 0) console.info(`[igdb-proxy] merged ${from} → ${to}: ${data} saved rows moved`);
  }
}

/** The cache-then-IGDB core of handleLookup, for ids that are not known folded versions. */
async function lookupGames(
  db: ReturnType<typeof cacheClient>,
  ids: number[],
  caller: Caller,
): Promise<{ games: Map<number, IgdbGameResult>; moved: Map<number, number>; cachedCount: number; fetchedAny: boolean }> {
  const { data: rows, error } = await db
    .from('igdb_cache')
    .select('cache_key, data, updated_at')
    .in('cache_key', ids.map(gameCacheKey));
  if (error) console.error('[igdb-proxy] lookup cache read failed', error.message);

  const rulesVersion = await getRulesVersion();
  const fresh = new Map<number, IgdbGameResult>();
  const stale = new Map<number, IgdbGameResult>();
  const knownMissing = new Set<string>();
  for (const row of rows ?? []) {
    const payload = row.data as CachedPayload | null;
    const ageMs = Date.now() - new Date(row.updated_at as string).getTime();
    if (isFreshMissing(payload, ageMs, rulesVersion)) knownMissing.add(row.cache_key as string);
    const game = payload?.results?.[0] as IgdbGameResult | undefined;
    if (!game) continue;
    const state = cacheFreshness({ ageMs, ttlMs: GAME_RECORD_TTL_MS, refreshAfterMs: null, rulesVersion: payload?.rulesVersion, currentRulesVersion: rulesVersion });
    // Records from older rules / past TTL are refetched, kept only as an outage fallback.
    // So are records from before 000051 (no launch platforms): the backfill only guessed their generation.
    (state === 'expired' || game.launchPlatformIds === undefined ? stale : fresh).set(game.id, game);
  }

  // An admin "include" override wins over a remembered miss.
  const overrides = await getOverrides();
  const toFetch = ids.filter((id) => !fresh.has(id) && (!knownMissing.has(gameCacheKey(id)) || overrides.get(id) === 'include'));
  const fetched = new Map<number, IgdbGameResult>();
  let moved = new Map<number, number>();
  if (toFetch.length > 0) {
    try {
      await caller.chargeUpstream();
      const { games, moved: folded } = await fetchGamesByIds(toFetch);
      moved = folded;
      const fetchedAt = new Date().toISOString();
      for (const game of games) fetched.set(game.id, game);
      await Promise.all([
        cacheGameRecords(db, games, fetchedAt),
        writeMissing(db, toFetch.filter((id) => !fetched.has(id)).map(gameCacheKey)),
      ]);
    } catch (upstreamError) {
      // Fall back to stale rows; only fail if we have nothing at all to show. A gone account gets nothing.
      if (isAccountGone(upstreamError) || (stale.size === 0 && fresh.size === 0)) throw upstreamError;
      console.warn('[igdb-proxy] lookup serving stale', upstreamError instanceof Error ? upstreamError.message : upstreamError);
      for (const [id, game] of stale) fetched.set(id, game);
    }
  }

  const allowed = new Set((await withoutExcluded([...fresh.values(), ...fetched.values()])).map((g) => g.id));
  const games = new Map<number, IgdbGameResult>();
  for (const id of ids) {
    const game = allowed.has(id) ? (fresh.get(id) ?? fetched.get(id)) : undefined;
    if (game) games.set(id, game);
  }
  return { games, moved, cachedCount: fresh.size, fetchedAny: toFetch.length > 0 };
}

/** Full game page: cached 14 days as one record (IGDB detail + RAWG requirements). */
async function handleDetail(id: number, caller: Caller, movedFrom?: number): Promise<Response> {
  const db = cacheClient();
  // Another version folded into a game (000042): answer with that game's page.
  if (movedFrom === undefined) {
    const to = (await readMerges(db, [id])).get(id);
    if (to !== undefined) return handleDetail(to, caller, id);
  }
  const moved = movedFrom === undefined ? {} : { movedFrom };
  const cacheKey = `game-detail:${CACHE_VERSION}:igdb+rawg:${id}`;
  const cached = await readCache(db, cacheKey);
  const cachedGame = cached?.payload.results[0] as IgdbGameDetail | undefined;

  if (cachedGame && (await getOverrides()).get(id) === 'exclude') {
    throw new HttpError(404, `Game ${id} is not in the GamerCred catalogue`);
  }
  const rulesVersion = await getRulesVersion();
  if (cached && isFreshMissing(cached.payload, cached.ageMs, rulesVersion) && (await getOverrides()).get(id) !== 'include') {
    throw new HttpError(404, `Game ${id} is not in the GamerCred catalogue`);
  }
  const state = cached
    ? cacheFreshness({ ageMs: cached.ageMs, ttlMs: GAME_DETAIL_TTL_MS, refreshAfterMs: null, rulesVersion: cached.payload.rulesVersion, currentRulesVersion: rulesVersion })
    : 'expired';
  // Pages cached before 000051 lack the generation badge's remake / remaster data: refresh them once.
  const hasGenerationData = cachedGame?.remakeOfLaunchPlatformIds !== undefined;
  if (cached && cachedGame && state !== 'expired' && hasGenerationData) {
    const data: IgdbDetailResponse = { game: cachedGame, cached: true, fetchedAt: cached.payload.fetchedAt, ...moved };
    return respond(200, { success: true, data }, { 'X-Cache': 'HIT' });
  }
  // Refetching only because the IGDB rules changed? RAWG's PC requirements didn't — reuse them (saves RAWG quota).
  const reuseRequirements =
    cached && cachedGame && cached.ageMs < GAME_DETAIL_TTL_MS ? { requirements: cachedGame.systemRequirements } : undefined;

  try {
    await caller.chargeUpstream();
    const payload = await fetchAndCacheOnce(db, cacheKey, async () => {
      const game = await fetchGameDetail(id, reuseRequirements, caller.allowRawg);
      if (!game) throw new HttpError(404, `Game ${id} is not in the GamerCred catalogue`);
      // The detail record also refreshes the lightweight per-game record used by lookups (without the page-only fields).
      await cacheGameRecords(db, [gameRecordOf(game)], new Date().toISOString());
      // Series (IGDB franchises) only come with the full page; the Stats page groups liked games by them (000029).
      // So do the generation badge's remake / remaster notes (000051).
      const { error: seriesError } = await db
        .from('games')
        .update({
          series: game.franchises,
          remake_of_platform_ids: game.remakeOfLaunchPlatformIds ?? [],
          remaster_platform_ids: [...new Set(game.remasters.flatMap((r) => r.platformIds ?? []))],
        })
        .eq('igdb_id', game.id);
      if (seriesError) console.error('[igdb-proxy] series write failed', seriesError.message);
      return [game];
    }, { stampRules: true });
    const data: IgdbDetailResponse = { game: payload.results[0] as IgdbGameDetail, cached: false, fetchedAt: payload.fetchedAt, ...moved };
    return respond(200, { success: true, data }, { 'X-Cache': cached ? 'REFRESH' : 'MISS' });
  } catch (error) {
    if (error instanceof MovedError && movedFrom === undefined) {
      // First sighting: record it (moves this id's saved data), then serve the game's page.
      await recordMerges(db, new Map([[id, error.to]]));
      return handleDetail(error.to, caller, id);
    }
    if (error instanceof MovedError) throw new HttpError(404, `Game ${id} is not in the GamerCred catalogue`);
    if (
      cached &&
      cachedGame &&
      cached.ageMs < STALE_MAX_MS &&
      !(error instanceof HttpError && error.status === 404) &&
      !isAccountGone(error)
    ) {
      const data: IgdbDetailResponse = { game: cachedGame, cached: true, fetchedAt: cached.payload.fetchedAt, ...moved };
      return respond(200, { success: true, data }, { 'X-Cache': 'STALE' });
    }
    if (error instanceof HttpError && error.status === 404) await writeMissing(db, [cacheKey]);
    throw error;
  }
}

// -----------------------------------------------------------------------------
// Awards Night (migration 000064): nominees' IGDB slugs → catalogue games
// -----------------------------------------------------------------------------

/** One match at a time per isolate. */
let awardsMatch: Promise<number> | null = null;

/** Look up every slug not matched yet, fold versions, save the games and each slug's game. */
async function matchAwardGames(db: ReturnType<typeof cacheClient>): Promise<number> {
  const { data, error } = await db.from('award_games').select('slug').is('checked_at', null).limit(5000);
  if (error) throw new HttpError(500, `Could not read the award games: ${error.message}`);
  const slugs = cleanSlugs((data ?? []).map((r) => r.slug));
  if (slugs.length === 0) return 0;
  const raw = (
    await Promise.all(chunk(slugs, AWARD_SLUG_PAGE).map((page) => igdbRequest<RawPoolGame[]>('games', awardSlugQuery(POOL_FIELDS, page))))
  ).flat();
  const { originals, keptById } = await foldAndCurate(raw);
  const checkedAt = new Date().toISOString();
  await cacheGameRecords(db, mapGames([...keptById.values()]), checkedAt);
  const matches = matchSlugs(slugs, raw, originals, new Set(keptById.keys()));
  for (const rows of chunk(matches, 500)) {
    const { error: saveError } = await db.from('award_games').upsert(
      rows.map((m) => ({ slug: m.slug, igdb_id: m.igdbId, checked_at: checkedAt })),
      { onConflict: 'slug' },
    );
    if (saveError) throw new HttpError(500, `Could not save the award games: ${saveError.message}`);
  }
  const matched = matches.filter((m) => m.igdbId !== null).length;
  console.info(`[igdb-proxy] Awards Night: ${matched} of ${matches.length} nominees matched`);
  return matched;
}

/** Awards Night asks on open: matches what's new (after each data migration), else answers at once. */
async function handleAwards(caller: Caller): Promise<Response> {
  if (caller.guest) throw new HttpError(403, 'Sign up to play Awards Night.');
  const db = cacheClient();
  const { count, error } = await db.from('award_games').select('slug', { count: 'exact', head: true }).is('checked_at', null);
  if (error) throw new HttpError(500, `Could not read the award games: ${error.message}`);
  if ((count ?? 0) === 0) {
    const body: AwardsMatchResponse = { pending: 0, matched: null };
    return respond(200, { success: true, data: body }, { 'X-Cache': 'HIT' });
  }
  await caller.chargeUpstream();
  awardsMatch ??= matchAwardGames(db).finally(() => {
    awardsMatch = null;
  });
  const body: AwardsMatchResponse = { pending: 0, matched: await awardsMatch };
  return respond(200, { success: true, data: body }, { 'X-Cache': 'MISS' });
}

/** Studio page: cached 7 days as one record; stale copy served if IGDB is down. */
async function handleCompany(id: number, caller: Caller): Promise<Response> {
  const db = cacheClient();
  const cacheKey = `company:${CACHE_VERSION}:igdb:${id}`;
  const cached = await readCache(db, cacheKey);
  const cachedCompany = cached?.payload.results[0] as IgdbCompanyDetail | undefined;
  const reply = async (company: IgdbCompanyDetail, fromCache: boolean, fetchedAt: string, xCache: string) => {
    const data: IgdbCompanyDetailResponse = {
      company: { ...company, games: await withoutExcluded(company.games) },
      cached: fromCache,
      fetchedAt,
    };
    return respond(200, { success: true, data }, { 'X-Cache': xCache });
  };

  const rulesVersion = await getRulesVersion();
  if (cached && isFreshMissing(cached.payload, cached.ageMs, rulesVersion)) throw new HttpError(404, `Studio ${id} was not found`);
  const state = cached
    ? cacheFreshness({
        ageMs: cached.ageMs,
        ttlMs: GAME_RECORD_TTL_MS,
        refreshAfterMs: null,
        rulesVersion: cached.payload.rulesVersion,
        currentRulesVersion: rulesVersion,
      })
    : 'expired';
  if (cached && cachedCompany && state !== 'expired') return reply(cachedCompany, true, cached.payload.fetchedAt, 'HIT');

  try {
    await caller.chargeUpstream();
    const payload = await fetchAndCacheOnce(db, cacheKey, async () => {
      const company = await fetchCompanyDetail(id);
      if (!company) throw new HttpError(404, `Studio ${id} was not found`);
      // Each game doubles as a per-game record, so opening one from the studio page is instant.
      await cacheGameRecords(db, company.games.map(({ roles: _roles, ...game }) => game), new Date().toISOString());
      return [company];
    }, { stampRules: true });
    return reply(payload.results[0] as IgdbCompanyDetail, false, payload.fetchedAt, cached ? 'REFRESH' : 'MISS');
  } catch (error) {
    if (
      cached &&
      cachedCompany &&
      cached.ageMs < STALE_MAX_MS &&
      !(error instanceof HttpError && error.status === 404) &&
      !isAccountGone(error)
    ) {
      return reply(cachedCompany, true, cached.payload.fetchedAt, 'STALE');
    }
    if (error instanceof HttpError && error.status === 404) await writeMissing(db, [cacheKey]);
    throw error;
  }
}

// -----------------------------------------------------------------------------
// Rate Rush pool (migration 000055): IGDB's most played games, rebuilt weekly
// -----------------------------------------------------------------------------

type RawPoolGame = RawGame & { rating?: number; rating_count?: number };

const POOL_FIELDS = GAME_FIELDS.replace(/;$/, ',rating,rating_count;');

/** One rebuild at a time per isolate (the main pool, and each generation). */
let poolBuild: Promise<number> | null = null;
const themeBuilds = new Map<RateRushTheme, Promise<number>>();

const fetchPoolGamesByIds = async (ids: number[]) =>
  (
    await Promise.all(
      chunk(ids, IGDB_PAGE_MAX).map((page) =>
        igdbRequest<RawPoolGame[]>('games', `${POOL_FIELDS} where id = (${page.join(',')}); limit ${IGDB_PAGE_MAX};`),
      ),
    )
  ).flat();

/** Fold editions, remasters and other versions into their originals (fetched when missing), then curate. */
async function foldAndCurate(raw: RawPoolGame[]) {
  const originals = new Map<number, number>();
  for (const g of raw) {
    const original = poolOriginalOf(g);
    if (original !== null) originals.set(g.id, original);
  }
  const present = new Set(raw.map((g) => g.id));
  const missing = [...new Set(originals.values())].filter((id) => !present.has(id));
  const all = missing.length > 0 ? [...raw, ...(await fetchPoolGamesByIds(missing))] : raw;
  const { kept } = await curateGames(all, curationDeps);
  return { originals, keptById: new Map(kept.map((g) => [g.id, g])) };
}

/** Fetch the most played ids, fold versions into their originals, curate, and replace the pool table. */
async function buildPool(db: ReturnType<typeof cacheClient>): Promise<number> {
  const types = await igdbRequest<{ id: number; name?: string; popularity_source?: number; external_popularity_source?: number }[]>(
    'popularity_types',
    'fields *; limit 100;',
  );
  const typeId = pickPopularityType(types);
  if (typeId === null) throw new HttpError(502, `IGDB has no "${POOL_POPULARITY_NAME}" popularity`);

  const ranked: number[] = [];
  for (let offset = 0; offset < POOL_CANDIDATES; offset += POOL_PAGE) {
    const page = await igdbRequest<{ game_id?: number }[]>(
      'popularity_primitives',
      `fields game_id,value; where popularity_type = ${typeId}; sort value desc; limit ${POOL_PAGE}; offset ${offset};`,
    );
    for (const row of page) if (typeof row.game_id === 'number' && !ranked.includes(row.game_id)) ranked.push(row.game_id);
    if (page.length < POOL_PAGE) break;
  }

  const { originals, keptById } = await foldAndCurate(await fetchPoolGamesByIds(ranked));
  const pool = rankPool(ranked, originals, keptById);
  if (pool.length < POOL_MIN_SIZE) throw new HttpError(502, `IGDB popularity returned only ${pool.length} games`);

  // The pool's games double as per-game records (covers, names, platforms in public.games).
  const startedAt = new Date().toISOString();
  await cacheGameRecords(db, mapGames(pool.map((p) => keptById.get(p.gameId)!)), startedAt);
  for (const rows of chunk(pool, 500)) {
    const { error } = await db.from('rate_rush_pool').upsert(
      rows.map((p) => ({
        game_id: p.gameId,
        rank: p.rank,
        igdb_rating: p.igdbRating,
        igdb_rating_count: p.igdbRatingCount,
        refreshed_at: startedAt,
      })),
      { onConflict: 'game_id' },
    );
    if (error) throw new HttpError(500, `Could not save the Rate Rush pool: ${error.message}`);
  }
  const { error: pruneError } = await db.from('rate_rush_pool').delete().lt('refreshed_at', startedAt);
  if (pruneError) console.error('[igdb-proxy] pool prune failed', pruneError.message);
  console.info(`[igdb-proxy] Rate Rush pool rebuilt: ${pool.length} games`);
  return pool.length;
}

function rebuildPoolOnce(db: ReturnType<typeof cacheClient>): Promise<number> {
  poolBuild ??= buildPool(db).finally(() => {
    poolBuild = null;
  });
  return poolBuild;
}

/** One generation's list for themed rounds (000056): its most rated games, folded and curated. */
async function buildThemePool(db: ReturnType<typeof cacheClient>, theme: RateRushTheme): Promise<number> {
  const { data: platforms, error: platformError } = await db.from('platform_generations').select('platform_id').eq('generation', theme);
  if (platformError) throw new HttpError(500, `Could not read the generation's platforms: ${platformError.message}`);
  const platformIds = (platforms ?? []).map((p) => Number(p.platform_id)).filter((id) => Number.isSafeInteger(id) && id > 0);
  if (platformIds.length === 0) throw new HttpError(500, `No platforms for generation ${theme}`);

  const raw: RawPoolGame[] = [];
  for (let offset = 0; offset < THEME_POOL_CANDIDATES; offset += POOL_PAGE) {
    const page = await igdbRequest<RawPoolGame[]>('games', themePoolQuery(POOL_FIELDS, platformIds, offset));
    raw.push(...page);
    if (page.length < POOL_PAGE) break;
  }
  const ranked = [...new Set(raw.map((g) => g.id))];
  const { originals, keptById } = await foldAndCurate(raw);
  const pool = rankPool(ranked, originals, keptById, THEME_POOL_SIZE);
  if (pool.length < THEME_POOL_MIN_SIZE) throw new HttpError(502, `IGDB returned only ${pool.length} games for generation ${theme}`);

  // Their records carry the platforms the database reads each game's generation from.
  const startedAt = new Date().toISOString();
  await cacheGameRecords(db, mapGames(pool.map((p) => keptById.get(p.gameId)!)), startedAt);
  const { error } = await db.from('rate_rush_theme_pool').upsert(
    pool.map((p) => ({ theme, game_id: p.gameId, rank: p.rank, refreshed_at: startedAt })),
    { onConflict: 'theme,game_id' },
  );
  if (error) throw new HttpError(500, `Could not save the generation list: ${error.message}`);
  const { error: pruneError } = await db.from('rate_rush_theme_pool').delete().eq('theme', theme).lt('refreshed_at', startedAt);
  if (pruneError) console.error('[igdb-proxy] theme pool prune failed', pruneError.message);
  console.info(`[igdb-proxy] Rate Rush generation ${theme} rebuilt: ${pool.length} games`);
  return pool.length;
}

function rebuildThemeOnce(db: ReturnType<typeof cacheClient>, theme: RateRushTheme): Promise<number> {
  let build = themeBuilds.get(theme);
  if (!build) {
    build = buildThemePool(db, theme).finally(() => themeBuilds.delete(theme));
    themeBuilds.set(theme, build);
  }
  return build;
}

/**
 * Make sure the pool (or one generation's list) exists: build it now when
 * missing, in the background when it's a week old.
 */
async function handlePopular(caller: Caller, theme: RateRushTheme | null): Promise<Response> {
  if (caller.guest) throw new HttpError(403, 'Sign up to play Rate Rush.');
  const db = cacheClient();
  let query = db
    .from(theme ? 'rate_rush_theme_pool' : 'rate_rush_pool')
    .select('refreshed_at', { count: 'exact' })
    .order('refreshed_at', { ascending: false })
    .limit(1);
  if (theme) query = query.eq('theme', theme);
  const { data, count, error } = await query;
  if (error) throw new HttpError(500, `Could not read the Rate Rush pool: ${error.message}`);
  const size = count ?? 0;
  const refreshedAt = (data?.[0]?.refreshed_at as string | undefined) ?? null;
  const ageMs = refreshedAt ? Date.now() - new Date(refreshedAt).getTime() : Infinity;
  const minSize = theme ? THEME_POOL_MIN_SIZE : POOL_MIN_SIZE;
  const rebuild = () => (theme ? rebuildThemeOnce(db, theme) : rebuildPoolOnce(db));
  const building = theme ? themeBuilds.has(theme) : poolBuild !== null;

  // The main pool also rebuilds once when it predates the quiz data (covers, series).
  if (size >= minSize && (theme ? ageMs < POOL_TTL_MS : poolIsCurrent(refreshedAt, Date.now()))) {
    const body: RateRushPoolResponse = { size, refreshedAt, refreshing: building };
    return respond(200, { success: true, data: body }, { 'X-Cache': 'HIT' });
  }
  if (size >= minSize) {
    // A week old: keep playing on it while a fresh one is built.
    await caller.chargeUpstream();
    runInBackground(rebuild(), theme ? `Rate Rush generation ${theme} rebuild` : 'Rate Rush pool rebuild');
    const body: RateRushPoolResponse = { size, refreshedAt, refreshing: true };
    return respond(200, { success: true, data: body }, { 'X-Cache': 'REVALIDATING' });
  }
  await caller.chargeUpstream();
  const built = await rebuild();
  const body: RateRushPoolResponse = { size: built, refreshedAt: new Date().toISOString(), refreshing: false };
  return respond(200, { success: true, data: body }, { 'X-Cache': 'MISS' });
}

/** Per signed-in user (migration 000026). Search is debounced; a studio page or a 500-game smart list is ~10 calls. */
const RATE_LIMIT_PER_MINUTE = 120;
/** Guests (anonymous sign-in, migration 000027) browse with a tighter limit. */
const GUEST_RATE_LIMIT_PER_MINUTE = 30;
/** Requests that actually reach IGDB (cache misses), per minute: one miss can be several IGDB calls. */
const UPSTREAM_PER_MINUTE = 40;
const GUEST_UPSTREAM_PER_MINUTE = 10;
/** RAWG (monthly-capped) calls per hour: people searches and PC requirements. */
const RAWG_PER_HOUR = 30;
const GUEST_RAWG_PER_HOUR = 5;

/** The signed-in caller, with budgets for the expensive upstream calls. */
type Caller = {
  userId: string;
  guest: boolean;
  /** Throws 429 when this caller's IGDB-miss budget is used up. */
  chargeUpstream: () => Promise<void>;
  /** One RAWG call from this caller's hourly budget; false when used up (fails closed). */
  allowRawg: () => Promise<boolean>;
};

/**
 * Only signed-in players may use the proxy (the public anon key alone is not enough),
 * and each is rate limited, so nobody can drain the IGDB/RAWG allowance or flood the cache.
 */
async function requireCaller(req: Request): Promise<Caller> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Sign in to search the game database.');
  const db = cacheClient();
  const { data, error } = await db.auth.getClaims(token);
  const userId = data?.claims.sub;
  if (error || !userId || data.claims.role !== 'authenticated') throw new HttpError(401, 'Sign in to search the game database.');

  const guest = data.claims.is_anonymous === true;
  const take = async (bucket: string, limit: number, windowSeconds: number) => {
    const { data: allowed, error: limitError } = await db.rpc('take_rate_limit', {
      p_user: userId,
      p_bucket: bucket,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    const verdict = rateLimitVerdict(allowed, limitError);
    if (limitError && !verdict.accountGone) console.error('[igdb-proxy] rate limit check failed', bucket, limitError.message);
    // getClaims only checks the signature: a deleted account's unexpired token gets here.
    if (verdict.accountGone) throw new HttpError(401, 'Sign in to search the game database.');
    return verdict;
  };

  // A counter hiccup shouldn't take search down for everyone: log it and let the call through.
  const request = await take(guest ? 'igdb-guest' : 'igdb', guest ? GUEST_RATE_LIMIT_PER_MINUTE : RATE_LIMIT_PER_MINUTE, 60);
  if (!request.allowed) throw new HttpError(429, 'Too many searches at once. Wait a minute and try again.');

  return {
    userId,
    guest,
    chargeUpstream: async () => {
      const r = await take(guest ? 'igdb-upstream-guest' : 'igdb-upstream', guest ? GUEST_UPSTREAM_PER_MINUTE : UPSTREAM_PER_MINUTE, 60);
      if (!r.allowed) throw new HttpError(429, 'Too many new searches at once. Wait a minute and try again.');
    },
    // RAWG is metered monthly, so this one fails closed.
    allowRawg: async () => {
      const r = await take(guest ? 'rawg-guest' : 'rawg', guest ? GUEST_RAWG_PER_HOUR : RAWG_PER_HOUR, 3600);
      return r.allowed && !r.failed;
    },
  };
}

async function handle(req: Request): Promise<Response> {
  const caller = await requireCaller(req);
  const parsed = await parseRequest(req);
  if (parsed.action === 'lookup') return handleLookup(parsed.ids, caller);
  if (parsed.action === 'detail') return handleDetail(parsed.id, caller);
  if (parsed.action === 'company') return handleCompany(parsed.id, caller);
  if (parsed.action === 'popular') return handlePopular(caller, parsed.theme);
  if (parsed.action === 'awards') return handleAwards(caller);
  const { entityType, query, limit } = parsed;

  const db = cacheClient();
  // One cache entry per query: results are fetched at the largest limit and cut to the requested one,
  // so a caller can't turn one query into 50 cache misses by varying `limit`.
  const cacheKey = `search:${CACHE_VERSION}:${SEARCH_PROVIDER[entityType]}:${entityType}:${query}`;
  const cached = await readCache(db, cacheKey);

  const excludeIds = entityType === 'games' ? await getOverrides() : new Map<number, OverrideAction>();
  const build = (payload: CachedPayload, fromCache: boolean): IgdbSearchResponse => ({
    entity_type: entityType,
    query,
    results: (payload.results as { id: number }[])
      .filter((r) => excludeIds.get(r.id) !== 'exclude')
      .slice(0, limit) as IgdbSearchResponse['results'],
    cached: fromCache,
    fetchedAt: payload.fetchedAt,
  });

  const stampRules = SEARCH_PROVIDER[entityType] === 'igdb';
  const refresh = () =>
    fetchAndCacheOnce(
      db,
      cacheKey,
      async () => {
        const results = await fetchUpstream(entityType, query, IGDB_SEARCH_LIMITS.maxLimit, caller);
        // Search hits double as per-game records, so later lookups (Now Playing, reviews) are free.
        if (entityType === 'games') await cacheGameRecords(db, results as IgdbGameResult[], new Date().toISOString());
        return results;
      },
      { stampRules },
    );

  const state = cached
    ? cacheFreshness({
        ageMs: cached.ageMs,
        ttlMs: CACHE_TTL_MS[entityType],
        refreshAfterMs: SEARCH_REFRESH_AFTER_MS[entityType],
        rulesVersion: cached.payload.rulesVersion,
        currentRulesVersion: stampRules ? await getRulesVersion() : undefined,
      })
    : 'expired';

  if (cached && state === 'fresh') {
    return respond(200, { success: true, data: build(cached.payload, true) }, { 'X-Cache': 'HIT' });
  }
  if (cached && state === 'revalidate') {
    // Stale-while-revalidate: answer instantly, refresh once in the background.
    runInBackground(refresh(), `refresh of ${cacheKey}`);
    return respond(200, { success: true, data: build(cached.payload, true) }, { 'X-Cache': 'REVALIDATING' });
  }

  try {
    if (SEARCH_PROVIDER[entityType] === 'igdb') await caller.chargeUpstream();
    const payload = await refresh();
    return respond(200, { success: true, data: build(payload, false) }, { 'X-Cache': cached ? 'REFRESH' : 'MISS' });
  } catch (error) {
    // Upstream trouble: fall back to stale cache rather than failing the search.
    if (cached && cached.ageMs < STALE_MAX_MS && !isAccountGone(error)) {
      console.warn('[igdb-proxy] serving stale cache', error instanceof Error ? error.message : error);
      return respond(200, { success: true, data: build(cached.payload, true) }, { 'X-Cache': 'STALE' });
    }
    throw error;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    return await handle(req);
  } catch (error) {
    if (error instanceof HttpError) return respond(error.status, { success: false, error: error.message });
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return respond(504, { success: false, error: 'The game database took too long to respond. Try again.' });
    }
    console.error('[igdb-proxy] unexpected error', error);
    return respond(500, { success: false, error: 'Unexpected server error' });
  }
});
