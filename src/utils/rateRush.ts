/**
 * Rate Rush (migrations 000055–000058): the Play tab's quick-rating games.
 * Pure helpers for the screens: which games and rounds there are, the "played
 * on" pick, hot takes, Guess the Crowd, how closely you agree with friends,
 * community games (lists) and badges.
 */
import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

import { generationGroup } from '@/constants/generations';
import { defaultPlayedOnPlatform } from '@/constants/platforms';
import { NUMERIC_MAX, NUMERIC_MIN, type TierCode } from '@/constants/ratingRubric';
import type { RateRushStatus } from '@/services/rateRush';
import type { RateRushBadgeId, RateRushGameId, RateRushRoundKind, RateRushTheme } from '@/types/database.types';

import { numericToTier } from './rating';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type RateRushGame = {
  id: RateRushGameId;
  name: string;
  /** One line for the Play menu. */
  blurb: string;
  icon: IconName;
};

/** The three rating games, named by their scale. Order = the Play menu. */
export const RATE_RUSH_GAMES: readonly RateRushGame[] = [
  { id: 'stars', name: 'Star Rush', blurb: 'Tap ½ to 5 stars. Quick and snappy.', icon: 'star-outline' },
  { id: 'tier', name: 'Tier Rush', blurb: 'Give each game a tier, one card at a time.', icon: 'format-list-bulleted-type' },
  { id: 'numeric', name: 'Score Rush', blurb: 'Dial in a precise score from 1 to 100.', icon: 'target' },
];

export const ROUND_SIZE = 10;
/** A rating this far from the crowd (1–100 scale; 1.5 stars) is a hot take. */
export const HOT_TAKE_GAP = 30;
/** Score Rush starts the slider here. */
export const SCORE_RUSH_START = 70;

/** Themed rounds, in Play menu order. */
export const RATE_RUSH_THEMES: readonly RateRushTheme[] = ['3', '4', '5', '6', '7', '8', '9', 'pc'];

export function isRateRushTheme(value: unknown): value is RateRushTheme {
  return typeof value === 'string' && (RATE_RUSH_THEMES as readonly string[]).includes(value);
}

/** "Gen 6", "PC". */
export function themeLabel(theme: RateRushTheme): string {
  return generationGroup(theme)?.short ?? theme;
}

/** Where a round's cards come from. A challenge's game is the sender's. */
export type RateRushSource =
  | { kind: 'quick' }
  | { kind: 'daily' }
  | { kind: 'theme'; theme: RateRushTheme }
  | { kind: 'challenge'; challengeId: string }
  | { kind: 'list'; listId: string }
  | { kind: 'rerate' };

/** A stable cache key for one source of rounds in one game. */
export function sourceKey(game: RateRushGameId, source: RateRushSource): string {
  switch (source.kind) {
    case 'quick':
      return `quick:${game}`;
    case 'daily':
      return 'daily';
    case 'theme':
      return `theme:${game}:${source.theme}`;
    case 'challenge':
      return `challenge:${source.challengeId}`;
    case 'list':
      return `list:${source.listId}`;
    case 'rerate':
      return `rerate:${game}`;
  }
}

/** The round's kind in a few words: "Daily Round", "Gen 6 round", "Challenge", or null for a quick round. */
export function roundKindLabel(kind: RateRushRoundKind, theme: RateRushTheme | null): string | null {
  switch (kind) {
    case 'daily':
      return 'Daily Round';
    case 'theme':
      return theme ? `${themeLabel(theme)} round` : 'Themed round';
    case 'challenge':
      return 'Challenge';
    case 'list':
      return 'Community game';
    case 're_rate':
      return 'Re-rate';
    default:
      return null;
  }
}

/** Route params → a round source (bad values fall back to a quick round). */
export function sourceFromParams(params: { mode?: unknown; theme?: unknown; challenge?: unknown; list?: unknown }): RateRushSource {
  if (typeof params.list === 'string' && params.list.length > 0) return { kind: 'list', listId: params.list };
  if (params.mode === 'daily') return { kind: 'daily' };
  if (params.mode === 'rerate') return { kind: 'rerate' };
  if (params.mode === 'theme' && isRateRushTheme(params.theme)) return { kind: 'theme', theme: params.theme };
  if (params.mode === 'challenge' && typeof params.challenge === 'string' && params.challenge.length > 0) {
    return { kind: 'challenge', challengeId: params.challenge };
  }
  return { kind: 'quick' };
}

