import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useDeleteRateRushChallenge, useRateRushChallenges } from '@/hooks/useRateRush';
import type { RateRushChallenge } from '@/services/rateRush';
import { rateRushGame } from '@/utils/rateRush';
import { timeAgo } from '@/utils/time';

/** Finished and sent challenges shown under the waiting ones. */
const HISTORY = 6;

export const playChallenge = (c: RateRushChallenge) =>
  router.push({ pathname: '/play/[game]', params: { game: c.game, mode: 'challenge', challenge: c.id } });

/**
 * Challenges (000056): ones waiting for you first (Play / Decline), then your
 * recent ones both ways (tap → side by side). No push notifications: they wait here.
 */
export function ChallengesPanel() {
  const challenges = useRateRushChallenges();
  const remove = useDeleteRateRushChallenge();
  const all = challenges.data ?? [];
  const waiting = all.filter((c) => c.direction === 'received' && c.playedAt === null);
  const history = all.filter((c) => !(c.direction === 'received' && c.playedAt === null)).slice(0, HISTORY);

  return (
    <RetroGamingPCPanel title={waiting.length > 0 ? `Challenges · ${waiting.length} waiting` : 'Challenges'}>
      {challenges.isPending ? (
        <RetroGamingPCSpinner label="Loading challenges…" />
      ) : challenges.isError ? (
        <RetroGamingPCAlert message={challenges.error.message} />
      ) : all.length === 0 ? (
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
          No challenges yet. Finish a round and tap ⚔ Challenge a friend: they play the same games, then you compare.
        </Text>
      ) : (
        <View className="gap-2">
          {waiting.map((c) => (
            <View key={c.id} className="flex-row flex-wrap items-center gap-2">
              <View className="w-8">
                <Thumbnail uri={c.otherAvatarUrl} fallback={c.otherUsername} shape="square" accessibilityLabel="" />
              </View>
              <Text className="min-w-[160px] flex-1 text-retrogamingpc-sm text-retrogamingpc-text">
                <UserName userId={c.otherId} username={c.otherUsername} handle="never" className="font-bold text-retrogamingpc-text-bright" /> challenged you
                · {rateRushGame(c.game).name} · {c.gameIds.length} games
              </Text>
              <RetroGamingPCButton variant="create" label="Play ›" onPress={() => playChallenge(c)} />
              <RetroGamingPCButton variant="cancel" label="Decline" disabled={remove.isPending} onPress={() => remove.mutate(c.id)} />
            </View>
          ))}
          {history.map((c) => (
            <HistoryRow key={c.id} challenge={c} />
          ))}
        </View>
      )}
    </RetroGamingPCPanel>
  );
}

function HistoryRow({ challenge: c }: { challenge: RateRushChallenge }) {
  const name = useShownName(c.otherId, c.otherUsername).name;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${c.direction === 'sent' ? 'Sent to' : 'From'} ${name}, ${rateRushGame(c.game).name}. ${c.playedAt ? 'Played' : 'Waiting'}. Open`}
      onPress={() => router.push({ pathname: '/play/challenge/[id]', params: { id: c.id } })}
      className="flex-row items-center gap-2"
    >
      <View className="w-8">
        <Thumbnail uri={c.otherAvatarUrl} fallback={c.otherUsername} shape="square" accessibilityLabel="" />
      </View>
      <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text" numberOfLines={2}>
        {c.direction === 'sent' ? 'You → ' : ''}
        <UserName userId={c.otherId} username={c.otherUsername} handle="never" className="font-bold text-retrogamingpc-text-bright" />
        {c.direction === 'received' ? ' → you' : ''} · {rateRushGame(c.game).name}
      </Text>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{c.playedAt ? `Played ${timeAgo(c.playedAt)} ›` : 'Waiting ›'}</Text>
    </Pressable>
  );
}
