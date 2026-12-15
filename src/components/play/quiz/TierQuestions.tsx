import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCTierBadge } from '@/components/ui';
import type { LadderMove, QuizAnswer, QuizQuestion, QuizReveal } from '@/services/quiz';
import type { Json } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { cn } from '@/utils/cn';
import { rankTier } from '@/utils/rateRush';
import { tierLabel } from '@/utils/rating';

import { Choice, LockIn, mark, Result } from './QuizQuestions';

/**
 * The tier quizzes' cards (migration 000070): Odd Tier Out and Tier Ladder.
 * Tiers are ranks 1 (F) … 7 (S), the crowd's tier as Guess the Crowd counts it.
 */

type Games = ReadonlyMap<number, IgdbGameResult> | undefined;
type Common = { answer: QuizAnswer | undefined; busy: boolean; onAnswer: (value: Json) => void; games: Games; loading: boolean };

const tierName = (rank: number) => tierLabel(rankTier(rank));

// ---- Odd Tier Out -------------------------------------------------------------------------------

export function OddTierQuestion({ question, answer, busy, onAnswer, games, loading }: Common & { question: QuizQuestion<'odd_tier'> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'odd_tier'> | undefined;
  const done = reveal !== undefined;
  const chosen = done ? Number(answer?.answer) : picked;
  const odd = reveal?.answers[0];
  const oddName = question.games.find((g) => g.id === odd)?.name;
  return (
    <View className="gap-3">
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Three of these sit in the same crowd tier. Which one doesn&apos;t?</Text>
      <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup" accessibilityLabel="Games">
        {question.games.map((g) => {
          const selected = chosen === g.id;
          const right = done && g.id === odd;
          const tier = done ? (right ? reveal.odd_tier : reveal.tier) : null;
          return (
            <Pressable
              key={g.id}
              accessibilityRole="radio"
              accessibilityLabel={`${g.name}${tier !== null ? `, tier ${tierName(tier)}${right ? ', the odd one out' : ''}` : ''}`}
              accessibilityState={{ selected, disabled: done || busy }}
              disabled={done || busy}
              onPress={() => setPicked(g.id)}
              className={cn('w-[46%] max-w-[170px] gap-1 border-2 p-1', selected ? 'border-retrogamingpc-highlight' : 'border-transparent')}
            >
              <CoverTile game={games?.get(g.id)} gameId={g.id} loading={loading} />
              <Text className="text-center text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
                {done ? mark(right, selected) : ''}
                {g.name}
              </Text>
              {tier !== null ? (
                <View className="items-center">
                  <RetroGamingPCTierBadge tier={rankTier(tier)} size="compact" />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {answer && done ? (
        <Result answer={answer} extra={`The other three are ${tierName(reveal.tier)}; ${oddName ?? 'the odd one'} is ${tierName(reveal.odd_tier)}.`} />
      ) : (
        <LockIn disabled={picked === null || busy} onPress={() => onAnswer(picked)} />
      )}
    </View>
  );
}

// ---- Tier Ladder --------------------------------------------------------------------------------

const MOVES: { id: LadderMove; label: string }[] = [
  { id: 'higher', label: '▲ Higher' },
  { id: 'same', label: '= Same' },
  { id: 'lower', label: '▼ Lower' },
];

/** One side of the ladder card: a cover, its name and its tier (or ? while hidden). */
function Rung({ name, gameId, tier, games, loading, label }: { name: string; gameId: number; tier: number | null; games: Games; loading: boolean; label: string }) {
  return (
    <View className="w-[46%] max-w-[170px] items-center gap-1" accessibilityLabel={`${label}: ${name}, ${tier === null ? 'tier hidden' : `tier ${tierName(tier)}`}`}>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{label}</Text>
      <CoverTile game={games?.get(gameId)} gameId={gameId} loading={loading} />
      <Text className="text-center text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
        {name}
      </Text>
      {tier === null ? (
        <Text className="font-mono text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">?</Text>
      ) : (
        <RetroGamingPCTierBadge tier={rankTier(tier)} size="compact" />
      )}
    </View>
  );
}

/**
 * `fromTier`: the first card's comes with the question; every later one is the
 * tier the previous answer revealed (null if that card isn't answered).
 */
export function LadderQuestion({
  question,
  answer,
  busy,
  onAnswer,
  games,
  loading,
  fromTier,
}: Common & { question: QuizQuestion<'ladder'>; fromTier: number | null }) {
  const [picked, setPicked] = useState<LadderMove | null>(null);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'ladder'> | undefined;
  const done = reveal !== undefined;
  const chosen = done ? (answer?.answer as LadderMove) : picked;
  return (
    <View className="gap-3">
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
        Is {question.game.name}&apos;s crowd tier higher, the same or lower than {question.from.name}&apos;s?
      </Text>
      <View className="flex-row justify-center gap-2">
        <Rung label="From" name={question.from.name} gameId={question.from.id} tier={fromTier} games={games} loading={loading} />
        <Rung label="Next" name={question.game.name} gameId={question.game.id} tier={done ? reveal.tier : null} games={games} loading={loading} />
      </View>
      <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup" accessibilityLabel="Higher, same or lower">
        {MOVES.map((m) => (
          <Choice
            key={m.id}
            label={m.label}
            selected={chosen === m.id}
            right={done && reveal.answers[0] === m.id}
            done={done}
            busy={busy}
            onPress={() => setPicked(m.id)}
          />
        ))}
      </View>
      {answer && done ? (
        <Result answer={answer} extra={`${question.game.name} is ${tierName(reveal.tier)} (avg ${reveal.crowd}).`} />
      ) : (
        <LockIn disabled={picked === null || busy || fromTier === null} onPress={() => onAnswer(picked)} />
      )}
    </View>
  );
}
