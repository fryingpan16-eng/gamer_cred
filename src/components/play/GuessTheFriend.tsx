import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner, RetroGamingPCStarRating } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useMemberId } from '@/hooks/useAuth';
import { useFriendsList } from '@/hooks/useFriends';
import { useGameLookup } from '@/hooks/useGames';
import { useFriendGuesses, useFriendRound, useGuessFriend } from '@/hooks/usePlayGames';
import { useProfile } from '@/hooks/useProfile';
import type { FriendGuess } from '@/services/playGames';
import type { IgdbGameResult } from '@/types/igdb';
import { tapHaptic } from '@/utils/haptics';
import { formatRatingInScale } from '@/utils/rating';
import { GUESS_MAX_POINTS, guessVerdict } from '@/utils/rateRush';

const stars = (score: number) => `${(score / 20).toFixed(1).replace(/\.0$/, '')}★`;

/** Guess the Friend's first screen: pick whose ratings to guess. */
export function FriendPickList() {
  const memberId = useMemberId();
  const friends = useFriendsList(memberId);
  const list = friends.data?.friends ?? [];
  return (
    <RetroGamingPCPanel title="Guess the Friend">
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Pick a friend, then guess how they rated 10 of their games. Their current ratings only: they never see your guesses.
        </Text>
        {friends.isPending ? (
          <RetroGamingPCSpinner label="Loading your friends…" />
        ) : friends.isError ? (
          <RetroGamingPCAlert message={friends.error.message} />
        ) : list.length === 0 ? (
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">Add some friends first: find players in Search.</Text>
        ) : (
          list.map((f) => (
            <Pressable
              key={f.person.id}
              accessibilityRole="button"
              accessibilityLabel={`Guess ${f.person.username}'s ratings`}
              onPress={() => router.push({ pathname: '/play/friend/[id]', params: { id: f.person.id } })}
              className="flex-row items-center gap-2"
            >
              <View className="w-8">
                <Thumbnail uri={f.person.avatar_url} fallback={f.person.username} shape="square" accessibilityLabel="" />
              </View>
              <UserName userId={f.person.id} username={f.person.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
              <View pointerEvents="none">
                <RetroGamingPCButton variant="create" label="Guess ›" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              </View>
            </Pressable>
          ))
        )}
      </View>
    </RetroGamingPCPanel>
  );
}

/**
 * Guess the Friend (migration 000061): 10 of a friend's current ratings,
 * guessed on ½–5 stars, scored like Guess the Crowd. Their answer shows as
 * they gave it (stars, tier or 1–100).
 */
export function GuessTheFriend({ friendId }: { friendId: string }) {
  const profile = useProfile(friendId);
  const friendName = useShownName(friendId, profile.data?.username ?? '').name || 'your friend';
  const roundQuery = useFriendRound(friendId);
  const round = roundQuery.data ?? null;
  const guesses = useFriendGuesses(round?.id ?? null);
  const guess = useGuessFriend(round?.id ?? null);
  const lookup = useGameLookup(round?.game_ids ?? []);
  const [reveal, setReveal] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  if (roundQuery.isPending || (round && guesses.isPending)) return <RetroGamingPCSpinner label="Dealing their games…" />;
  const error = roundQuery.error ?? guesses.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!round) {
    return (
      <RetroGamingPCPanel title="Guess the Friend">
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">{friendName} hasn&apos;t rated any games yet.</Text>
          <RetroGamingPCButton variant="navigate" label="Pick another friend" onPress={() => router.navigate('/play/friend')} />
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
  if (currentId === null) {
    return <FriendResults friendName={friendName} gameIds={round.game_ids} guesses={done} games={lookup.data} onAgain={again} />;
  }

  const index = round.game_ids.indexOf(currentId);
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
      <RetroGamingPCPanel title={`Guess ${friendName} · Card ${index + 1} of ${round.game_ids.length}`}>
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
              <FriendReveal result={result} friendName={friendName} />
            ) : (
              <View className="gap-2">
                <Text className="text-retrogamingpc-sm text-retrogamingpc-text">How did {friendName} rate it? Pick ½ to 5 stars.</Text>
                <RetroGamingPCStarRating stars={picked} onChange={setPicked} size={32} cell={40} />
              </View>
            )}
          </View>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {result ? (
            <RetroGamingPCButton
              variant="primary"
              label={done.size >= round.game_ids.length ? 'See results ›' : 'Next card ›'}
              onPress={() => setReveal(null)}
            />
          ) : (
            <RetroGamingPCButton variant="save" label="Lock in" disabled={picked === null || guess.isPending} onPress={lockIn} />
          )}
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">Guesses are final. Only you see them.</Text>
      <IgdbAttribution />
    </View>
  );
}

function FriendReveal({ result, friendName }: { result: FriendGuess; friendName: string }) {
  return (
    <View className="retrogamingpc-bevel-inset gap-1 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          You: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{stars(result.guess)}</Text>
        </Text>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          {friendName}:{' '}
          <Text className="font-mono font-bold text-retrogamingpc-text-bright">
            {result.actual ? formatRatingInScale(result.actual, result.actual.inputScale) : 'removed their rating'}
          </Text>
        </Text>
        <RetroGamingPCBadge label={`+${result.points} · ${guessVerdict(result.points)}`} variant={result.points >= 80 ? 'published' : 'neutral'} />
      </View>
    </View>
  );
}

function FriendResults({
  friendName,
  gameIds,
  guesses,
  games,
  onAgain,
}: {
  friendName: string;
  gameIds: readonly number[];
  guesses: ReadonlyMap<number, FriendGuess>;
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
  onAgain: () => void;
}) {
  const total = [...guesses.values()].reduce((n, g) => n + g.points, 0);
  const max = gameIds.length * GUESS_MAX_POINTS;
  return (
    <RetroGamingPCPanel title={`Guess ${friendName} · Results`}>
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCBadge label={`${total} / ${max} points`} variant="published" />
          <RetroGamingPCBadge label={`You know ${friendName} ${Math.round((total / Math.max(max, 1)) * 100)}%`} />
        </View>
        {gameIds.map((id) => {
          const g = guesses.get(id);
          return (
            <View key={id} className="flex-row items-center gap-2">
              <View className="w-8">
                <CoverTile game={games?.get(id)} gameId={id} />
              </View>
              <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={1}>
                {games?.get(id)?.name ?? `Game #${id}`}
              </Text>
              <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">
                {g ? `${stars(g.guess)} vs ${g.actual ? formatRatingInScale(g.actual, g.actual.inputScale) : '—'}` : '—'}
              </Text>
              <Text className="w-10 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{g ? `+${g.points}` : ''}</Text>
            </View>
          );
        })}
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton variant="create" label="Play again" onPress={onAgain} />
          <RetroGamingPCButton variant="navigate" label="Pick another friend" onPress={() => router.navigate('/play/friend')} />
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}
