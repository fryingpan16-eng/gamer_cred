/**
 * Play: Higher or Lower, Guess the Friend and Year Guess (migration 000061).
 * Every move goes through a security-definer function that scores it; the
 * player only reads their own rows. Re-rate is a Rate Rush round (rateRush.ts).
 */
import type { Database, YearGuessMode } from '@/types/database.types';
import type { StoredRating } from '@/utils/rating';

import { RateRushError } from './rateRush';
import { supabase } from './supabase';

type Tables = Database['public']['Tables'];
export type HolRun = Tables['rate_rush_hol_runs']['Row'];
export type FriendRound = Tables['rate_rush_friend_rounds']['Row'];
export type YearRound = Tables['rate_rush_year_rounds']['Row'];

function fail(error: { message: string; code?: string }, fallback: string): never {
  throw new RateRushError(error.message || fallback, error.code ?? null);
}
const ids = (xs: readonly (number | string)[]) => xs.map(Number);

export type MoreStatus = {
  rerateReady: number;
  holBest: number;
  holBestToday: number;
  holOpen: boolean;
  yearBest: number;
  generationBest: number;
};

/** The Play tab's tiles: Re-rate games waiting, bests. */
export async function fetchMoreStatus(): Promise<MoreStatus> {
  const { data, error } = await supabase.rpc('rate_rush_more_status');
  if (error) fail(error, 'Could not load your games.');
  const r = data[0];
  return {
    rerateReady: r?.rerate_ready ?? 0,
    holBest: r?.hol_best ?? 0,
    holBestToday: r?.hol_best_today ?? 0,
    holOpen: r?.hol_open ?? false,
    yearBest: r?.year_best ?? 0,
    generationBest: r?.generation_best ?? 0,
  };
}

// ---- Higher or Lower ----------------------------------------------------------------------------

const normalizeRun = (r: HolRun): HolRun => ({
  ...r,
  current_game: Number(r.current_game),
  next_game: r.next_game === null ? null : Number(r.next_game),
  seen: ids(r.seen),
});

/** Your run in progress, or a new one. Null while there's no pool yet. */
export async function startHolRun(): Promise<HolRun | null> {
  const { data, error } = await supabase.rpc('rate_rush_hol_start');
  if (error) fail(error, 'Could not start a run.');
  return data && data.id ? normalizeRun(data) : null;
}

export type HolGuess = { correct: boolean; revealedGame: number; revealedCrowd: number | null; run: HolRun };

export async function guessHigherOrLower(runId: string, higher: boolean): Promise<HolGuess> {
  const { data, error } = await supabase.rpc('rate_rush_hol_guess', { p_run_id: runId, p_higher: higher });
  if (error) fail(error, 'Could not check that.');
  const r = data[0];
  if (!r) throw new RateRushError('Could not check that.', null);
  return { correct: r.correct, revealedGame: Number(r.revealed_game), revealedCrowd: r.revealed_crowd, run: normalizeRun(r.run) };
}

export type HolBoardRow = { userId: string; username: string; avatarUrl: string | null; bestToday: number; bestEver: number; isMe: boolean };

export async function fetchHolBoard(): Promise<HolBoardRow[]> {
  const { data, error } = await supabase.rpc('rate_rush_hol_board');
  if (error) fail(error, 'Could not load the scores.');
  return data.map((r) => ({
    userId: r.user_id,
    username: r.username,
    avatarUrl: r.avatar_url,
    bestToday: r.best_today,
    bestEver: r.best_ever,
    isMe: r.is_me,
  }));
}

// ---- Guess the Friend ---------------------------------------------------------------------------

/** Your open round with this friend, or a new one (null when they've rated nothing). Friends only. */
export async function startFriendRound(friendId: string): Promise<FriendRound | null> {
  const { data, error } = await supabase.rpc('rate_rush_friend_start', { p_friend_id: friendId });
  if (error) fail(error, 'Could not start a round.');
  return data && data.id ? { ...data, game_ids: ids(data.game_ids) } : null;
}

export type FriendGuess = { gameId: number; guess: number; actual: StoredRating | null; points: number };

const toFriendGuess = (r: Tables['rate_rush_friend_guesses']['Row']): FriendGuess => ({
  gameId: Number(r.game_id),
  guess: r.guess,
  actual: r.actual !== null && r.actual_scale && r.actual_input ? { numeric: r.actual, inputScale: r.actual_scale, input: r.actual_input } : null,
  points: r.points,
});

export async function fetchFriendGuesses(roundId: string): Promise<FriendGuess[]> {
  const { data, error } = await supabase.from('rate_rush_friend_guesses').select('*').eq('round_id', roundId).order('guessed_at');
  if (error) fail(error, 'Could not load your guesses.');
  return data.map(toFriendGuess);
}

/** Guess one game (final): ½–5 stars as 10–100. */
export async function guessFriendRating(roundId: string, gameId: number, guess: number): Promise<FriendGuess> {
  const { data, error } = await supabase.rpc('rate_rush_friend_guess', { p_round_id: roundId, p_game_id: gameId, p_guess: guess });
  if (error) fail(error, 'Could not save that guess.');
  return toFriendGuess(data);
}

// ---- Year Guess ------------------------------------------------------------------------------------

export async function startYearRound(mode: YearGuessMode): Promise<YearRound | null> {
  const { data, error } = await supabase.rpc('rate_rush_year_start', { p_mode: mode });
  if (error) fail(error, 'Could not start a round.');
  return data && data.id ? { ...data, game_ids: ids(data.game_ids) } : null;
}

export type YearGuess = { gameId: number; guess: string; actual: string | null; points: number };

const toYearGuess = (r: Tables['rate_rush_year_guesses']['Row']): YearGuess => ({
  gameId: Number(r.game_id),
  guess: r.guess,
  actual: r.actual,
  points: r.points,
});

export async function fetchYearGuesses(roundId: string): Promise<YearGuess[]> {
  const { data, error } = await supabase.from('rate_rush_year_guesses').select('*').eq('round_id', roundId).order('guessed_at');
  if (error) fail(error, 'Could not load your guesses.');
  return data.map(toYearGuess);
}

export async function guessYear(roundId: string, gameId: number, guess: string): Promise<YearGuess> {
  const { data, error } = await supabase.rpc('rate_rush_year_guess', { p_round_id: roundId, p_game_id: gameId, p_guess: guess });
  if (error) fail(error, 'Could not save that guess.');
  return toYearGuess(data);
}
