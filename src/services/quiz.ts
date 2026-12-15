/**
 * The quiz games (migration 000062): Zoom Out, Studio Match, Platform
 * Detective, Odd One Out, Timeline and Series Order; and the Industry quizzes
 * (000066), whose questions each carry their `type` (the mix has all seven). quiz_start deals a
 * round, quiz_answer scores one question on the server and only then hands
 * back the answer (`reveal`), quiz_hint is Zoom Out's "zoom out".
 */
import { z } from 'zod';

import type { Json, QuizKind } from '@/types/database.types';

import { RateRushError } from './rateRush';
import { supabase } from './supabase';

function fail(error: { message: string; code?: string }, fallback: string): never {
  throw new RateRushError(error.message || fallback, error.code ?? null);
}

const id = z.coerce.number().int().positive();
const gameRef = z.object({ id, name: z.string() });
export type QuizGameRef = z.infer<typeof gameRef>;

const year = z.number().nullable();
/** Tier Ladder's answers (000070). */
const ladderMove = z.enum(['higher', 'same', 'lower']);
export type LadderMove = z.infer<typeof ladderMove>;
const gameOrNull = z.number().int().positive().nullable();
const industryQuestion = z.discriminatedUnion('type', [
  z.object({ type: z.literal('owner'), studio: z.string(), known_for: z.string().nullable(), choices: z.array(z.string()) }),
  z.object({ type: z.literal('engine'), game: id, name: z.string(), year, choices: z.array(z.string()) }),
  z.object({ type: z.literal('country'), studio: z.string(), game: id, name: z.string(), year, choices: z.array(z.string()) }),
  z.object({ type: z.literal('first'), game: id, name: z.string(), year, choices: z.array(id) }),
  z.object({ type: z.literal('devpub'), game: id, name: z.string(), year, choices: z.array(z.string()) }),
  z.object({
    type: z.literal('sales'),
    kind: z.enum(['game', 'console']),
    items: z.array(z.object({ name: z.string(), year, game: gameOrNull })),
    choices: z.array(z.string()),
  }),
  z.object({ type: z.literal('credits'), role: z.enum(['composer', 'director']), game: gameOrNull, name: z.string(), year, choices: z.array(z.string()) }),
]);
export type IndustryQuestion = z.infer<typeof industryQuestion>;

/** What an Industry question hands back once answered (the fields its type uses). */
const industryReveal = z.object({
  answers: z.array(z.union([z.string(), z.number()])).optional(),
  roles: z.object({ dev: z.array(z.string()), pub: z.array(z.string()) }).optional(),
  chain: z.string().optional(),
  since: z.number().nullable().optional(),
  later: z.array(id).optional(),
  figures: z.array(z.object({ name: z.string(), millions: z.coerce.number() })).optional(),
  role: z.string().optional(),
});
export type IndustryReveal = z.infer<typeof industryReveal>;

const questionSchemas = {
  zoom: z.object({ cover: z.string(), fx: z.coerce.number(), fy: z.coerce.number(), choices: z.array(gameRef) }),
  studio: z.object({ game: id, name: z.string(), year: z.number().nullable(), choices: z.array(z.string()) }),
  platform: z.object({ game: id, name: z.string(), year: z.number().nullable(), choices: z.array(id) }),
  odd: z.object({ games: z.array(gameRef) }),
  timeline: z.object({ games: z.array(gameRef) }),
  series: z.object({ series: z.string(), games: z.array(gameRef) }),
  owner: industryQuestion,
  engine: industryQuestion,
  country: industryQuestion,
  first: industryQuestion,
  devpub: industryQuestion,
  sales: industryQuestion,
  credits: industryQuestion,
  industry: industryQuestion,
  // Tier quizzes (000070). Only Tier Ladder's first card shows its starting tier.
  odd_tier: z.object({ games: z.array(gameRef), choices: z.array(id) }),
  ladder: z.object({
    from: gameRef,
    game: gameRef,
    choices: z.array(ladderMove),
    from_tier: z.number().int().optional(),
    from_crowd: z.coerce.number().optional(),
  }),
} as const;

