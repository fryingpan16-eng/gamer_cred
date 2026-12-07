import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCBadge } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import type { RateRushCrowd } from '@/services/rateRush';
import type { RateRushGameId } from '@/types/database.types';
import { formatRatingInScale, type StoredRating } from '@/utils/rating';
import { crowdVerdict, isHotTake, type FriendScore } from '@/utils/rateRush';

/** A 1–100 score shown in a Rate Rush game's scale ("4★", "A", "87"). */
export function scoreInGame(numeric: number, game: RateRushGameId): string {
  return formatRatingInScale({ numeric, inputScale: 'numeric', input: String(numeric) }, game);
}

export function crowdSourceLabel(crowd: RateRushCrowd | undefined): string | null {
  if (!crowd || crowd.crowd === null || crowd.source === null) return null;
  const n = crowd.count.toLocaleString();
  return crowd.source === 'gamercred'
    ? `GamerCred players · ${n} rating${crowd.count === 1 ? '' : 's'}`
    : `IGDB community score${crowd.count > 0 ? ` · ${n} rating${crowd.count === 1 ? '' : 's'}` : ''}`;
}

/**
 * Shown after you rate a card: the crowd number (GamerCred's average once a
 * game has 5 other ratings, IGDB's until then), a 🌶 hot take when you're far
 * off, and your friends' scores (tap → their review, or their profile).
 */
export function CrowdReveal({
  rating,
  game,
  crowd,
  friends,
}: {
  rating: StoredRating;
  game: RateRushGameId;
  crowd: RateRushCrowd | undefined;
  friends: readonly FriendScore[];
}) {
  const crowdValue = crowd?.crowd ?? null;
  const hot = isHotTake(rating.numeric, crowdValue);
  const verdict = crowdVerdict(rating.numeric, crowdValue);
  const source = crowdSourceLabel(crowd);

  return (
    <View testID="crowd-reveal" className="retrogamingpc-bevel-inset gap-2 bg-retrogamingpc-dark p-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          You: <Text className="font-mono font-bold text-retrogamingpc-text-bright">{formatRatingInScale(rating, game)}</Text>
        </Text>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Crowd:{' '}
          <Text className="font-mono font-bold text-retrogamingpc-text-bright">{crowdValue === null ? '—' : scoreInGame(crowdValue, game)}</Text>
        </Text>
        {hot ? <RetroGamingPCBadge label="🌶 Hot take" variant="main" /> : null}
      </View>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        {[verdict ?? 'No crowd score yet', source].filter(Boolean).join(' · ')}
      </Text>
      {friends.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {friends.map((f) => (
            <Pressable
              key={f.userId}
              accessibilityRole="link"
              accessibilityLabel={`${f.username}: ${scoreInGame(f.numeric, game)}. ${f.reviewId ? 'Open their review' : 'Open their profile'}`}
              onPress={() =>
                f.reviewId
                  ? router.push({ pathname: '/review/[id]', params: { id: f.reviewId } })
                  : router.push({ pathname: '/user/[id]', params: { id: f.userId } })
              }
              className="w-[76px] items-center gap-0.5"
            >
              <View className="w-10">
                <Thumbnail uri={f.avatarUrl} fallback={f.username} shape="square" accessibilityLabel="" />
              </View>
              <UserName userId={f.userId} username={f.username} handle="never" className="text-retrogamingpc-xs font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
              <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text">
                {scoreInGame(f.numeric, game)}
                {f.reviewId ? <Text className="text-retrogamingpc-text-muted"> · Review</Text> : null}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">None of your friends have rated it yet.</Text>
      )}
    </View>
  );
}
