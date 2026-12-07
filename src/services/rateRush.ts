/**
 * Rate Rush (migrations 000055–000058). The pools come through igdb-proxy
 * (`popular`); rounds move through the rate_rush_start* / _answer / _undo
 * functions, which write normal quick ratings (game_ratings), skips and
 * backlog entries under RLS. Nothing here reads or writes reviews: Rate Rush
 * never creates a review.
 */
import type { PostgrestError } from '@supabase/supabase-js';

import type { Database, RateRushBadgeId, RateRushGameId, RateRushOutcome, RateRushTheme } from '@/types/database.types';
import type { RateRushPoolResponse } from '@/types/igdb';
import { reviewRating } from '@/utils/ratingColumns';
import type { StoredRating } from '@/utils/rating';
import type { FriendScore, RateRushSource } from '@/utils/rateRush';

import { invokeProxy } from './igdb';
import { supabase } from './supabase';

export class RateRushError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
    this.name = 'RateRushError';
  }
}

function fail(error: PostgrestError, fallback: string): never {
  throw new RateRushError(error.message || fallback, error.code ?? null);
}

export type RateRushRound = Database['public']['Tables']['rate_rush_rounds']['Row'];
export type RateRushItem = Database['public']['Tables']['rate_rush_round_items']['Row'];
export type RateRushCrowd = { gameId: number; crowd: number | null; count: number; source: 'gamercred' | 'igdb' | null };

/**
 * Make sure the pool of IGDB's most played games exists, or with a theme that
 * generation's list (both built weekly by the proxy).
 */
export function ensureRateRushPool(theme?: RateRushTheme): Promise<RateRushPoolResponse> {
  return invokeProxy<RateRushPoolResponse>({ action: 'popular', entity_type: 'games', ...(theme ? { generation: theme } : {}) });
}

const normalizeRound = (row: RateRushRound): RateRushRound => ({ ...row, game_ids: row.game_ids.map(Number) });

/**
 * The open round for this game and source, or a new one. Null when there's
 * nothing left to deal. A Daily Round you started in another game comes back
 * in that game; a challenge is always played in the sender's game, a list
 * (000057) in the game its creator picked.
 */
export async function startRateRushRound(game: RateRushGameId, source: RateRushSource = { kind: 'quick' }): Promise<RateRushRound | null> {
  const { data, error } =
    source.kind === 'daily'
      ? await supabase.rpc('rate_rush_start_daily', { p_game: game })
      : source.kind === 'theme'
        ? await supabase.rpc('rate_rush_start_theme', { p_game: game, p_theme: source.theme })
        : source.kind === 'challenge'
          ? await supabase.rpc('rate_rush_start_challenge', { p_challenge_id: source.challengeId })
          : source.kind === 'list'
            ? await supabase.rpc('rate_rush_start_list', { p_list_id: source.listId })
            : source.kind === 'rerate'
              ? await supabase.rpc('rate_rush_start_rerate', { p_game: game })
              : await supabase.rpc('rate_rush_start', { p_game: game });
  if (error) fail(error, 'Could not start a round.');
  return data && data.id ? normalizeRound(data) : null;
}

export type OpenRateRushRound = RateRushRound & { answered: number };

/** Your unfinished rounds with how far you got (the Play menu's "Resume"). */
export async function fetchOpenRateRushRounds(userId: string): Promise<OpenRateRushRound[]> {
  const { data, error } = await supabase
    .from('rate_rush_rounds')
    .select('*')
    .eq('user_id', userId)
    .is('finished_at', null);
  if (error) fail(error, 'Could not load your rounds.');
  if (data.length === 0) return [];
  const items = await supabase
    .from('rate_rush_round_items')
    .select('round_id')
    .in(
      'round_id',
      data.map((r) => r.id),
    );
  if (items.error) fail(items.error, 'Could not load your rounds.');
  const answered = new Map<string, number>();
  for (const row of items.data) answered.set(row.round_id, (answered.get(row.round_id) ?? 0) + 1);
  return data.map((row) => ({ ...normalizeRound(row), answered: answered.get(row.id) ?? 0 }));
}

