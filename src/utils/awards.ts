/**
 * Awards Night (migration 000064): ceremonies, question wording and labels.
 * Pure, so it is unit-tested.
 */
import type { AwardShow } from '@/types/database.types';

/** A ceremony (show + year), or the All-time mix. */
export type Ceremony = { show: AwardShow; year: number } | 'mix';

export const AWARD_SHOWS: readonly { id: AwardShow; name: string; years: string }[] = [
  { id: 'tga', name: 'The Game Awards', years: '2014 on' },
  { id: 'spike', name: 'Spike Video Game Awards', years: '2003–2013' },
];

/** The show's name as it was that year (Spike's last show was VGX). */
export function showName(show: AwardShow, year?: number | null): string {
  if (show === 'spike') return year === 2013 ? 'VGX' : 'Spike Video Game Awards';
  return 'The Game Awards';
}

export function ceremonyName(ceremony: Ceremony): string {
  return ceremony === 'mix' ? 'All-time mix' : `${showName(ceremony.show, ceremony.year)} ${ceremony.year}`;
}

/** The route parameter: 'mix', 'tga-2018', 'spike-2007'. */
export function ceremonyParam(ceremony: Ceremony): string {
  return ceremony === 'mix' ? 'mix' : `${ceremony.show}-${ceremony.year}`;
}

export function parseCeremony(value: unknown): Ceremony | null {
  if (value === 'mix') return 'mix';
  if (typeof value !== 'string') return null;
  const m = /^(tga|spike)-(\d{4})$/.exec(value);
  if (!m) return null;
  const year = Number(m[2]);
  return year >= 2000 && year <= 2100 ? { show: m[1] as AwardShow, year } : null;
}

export type AwardQuestionType = 'nominee' | 'winner' | 'snub' | 'year';

/** What a question asks. The ceremony's Game of the Year winner gets its envelope moment. */
export function awardPrompt(q: { type: AwardQuestionType; category: string; show: AwardShow; game?: { name: string } }): string {
  switch (q.type) {
    case 'nominee':
      return `Which of these was nominated for ${q.category}?`;
    case 'winner':
      return q.category === 'Game of the Year' ? 'And the Game of the Year goes to…' : `Which of these nominees won ${q.category}?`;
    case 'snub':
      return `Which of these was NOT nominated for ${q.category}?`;
    case 'year':
      return `In which year did ${q.game?.name ?? 'it'} win ${q.category} at ${q.show === 'spike' ? 'the ' : ''}${showName(q.show)}?`;
  }
}

/** "Best Role Playing" → "Best Role Playing"; the line in the results. */
export function awardResultLine(q: { type: AwardQuestionType; category: string; year?: number; game?: { name: string } }): string {
  if (q.type === 'year') return `${q.game?.name ?? 'Which year'} · ${q.category}`;
  return q.year ? `${q.category} ${q.year}` : q.category;
}

export function awardsVerdict(score: number, questions: number): string {
  const share = questions > 0 ? score / (questions * 100) : 0;
  if (share >= 0.9) return 'Hall of Famer';
  if (share >= 0.7) return 'Front row seat';
  if (share >= 0.5) return 'Nominated';
  if (share >= 0.3) return 'Honourable mention';
  return 'Snubbed';
}
