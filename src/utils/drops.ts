/**
 * Dropped games (migration 000068): the reasons and "how far" choices offered
 * when dropping a game, and the short tag shown under a dropped game's cover.
 * The keys match the SQL checks on public.game_drops.
 */
import type { DropProgress, DropReason, NowPlaying, NowPlayingSlot } from '@/types/database.types';

export const DROP_REASONS: readonly { id: DropReason; label: string }[] = [
  { id: 'lost_interest', label: 'Lost interest' },
  { id: 'too_hard', label: 'Too hard' },
  { id: 'buggy', label: 'Too buggy' },
  { id: 'no_time', label: 'No time' },
  { id: 'not_for_me', label: 'Not for me' },
];

export const DROP_PROGRESS: readonly { id: DropProgress; label: string }[] = [
  { id: 'just_started', label: 'Just started' },
  { id: 'partway', label: 'Partway' },
  { id: 'nearly_done', label: 'Nearly done' },
];

const reasonLabel = (id: DropReason | null) => DROP_REASONS.find((r) => r.id === id)?.label ?? null;
const progressLabel = (id: DropProgress | null) => DROP_PROGRESS.find((p) => p.id === id)?.label ?? null;

/** "Too hard · Partway", either part alone, or "Dropped" when neither was given. */
export function dropTag(reason: DropReason | null, progress: DropProgress | null): string {
  return [reasonLabel(reason), progressLabel(progress)].filter(Boolean).join(' · ') || 'Dropped';
}

const SLOTS: readonly NowPlayingSlot[] = [1, 2, 3, 4];

/** The first free Now Playing slot ("Pick up" goes there), or null when all four are taken. */
export function firstFreeSlot(rows: readonly Pick<NowPlaying, 'slot_index'>[]): NowPlayingSlot | null {
  const taken = new Set(rows.map((r) => r.slot_index));
  return SLOTS.find((s) => !taken.has(s)) ?? null;
}