/** Route params for a source (the inverse of sourceFromParams). */
export function sourceParams(source: RateRushSource): Record<string, string> {
  switch (source.kind) {
    case 'quick':
      return {};
    case 'daily':
      return { mode: 'daily' };
    case 'theme':
      return { mode: 'theme', theme: source.theme };
    case 'challenge':
      return { mode: 'challenge', challenge: source.challengeId };
    case 'list':
      // Played at /play/list/[id], not /play/[game].
      return { list: source.listId };
    case 'rerate':
      return { mode: 'rerate' };
  }
}

/** Guess the Crowd: ten guesses, 100 points each at best. */
export const GUESS_MAX_POINTS = 100;

/**
 * Guess the Crowd guesses a tier (000069), stored as a rank: 1 F … 7 S. The
 * seven chips are Tier Rush's (one S). The SQL twin is rate_rush_tier_rank.
 */
export const GUESS_TIERS: readonly TierCode[] = ['F', 'D', 'C', 'B', 'A', 'A+', 'S'];

/** The tier rank (1–7) a 1–100 score falls in; both S tiers are 7. */
export function tierRank(score: number): number {
  const tier = numericToTier(score);
  return GUESS_TIERS.indexOf(tier === 'S**' ? 'S' : tier) + 1;
}

/** The tier code for a rank (7 → S). */
export function rankTier(rank: number): TierCode {
  return GUESS_TIERS[Math.min(GUESS_TIERS.length, Math.max(1, rank)) - 1]!;
}

/** The server's scoring (000069): the crowd's tier is 100, one tier off 40, else 0. */
export function guessPoints(guessRank: number, crowdRank: number): number {
  const off = Math.abs(guessRank - crowdRank);
  return off === 0 ? GUESS_MAX_POINTS : off === 1 ? 40 : 0;
}

export function guessVerdict(points: number): string {
  if (points >= GUESS_MAX_POINTS) return 'Spot on!';
  if (points > 0) return 'One tier off';
  return 'Missed it';
}