export async function fetchRateRushItems(roundId: string): Promise<RateRushItem[]> {
  const { data, error } = await supabase
    .from('rate_rush_round_items')
    .select('*')
    .eq('round_id', roundId)
    .order('answered_at', { ascending: true });
  if (error) fail(error, 'Could not load the round.');
  return data.map((row) => ({ ...row, game_id: Number(row.game_id) }));
}

export type RateRushAnswer = {
  roundId: string;
  gameId: number;
  outcome: RateRushOutcome;
  /** Rated only: in the round's game scale. */
  rating?: StoredRating;
  platformId?: number | null;
};

export async function answerRateRush(answer: RateRushAnswer): Promise<RateRushRound> {
  const { data, error } = await supabase.rpc('rate_rush_answer', {
    p_round_id: answer.roundId,
    p_game_id: answer.gameId,
    p_outcome: answer.outcome,
    p_rating: answer.rating?.numeric ?? null,
    p_rating_input_scale: answer.rating?.inputScale ?? null,
    p_rating_input: answer.rating?.input ?? null,
    p_platform_id: answer.platformId ?? null,
  });
  if (error) fail(error, 'Could not save that answer.');
  return normalizeRound(data);
}

/** Undo the round's latest answer. Returns that game's id, or null when there was nothing to undo. */
export async function undoRateRush(roundId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('rate_rush_undo', { p_round_id: roundId });
  if (error) fail(error, 'Could not undo.');
  return data === null ? null : Number(data);
}

export async function fetchRateRushCrowd(gameIds: readonly number[]): Promise<Map<number, RateRushCrowd>> {
  const out = new Map<number, RateRushCrowd>();
  if (gameIds.length === 0) return out;
  const { data, error } = await supabase.rpc('rate_rush_crowd', { p_game_ids: [...gameIds] });
  if (error) fail(error, 'Could not load the crowd scores.');
  for (const row of data) {
    const gameId = Number(row.game_id);
    out.set(gameId, { gameId, crowd: row.crowd, count: row.crowd_count, source: row.source });
  }
  return out;
}

/** Accepted friends' scores for these games (one per friend per game). */
export async function fetchRateRushFriendScores(gameIds: readonly number[]): Promise<FriendScore[]> {
  if (gameIds.length === 0) return [];
  const { data, error } = await supabase.rpc('rate_rush_friend_ratings', { p_game_ids: [...gameIds] });
  if (error) fail(error, "Could not load your friends' scores.");
  const out: FriendScore[] = [];
  for (const row of data) {
    const rating = reviewRating(row);
    if (!rating) continue;
    out.push({
      gameId: Number(row.game_id),
      userId: row.user_id,
      username: row.username,
      avatarUrl: row.avatar_url,
      numeric: rating.numeric,
      reviewId: row.review_id,
    });
  }
  return out;
}

/** How many games you've skipped ("Didn't play") — Settings. */
export async function countRateRushSkips(userId: string): Promise<number> {
  const { count, error } = await supabase.from('rate_rush_skips').select('game_id', { count: 'exact', head: true }).eq('user_id', userId);
  if (error) fail(error, 'Could not load your skipped games.');
  return count ?? 0;
}

/** Settings → Reset skipped games: every skipped game can come up again. */
export async function resetRateRushSkips(userId: string): Promise<void> {
  const { error } = await supabase.from('rate_rush_skips').delete().eq('user_id', userId);
  if (error) fail(error, 'Could not reset your skipped games.');
}

/** The pinned Home card: ✕ hides it, Settings brings it back. */
export async function setRateRushCardHidden(userId: string, hidden: boolean) {
  const { data, error } = await supabase.from('profiles').update({ rate_rush_card_hidden: hidden }).eq('id', userId).select().single();
  if (error) fail(error, 'Could not save that setting.');
  return data;
}

