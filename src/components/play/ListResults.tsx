import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useList } from '@/hooks/useLists';
import { useListGameInfo, useListPeople, useListResults } from '@/hooks/useRateRush';
import type { ListPerson, ListResultRow } from '@/services/rateRush';
import type { RateRushGameId } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { headToHead, mostDivisive, rateRushGame } from '@/utils/rateRush';

import { scoreInGame } from './CrowdReveal';
import { playList } from './ListGamePanel';

const OUTCOME_LABEL = { skipped: "Didn't play", backlog: 'Want to play' } as const;

/**
 * A community game's results (000057), filling in as you play: how many have
 * played, everyone's average per game and the most divisive game, then each
 * game side by side with the creator and your friends who've played it.
 * Strangers are only counted, never named. A game's numbers appear once
 * you've answered it.
 */
export function ListResults({ listId }: { listId: string }) {
  const list = useList(listId);
  const info = useListGameInfo(listId);
  const results = useListResults(listId);
  const people = useListPeople(listId);
  const rows = results.data ?? [];
  const lookup = useGameLookup(rows.map((r) => r.gameId));

  if (info.isPending || results.isPending) return <RetroGamingPCSpinner label="Adding up the results…" />;
  const error = info.error ?? results.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!info.data) return <RetroGamingPCAlert message="This list was deleted, or it is private." />;

  const game = info.data.game;
  const answered = rows.filter((r) => r.myOutcome !== null);
  const left = info.data.gameCount - info.data.answered;
  const divisive = mostDivisive(answered);
  const nameOf = (id: number) => lookup.data?.get(id)?.name ?? `Game #${id}`;
  const creator = (people.data ?? []).find((p) => p.isCreator) ?? null;
  const friends = (people.data ?? []).filter((p) => !p.isCreator);
  const mine = new Map(answered.filter((r) => r.myRating !== null).map((r) => [r.gameId, r.myRating!] as const));

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`${rateRushGame(game).name} · ${list.data?.title ?? 'Community game'} · Results`}>
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            <RetroGamingPCBadge label={`${info.data.players} player${info.data.players === 1 ? '' : 's'}`} variant="nowPlaying" />
            <RetroGamingPCBadge label={`You: ${info.data.answered} of ${info.data.gameCount}`} variant={left === 0 ? 'published' : 'neutral'} />
          </View>
          {answered.length === 0 ? (
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">Play a few games: their results show here as you go.</Text>
          ) : divisive ? (
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
              Most divisive: <Text className="font-bold text-retrogamingpc-text-bright">{nameOf(divisive.gameId)}</Text> (scores spread ±
              {Math.round(divisive.spread ?? 0)} points out of 100 across {divisive.players} players).
            </Text>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            {left > 0 ? <RetroGamingPCButton variant="create" label={info.data.answered > 0 ? `▶ Keep playing · ${left} left` : '▶ Play'} onPress={() => playList(listId)} /> : null}
            <RetroGamingPCButton variant="navigate" label="List ›" onPress={() => router.push({ pathname: '/list/[id]', params: { id: listId } })} />
            <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
          </View>
        </View>
      </RetroGamingPCPanel>

      {creator || friends.length > 0 ? (
        <RetroGamingPCPanel title="Side by side">
          <View className="gap-1.5">
            {[...(creator ? [creator] : []), ...friends].map((p) => (
              <PersonMatch key={p.userId} person={p} mine={mine} />
            ))}
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
              The creator and your friends who&apos;ve played, on the games you&apos;ve answered. Match = how close your scores are.
            </Text>
          </View>
        </RetroGamingPCPanel>
      ) : null}

      <RetroGamingPCPanel title="Game by game">
        <View className="gap-2">
          {rows.map((r) => (
            <GameResultRow key={r.gameId} row={r} game={game} record={lookup.data?.get(r.gameId)} creator={creator} friends={friends} />
          ))}
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        Everyone = the average of everyone who rated the game in this list. Other players are only counted, never named.
      </Text>
      <IgdbAttribution />
    </View>
  );
}

function PersonMatch({ person, mine }: { person: ListPerson; mine: ReadonlyMap<number, number> }) {
  const name = useShownName(person.userId, person.username).name;
  const h2h = headToHead([...mine].map(([gameId, score]) => ({ gameId, mine: score, theirs: person.scores.get(gameId) ?? null })));
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${name}${person.isCreator ? ', the creator' : ''}: ${h2h.match ?? 0}% match on ${h2h.games} games. Open profile`}
      onPress={() => router.push({ pathname: '/user/[id]', params: { id: person.userId } })}
      className="flex-row flex-wrap items-center gap-2"
    >
      <View className="w-8">
        <Thumbnail uri={person.avatarUrl} fallback={person.username} shape="square" accessibilityLabel="" />
      </View>
      <UserName userId={person.userId} username={person.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
      {person.isCreator ? <RetroGamingPCBadge label="Creator" variant="main" /> : null}
      <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{h2h.match === null ? '—' : `${h2h.match}%`}</Text>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        {h2h.games} game{h2h.games === 1 ? '' : 's'}
      </Text>
    </Pressable>
  );
}

function GameResultRow({
  row,
  game,
  record,
  creator,
  friends,
}: {
  row: ListResultRow;
  game: RateRushGameId;
  record: IgdbGameResult | undefined;
  creator: ListPerson | null;
  friends: readonly ListPerson[];
}) {
  const name = record?.name ?? `Game #${row.gameId}`;
  const open = () => router.push({ pathname: '/game/[id]', params: { id: String(row.gameId) } });
  const chips: { key: string; label: string; userId?: string; username?: string }[] = [];
  if (row.myOutcome !== null) {
    chips.push({
      key: 'me',
      label:
        row.myRating !== null
          ? `You ${scoreInGame(row.myRating, game)}`
          : `You: ${row.myOutcome === 'skipped' || row.myOutcome === 'backlog' ? OUTCOME_LABEL[row.myOutcome] : '—'}`,
    });
    if (row.average !== null) chips.push({ key: 'all', label: `Everyone ${scoreInGame(Math.round(row.average), game)} (${row.players ?? 0})` });
    if (creator && row.creatorRating !== null) {
      chips.push({ key: creator.userId, label: scoreInGame(row.creatorRating, game), userId: creator.userId, username: creator.username });
    }
    for (const f of friends) {
      const score = f.scores.get(row.gameId);
      if (score !== undefined) chips.push({ key: f.userId, label: scoreInGame(score, game), userId: f.userId, username: f.username });
    }
  }
  return (
    <View className="flex-row gap-2">
      <Pressable accessibilityRole="link" accessibilityLabel={`${name}. Open game page`} onPress={open} className="w-10">
        <CoverTile game={record} gameId={row.gameId} />
      </Pressable>
      <View className="flex-1 gap-1">
        <Text className="text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2} onPress={open}>
          {name}
        </Text>
        {row.myOutcome === null ? (
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">Play it to see how everyone rated it.</Text>
        ) : (
          <View className="flex-row flex-wrap gap-x-3 gap-y-0.5">
            {chips.map((c) => (
              <Text key={c.key} className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">
                {c.userId && c.username ? (
                  <>
                    <UserName userId={c.userId} username={c.username} handle="never" className="text-retrogamingpc-text" /> {c.label}
                  </>
                ) : (
                  c.label
                )}
              </Text>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