const revealSchemas = {
  zoom: z.object({ id, name: z.string() }),
  studio: z.object({ developers: z.array(z.string()) }),
  platform: z.object({ launch: z.array(id) }),
  odd: z.object({ odd: id, link: z.string() }),
  timeline: z.object({ order: z.array(id), years: z.array(z.number()) }),
  series: z.object({ order: z.array(id), years: z.array(z.number()) }),
  owner: industryReveal,
  engine: industryReveal,
  country: industryReveal,
  first: industryReveal,
  devpub: industryReveal,
  sales: industryReveal,
  credits: industryReveal,
  industry: industryReveal,
  odd_tier: z.object({ answers: z.array(id), tier: z.number().int(), odd_tier: z.number().int() }),
  ladder: z.object({ answers: z.array(ladderMove), tier: z.number().int(), crowd: z.coerce.number() }),
} as const;

export type QuizQuestion<K extends QuizKind = QuizKind> = z.infer<(typeof questionSchemas)[K]>;
export type QuizReveal<K extends QuizKind = QuizKind> = z.infer<(typeof revealSchemas)[K]>;

export type QuizRound = {
  id: string;
  kind: QuizKind;
  questions: QuizQuestion[];
  score: number;
  finishedAt: string | null;
};

export type QuizAnswer = {
  q: number;
  hints: number;
  answer: Json | null;
  reveal: QuizReveal | null;
  correct: boolean | null;
  points: number | null;
  answeredAt: string | null;
};

export type QuizStatus = {
  kind: QuizKind;
  best: number;
  lastScore: number | null;
  played: number;
  openAnswered: number;
  openTotal: number | null;
};

type RoundRow = { id: string; kind: QuizKind; questions: Json; score: number; finished_at: string | null };
type AnswerRow = {
  q: number;
  hints: number;
  answer: Json | null;
  reveal: Json | null;
  correct: boolean | null;
  points: number | null;
  answered_at: string | null;
};

export function parseRound(row: RoundRow): QuizRound {
  const schema = questionSchemas[row.kind];
  return {
    id: row.id,
    kind: row.kind,
    questions: z.array(schema as z.ZodType<QuizQuestion>).parse(row.questions),
    score: row.score,
    finishedAt: row.finished_at,
  };
}

export function parseAnswer(kind: QuizKind, row: AnswerRow): QuizAnswer {
  return {
    q: row.q,
    hints: row.hints,
    answer: row.answer,
    reveal: row.reveal === null ? null : (revealSchemas[kind] as z.ZodType<QuizReveal>).parse(row.reveal),
    correct: row.correct,
    points: row.points,
    answeredAt: row.answered_at,
  };
}

/** Your open round of this quiz, or a new one. Null when there aren't enough games for it yet. */
export async function startQuiz(kind: QuizKind): Promise<QuizRound | null> {
  const { data, error } = await supabase.rpc('quiz_start', { p_kind: kind });
  if (error) fail(error, 'Could not start the quiz.');
  return data && data.id ? parseRound(data) : null;
}

export async function fetchQuizAnswers(round: Pick<QuizRound, 'id' | 'kind'>): Promise<QuizAnswer[]> {
  const { data, error } = await supabase
    .from('quiz_answers')
    .select('q, hints, answer, reveal, correct, points, answered_at')
    .eq('round_id', round.id)
    .order('q');
  if (error) fail(error, 'Could not load your answers.');
  return (data ?? []).map((row) => parseAnswer(round.kind, row));
}

/** Zoom Out: one step further out (costs 25 points of that question). */
export async function quizHint(round: Pick<QuizRound, 'id' | 'kind'>, q: number): Promise<QuizAnswer> {
  const { data, error } = await supabase.rpc('quiz_hint', { p_round_id: round.id, p_q: q });
  if (error) fail(error, 'Could not zoom out.');
  return parseAnswer(round.kind, data);
}

/** Final: scored on the server; the answer comes back in `reveal`. */
export async function answerQuiz(round: Pick<QuizRound, 'id' | 'kind'>, q: number, answer: Json): Promise<QuizAnswer> {
  const { data, error } = await supabase.rpc('quiz_answer', { p_round_id: round.id, p_q: q, p_answer: answer });
  if (error) fail(error, 'Could not save that answer.');
  return parseAnswer(round.kind, data);
}

export async function fetchQuizStatus(): Promise<QuizStatus[]> {
  const { data, error } = await supabase.rpc('quiz_status');
  if (error) fail(error, 'Could not load your quizzes.');
  return (data ?? []).map((r) => ({
    kind: r.kind,
    best: r.best,
    lastScore: r.last_score,
    played: r.played,
    openAnswered: r.open_answered,
    openTotal: r.open_total,
  }));
}