/** Practice mode (000059): Rate Rush scores stay in Rate Rush, never saved as ratings. */
export async function setRateRushPractice(userId: string, practice: boolean) {
  const { data, error } = await supabase.from('profiles').update({ rate_rush_practice: practice }).eq('id', userId).select().single();
  if (error) fail(error, 'Could not save that setting.');
  return data;
}

// ---- phase 2 (migration 000056) ------------------------------------------------------------

export type RateRushStatus = {
  /** Today (UTC), YYYY-MM-DD. */
  day: string;
  /** Games in today's Daily; 0 while there's none (empty pool). */
  dailySize: number;
  dailyRoundId: string | null;
  dailyGame: RateRushGameId | null;
  dailyAnswered: number;
  dailyFinished: boolean;
  guessed: number;
  guessPoints: number;
  challengesWaiting: number;
  /** Community games friends sent you that you haven't finished (000057). */
  listSendsWaiting: number;
};

/** Today's Daily, your Guess the Crowd progress and challenges waiting (Play menu, Home card). */
export async function fetchRateRushStatus(): Promise<RateRushStatus> {
  const { data, error } = await supabase.rpc('rate_rush_status');
  if (error) fail(error, 'Could not load Rate Rush.');
  const row = data[0];
  if (!row) throw new RateRushError('Could not load Rate Rush.', null);
  return {
    day: row.day,
    dailySize: row.daily_size,
    dailyRoundId: row.daily_round_id,
    dailyGame: row.daily_game,
    dailyAnswered: row.daily_answered,
    dailyFinished: row.daily_finished,
    guessed: row.guessed,
    guessPoints: row.guess_points,
    challengesWaiting: row.challenges_waiting,
    listSendsWaiting: row.list_sends_waiting,
  };
}

export type DailySet = { day: string; gameIds: number[] };

/** Today's Daily set (made by the first player of the day). Null while the pool is empty. */
export async function fetchDailySet(): Promise<DailySet | null> {
  const { data, error } = await supabase.rpc('rate_rush_daily_today');
  if (error) fail(error, "Could not load today's Daily.");
  return data && data.day ? { day: data.day, gameIds: data.game_ids.map(Number) } : null;
}

export type CrowdGuess = {
  gameId: number;
  /** Your guess, 10–100 (½★–5★). */
  guess: number;
  points: number;
  /** The frozen target, 1–100. */
  crowd: number | null;
  crowdCount: number;
  source: 'gamercred' | 'igdb' | null;
};

/** Your guesses for a day, each with its target (visible once guessed). */
export async function fetchMyGuesses(userId: string, day: string): Promise<CrowdGuess[]> {
  const guesses = await supabase.from('rate_rush_guesses').select('game_id, guess, points').eq('user_id', userId).eq('day', day);
  if (guesses.error) fail(guesses.error, 'Could not load your guesses.');
  if (guesses.data.length === 0) return [];
  const targets = await supabase
    .from('rate_rush_daily_targets')
    .select('game_id, crowd, crowd_count, source')
    .eq('day', day)
    .in(
      'game_id',
      guesses.data.map((g) => g.game_id),
    );
  if (targets.error) fail(targets.error, 'Could not load your guesses.');
  const byGame = new Map(targets.data.map((t) => [Number(t.game_id), t]));
  return guesses.data.map((g) => {
    const t = byGame.get(Number(g.game_id));
    return {
      gameId: Number(g.game_id),
      guess: g.guess,
      points: g.points,
      crowd: t?.crowd ?? null,
      crowdCount: t?.crowd_count ?? 0,
      source: t?.source ?? null,
    };
  });
}

