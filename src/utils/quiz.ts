import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { QuizKind } from '@/types/database.types';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type QuizInfo = { id: QuizKind; name: string; blurb: string; how: string; icon: IconName };

/** The quiz games (migration 000062), in Play tab order. */
export const QUIZZES: readonly QuizInfo[] = [
  {
    id: 'zoom',
    name: 'Zoom Out',
    blurb: 'Name the game from a close-up of its cover.',
    how: 'Each zoom out costs 25 of the 100 points.',
    icon: 'magnify-minus-outline',
  },
  { id: 'studio', name: 'Studio Match', blurb: 'Which studio made it?', how: '100 points for the right studio.', icon: 'domain' },
  {
    id: 'platform',
    name: 'Platform Detective',
    blurb: 'Which consoles did it launch on? Pick all that apply.',
    how: 'Points for each right console, minus one for each wrong pick.',
    icon: 'controller-classic-outline',
  },
  {
    id: 'odd',
    name: 'Odd One Out',
    blurb: 'Three share a studio, a series or a year. Spot the one that doesn’t.',
    how: '100 points for the odd one out.',
    icon: 'cards-outline',
  },
  {
    id: 'timeline',
    name: 'Timeline',
    blurb: 'Put five games in release order, oldest first.',
    how: 'Points for every pair in the right order.',
    icon: 'timeline-clock-outline',
  },
  {
    id: 'series',
    name: 'Series Order',
    blurb: 'Put a series in release order, oldest first.',
    how: 'Points for every pair in the right order.',
    icon: 'sort-numeric-ascending',
  },
];

/** The Industry quizzes (migration 000066), in their own Play tab panel. */
export const INDUSTRY_QUIZZES: readonly QuizInfo[] = [
  {
    id: 'owner',
    name: 'Who Owns Them Now?',
    blurb: 'Studios get bought and sold. Who owns this one today?',
    how: '100 points for the owner.',
    icon: 'office-building-outline',
  },
  { id: 'engine', name: 'Engine Room', blurb: 'Which engine was this game built on?', how: '100 points for the engine.', icon: 'engine-outline' },
  { id: 'country', name: 'Made Where?', blurb: 'Which country is this studio from?', how: '100 points for the country.', icon: 'earth' },
  {
    id: 'first',
    name: 'First Out',
    blurb: 'It came out on all of these. Which one got it first?',
    how: '100 points for a console it launched on.',
    icon: 'flag-checkered',
  },
  {
    id: 'devpub',
    name: 'Dev or Publisher',
    blurb: 'Which company made it, and which one published it?',
    how: '50 points for the developer, 50 for the publisher.',
    icon: 'handshake-outline',
  },
  { id: 'sales', name: 'Best-Seller Showdown', blurb: 'Two best-sellers. Which sold more?', how: '100 points for the bigger seller.', icon: 'chart-bar' },
  {
    id: 'credits',
    name: 'Who Scored It?',
    blurb: 'Who composed the music, or directed the game?',
    how: '100 points for the right name.',
    icon: 'music-note-outline',
  },
  {
    id: 'industry',
    name: 'Industry Mix',
    blurb: 'Ten questions from all seven.',
    how: '100 points a question (Dev or Publisher: 50 for each half).',
    icon: 'shuffle-variant',
  },
];

/** The tier quizzes (migration 000070), in the Play tab's Tier games panel with Tier Drop. */
export const TIER_QUIZZES: readonly QuizInfo[] = [
  {
    id: 'odd_tier',
    name: 'Odd Tier Out',
    blurb: 'Three games share a crowd tier. Spot the one that doesn’t.',
    how: '100 points for the odd one out. It gets harder: from question 6 the odd one is just one tier away.',
    icon: 'layers-outline',
  },
  {
    id: 'ladder',
    name: 'Tier Ladder',
    blurb: 'Is the next game’s crowd tier higher, the same or lower?',
    how: '100 points for each right call. Each answer shows the tier you climb from next.',
    icon: 'stairs',
  },
];

const ALL_QUIZZES = [...QUIZZES, ...INDUSTRY_QUIZZES, ...TIER_QUIZZES];

export function quizInfo(kind: QuizKind): QuizInfo {
  return ALL_QUIZZES.find((q) => q.id === kind)!;
}

export function isQuizKind(value: unknown): value is QuizKind {
  return typeof value === 'string' && ALL_QUIZZES.some((q) => q.id === value);
}

export function isIndustryQuiz(kind: QuizKind): boolean {
  return INDUSTRY_QUIZZES.some((q) => q.id === kind);
}

/** "135.5 million". */
export function millionsLabel(millions: number): string {
  return `${millions.toLocaleString(undefined, { maximumFractionDigits: 2 })} million`;
}

/** Zoom Out: how far in the cover is after `hints` zoom outs (0–3). */
export const ZOOM_STEPS = [4, 2.6, 1.7, 1] as const;
export const ZOOM_MAX_HINTS = ZOOM_STEPS.length - 1;

export function zoomScale(hints: number): number {
  return ZOOM_STEPS[Math.min(Math.max(Math.round(hints), 0), ZOOM_MAX_HINTS)]!;
}

/** Points still on offer for a Zoom Out question after `hints` zoom outs. */
export function zoomPoints(hints: number): number {
  return 100 - 25 * Math.min(Math.max(hints, 0), ZOOM_MAX_HINTS);
}

/**
 * The image offset that keeps the focus point (fractions of the cover) as
 * central as it can, without showing the frame's edge. Pairs with a
 * `[{ translateX }, { translateY }, { scale }]` style transform.
 */
export function zoomOffset(focus: { fx: number; fy: number }, scale: number, size: { width: number; height: number }) {
  const limit = (len: number) => ((scale - 1) * len) / 2;
  // `+ 0` turns -0 into 0.
  const clamp = (v: number, len: number) => Math.min(limit(len), Math.max(-limit(len), v)) + 0;
  return {
    translateX: clamp(-scale * (focus.fx - 0.5) * size.width, size.width),
    translateY: clamp(-scale * (focus.fy - 0.5) * size.height, size.height),
  };
}

/** Tap-to-order (Timeline, Series Order): tapping a placed game takes it and everything after it back out. */
export function toggleInOrder(order: readonly number[], id: number): number[] {
  const at = order.indexOf(id);
  return at === -1 ? [...order, id] : order.slice(0, at);
}

/** "720 / 1,000". */
export function quizScoreLabel(score: number, questions: number): string {
  return `${score.toLocaleString()} / ${(questions * 100).toLocaleString()}`;
}

export function quizVerdict(score: number, questions: number): string {
  const share = questions > 0 ? score / (questions * 100) : 0;
  if (share >= 0.9) return 'Encyclopedic';
  if (share >= 0.7) return 'Sharp';
  if (share >= 0.5) return 'Solid';
  if (share >= 0.3) return 'Getting there';
  return 'Rough round';
}
