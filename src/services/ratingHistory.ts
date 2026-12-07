/**
 * Rating history (migration 000060): every score a player gave a game, one
 * per day, written by a trigger on game_ratings. Reads go through RLS, which
 * applies the player's rating_history_visibility (private / friends / public).
 */
import type { Database, RatingHistoryVisibility } from '@/types/database.types';
import type { StoredRating } from '@/utils/rating';

import { supabase } from './supabase';

export type RatingHistoryEntry = { day: string; ratedAt: string; rating: StoredRating };

type Scale = Database['public']['Enums']['rating_scale'];
const stored = (numeric: number, inputScale: Scale, input: string): StoredRating => ({ numeric, inputScale, input });

/** One player's entries for one game, oldest first (empty when hidden from you). */
export async function fetchGameRatingHistory(userId: string, gameId: number): Promise<RatingHistoryEntry[]> {
  const { data, error } = await supabase
    .from('rating_history')
    .select('rated_day, rated_at, rating, rating_input_scale, rating_input')
    .eq('user_id', userId)
    .eq('game_id', gameId)
    .order('rated_day', { ascending: true });
  if (error) throw new Error(error.message || 'Could not load the rating history.');
  return data.map((r) => ({ day: r.rated_day, ratedAt: r.rated_at, rating: stored(r.rating, r.rating_input_scale, r.rating_input) }));
}

export type RatingChange = {
  gameId: number;
  entries: number;
  first: StoredRating;
  firstAt: string;
  last: StoredRating;
  lastAt: string;
};

/** Games whose score changed: first and latest, newest change first. */
export async function fetchRatingChanges(userId: string, limit = 50): Promise<RatingChange[]> {
  const { data, error } = await supabase.rpc('rating_history_changes', { p_user_id: userId, p_limit: limit });
  if (error) throw new Error(error.message || 'Could not load the rating history.');
  return data.map((r) => ({
    gameId: Number(r.game_id),
    entries: r.entries,
    first: stored(r.first_rating, r.first_input_scale, r.first_input),
    firstAt: r.first_at,
    last: stored(r.last_rating, r.last_input_scale, r.last_input),
    lastAt: r.last_at,
  }));
}

export type RatingYear = { year: number; ratings: number; average: number };

/** Scores by the year they were given. */
export async function fetchRatingsByYear(userId: string): Promise<RatingYear[]> {
  const { data, error } = await supabase.rpc('rating_history_by_year', { p_user_id: userId });
  if (error) throw new Error(error.message || 'Could not load the rating history.');
  return data.map((r) => ({ year: r.year, ratings: r.ratings, average: Number(r.average) }));
}

/** Settings → Privacy: who can see your rating history. */
export async function updateRatingHistoryVisibility(userId: string, visibility: RatingHistoryVisibility) {
  const { data, error } = await supabase.from('profiles').update({ rating_history_visibility: visibility }).eq('id', userId).select().single();
  if (error) throw new Error(error.message || 'Could not save that setting.');
  return data;
}