/** Lock in a guess (final). Returns the points and the target. */
export async function guessTheCrowd(gameId: number, guess: number): Promise<CrowdGuess> {
  const { data, error } = await supabase.rpc('rate_rush_guess', { p_game_id: gameId, p_guess: guess });
  if (error) fail(error, 'Could not save your guess.');
  const row = data[0];
  if (!row) throw new RateRushError('Could not save your guess.', null);
  return { gameId: Number(row.game_id), guess: row.guess, points: row.points, crowd: row.crowd, crowdCount: row.crowd_count, source: row.source };
}

export type BoardRow = { userId: string; username: string; avatarUrl: string | null; points: number; guessed: number; isMe: boolean };

/** You and your friends' totals for a day (empty until you've guessed every game). */
export async function fetchDailyBoard(day: string): Promise<BoardRow[]> {
  const { data, error } = await supabase.rpc('rate_rush_daily_board', { p_day: day });
  if (error) fail(error, 'Could not load the leaderboard.');
  return data.map((r) => ({ userId: r.user_id, username: r.username, avatarUrl: r.avatar_url, points: r.points, guessed: r.guessed, isMe: r.is_me }));
}

export type RateRushChallenge = {
  id: string;
  direction: 'sent' | 'received';
  otherId: string;
  otherUsername: string;
  otherAvatarUrl: string | null;
  game: RateRushGameId;
  gameIds: number[];
  createdAt: string;
  /** When the friend finished it. */
  playedAt: string | null;
};

export async function fetchRateRushChallenges(): Promise<RateRushChallenge[]> {
  const { data, error } = await supabase.rpc('rate_rush_my_challenges');
  if (error) fail(error, 'Could not load your challenges.');
  return data.map((r) => ({
    id: r.id,
    direction: r.direction,
    otherId: r.other_id,
    otherUsername: r.other_username,
    otherAvatarUrl: r.other_avatar_url,
    game: r.game,
    gameIds: r.game_ids.map(Number),
    createdAt: r.created_at,
    playedAt: r.played_at,
  }));
}

/** Send a finished round to friends. Returns how many it went to. */
export async function sendRateRushChallenge(roundId: string, friendIds: readonly string[]): Promise<number> {
  const { data, error } = await supabase.rpc('rate_rush_send_challenge', { p_round_id: roundId, p_friend_ids: [...friendIds] });
  if (error) fail(error, 'Could not send the challenge.');
  return data;
}

/** Decline (received) or cancel (sent) a challenge. */
export async function deleteRateRushChallenge(id: string): Promise<void> {
  const { error } = await supabase.from('rate_rush_challenges').delete().eq('id', id);
  if (error) fail(error, 'Could not remove the challenge.');
}

export type ChallengeScore = { gameId: number; fromRating: number | null; toRating: number | null };

/** Both players' current scores (1–100) for the challenge's games, in round order. */
export async function fetchChallengeScores(challengeId: string): Promise<ChallengeScore[]> {
  const { data, error } = await supabase.rpc('rate_rush_challenge_scores', { p_challenge_id: challengeId });
  if (error) fail(error, 'Could not load the scores.');
  return data.map((r) => ({ gameId: Number(r.game_id), fromRating: r.from_rating, toRating: r.to_rating }));
}

export type TasteTwin = { userId: string; username: string; avatarUrl: string | null; shared: number; match: number };

export async function fetchTasteTwins(limit = 8): Promise<TasteTwin[]> {
  const { data, error } = await supabase.rpc('rate_rush_taste_twins', { p_limit: limit });
  if (error) fail(error, 'Could not load your taste twins.');
  return data.map((r) => ({ userId: r.user_id, username: r.username, avatarUrl: r.avatar_url, shared: r.shared, match: r.match }));
}

/** Settings → Privacy: show me in other players' taste twins. */
export async function setTasteTwinsVisible(userId: string, visible: boolean) {
  const { data, error } = await supabase.from('profiles').update({ taste_twins_visible: visible }).eq('id', userId).select().single();
  if (error) fail(error, 'Could not save that setting.');
  return data;
}

