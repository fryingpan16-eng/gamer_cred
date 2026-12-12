/**
 * Dropped games (migration 000068). Dropping goes through drop_game (frees the
 * Now Playing slot in the same step); putting the game back into Now Playing
 * clears the drop (database trigger). Visible like Now Playing.
 */
import type { PostgrestError } from '@supabase/supabase-js';

import type { DropProgress, DropReason, GameDrop, NowPlayingSlot } from '@/types/database.types';

import { supabase } from './supabase';

function fail(error: PostgrestError, fallback: string): never {
  throw new Error(error.message || fallback);
}

export const DROPS_MAX = 200;

/** A player's dropped games, newest first (empty when their Now Playing is hidden from you). */
export async function fetchDrops(userId: string): Promise<GameDrop[]> {
  const { data, error } = await supabase
    .from('game_drops')
    .select('*')
    .eq('user_id', userId)
    .order('dropped_at', { ascending: false })
    .limit(DROPS_MAX);
  if (error) fail(error, 'Could not load dropped games.');
  return data.map((r) => ({ ...r, game_id: Number(r.game_id) }));
}

export type DropGameInput = {
  slot: NowPlayingSlot;
  reason: DropReason | null;
  progress: DropProgress | null;
  leaveBacklog: boolean;
};

/** Drops the slot's game: records it and frees the slot. Returns the game id. */
export async function dropGame({ slot, reason, progress, leaveBacklog }: DropGameInput): Promise<number> {
  const { data, error } = await supabase.rpc('drop_game', {
    p_slot: slot,
    p_reason: reason,
    p_progress: progress,
    p_leave_backlog: leaveBacklog,
  });
  if (error) fail(error, 'Could not drop the game.');
  return Number(data);
}

/** Takes a game off your Dropped list (without playing it again). */
export async function forgetDrop(userId: string, gameId: number): Promise<void> {
  const { error } = await supabase.from('game_drops').delete().eq('user_id', userId).eq('game_id', gameId);
  if (error) fail(error, 'Could not remove it from your dropped games.');
}
