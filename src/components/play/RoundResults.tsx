import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import { useListGameInfo, useRateRushChallenges, useRoundShare, useShareRateRushRound } from '@/hooks/useRateRush';
import type { RateRushCrowd, RateRushItem, RateRushRound } from '@/services/rateRush';
import type { IgdbGameResult } from '@/types/igdb';
import { formatRatingInScale } from '@/utils/rating';
import { reviewRating } from '@/utils/ratingColumns';
import { biggestDisagreement, friendMatches, isHotTake, rateRushGame, ROUND_SIZE, roundKindLabel, type FriendScore } from '@/utils/rateRush';

import { ChallengeCompare } from './ChallengeCompare';
import { ChallengeFriendsModal } from './ChallengeFriendsModal';
import { scoreInGame } from './CrowdReveal';
import { listResults } from './ListGamePanel';
import { PracticeNote } from './PracticeMode';
import { RerateResults } from './Rerate';

const OUTCOME_LABEL = { skipped: "Didn't play", backlog: 'Want to play' } as const;

/**
 * The end of a round: what you did with each game, how far you were from the
 * crowd, and how closely you agree with your friends on these games. From here:
 * Share to Friends, Challenge a friend, and the next round.
 */
export function RoundResults({
  round,
  items,
  games,
  crowd,
  friends,
  onPlayAgain,
  onUndo,
  busy,
}: {
  round: RateRushRound;
  items: readonly RateRushItem[];
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
  crowd: ReadonlyMap<number, RateRushCrowd> | undefined;
  friends: readonly FriendScore[];
  onPlayAgain: () => void;
  onUndo: () => void;
  busy: boolean;
}) {
  const game = round.game;
  const info = rateRushGame(game);
  const kindLabel = roundKindLabel(round.kind, round.theme);
  const byGame = new Map(items.map((i) => [i.game_id, i]));
  const mine = new Map<number, number>();
  for (const i of items) if (i.rating !== null) mine.set(i.game_id, i.rating);
  const hotTakes = [...mine].filter(([id, score]) => isHotTake(score, crowd?.get(id)?.crowd ?? null)).length;
  const count = (outcome: RateRushItem['outcome']) => items.filter((i) => i.outcome === outcome).length;
  const practiced = items.filter((i) => i.practice && i.rating !== null).length;
  const matches = friendMatches(mine, friends);
  const clash = biggestDisagreement(matches);
  const nameOf = (id: number) => games?.get(id)?.name ?? `Game #${id}`;
  const challenges = useRateRushChallenges();
  const challenge = round.challenge_id ? challenges.data?.find((c) => c.id === round.challenge_id) : undefined;
  const [challenging, setChallenging] = useState(false);

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`${info.name}${kindLabel ? ` · ${kindLabel}` : ''} · Round complete!`}>
        <View className="gap-3">
          <View className="flex-row flex-wrap gap-2">
            <RetroGamingPCBadge label={`Rated ${mine.size}`} variant="published" />
            <RetroGamingPCBadge label={`Didn't play ${count('skipped')}`} />
            <RetroGamingPCBadge label={`Want to play ${count('backlog')}`} variant="nowPlaying" />
            <RetroGamingPCBadge label={`🌶 Hot takes ${hotTakes}`} variant="main" />
          </View>
          {practiced > 0 ? (
            <PracticeNote
              text={
                practiced === mine.size
                  ? 'Practice round: these scores count in Rate Rush but aren’t saved to your profile.'
                  : `${practiced} of these scores ${practiced === 1 ? 'was' : 'were'} practice: they count in Rate Rush but aren’t saved to your profile.`
              }
            />
          ) : null}
          <View className="gap-1">
            {round.game_ids.map((id) => {
              const item = byGame.get(id);
              const rating = item ? reviewRating(item) : null;
              const crowdValue = crowd?.get(id)?.crowd ?? null;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="link"
                  accessibilityLabel={`${nameOf(id)}. Open game page`}
                  onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
                  className="flex-row items-center gap-2 py-1"
                >
                  <View className="w-9">
                    <CoverTile game={games?.get(id)} gameId={id} />
                  </View>
                  <Text className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
                    {nameOf(id)}
                  </Text>
                  <View className="items-end">
                    {rating ? (
                      <>
                        <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">
                          {isHotTake(rating.numeric, crowdValue) ? '🌶 ' : ''}
                          {formatRatingInScale(rating, game)}
                        </Text>
                        {crowdValue !== null ? (
                          <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">crowd {scoreInGame(crowdValue, game)}</Text>
                        ) : null}
                      </>
                    ) : (
                      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
                        {item && (item.outcome === 'skipped' || item.outcome === 'backlog') ? OUTCOME_LABEL[item.outcome] : ''}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row flex-wrap gap-2">
            {round.kind === 'quick' || round.kind === 'theme' ? (
              <RetroGamingPCButton variant="create" label="Play another round" onPress={onPlayAgain} disabled={busy} />
            ) : null}
            {round.kind === 'daily' ? (
              <RetroGamingPCButton variant="navigate" label="Guess the Crowd ›" onPress={() => router.push('/play/guess')} />
            ) : null}
            {round.kind === 're_rate' ? (
              <RetroGamingPCButton variant="create" label="Re-rate more" onPress={onPlayAgain} disabled={busy} />
            ) : round.list_id ? (
              // A community game: the next 10, the list's results; it's shared by sending or posting the list.
              <ListNext listId={round.list_id} onPlayAgain={onPlayAgain} busy={busy} />
            ) : (
              <>
                <ShareRoundButton roundId={round.id} canShare={mine.size > 0} />
                <RetroGamingPCButton label="⚔ Challenge a friend" onPress={() => setChallenging(true)} disabled={busy} />
              </>
            )}
            <RetroGamingPCButton label="↶ Undo last" onPress={onUndo} disabled={busy || items.length === 0} />
            <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
          </View>
        </View>
      </RetroGamingPCPanel>

      {challenge ? <ChallengeCompare challenge={challenge} /> : null}
      {round.kind === 're_rate' ? <RerateResults items={items} game={game} games={games} /> : null}

      <RetroGamingPCPanel title="Friend Match">
        {matches.length === 0 ? (
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
            {mine.size === 0 ? 'Rate a few games to compare with your friends.' : 'None of your friends have rated these games yet.'}
          </Text>
        ) : (
          <View className="gap-2">
            {matches.slice(0, 8).map((m) => (
              <Pressable
                key={m.userId}
                accessibilityRole="link"
                accessibilityLabel={`${m.username}: ${m.match}% match on ${m.games} game${m.games === 1 ? '' : 's'}. Open profile`}
                onPress={() => router.push({ pathname: '/user/[id]', params: { id: m.userId } })}
                className="flex-row items-center gap-2"
              >
                <View className="w-8">
                  <Thumbnail uri={m.avatarUrl} fallback={m.username} shape="square" accessibilityLabel="" />
                </View>
                <UserName userId={m.userId} username={m.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
                <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{m.match}%</Text>
                <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
                  {m.games} game{m.games === 1 ? '' : 's'}
                </Text>
              </Pressable>
            ))}
            {clash ? (
              <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
                Biggest disagreement: <Text className="font-bold text-retrogamingpc-text-bright">{nameOf(clash.gameId)}</Text> — you{' '}
                {scoreInGame(clash.mine, game)},{' '}
                <UserName userId={clash.userId} username={clash.username} handle="never" className="text-retrogamingpc-text" />{' '}
                {scoreInGame(clash.theirs, game)}.
              </Text>
            ) : null}
          </View>
        )}
      </RetroGamingPCPanel>

      <ChallengeFriendsModal visible={challenging} roundId={round.id} game={game} onClose={() => setChallenging(false)} />
    </View>
  );
}

/** A community game's round: the next games (if any are left) and the list's results so far. */
function ListNext({ listId, onPlayAgain, busy }: { listId: string; onPlayAgain: () => void; busy: boolean }) {
  const info = useListGameInfo(listId);
  const left = info.data ? info.data.gameCount - info.data.answered : 0;
  return (
    <>
      {left > 0 ? <RetroGamingPCButton variant="create" label={`▶ Next ${Math.min(left, ROUND_SIZE)} games`} onPress={onPlayAgain} disabled={busy} /> : null}
      <RetroGamingPCButton variant="navigate" label={left > 0 ? 'Results so far ›' : 'Results ›'} onPress={() => listResults(listId)} />
    </>
  );
}

/** Share to Friends: an opt-in summary (counts and covers, never single scores) in friends' feeds. Tap again to take it back. */
function ShareRoundButton({ roundId, canShare }: { roundId: string; canShare: boolean }) {
  const share = useRoundShare(roundId);
  const toggle = useShareRateRushRound();
  const shareId = share.data ?? null;
  return (
    <RetroGamingPCButton
      variant={shareId ? 'default' : 'create'}
      label={shareId ? 'Shared ✓ · Unshare' : 'Share to Friends'}
      accessibilityHint={shareId ? 'Takes the round off the Friends feed' : 'Posts how many games you rated and your hot takes to the Friends feed'}
      disabled={!canShare || share.isPending || toggle.isPending}
      onPress={() => toggle.mutate({ roundId, shareId })}
    />
  );
}