/** The share of a round, if you shared it. */
export async function fetchRoundShare(userId: string, roundId: string): Promise<string | null> {
  const { data, error } = await supabase.from('rate_rush_shares').select('id').eq('user_id', userId).eq('round_id', roundId).maybeSingle();
  if (error) fail(error, 'Could not load the share.');
  return data?.id ?? null;
}

/** Share to Friends: the server builds the summary from the finished round. */
export async function shareRateRushRound(userId: string, roundId: string): Promise<string> {
  const { data, error } = await supabase.from('rate_rush_shares').insert({ user_id: userId, round_id: roundId }).select('id').single();
  if (error) fail(error, 'Could not share the round.');
  return data.id;
}

export async function unshareRateRushRound(shareId: string): Promise<void> {
  const { error } = await supabase.from('rate_rush_shares').delete().eq('id', shareId);
  if (error) fail(error, 'Could not remove the share.');
}

// ---- Community games (000057) -------------------------------------------------------------------

export type ListGameInfo = {
  game: RateRushGameId;
  gameCount: number;
  /** 1–100 games. */
  playable: boolean;
  /** Games you've answered in this list. */
  answered: number;
  openRoundId: string | null;
  players: number;
};

/** A list's Rate Rush game, size and your progress. Null when you can't see the list. */
export async function fetchListGameInfo(listId: string): Promise<ListGameInfo | null> {
  const { data, error } = await supabase.rpc('rate_rush_list_info', { p_list_id: listId });
  if (error) fail(error, 'Could not load the game.');
  const row = data[0];
  return row
    ? { game: row.game, gameCount: row.game_count, playable: row.playable, answered: row.answered, openRoundId: row.open_round_id, players: row.players }
    : null;
}

export type ListResultRow = {
  gameId: number;
  myOutcome: RateRushOutcome | null;
  myRating: number | null;
  /** Null until you've answered the game. */
  players: number | null;
  average: number | null;
  spread: number | null;
  creatorRating: number | null;
};

export async function fetchListResults(listId: string): Promise<ListResultRow[]> {
  const { data, error } = await supabase.rpc('rate_rush_list_results', { p_list_id: listId });
  if (error) fail(error, 'Could not load the results.');
  return data.map((r) => ({
    gameId: Number(r.game_id),
    myOutcome: r.my_outcome,
    myRating: r.my_rating,
    players: r.players,
    average: r.average === null ? null : Number(r.average),
    spread: r.spread === null ? null : Number(r.spread),
    creatorRating: r.creator_rating,
  }));
}

export type ListPerson = { userId: string; username: string; avatarUrl: string | null; isCreator: boolean; scores: Map<number, number> };

/** The creator and your friends who've played the list, with their scores for the games you've answered. */
export async function fetchListPeople(listId: string): Promise<ListPerson[]> {
  const { data, error } = await supabase.rpc('rate_rush_list_people', { p_list_id: listId });
  if (error) fail(error, "Could not load your friends' scores.");
  const people = new Map<string, ListPerson>();
  for (const r of data) {
    let person = people.get(r.user_id);
    if (!person) {
      person = { userId: r.user_id, username: r.username, avatarUrl: r.avatar_url, isCreator: r.is_creator, scores: new Map() };
      people.set(r.user_id, person);
    }
    person.scores.set(Number(r.game_id), r.rating);
  }
  return [...people.values()];
}

export type ListSend = {
  id: string;
  direction: 'sent' | 'received';
  otherId: string;
  otherUsername: string;
  otherAvatarUrl: string | null;
  listId: string;
  listTitle: string;
  game: RateRushGameId;
  gameCount: number;
  /** The receiver's progress. */
  answered: number;
  createdAt: string;
};

