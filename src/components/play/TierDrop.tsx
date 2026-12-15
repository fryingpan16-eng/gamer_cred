import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner, RetroGamingPCTierBadge } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useSubmitTierDrop, useTierDropBoard, useTierDropLeaderboard } from '@/hooks/useTierDrop';
import type { TierDropBoard } from '@/services/tierDrop';
import type { TierDropKind } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { cn } from '@/utils/cn';
import { successHaptic, tapHaptic } from '@/utils/haptics';
import { nextDailyIn, rankTier } from '@/utils/rateRush';
import { tierLabel } from '@/utils/rating';
import { allPlaced, emptyPlacements, placeGame, TIER_DROP_MAX, TIER_DROP_ROWS, tierDropVerdict } from '@/utils/tierDrop';

type Games = ReadonlyMap<number, IgdbGameResult> | undefined;

const tierName = (rank: number) => tierLabel(rankTier(rank));

/**
 * Tier Drop (migration 000070): put 8 games on an F–S tier list, then see
 * the crowd's. Tap a game, then tap its tier; tap a placed game to move it.
 * The Daily is the same board for everyone (friends' scores after you play);
 * practice boards never count.
 */
export function TierDrop({ kind }: { kind: TierDropKind }) {
  const boardQuery = useTierDropBoard(kind);
  const board = boardQuery.data ?? null;
  const lookup = useGameLookup(board?.gameIds ?? []);

  if (boardQuery.isPending) return <RetroGamingPCSpinner label="Dealing the board…" />;
  if (boardQuery.error) return <RetroGamingPCAlert message={boardQuery.error.message} />;
  if (!board) {
    return (
      <RetroGamingPCPanel title="Tier Drop">
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            There aren&apos;t enough games for a board yet. Visit the Play tab, then try again in a minute.
          </Text>
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
    );
  }
  return (
    <View className="gap-3">
      {board.finishedAt ? (
        <TierDropResults
          board={board}
          games={lookup.data}
          loading={lookup.isFetching}
          dealing={boardQuery.isFetching}
          onAgain={() => void boardQuery.refetch()}
        />
      ) : (
        <TierDropPlay key={board.id} board={board} kind={kind} games={lookup.data} loading={lookup.isFetching} />
      )}
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        The crowd&apos;s tier is the one most GamerCred players gave a game once 10 have rated it, else the tier of its average (GamerCred&apos;s from 5
        ratings, IGDB&apos;s community score until then). Right tier 100 points, one tier off 40.
      </Text>
      <IgdbAttribution />
    </View>
  );
}

