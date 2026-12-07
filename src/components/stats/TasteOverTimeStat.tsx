import { Text, View } from 'react-native';

import { RatingChangeRow } from '@/components/ratingHistory/RatingHistory';
import { RetroGamingPCBarChart } from '@/components/ui';
import { useMemberId } from '@/hooks/useAuth';
import { useGameLookup } from '@/hooks/useGames';
import { useRatingChanges, useRatingsByYear } from '@/hooks/useRatingHistory';
import type { BarDatum } from '@/utils/stats';

import { StatFrame } from './StatFrame';

/**
 * Taste Over Time (rating history, migration 000060): your average score by
 * the year you gave it, and the games you've changed your mind about.
 */
export function TasteOverTimeStat() {
  const memberId = useMemberId();
  const years = useRatingsByYear(memberId);
  const changes = useRatingChanges(memberId);
  const list = (changes.data ?? []).slice(0, 20);
  const lookup = useGameLookup(list.map((c) => c.gameId));
  const bars: BarDatum[] = (years.data ?? []).map((y) => ({
    key: String(y.year),
    label: String(y.year),
    value: Math.round(y.average),
    detail: `${y.ratings.toLocaleString()} score${y.ratings === 1 ? '' : 's'} given, average ${y.average} / 100`,
  }));
  return (
    <StatFrame
      isPending={years.isPending || changes.isPending}
      error={years.error ?? changes.error}
      isEmpty={bars.length === 0}
      emptyMessage="Rate some games to see how your taste moves."
      onRetry={() => {
        void years.refetch();
        void changes.refetch();
      }}
    >
      <View className="gap-3">
        <RetroGamingPCBarChart title="Average score by the year you gave it (out of 100)" data={bars} orientation="vertical" />
        <Text className="retrogamingpc-label">Changed your mind</Text>
        {list.length === 0 ? (
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
            No changes yet. Every new score for a game is kept here; Play → Re-rate brings old ratings back.
          </Text>
        ) : (
          <View className="gap-1.5">
            {list.map((c) => (
              <RatingChangeRow key={c.gameId} change={c} record={lookup.data?.get(c.gameId)} />
            ))}
          </View>
        )}
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
          Who can see your history: Settings → Privacy (only you, unless you choose otherwise).
        </Text>
      </View>
    </StatFrame>
  );
}