export async function fetchListSends(): Promise<ListSend[]> {
  const { data, error } = await supabase.rpc('rate_rush_my_list_sends');
  if (error) fail(error, 'Could not load games from friends.');
  return data.map((r) => ({
    id: r.id,
    direction: r.direction,
    otherId: r.other_id,
    otherUsername: r.other_username,
    otherAvatarUrl: r.other_avatar_url,
    listId: r.list_id,
    listTitle: r.list_title,
    game: r.game,
    gameCount: r.game_count,
    answered: r.answered,
    createdAt: r.created_at,
  }));
}

/** Send a public list to friends. Returns how many it went to (repeats and non-friends are skipped). */
export async function sendListToFriends(listId: string, friendIds: readonly string[]): Promise<number> {
  const { data, error } = await supabase.rpc('rate_rush_send_list', { p_list_id: listId, p_friend_ids: [...friendIds] });
  if (error) fail(error, 'Could not send the game.');
  return data;
}

/** Decline (received) or cancel (sent). */
export async function deleteListSend(id: string): Promise<void> {
  const { error } = await supabase.from('rate_rush_list_sends').delete().eq('id', id);
  if (error) fail(error, 'Could not remove that.');
}

export type CommunityGame = {
  listId: string;
  title: string;
  ownerId: string;
  ownerUsername: string;
  ownerAvatarUrl: string | null;
  game: RateRushGameId;
  gameCount: number;
  players: number;
  previewGameIds: number[];
  postedAt: string | null;
};

export const COMMUNITY_PAGE = 30;

export async function fetchCommunityGames(sort: 'new' | 'popular', search: string, offset = 0): Promise<CommunityGame[]> {
  const { data, error } = await supabase.rpc('rate_rush_community_games', {
    p_sort: sort,
    p_search: search.trim() || null,
    p_limit: COMMUNITY_PAGE,
    p_offset: offset,
  });
  if (error) fail(error, 'Could not load community games.');
  return data.map((r) => ({
    listId: r.list_id,
    title: r.title,
    ownerId: r.owner_id,
    ownerUsername: r.owner_username,
    ownerAvatarUrl: r.owner_avatar_url,
    game: r.game,
    gameCount: r.game_count,
    players: r.players,
    previewGameIds: r.preview_game_ids.map(Number),
    postedAt: r.posted_at,
  }));
}

export type ListPost = { id: string; caption: string | null; createdAt: string };

/** Your feed post for this list, if you've posted it. */
export async function fetchListPost(userId: string, listId: string): Promise<ListPost | null> {
  const { data, error } = await supabase
    .from('rate_rush_list_posts')
    .select('id, caption, created_at')
    .eq('user_id', userId)
    .eq('list_id', listId)
    .maybeSingle();
  if (error) fail(error, 'Could not load the post.');
  return data ? { id: data.id, caption: data.caption, createdAt: data.created_at } : null;
}

export async function postListGame(userId: string, listId: string, caption: string | null): Promise<void> {
  const { error } = await supabase.from('rate_rush_list_posts').insert({ user_id: userId, list_id: listId, caption });
  if (error) fail(error, 'Could not post the game.');
}

export async function deleteListPost(id: string): Promise<void> {
  const { error } = await supabase.from('rate_rush_list_posts').delete().eq('id', id);
  if (error) fail(error, 'Could not take the post down.');
}

// ---- Badges (000058) ----------------------------------------------------------------------------

export type EarnedBadge = { badge: RateRushBadgeId; earnedAt: string };

export async function fetchRateRushBadges(userId: string): Promise<EarnedBadge[]> {
  const { data, error } = await supabase.from('rate_rush_badges').select('badge, earned_at').eq('user_id', userId).order('earned_at');
  if (error) fail(error, 'Could not load badges.');
  return data.map((b) => ({ badge: b.badge, earnedAt: b.earned_at }));
}

export async function fetchBadgeProgress(): Promise<{ rated: number; generations: number }> {
  const { data, error } = await supabase.rpc('rate_rush_badge_progress');
  if (error) fail(error, 'Could not load badge progress.');
  return data[0] ?? { rated: 0, generations: 0 };
}