function TierDropPlay({ board, kind, games, loading }: { board: TierDropBoard; kind: TierDropKind; games: Games; loading: boolean }) {
  const [placements, setPlacements] = useState(() => emptyPlacements(board.gameIds.length));
  const [selected, setSelected] = useState<number | null>(null);
  const submit = useSubmitTierDrop(kind);
  const name = (i: number) => games?.get(board.gameIds[i]!)?.name ?? `Game #${board.gameIds[i]}`;
  const tray = board.gameIds.map((_, i) => i).filter((i) => placements[i] === null);

  const select = (i: number) => {
    tapHaptic();
    setSelected((s) => (s === i ? null : i));
  };
  const drop = (rank: number) => {
    if (selected === null || submit.isPending) return;
    tapHaptic();
    setPlacements((p) => placeGame(p, selected, rank));
    // Next: the first game still in the tray.
    const next = board.gameIds.findIndex((_, i) => i !== selected && placements[i] === null);
    setSelected(next === -1 ? null : next);
  };
  const lockIn = () => {
    if (!allPlaced(placements)) return;
    submit.mutate(
      { boardId: board.id, placements: [...placements] },
      {
        onSuccess: (b) => {
          if (b.score >= TIER_DROP_MAX * 0.7) successHaptic();
        },
      },
    );
  };

  return (
    <RetroGamingPCPanel title={`Tier Drop · ${kind === 'daily' ? 'Daily' : 'Practice'}`}>
      <View className="gap-3">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Tap a game, then tap the tier you think the crowd puts it in. Tap a placed game to move it.
        </Text>

        <View className="gap-1">
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
            {tray.length > 0 ? `To place (${tray.length})` : 'All placed. Move any you like, then lock in.'}
          </Text>
          {tray.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              {tray.map((i) => (
                <Cover key={i} index={i} board={board} games={games} loading={loading} selected={selected === i} onPress={() => select(i)} size="tray" />
              ))}
            </View>
          ) : null}
          {selected !== null ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
                {name(selected)}
              </Text>
              {placements[selected] !== null ? (
                <RetroGamingPCButton
                  variant="default"
                  label="Back to tray"
                  onPress={() => {
                    setPlacements((p) => placeGame(p, selected, null));
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </View>

        <View className="gap-1" accessibilityLabel="Tier list">
          {TIER_DROP_ROWS.map((rank) => {
            const here = board.gameIds.map((_, i) => i).filter((i) => placements[i] === rank);
            return (
              <Pressable
                key={rank}
                accessibilityRole="button"
                accessibilityLabel={`Tier ${tierName(rank)}${here.length ? `, ${here.length} placed` : ''}${selected !== null ? `. Put ${name(selected)} here` : ''}`}
                // Never disabled: a disabled row would block taps on its covers on web.
                accessibilityState={{ disabled: selected === null }}
                onPress={() => drop(rank)}
                className={cn(
                  'retrogamingpc-bevel-inset min-h-[56px] flex-row items-center gap-2 bg-retrogamingpc-dark p-1',
                  selected !== null && 'border-retrogamingpc-highlight',
                )}
              >
                <View className="w-10 items-center">
                  <RetroGamingPCTierBadge tier={rankTier(rank)} showDescriptor={false} />
                </View>
                <View className="flex-1 flex-row flex-wrap gap-1">
                  {here.map((i) => (
                    <Cover key={i} index={i} board={board} games={games} loading={loading} selected={selected === i} onPress={() => select(i)} size="row" />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton
            variant="save"
            label={submit.isPending ? 'Locking in…' : 'Lock in tier list'}
            disabled={!allPlaced(placements) || submit.isPending}
            onPress={lockIn}
          />
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
          Locking in is final.{kind === 'daily' ? ' Today’s board is the same for everyone.' : ' Practice boards don’t count.'}
        </Text>
      </View>
    </RetroGamingPCPanel>
  );
}

function Cover({
  index,
  board,
  games,
  loading,
  selected,
  onPress,
  size,
}: {
  index: number;
  board: TierDropBoard;
  games: Games;
  loading: boolean;
  selected: boolean;
  onPress: () => void;
  size: 'tray' | 'row';
}) {
  const id = board.gameIds[index]!;
  const name = games?.get(id)?.name ?? `Game #${id}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${selected ? ', selected' : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn('border-2', size === 'tray' ? 'w-16' : 'w-11', selected ? 'border-retrogamingpc-highlight' : 'border-transparent')}
    >
      <CoverTile game={games?.get(id)} gameId={id} loading={loading} />
    </Pressable>
  );
}

function TierDropResults({
  board,
  games,
  loading,
  dealing,
  onAgain,
}: {
  board: TierDropBoard;
  games: Games;
  loading: boolean;
  dealing: boolean;
  onAgain: () => void;
}) {
  const daily = board.kind === 'daily';
  const order = board.gameIds.map((_, i) => i).sort((a, b) => (board.tiers?.[b] ?? 0) - (board.tiers?.[a] ?? 0));
  return (
    <>
      <RetroGamingPCPanel title={`Tier Drop · ${daily ? 'Daily' : 'Practice'} · Results`}>
        <View className="gap-3">
          <View className="flex-row flex-wrap gap-2">
            <RetroGamingPCBadge label={`${board.score.toLocaleString()} / ${TIER_DROP_MAX.toLocaleString()} · ${tierDropVerdict(board.score)}`} variant="published" />
          </View>
          <View className="gap-1.5">
            {order.map((i) => {
              const id = board.gameIds[i]!;
              const name = games?.get(id)?.name ?? `Game #${id}`;
              const you = board.placements?.[i];
              const crowd = board.tiers?.[i];
              const points = board.points?.[i] ?? 0;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="link"
                  accessibilityLabel={`${name}. You ${you ? tierName(you) : 'none'}, crowd ${crowd ? tierName(crowd) : 'unknown'}, ${points} points. Open game page`}
                  onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
                  className="flex-row items-center gap-2 py-0.5"
                >
                  <View className="w-8">
                    <CoverTile game={games?.get(id)} gameId={id} loading={loading} />
                  </View>
                  <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={2}>
                    {points >= 100 ? '✓ ' : points > 0 ? '~ ' : '✗ '}
                    {name}
                  </Text>
                  <View className="flex-row items-center gap-1">
                    {you ? <RetroGamingPCTierBadge tier={rankTier(you)} size="compact" showDescriptor={false} /> : null}
                    <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">vs</Text>
                    {crowd ? <RetroGamingPCTierBadge tier={rankTier(crowd)} size="compact" showDescriptor={false} /> : null}
                    {board.crowds?.[i] ? <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">{board.crowds[i]}</Text> : null}
                  </View>
                  <Text className="w-10 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">+{points}</Text>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row flex-wrap gap-2">
            {daily ? (
              <RetroGamingPCButton
                variant="create"
                label="Practice board ›"
                onPress={() => router.push({ pathname: '/play/tier-drop', params: { mode: 'practice' } })}
              />
            ) : (
              <RetroGamingPCButton variant="create" label={dealing ? 'Dealing…' : 'New board'} disabled={dealing} onPress={onAgain} />
            )}
            <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
          </View>
          {daily ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">New Daily in {nextDailyIn()} (midnight UTC).</Text> : null}
        </View>
      </RetroGamingPCPanel>
      {daily ? <Leaderboard day={board.day} /> : null}
    </>
  );
}

function Leaderboard({ day }: { day: string }) {
  const board = useTierDropLeaderboard(day, true);
  return (
    <RetroGamingPCPanel title="Today with friends">
      {board.isPending ? (
        <RetroGamingPCSpinner label="Loading the leaderboard…" />
      ) : board.isError ? (
        <RetroGamingPCAlert message={board.error.message} />
      ) : board.data.length <= 1 ? (
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">None of your friends have played today&apos;s Tier Drop yet.</Text>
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
              <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{row.score.toLocaleString()}</Text>
            </View>
          ))}
        </View>
      )}
    </RetroGamingPCPanel>
  );
}
