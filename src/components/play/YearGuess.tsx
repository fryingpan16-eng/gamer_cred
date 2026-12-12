import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useGameLookup } from '@/hooks/useGames';
import { useGuessYear, useYearGuesses, useYearRound } from '@/hooks/usePlayGames';
import { useRateRushPool } from '@/hooks/useRateRush';
import type { YearGuess as YearGuessRow } from '@/services/playGames';
import type { YearGuessMode } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { tapHaptic } from '@/utils/haptics';
import { GENERATION_CHOICES, YEAR_GUESS_MIN, YEAR_GUESS_MODES, yearAnswerLabel, yearGuessMax } from '@/utils/playGames';
import { guessVerdict } from '@/utils/rateRush';

const YEAR_START = 2005;

/**
 * Year Guess (migration 000061): 10 popular games; guess the release year
 * (100 points, 20 off per year out) or the console generation (100, or 50 for
 * the next one over). The cover and title only: the year is hidden.
 */
export function YearGuess({ mode }: { mode: YearGuessMode }) {
  const pool = useRateRushPool();
  const roundQuery = useYearRound(mode);
  const round = roundQuery.data ?? null;
  const guesses = useYearGuesses(round?.id ?? null);
  const guess = useGuessYear(round?.id ?? null);
  const lookup = useGameLookup(round?.game_ids ?? []);
  const [reveal, setReveal] = useState<number | null>(null);
  const [year, setYear] = useState(YEAR_START);
  const [generation, setGeneration] = useState<string | null>(null);
  const info = YEAR_GUESS_MODES.find((m) => m.id === mode)!;

  if (pool.isPending || roundQuery.isPending || (round && guesses.isPending)) return <RetroGamingPCSpinner label="Dealing the games…" />;
  const error = pool.error ?? roundQuery.error ?? guesses.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!round) {
    return (
      <RetroGamingPCPanel title={`Year Guess · ${info.name}`}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            You&apos;ve guessed every game for now. Games come back 30 days after you guess them.
          </Text>
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
    );
  }

  const done = new Map((guesses.data ?? []).map((g) => [g.gameId, g]));
  const currentId = reveal ?? round.game_ids.find((id) => !done.has(id)) ?? null;
  const again = () => {
    setReveal(null);
    void roundQuery.refetch();
  };
  if (currentId === null) return <YearResults mode={mode} gameIds={round.game_ids} guesses={done} games={lookup.data} onAgain={again} />;

  const index = round.game_ids.indexOf(currentId);
  const record = lookup.data?.get(currentId);
  const name = record?.name ?? `Game #${currentId}`;
  const result = reveal !== null ? done.get(reveal) : undefined;
  const answer = mode === 'year' ? String(year) : generation;
  const lockIn = () => {
    if (answer === null) return;
    tapHaptic();
    guess.mutate(
      { gameId: currentId, guess: answer },
      {
        onSuccess: () => {
          setReveal(currentId);
          setGeneration(null);
        },
      },
    );
  };

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`Year Guess · ${info.name} · Card ${index + 1} of ${round.game_ids.length}`}>
        <View className="gap-3 md:flex-row">
          <View className="w-[150px] self-center md:self-start">
            <CoverTile game={record} gameId={currentId} loading={lookup.isFetching} />
          </View>
          <View className="gap-2 md:flex-1">
            {/* The year is the answer: only the title here. */}
            <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{name}</Text>
            {result ? (
              <YearReveal mode={mode} result={result} />
            ) : mode === 'year' ? (
              <View className="gap-2">
                <Text className="text-retrogamingpc-sm text-retrogamingpc-text">What year did it come out?</Text>
                <YearPicker value={year} onChange={setYear} />
              </View>
            ) : (
              <View className="gap-2">
                <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Which console generation did it launch in?</Text>
                <View className="flex-row flex-wrap gap-1.5" accessibilityRole="radiogroup" accessibilityLabel="Console generation">
                  {GENERATION_CHOICES.map((g) => (
                    <RetroGamingPCButton
                      key={g}
                      variant={generation === g ? 'primary' : 'default'}
                      label={yearAnswerLabel('generation', g)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: generation === g }}
                      onPress={() => setGeneration(g)}
                    />
                  ))}
                </View>
              </View>
            )}
          </View>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {result ? (
            <>
              <RetroGamingPCButton
                variant="primary"
                label={done.size >= round.game_ids.length ? 'See results ›' : 'Next card ›'}
                onPress={() => setReveal(null)}
              />
              <RetroGamingPCButton
                variant="navigate"
                label="Game page"
                onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(currentId) } })}
              />
            </>
          ) : (
            <RetroGamingPCButton variant="save" label="Lock in" disabled={answer === null || guess.isPending} onPress={lockIn} />
          )}
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        {mode === 'year'
          ? 'Guesses are final: 100 points for the year, 20 off for every year out.'
          : 'Guesses are final: 100 points for the right generation, 50 for the one next to it. PC = games that launched on computers.'}
      </Text>
      <IgdbAttribution />
    </View>
  );
}

