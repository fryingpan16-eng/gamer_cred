/**
 * Tier Drop (migration 000070): put 8 games on an F–S tier list, scored
 * against the crowd's tiers. tier_drop_start hands out today's Daily board
 * (the same for everyone) or a practice board; tier_drop_submit places every
 * game at once (final) and only then returns the answers.
 */
import type { TierDropKind } from '@/types/database.types';

import { RateRushError } from './rateRush';
import { supabase } from './supabase';

function fail(error: { message: string; code?: string }, fallback: string): never {
  throw new RateRushError(error.message || fallback, error.code ?? null);
}

export type TierDropBoard = {
  id: string;
  kind: TierDropKind;
  day: string;
  gameIds: number[];
  /** Your tiers (rank 1 F … 7 S), in gameIds order, once placed. */
  placements: number[] | null;
  /** The crowd's tiers and numbers, once placed. */
  tiers: number[] | null;
  crowds: number[] | null;
  points: number[] | null;
  score: number;
  finishedAt: string | null;
};

export type TierDropStatus = {
  dailyStarted: boolean;
  dailyScore: number | null;
  dailyDone: boolean;
  practiceOpen: boolean;
  practiceBest: number;
  practicePlayed: number;
};

export type TierDropBoardRow = { userId: string; username: string; avatarUrl: string | null; score: number; isMe: boolean };

type Row = {
  id: string;
  kind: TierDropKind;
  day: string;
  game_ids: number[];
  placements: number[] | null;
  tiers: number[] | null;
  crowds: number[] | null;
  points: number[] | null;
  score: number;
  finished_at: string | null;
};

const nums = (a: readonly (number | string)[] | null) => (a === null ? null : a.map(Number));

export function parseTierDropBoard(row: Row): TierDropBoard {
  return {
    id: row.id,
    kind: row.kind,
    day: row.day,
    gameIds: nums(row.game_ids)!,
    placements: nums(row.placements),
    tiers: nums(row.tiers),
    crowds: nums(row.crowds),
    points: nums(row.points),
    score: row.score,
    finishedAt: row.finished_at,
  };
}

/** Today's Daily board or your practice board (open, or a new one). Null when there aren't enough games yet. */
export async function startTierDrop(kind: TierDropKind): Promise<TierDropBoard | null> {
  const { data, error } = await supabase.rpc('tier_drop_start', { p_kind: kind });
  if (error) fail(error, 'Could not deal the board.');
  return data && data.id ? parseTierDropBoard(data) : null;
}

/** Place every game (final). The board comes back with the crowd's tiers and your points. */
export async function submitTierDrop(boardId: string, placements: number[]): Promise<TierDropBoard> {
  const { data, error } = await supabase.rpc('tier_drop_submit', { p_board_id: boardId, p_placements: placements });
  if (error) fail(error, 'Could not lock in your tier list.');
  return parseTierDropBoard(data);
}

/** You and your friends' Daily scores; empty until you've placed today's board. */
export async function fetchTierDropLeaderboard(day: string): Promise<TierDropBoardRow[]> {
  const { data, error } = await supabase.rpc('tier_drop_daily_board', { p_day: day });
  if (error) fail(error, 'Could not load the leaderboard.');
  return (data ?? []).map((r) => ({ userId: r.user_id, username: r.username, avatarUrl: r.avatar_url, score: r.score, isMe: r.is_me }));
}

export async function fetchTierDropStatus(): Promise<TierDropStatus | null> {
  const { data, error } = await supabase.rpc('tier_drop_status');
  if (error) fail(error, 'Could not load Tier Drop.');
  const r = data?.[0];
  if (!r) return null;
  return {
    dailyStarted: r.daily_started,
    dailyScore: r.daily_score,
    dailyDone: r.daily_done,
    practiceOpen: r.practice_open,
    practiceBest: r.practice_best,
    practicePlayed: r.practice_played,
  };
}
