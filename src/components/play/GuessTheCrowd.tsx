import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { QuickRating } from '@/components/rating/QuickRating';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner, RetroGamingPCTierBadge } from '@/components/ui';
import type { TierCode } from '@/constants/ratingRubric';
import { UserName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useDailyBoard, useDailySet, useGuessTheCrowd, useMyGuesses, useRateRushPool } from '@/hooks/useRateRush';
import type { CrowdGuess } from '@/services/rateRush';
import type { IgdbGameResult } from '@/types/igdb';
import { tapHaptic } from '@/utils/haptics';
import { MOST_RATED_MIN, numericToTier, toStoredRating } from '@/utils/rating';
import { GUESS_MAX_POINTS, guessVerdict, nextDailyIn, rankTier, tierRank } from '@/utils/rateRush';

import { crowdSourceLabel } from './CrowdReveal';

/** The crowd's tier, the answer: frozen with the Daily (older rows: the average's tier). */
const crowdTier = (g: CrowdGuess): TierCode | null =>
  g.crowdTier !== null ? rankTier(g.crowdTier) : g.crowd !== null ? rankTier(tierRank(g.crowd)) : null;

/** The answer is the most rated tier once a game had 10 GamerCred ratings (000069). */
const isMostRated = (g: CrowdGuess) => g.source === 'gamercred' && g.crowdCount >= MOST_RATED_MIN;

/**
 * Guess the Crowd (000056, by tier since 000069): today's Daily games, one at a
 * time. Guess the crowd's tier (the most rated tier from 10 GamerCred ratings,
 * else the average's), with Tier Rush's chips (one S): the right tier is 100
 * points, one tier off 40. Each target was frozen when the Daily was made, so everyone guesses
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
  // The picked tier, as the chips' rating (the S chip is the perfect S).
  const [picked, setPicked] = useState<TierCode | null>(null);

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
      { gameId: currentId, guess: tierRank(toStoredRating({ scale: 'tier', value: picked }).numeric) },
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
                <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Which tier does the crowd put it in?</Text>
                <QuickRating
                  gameId={currentId}
                  value={picked ? toStoredRating({ scale: 'tier', value: picked }) : null}
                  onChange={(next) => setPicked(next ? numericToTier(next.numeric) : null)}
                  size="regular"
                  scale="tier"
                  oneS
                  showTierBadge={false}
                  gameName={`the crowd's tier for ${name}`}
                />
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
        Guesses are final. The crowd&apos;s tier is the one most GamerCred players gave a game once 10 have rated it, else the tier of its average (GamerCred&apos;s from 5 ratings, IGDB&apos;s community score until then).
      </Text>
      <IgdbAttribution />
    </View>
  );
}

function GuessReveal({ result }: { result: CrowdGuess }) {
  const source = crowdSourceLabel({ gameId: result.gameId, crowd: result.crowd, count: result.crowdCount, source: result.source });
  const crowd = crowdTier(result);
  return (
    <View className="retrogamingpc-bevel-inset gap-1 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <View className="flex-row items-center gap-1.5">
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text">You:</Text>
          <RetroGamingPCTierBadge tier={rankTier(result.guess)} size="compact" />
        </View>
        <View className="flex-row items-center gap-1.5">
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Crowd:</Text>
          {crowd === null ? (
            <Text className="font-mono font-bold text-retrogamingpc-text-bright">—</Text>
          ) : (
            <>
              <RetroGamingPCTierBadge tier={crowd} size="compact" />
              {isMostRated(result) ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text">most rated</Text> : null}
              {result.crowd !== null ? (
                <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text-bright">
                  {isMostRated(result) ? `· avg ${result.crowd}` : `${result.crowd}/100`}
                </Text>
              ) : null}
            </>
          )}
        </View>
        <RetroGamingPCBadge label={`+${result.points} · ${guessVerdict(result.points)}`} variant={result.points >= GUESS_MAX_POINTS ? 'published' : 'neutral'} />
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
                  {g ? (
                    <View className="flex-row items-center gap-1" accessibilityLabel={`You ${rankTier(g.guess)}, crowd ${crowdTier(g) ?? 'unknown'}`}>
                      <RetroGamingPCTierBadge tier={rankTier(g.guess)} size="compact" />
                      <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">vs</Text>
                      {crowdTier(g) === null ? (
                        <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">—</Text>
                      ) : (
                        <RetroGamingPCTierBadge tier={crowdTier(g)!} size="compact" />
                      )}
                    </View>
                  ) : (
                    <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">—</Text>
                  )}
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
