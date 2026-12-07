import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel } from '@/components/ui';
import type { RateRushItem } from '@/services/rateRush';
import type { RateRushGameId } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { consistency, consistencyVerdict, rerateSummary } from '@/utils/playGames';
import { formatRatingInScale, type StoredRating } from '@/utils/rating';

import { scoreInGame } from './CrowdReveal';

/**
 * Re-rate (migration 000061): Rate Rush rounds of games you rated 30+ days
 * ago, your old score hidden until you answer. The new score becomes your
 * rating (unless you're in practice mode); Keep my old score undoes it.
 */

/** On the card after you answer: then and now, and how consistent you were. */
export function RerateReveal({
  reveal,
  game,
  onKeepOld,
  busy,
}: {
  reveal: { rating: StoredRating; kept?: boolean; before?: StoredRating | null };
  game: RateRushGameId;
  onKeepOld: () => void;
  busy: boolean;
}) {
  const before = reveal.before ?? null;
  if (!before) return null;
  const score = consistency(before.numeric, reveal.rating.numeric);
  const same = before.numeric === reveal.rating.numeric;
  return (
    <View className="retrogamingpc-bevel-inset gap-1 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Before: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{formatRatingInScale(before, before.inputScale)}</Text>
        </Text>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Now: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{formatRatingInScale(reveal.rating, game)}</Text>
        </Text>
        <RetroGamingPCBadge label={`${score}% · ${consistencyVerdict(score)}`} variant={score >= 85 ? 'published' : 'neutral'} />
      </View>
      {!same && !reveal.kept ? (
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="flex-1 text-retrogamingpc-xs text-retrogamingpc-text-muted">Your new score is your rating now. Rather keep the old one?</Text>
          <RetroGamingPCButton label={`Keep ${formatRatingInScale(before, game)}`} onPress={onKeepOld} disabled={busy} />
        </View>
      ) : null}
    </View>
  );
}

/** The results screen's panel: how consistent you were, and your biggest change of mind. */
export function RerateResults({
  items,
  game,
  games,
}: {
  items: readonly RateRushItem[];
  game: RateRushGameId;
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
}) {
  const summary = rerateSummary(items);
  const nameOf = (id: number) => games?.get(id)?.name ?? `Game #${id}`;
  const pairs = items.filter((i) => i.rating !== null && i.prev_rating !== null);
  return (
    <RetroGamingPCPanel title="Then and now">
      {summary.consistency === null ? (
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">Rate a few games to see how your taste has moved.</Text>
      ) : (
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            <RetroGamingPCBadge label={`${summary.consistency}% consistent · ${consistencyVerdict(summary.consistency)}`} variant="published" />
            <RetroGamingPCBadge label={`Changed ${summary.changed} of ${summary.scored}`} />
          </View>
          {summary.biggest ? (
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
              Biggest change of mind: <Text className="font-bold text-retrogamingpc-text-bright">{nameOf(summary.biggest.gameId)}</Text>,{' '}
              {scoreInGame(summary.biggest.before, game)} → {scoreInGame(summary.biggest.now, game)}.
            </Text>
          ) : (
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text">You gave every game the same score as before.</Text>
          )}
          <View className="gap-1">
            {pairs.map((i) => (
              <Pressable
                key={i.game_id}
                accessibilityRole="link"
                accessibilityLabel={`${nameOf(i.game_id)}: ${scoreInGame(i.prev_rating!, game)} then, ${scoreInGame(i.rating!, game)} now. Open game page`}
                onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(i.game_id) } })}
                className="flex-row items-center gap-2"
              >
                <View className="w-8">
                  <CoverTile game={games?.get(i.game_id)} gameId={i.game_id} />
                </View>
                <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={1}>
                  {nameOf(i.game_id)}
                </Text>
                <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">
                  {scoreInGame(i.prev_rating!, game)} → <Text className="font-bold text-retrogamingpc-text-bright">{scoreInGame(i.rating!, game)}</Text>
                </Text>
              </Pressable>
            ))}
          </View>
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
            Every change is kept in your rating history (game pages, Stats → Taste Over Time).
          </Text>
        </View>
      )}
    </RetroGamingPCPanel>
  );
}