/** Time left until the next Daily (midnight UTC): "5h 12m", "48m". */
export function nextDailyIn(now: Date = new Date()): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const minutes = Math.max(1, Math.ceil((next - now.getTime()) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function isRateRushGameId(value: unknown): value is RateRushGameId {
  return RATE_RUSH_GAMES.some((g) => g.id === value);
}

export function rateRushGame(id: RateRushGameId): RateRushGame {
  return RATE_RUSH_GAMES.find((g) => g.id === id)!;
}

/**
 * "Played on" for a Rate Rush card: your Main platform if the game came out on
 * it, else the first of the game's platforms (release order) that's in your
 * profile, else the game's first release platform.
 */
export function pickPlayedOn(
  releasePlatformIds: readonly number[] | undefined,
  myPlatforms: readonly { platform_id: number; is_main?: boolean | null }[],
): number | null {
  const released = releasePlatformIds ?? [];
  const main = myPlatforms.find((p) => p.is_main)?.platform_id;
  if (main !== undefined && released.includes(main)) return main;
  const mine = new Set(myPlatforms.map((p) => p.platform_id));
  return released.find((id) => mine.has(id)) ?? defaultPlayedOnPlatform(released);
}

/** Your score minus the crowd's (1–100 scale); null without a crowd number. */
export function crowdGap(mine: number, crowd: number | null): number | null {
  return crowd === null ? null : mine - crowd;
}

export function isHotTake(mine: number, crowd: number | null): boolean {
  const gap = crowdGap(mine, crowd);
  return gap !== null && Math.abs(gap) >= HOT_TAKE_GAP;
}

/** A few words on where you landed against the crowd. */
export function crowdVerdict(mine: number, crowd: number | null): string | null {
  const gap = crowdGap(mine, crowd);
  if (gap === null) return null;
  if (gap >= HOT_TAKE_GAP) return 'Way above the crowd';
  if (gap <= -HOT_TAKE_GAP) return 'Way below the crowd';
  if (gap >= 10) return 'A bit above the crowd';
  if (gap <= -10) return 'A bit below the crowd';
  return 'Right with the crowd';
}

/** Score Rush slider: a position along the track → a 1–100 score. */
export function scoreFromPosition(x: number, width: number): number {
  if (!(width > 0)) return NUMERIC_MIN;
  const ratio = Math.min(1, Math.max(0, x / width));
  return Math.round(NUMERIC_MIN + ratio * (NUMERIC_MAX - NUMERIC_MIN));
}

export function clampScore(value: number): number {
  return Math.min(NUMERIC_MAX, Math.max(NUMERIC_MIN, Math.round(value)));
}

export type FriendScore = { gameId: number; userId: string; username: string; avatarUrl: string | null; numeric: number; reviewId: string | null };

export type Disagreement = { gameId: number; mine: number; theirs: number; gap: number };

export type FriendMatch = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  /** Games you both rated. */
  games: number;
  /** 0–100: 100 = the same scores. */
  match: number;
  biggest: Disagreement | null;
};

/**
 * How closely you and each friend agree on the games you both rated:
 * 100 minus the average gap (1–100 scale). Most shared games first, then best match.
 */
export function friendMatches(mine: ReadonlyMap<number, number>, friends: readonly FriendScore[]): FriendMatch[] {
  const byFriend = new Map<string, { friend: FriendScore; gaps: Disagreement[] }>();
  for (const f of friends) {
    const my = mine.get(f.gameId);
    if (my === undefined) continue;
    const entry = byFriend.get(f.userId) ?? { friend: f, gaps: [] };
    entry.gaps.push({ gameId: f.gameId, mine: my, theirs: f.numeric, gap: Math.abs(my - f.numeric) });
    byFriend.set(f.userId, entry);
  }
  return [...byFriend.values()]
    .map(({ friend, gaps }) => {
      const average = gaps.reduce((sum, g) => sum + g.gap, 0) / gaps.length;
      const biggest = gaps.reduce<Disagreement | null>((top, g) => (g.gap > 0 && (top === null || g.gap > top.gap) ? g : top), null);
      return {
        userId: friend.userId,
        username: friend.username,
        avatarUrl: friend.avatarUrl,
        games: gaps.length,
        match: Math.max(0, Math.round(100 - average)),
        biggest,
      };
    })
    .sort((a, b) => b.games - a.games || b.match - a.match || a.username.localeCompare(b.username));
}

/** The round's single biggest disagreement with any friend. */
export function biggestDisagreement(matches: readonly FriendMatch[]): (Disagreement & { userId: string; username: string }) | null {
  let top: (Disagreement & { userId: string; username: string }) | null = null;
  for (const m of matches) {
    if (m.biggest && (top === null || m.biggest.gap > top.gap)) top = { ...m.biggest, userId: m.userId, username: m.username };
  }
  return top;
}

export type HeadToHead = {
  /** Games you both rated. */
  games: number;
  /** 0–100, or null with no game in common. */
  match: number | null;
  biggest: Disagreement | null;
};

/** A challenge, side by side: how closely two players agree on the games they both rated. */
export function headToHead(rows: readonly { gameId: number; mine: number | null; theirs: number | null }[]): HeadToHead {
  const both = rows.filter((r): r is { gameId: number; mine: number; theirs: number } => r.mine !== null && r.theirs !== null);
  if (both.length === 0) return { games: 0, match: null, biggest: null };
  const gaps = both.map((r) => ({ gameId: r.gameId, mine: r.mine, theirs: r.theirs, gap: Math.abs(r.mine - r.theirs) }));
  const average = gaps.reduce((sum, g) => sum + g.gap, 0) / gaps.length;
  const biggest = gaps.reduce<Disagreement | null>((top, g) => (g.gap > 0 && (top === null || g.gap > top.gap) ? g : top), null);
  return { games: gaps.length, match: Math.max(0, Math.round(100 - average)), biggest };
}

export const HOME_CARD_BLURB = 'Rate popular games fast, 10 at a time.';

/** The Home card's second line: today's Daily and challenges waiting, else the blurb. */
export function homeCardLine(status: RateRushStatus | undefined): string {
  if (!status) return HOME_CARD_BLURB;
  const parts: string[] = [];
  if (status.dailySize > 0) {
    if (!status.dailyRoundId) parts.push("Today's Daily Round is ready");
    else if (!status.dailyFinished) parts.push(`Daily Round ${status.dailyAnswered}/${status.dailySize}`);
    else if (status.guessed < status.dailySize) parts.push('Daily done ✓ · Guess the Crowd next');
    else parts.push('Daily done ✓');
  }
  if (status.challengesWaiting > 0) parts.push(`${status.challengesWaiting} challenge${status.challengesWaiting === 1 ? '' : 's'} waiting`);
  if (status.listSendsWaiting > 0) parts.push(`${status.listSendsWaiting} game${status.listSendsWaiting === 1 ? '' : 's'} from friends`);
  return parts.length > 0 ? parts.join(' · ') : HOME_CARD_BLURB;
}

// ---- Community games (000057) -------------------------------------------------------------------

/** Lists of up to this many games can be played (lists hold 250, smart lists 500). */
export const RATE_RUSH_LIST_MAX = 100;
/** Play → Community games lists games of at least this many games. */
export const COMMUNITY_GAME_MIN = 5;
/** Most divisive: only games at least this many players rated. */
export const DIVISIVE_MIN_PLAYERS = 3;

export function isPlayableListSize(count: number): boolean {
  return count >= 1 && count <= RATE_RUSH_LIST_MAX;
}

/** "▶ Play in Rate Rush", "Resume · 12/25", "Played ✓". */
export function listPlayLabel(info: { answered: number; gameCount: number; openRoundId: string | null }): string {
  if (info.answered >= info.gameCount && info.gameCount > 0) return 'Played ✓ · Results';
  if (info.answered > 0 || info.openRoundId) return `▶ Resume · ${info.answered}/${info.gameCount}`;
  return '▶ Play in Rate Rush';
}

/** The game with the widest spread of scores among players (enough of them), or null. */
export function mostDivisive<T extends { gameId: number; players: number | null; spread: number | null }>(rows: readonly T[]): T | null {
  let best: T | null = null;
  for (const r of rows) {
    if (r.spread === null || (r.players ?? 0) < DIVISIVE_MIN_PLAYERS) continue;
    if (!best || r.spread > (best.spread ?? 0)) best = r;
  }
  return best;
}

// ---- Badges (000058) ----------------------------------------------------------------------------

export type RateRushBadge = { id: RateRushBadgeId; name: string; how: string; icon: IconName };

/** Thresholds mirror private.rate_rush_award_badges. */
export const BADGE_CENTURY = 100;
export const BADGE_COMPLETIONIST_MIN = 25;
export const BADGE_MOOD_MIN = 50;
export const BADGE_MOOD_GAP = 10;

export const RATE_RUSH_BADGES: readonly RateRushBadge[] = [
  { id: 'century', name: 'Century', how: `Rate ${BADGE_CENTURY} games in Rate Rush.`, icon: 'numeric-10-box-multiple-outline' },
  {
    id: 'generation_sweep',
    name: 'Generation Sweep',
    how: `Finish a themed round in every generation (${RATE_RUSH_THEMES.length} of them).`,
    icon: 'layers-triple-outline',
  },
  {
    id: 'completionist',
    name: 'Completionist',
    how: `Play every game in a community game of ${BADGE_COMPLETIONIST_MIN}+ games.`,
    icon: 'check-decagram-outline',
  },
  {
    id: 'harsh_critic',
    name: 'Harsh Critic',
    how: `Rate ${BADGE_MOOD_GAP}+ points below the crowd on average (over ${BADGE_MOOD_MIN}+ games). Follows your current scores.`,
    icon: 'emoticon-angry-outline',
  },
  {
    id: 'softie',
    name: 'Softie',
    how: `Rate ${BADGE_MOOD_GAP}+ points above the crowd on average (over ${BADGE_MOOD_MIN}+ games). Follows your current scores.`,
    icon: 'heart-outline',
  },
];

export function rateRushBadge(id: RateRushBadgeId): RateRushBadge {
  return RATE_RUSH_BADGES.find((b) => b.id === id)!;
}