/** −10 / −1 / the year / +1 / +10. No keyboard needed. */
function YearPicker({ value, onChange }: { value: number; onChange: (year: number) => void }) {
  const max = yearGuessMax();
  const step = (delta: number) => onChange(Math.min(max, Math.max(YEAR_GUESS_MIN, value + delta)));
  const button = (delta: number) => (
    <RetroGamingPCButton
      key={delta}
      label={delta > 0 ? `+${delta}` : `−${-delta}`}
      accessibilityLabel={`${delta > 0 ? 'Later' : 'Earlier'} by ${Math.abs(delta)} year${Math.abs(delta) === 1 ? '' : 's'}`}
      onPress={() => step(delta)}
    />
  );
  return (
    <View
      className="flex-row flex-wrap items-center justify-center gap-2"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Release year"
      accessibilityValue={{ min: YEAR_GUESS_MIN, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      {button(-10)}
      {button(-1)}
      <Text className="min-w-[88px] text-center font-mono text-retrogamingpc-xl font-bold text-retrogamingpc-text-bright">{value}</Text>
      {button(1)}
      {button(10)}
    </View>
  );
}

function YearReveal({ mode, result }: { mode: YearGuessMode; result: YearGuessRow }) {
  return (
    <View className="retrogamingpc-bevel-inset gap-1 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          You: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{yearAnswerLabel(mode, result.guess)}</Text>
        </Text>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Answer: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{yearAnswerLabel(mode, result.actual)}</Text>
        </Text>
        <RetroGamingPCBadge label={`+${result.points} · ${guessVerdict(result.points)}`} variant={result.points >= 80 ? 'published' : 'neutral'} />
      </View>
    </View>
  );
}

function YearResults({
  mode,
  gameIds,
  guesses,
  games,
  onAgain,
}: {
  mode: YearGuessMode;
  gameIds: readonly number[];
  guesses: ReadonlyMap<number, YearGuessRow>;
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
  onAgain: () => void;
}) {
  const total = [...guesses.values()].reduce((n, g) => n + g.points, 0);
  const info = YEAR_GUESS_MODES.find((m) => m.id === mode)!;
  return (
    <RetroGamingPCPanel title={`Year Guess · ${info.name} · Results`}>
      <View className="gap-2">
        <RetroGamingPCBadge label={`${total} / ${gameIds.length * 100} points`} variant="published" />
        {gameIds.map((id) => {
          const g = guesses.get(id);
          return (
            <Pressable
              key={id}
              accessibilityRole="link"
              accessibilityLabel={`${games?.get(id)?.name ?? `Game #${id}`}. Open game page`}
              onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
              className="flex-row items-center gap-2"
            >
              <View className="w-8">
                <CoverTile game={games?.get(id)} gameId={id} />
              </View>
              <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={1}>
                {games?.get(id)?.name ?? `Game #${id}`}
              </Text>
              <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">
                {g ? `${yearAnswerLabel(mode, g.guess)} → ${yearAnswerLabel(mode, g.actual)}` : '—'}
              </Text>
              <Text className="w-10 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{g ? `+${g.points}` : ''}</Text>
            </Pressable>
          );
        })}
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton variant="create" label="Play again" onPress={onAgain} />
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}
