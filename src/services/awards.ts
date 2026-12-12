/**
 * Awards Night (migration 000064): awards_start deals a round (a ceremony or
 * the All-time mix), awards_answer scores one question on the server and only
 * then hands back the answer (`reveal`). igdb-proxy's `awards` action matches
 * new nominees to games first.
 */
import { z } from 'zod';

import type { AwardShow } from '@/types/database.types';
import type { AwardsMatchResponse } from '@/types/igdb';
import type { Ceremony } from '@/utils/awards';

import { invokeProxy } from './igdb';
import { RateRushError } from './rateRush';
import { supabase } from './supabase';

function fail(error: { message: string; code?: string }, fallback: string): never {
  throw new RateRushError(error.message || fallback, error.code ?? null);
}

const id = z.coerce.number().int().positive();
const show = z.enum(['tga', 'spike']);
const gameRef = z.object({ id, name: z.string() });
export type AwardGameRef = z.infer<typeof gameRef>;

const questionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('nominee'), show, year: z.number(), category: z.string(), choices: z.array(gameRef) }),
  z.object({ type: z.literal('winner'), show, year: z.number(), category: z.string(), choices: z.array(gameRef) }),
  z.object({ type: z.literal('snub'), show, year: z.number(), category: z.string(), choices: z.array(gameRef) }),
  z.object({ type: z.literal('year'), show, category: z.string(), game: gameRef, choices: z.array(z.number().int()) }),
]);
export type AwardQuestion = z.infer<typeof questionSchema>;

const revealSchema = z.object({
  answer: z.coerce.number(),
  nominees: z.array(z.object({ name: z.string(), won: z.boolean() })).optional(),
  years: z.array(z.number().int()).optional(),
});
export type AwardReveal = z.infer<typeof revealSchema>;

export type AwardsRound = { id: string; show: AwardShow | null; year: number | null; questions: AwardQuestion[]; score: number; finishedAt: string | null };
export type AwardsAnswer = { q: number; answer: number; reveal: AwardReveal; correct: boolean; points: number };
export type CeremonyStatus = {
  ceremony: Ceremony;
  categories: number | null;
  hasWinners: boolean;
  best: number;
  played: number;
  openAnswered: number;
  openTotal: number | null;
};

type RoundRow = { id: string; show: AwardShow | null; year: number | null; questions: unknown; score: number; finished_at: string | null };
type AnswerRow = { q: number; answer: number; reveal: unknown; correct: boolean; points: number };

export function parseAwardsRound(row: RoundRow): AwardsRound {
  return {
    id: row.id,
    show: row.show,
    year: row.year,
    questions: z.array(questionSchema).parse(row.questions),
    score: row.score,
    finishedAt: row.finished_at,
  };
}

export function parseAwardsAnswer(row: AnswerRow): AwardsAnswer {
  return { q: row.q, answer: Number(row.answer), reveal: revealSchema.parse(row.reveal), correct: row.correct, points: row.points };
}

/** Match nominees added since the last visit to games (quick when there's nothing new). */
export function matchAwardGames(): Promise<AwardsMatchResponse> {
  return invokeProxy<AwardsMatchResponse>({ action: 'awards', entity_type: 'games' });
}

export async function fetchCeremonies(): Promise<CeremonyStatus[]> {
  const { data, error } = await supabase.rpc('awards_ceremonies');
  if (error) fail(error, 'Could not load the ceremonies.');
  return (data ?? []).map((r) => ({
    ceremony: r.show && r.year ? { show: r.show, year: r.year } : 'mix',
    categories: r.categories,
    hasWinners: r.has_winners ?? true,
    best: r.best,
    played: r.played,
    openAnswered: r.open_answered,
    openTotal: r.open_total,
  }));
}

/** Your open round of this ceremony, or a new one (ending any other open round). Null when it isn't ready. */
export async function startAwards(ceremony: Ceremony): Promise<AwardsRound | null> {
  const args = ceremony === 'mix' ? { p_show: null, p_year: null } : { p_show: ceremony.show, p_year: ceremony.year };
  const { data, error } = await supabase.rpc('awards_start', args);
  if (error) fail(error, 'Could not start the round.');
  return data && data.id ? parseAwardsRound(data) : null;
}

export async function fetchAwardsAnswers(roundId: string): Promise<AwardsAnswer[]> {
  const { data, error } = await supabase
    .from('awards_answers')
    .select('q, answer, reveal, correct, points')
    .eq('round_id', roundId)
    .order('q');
  if (error) fail(error, 'Could not load your answers.');
  return (data ?? []).map(parseAwardsAnswer);
}

/** Final: scored on the server; the answer comes back in `reveal`. */
export async function answerAwards(roundId: string, q: number, answer: number): Promise<AwardsAnswer> {
  const { data, error } = await supabase.rpc('awards_answer', { p_round_id: roundId, p_q: q, p_answer: answer });
  if (error) fail(error, 'Could not save that answer.');
  return parseAwardsAnswer(data);
}
