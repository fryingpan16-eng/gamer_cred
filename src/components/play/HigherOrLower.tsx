import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useGuessHigherOrLower, useHolBoard, useHolRun } from '@/hooks/usePlayGames';
import { useRateRushPool } from '@/hooks/useRateRush';
import type { IgdbGameResult } from '@/types/igdb';
import { successHaptic, tapHaptic } from '@/utils/haptics';
import { holVerdict } from '@/utils/playGames';

/** The pair you just answered, kept for the reveal while the run moves on. */
type Answered = { left: number; leftCrowd: number; right: number; rightCrowd: number | null; correct: boolean; ended: boolean; score: number };

/**
 * Higher or Lower (migration 000061): is the next game's crowd score higher
 * or lower than this one's? One run until you're wrong (a tie counts as
 * right). The crowd: GamerCred players once 5 have rated a game, IGDB's
 * community score until then.
 */
export function HigherOrLower() {
  const pool = useRateRushPool();
  const run = useHolRun((pool.data?.size ?? 0) > 0);
  const guess = useGuessHigherOrLower();
  const [answered, setAnswered] = useState<Answered | null>(null);
  const current = run.data ?? null;
  const shownIds = answered ? [answered.left, answered.right] : current ? [current.current_game, current.next_game ?? 0].filter(Boolean) : [];
  const lookup = useGameLookup(shownIds);

  if (pool.isPending || run.isPending) return <RetroGamingPCSpinner label="Dealing the games…" />;
  const error = pool.error ?? run.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;

  const playAgain = () => {
    setAnswered(null);
    void run.refetch();
  };

  if (!answered && (!current || current.next_game === null)) {
    return (
      <RetroGamingPCPanel title="Higher or Lower">
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            {current ? 'No games left to compare. A perfect run!' : "The games aren't ready yet. Try again in a minute."}
          </Text>
          <RetroGamingPCButton variant="create" label="Play again" onPress={playAgain} />
        </View>
      </RetroGamingPCPanel>
    );
  }

  const pick = (higher: boolean) => {
    if (!current || current.next_game === null) return;
    tapHaptic();
    const left = current.current_game;
    const leftCrowd = current.current_crowd;
    const right = current.next_game;
    guess.mutate(
      { runId: current.id, higher },
      {
        onSuccess: (r) => {
          if (r.correct) successHaptic();
          setAnswered({ left, leftCrowd, right, rightCrowd: r.revealedCrowd, correct: r.correct, ended: r.run.ended_at !== null, score: r.run.score });
        },
      },
    );
  };

  const leftId = answered ? answered.left : current!.current_game;
  const rightId = answered ? answered.right : current!.next_game!;
  const score = answered ? answered.score : current!.score;

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`Higher or Lower · Score ${score}`}>
        <View className="gap-3">
          <View className="flex-row gap-3">
            <GameSide record={lookup.data?.get(leftId)} gameId={leftId} loading={lookup.isFetching} crowd={answered ? answered.leftCrowd : current!.current_crowd} />
            <GameSide
              record={lookup.data?.get(rightId)}
              gameId={rightId}
              loading={lookup.isFetching}
              crowd={answered ? answered.rightCrowd : undefined}
              mark={answered ? (answered.correct ? '✓' : '✗') : undefined}
            />
          </View>
          {answered === null ? (
            <View className="gap-2">
              <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
                Is <Text className="font-bold text-retrogamingpc-text-bright">{lookup.data?.get(rightId)?.name ?? 'the next game'}</Text> rated higher or
                lower by the crowd?
              </Text>
              <View className="flex-row flex-wrap justify-center gap-2">
                <RetroGamingPCButton variant="primary" label="▲ Higher" onPress={() => pick(true)} disabled={guess.isPending} />
                <RetroGamingPCButton variant="primary" label="▼ Lower" onPress={() => pick(false)} disabled={guess.isPending} />
              </View>
            </View>
          ) : answered.ended ? (
            <View className="items-center gap-2" accessibilityLiveRegion="polite">
              <Text className="text-center text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">
                {answered.correct ? 'A perfect run!' : 'Run over'} · {answered.score} · {holVerdict(answered.score)}
              </Text>
              <View className="flex-row flex-wrap justify-center gap-2">
                <RetroGamingPCButton variant="create" label="Play again" onPress={playAgain} />
                <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
              </View>
            </View>
          ) : (
            <View className="items-center gap-2" accessibilityLiveRegion="polite">
              <RetroGamingPCBadge label={`Right! · ${answered.score} in a row`} variant="published" />
              <RetroGamingPCButton variant="primary" label="Next ›" onPress={() => setAnswered(null)} />
            </View>
          )}
        </View>
      </RetroGamingPCPanel>
      <HolBoard />
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        Crowd scores out of 100: GamerCred players once 5 have rated a game, IGDB&apos;s community score until then. A tie counts as right.
      </Text>
      <IgdbAttribution />
    </View>
  );
}

function GameSide({
  record,
  gameId,
  loading,
  crowd,
  mark,
}: {
  record: IgdbGameResult | undefined;
  gameId: number;
  loading: boolean;
  /** undefined = still hidden. */
  crowd: number | null | undefined;
  mark?: string;
}) {
  const name = record?.name ?? `Game #${gameId}`;
  return (
    <View className="flex-1 items-center gap-1">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${name}. Open game page`}
        onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(gameId) } })}
        className="w-full max-w-[150px]"
      >
        <CoverTile game={record} gameId={gameId} loading={loading} />
      </Pressable>
      <Text className="text-center text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
        {name}
      </Text>
      <Text className="font-mono text-retrogamingpc-xl font-bold text-retrogamingpc-text-bright" accessibilityLabel={crowd === undefined ? 'Crowd score hidden' : `Crowd score ${crowd ?? 'unknown'}`}>
        {crowd === undefined ? '?' : (crowd ?? '—')}
        {mark ? ` ${mark}` : ''}
      </Text>
    </View>
  );
}

/** You and your friends: best run today and ever. */
function HolBoard() {
  const board = useHolBoard();
  return (
    <RetroGamingPCPanel title="Best runs">
      {board.isPending ? (
        <RetroGamingPCSpinner label="Loading scores…" />
      ) : board.isError ? (
        <RetroGamingPCAlert message={board.error.message} />
      ) : (
        <View className="gap-1.5">
          {board.data.map((row) => (
            <View key={row.userId} className="flex-row items-center gap-2">
              <View className="w-8">
                <Thumbnail uri={row.avatarUrl} fallback={row.username} shape="square" accessibilityLabel="" />
              </View>
              {row.isMe ? (
                <Text className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">You</Text>
              ) : (
                <UserName userId={row.userId} username={row.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
              )}
              <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">today {row.bestToday}</Text>
              <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">best {row.bestEver}</Text>
            </View>
          ))}
          {board.data.length <= 1 ? (
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">Your friends&apos; best runs show here once they play.</Text>
          ) : null}
        </View>
      )}
    </RetroGamingPCPanel>
  );
}
