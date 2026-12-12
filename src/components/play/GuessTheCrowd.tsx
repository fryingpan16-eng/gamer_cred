import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner, RetroGamingPCStarRating } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useDailyBoard, useDailySet, useGuessTheCrowd, useMyGuesses, useRateRushPool } from '@/hooks/useRateRush';
import type { CrowdGuess } from '@/services/rateRush';
import type { IgdbGameResult } from '@/types/igdb';
import { tapHaptic } from '@/utils/haptics';
import { GUESS_MAX_POINTS, guessVerdict, nextDailyIn } from '@/utils/rateRush';

import { crowdSourceLabel, scoreInGame } from './CrowdReveal';

const stars = (score: number) => scoreInGame(score, 'stars');

/**
 * Guess the Crowd (000056): today's Daily games, one at a time. Guess how
 * everyone rated each one (½ to 5 stars); the closer, the more points (100
 * each). Each target was frozen when the Daily was made, so everyone guesses
 * the same number. After the tenth: your total and your friends' for the day.
 */
export function GuessTheCrowd() {
  const pool = useRateRushPool();
  const daily = useDailySet((pool.data?.size ?? 0) > 0);
  const day = daily.data?.day ?? null;
  const gameIds = daily.data?.gameIds ?? [];
  const guesses = useMyGuesses(day);
  const lookup = useGameLookup(gameIds);
  const guess = useGuessTheCrowd(day);
  const [reveal, setReveal] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  if (pool.isPending) return <RetroGamingPCSpinner label="Dealing today's games…" />;
  if (pool.isError) return <RetroGamingPCAlert message={pool.error.message} />;
  if (pool.data.size === 0 || (!daily.isPending && !daily.data)) {
    return <RetroGamingPCAlert message="Today's Daily isn't ready yet. Try again in a minute." />;
  }
  if (daily.isPending || (day !== null && guesses.isPending)) return <RetroGamingPCSpinner label="Dealing today's games…" />;
  const error = daily.error ?? guesses.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!daily.data) return null;

  const done = new Map((guesses.data ?? []).map((g) => [g.gameId, g]));
  const currentId = reveal ?? gameIds.find((id) => !done.has(id)) ?? null;
  if (currentId === null) return <GuessResults day={daily.data.day} gameIds={gameIds} guesses={done} games={lookup.data} />;

  const index = gameIds.indexOf(currentId);
  const record = lookup.data?.get(currentId);
  const name = record?.name ?? `Game #${currentId}`;
  const result = reveal !== null ? done.get(reveal) : undefined;
  const lockIn = () => {
    if (picked === null) return;
    tapHaptic();
    guess.mutate(
      { gameId: currentId, guess: Math.round(picked * 20) },
      {
        onSuccess: () => {
          setReveal(currentId);
          setPicked(null);
        },
      },
    );
  };

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`Guess the Crowd · Card ${index + 1} of ${gameIds.length}`}>
        <View className="gap-3 md:flex-row">
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${name}. Open game page`}
            onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(currentId) } })}
            className="w-[150px] self-center md:self-start"
          >
            <CoverTile game={record} gameId={currentId} loading={lookup.isFetching} />
          </Pressable>
          <View className="gap-2 md:flex-1">
            <View>
              <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{name}</Text>
              <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
                {[record?.releaseYear, record?.developers[0]].filter(Boolean).join(' · ') || ' '}
              </Text>
            </View>
            {result ? (
              <GuessReveal result={result} />
            ) : (
              <View className="gap-2">
                <Text className="text-retrogamingpc-sm text-retrogamingpc-text">How did the crowd rate it? Pick ½ to 5 stars.</Text>
                <RetroGamingPCStarRating stars={picked} onChange={setPicked} size={32} cell={40} />
              </View>
            )}
          </View>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {result ? (
            <RetroGamingPCButton
              variant="primary"
              label={index === gameIds.length - 1 || done.size >= gameIds.length ? 'See results ›' : 'Next card ›'}
              onPress={() => setReveal(null)}
            />
          ) : (
            <RetroGamingPCButton variant="save" label="Lock in" disabled={picked === null || guess.isPending} onPress={lockIn} />
          )}
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        Guesses are final. The crowd is GamerCred players once 5 have rated a game, IGDB&apos;s community score until then.
      </Text>
      <IgdbAttribution />
    </View>
  );
}

function GuessReveal({ result }: { result: CrowdGuess }) {
  const source = crowdSourceLabel({ gameId: result.gameId, crowd: result.crowd, count: result.crowdCount, source: result.source });
  return (
    <View className="retrogamingpc-bevel-inset gap-1 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          You: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{stars(result.guess)}</Text>
        </Text>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Crowd: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{result.crowd === null ? '—' : stars(result.crowd)}</Text>
        </Text>
        <RetroGamingPCBadge label={`+${result.points} · ${guessVerdict(result.points)}`} variant={result.points >= 80 ? 'published' : 'neutral'} />
      </View>
      {source ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{source}</Text> : null}
    </View>
  );
}

function GuessResults({
  day,
  gameIds,
  guesses,
  games,
}: {
  day: string;
  gameIds: readonly number[];
  guesses: ReadonlyMap<number, CrowdGuess>;
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
}) {
  const board = useDailyBoard(day, true);
  const total = [...guesses.values()].reduce((sum, g) => sum + g.points, 0);
  const max = gameIds.length * GUESS_MAX_POINTS;

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title="Guess the Crowd · Done!">
        <View className="gap-3">
          <Text className="text-retrogamingpc-base text-retrogamingpc-text">
            You scored <Text className="font-mono font-bold text-retrogamingpc-text-bright">{total.toLocaleString()}</Text> of {max.toLocaleString()}.
          </Text>
          <View className="gap-1">
            {gameIds.map((id) => {
              const g = guesses.get(id);
              const name = games?.get(id)?.name ?? `Game #${id}`;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="link"
                  accessibilityLabel={`${name}. Open game page`}
                  onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
                  className="flex-row items-center gap-2 py-0.5"
                >
                  <View className="w-8">
                    <CoverTile game={games?.get(id)} gameId={id} />
                  </View>
                  <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={2}>
                    {name}
                  </Text>
                  <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">
                    {g ? `${stars(g.guess)} vs ${g.crowd === null ? '—' : stars(g.crowd)}` : '—'}
                  </Text>
                  <Text className="w-10 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{g ? g.points : 0}</Text>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row flex-wrap gap-2">
            <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
          </View>
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">New Daily in {nextDailyIn()} (midnight UTC).</Text>
        </View>
      </RetroGamingPCPanel>

      <RetroGamingPCPanel title="Today with friends">
        {board.isPending ? (
          <RetroGamingPCSpinner label="Loading the leaderboard…" />
        ) : board.isError ? (
          <RetroGamingPCAlert message={board.error.message} />
        ) : board.data.length <= 1 ? (
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">None of your friends have played today&apos;s Daily yet.</Text>
        ) : (
          <View className="gap-1.5">
            {board.data.map((row, i) => (
              <View key={row.userId} className="flex-row items-center gap-2">
                <Text className="w-6 text-right font-mono text-retrogamingpc-sm text-retrogamingpc-text-muted">{i + 1}</Text>
                <View className="w-7">
                  <Thumbnail uri={row.avatarUrl} fallback={row.username} shape="square" accessibilityLabel="" />
                </View>
                {row.isMe ? (
                  <Text className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">You</Text>
                ) : (
                  <UserName userId={row.userId} username={row.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
                )}
                {row.guessed < gameIds.length ? (
                  <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
                    {row.guessed}/{gameIds.length}
                  </Text>
                ) : null}
                <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{row.points.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        )}
      </RetroGamingPCPanel>
      <IgdbAttribution />
    </View>
  );
}
