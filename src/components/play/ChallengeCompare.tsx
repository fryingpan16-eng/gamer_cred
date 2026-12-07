import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCAlert, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useGameLookup } from '@/hooks/useGames';
import { useChallengeScores } from '@/hooks/useRateRush';
import type { RateRushChallenge } from '@/services/rateRush';
import { headToHead, rateRushGame } from '@/utils/rateRush';

import { scoreInGame } from './CrowdReveal';

/**
 * A challenge side by side: both players' scores for its games, in the game it
 * was sent in. The friend's scores stay hidden until you've both played.
 */
export function ChallengeCompare({ challenge }: { challenge: RateRushChallenge }) {
  const scores = useChallengeScores(challenge.id);
  const lookup = useGameLookup(challenge.gameIds);
  const played = challenge.playedAt !== null;
  const sent = challenge.direction === 'sent';
  const rows = (scores.data ?? []).map((s) => ({
    gameId: s.gameId,
    mine: sent ? s.fromRating : s.toRating,
    theirs: played ? (sent ? s.toRating : s.fromRating) : null,
  }));
  const h2h = headToHead(rows);
  const otherName = useShownName(challenge.otherId, challenge.otherUsername).name;
  const name = (id: number) => lookup.data?.get(id)?.name ?? `Game #${id}`;
  const them = (
    <UserName userId={challenge.otherId} username={challenge.otherUsername} handle="never" className="font-bold text-retrogamingpc-text-bright" />
  );

  return (
    <RetroGamingPCPanel title={`${rateRushGame(challenge.game).name} · Challenge`}>
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          {played ? (
            <>
              You vs {them}
              {h2h.match !== null ? (
                <Text>
                  : <Text className="font-mono font-bold text-retrogamingpc-text-bright">{h2h.match}%</Text> match on {h2h.games} game
                  {h2h.games === 1 ? '' : 's'}
                </Text>
              ) : (
                ': no game you both rated'
              )}
              .
            </>
          ) : sent ? (
            <>Waiting for {them} to play it. Their scores show here when they have.</>
          ) : (
            <>Play it to see {them}&apos;s scores.</>
          )}
        </Text>
        {scores.isPending ? (
          <RetroGamingPCSpinner label="Loading scores…" />
        ) : scores.isError ? (
          <RetroGamingPCAlert message={scores.error.message} />
        ) : (
          <View className="gap-1">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 text-retrogamingpc-xs text-retrogamingpc-text-muted">Game</Text>
              <Text className="w-16 text-right text-retrogamingpc-xs text-retrogamingpc-text-muted">You</Text>
              <Text className="w-16 text-right text-retrogamingpc-xs text-retrogamingpc-text-muted" numberOfLines={1}>
                {otherName}
              </Text>
            </View>
            {rows.map((r) => (
              <Pressable
                key={r.gameId}
                accessibilityRole="link"
                accessibilityLabel={`${name(r.gameId)}. Open game page`}
                onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(r.gameId) } })}
                className="flex-row items-center gap-2 py-0.5"
              >
                <View className="w-8">
                  <CoverTile game={lookup.data?.get(r.gameId)} gameId={r.gameId} />
                </View>
                <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={2}>
                  {name(r.gameId)}
                </Text>
                <Text className="w-16 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">
                  {r.mine === null ? '—' : scoreInGame(r.mine, challenge.game)}
                </Text>
                <Text className="w-16 text-right font-mono text-retrogamingpc-sm text-retrogamingpc-text">
                  {played ? (r.theirs === null ? '—' : scoreInGame(r.theirs, challenge.game)) : '?'}
                </Text>
              </Pressable>
            ))}
            {played && h2h.biggest ? (
              <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
                Biggest disagreement: <Text className="font-bold text-retrogamingpc-text-bright">{name(h2h.biggest.gameId)}</Text>.
              </Text>
            ) : null}
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">— = didn&apos;t rate it (skipped, Want to play, or not played yet).</Text>
          </View>
        )}
      </View>
    </RetroGamingPCPanel>
  );
}
