import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCPanel } from '@/components/ui';
import { useMemberId } from '@/hooks/useAuth';
import { useGameLookup } from '@/hooks/useGames';
import { useGameRatingHistory, useRatingChanges } from '@/hooks/useRatingHistory';
import type { RatingChange } from '@/services/ratingHistory';
import type { IgdbGameResult } from '@/types/igdb';
import { formatRatingInScale, type StoredRating } from '@/utils/rating';

/**
 * Rating history (migration 000060): every score kept, the latest active.
 * Who sees a player's history follows their Settings → Privacy choice (RLS);
 * nothing shows when it's hidden or there's been no change.
 */

/** "Mar 2024". */
export function monthYear(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** A score as it was given ("4★", "B", "72"). */
export const asGiven = (rating: StoredRating) => formatRatingInScale(rating, rating.inputScale);

/** The game page, under your rating: "Your history: 3★ (Mar 2024) → 4★ (Dec 2026)". */
export function RatingHistoryLine({ gameId }: { gameId: number }) {
  const memberId = useMemberId();
  const history = useGameRatingHistory(memberId, gameId);
  const entries = history.data ?? [];
  if (entries.length < 2) return null;
  const shown = entries.slice(-5);
  return (
    <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted" accessibilityLabel={`Your rating history: ${shown.map((e) => `${asGiven(e.rating)} in ${monthYear(e.day)}`).join(', then ')}`}>
      Your history:{' '}
      {shown.map((e, i) => (
        <Text key={e.day}>
          {i > 0 ? ' → ' : entries.length > shown.length ? '… ' : ''}
          <Text className="font-mono font-bold text-retrogamingpc-text">{asGiven(e.rating)}</Text> ({monthYear(e.day)})
        </Text>
      ))}
    </Text>
  );
}

/** One game whose score changed: cover, name, first → latest. */
export function RatingChangeRow({ change, record }: { change: RatingChange; record: IgdbGameResult | undefined }) {
  const name = record?.name ?? `Game #${change.gameId}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${name}: ${asGiven(change.first)} in ${monthYear(change.firstAt)}, now ${asGiven(change.last)}. Open game page`}
      onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(change.gameId) } })}
      className="flex-row items-center gap-2"
    >
      <View className="w-8">
        <CoverTile game={record} gameId={change.gameId} />
      </View>
      <View className="flex-1">
        <Text className="text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1}>
          {name}
        </Text>
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
          {monthYear(change.firstAt)} → {monthYear(change.lastAt)}
          {change.entries > 2 ? ` · ${change.entries} scores` : ''}
        </Text>
      </View>
      <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">
        {asGiven(change.first)} → <Text className="font-bold text-retrogamingpc-text-bright">{asGiven(change.last)}</Text>
      </Text>
    </Pressable>
  );
}

/** Another player's profile: games they changed their mind about (only if they share their history with you). */
export function RatingChangesPanel({ userId }: { userId: string }) {
  const changes = useRatingChanges(userId);
  const top = (changes.data ?? []).slice(0, 5);
  const lookup = useGameLookup(top.map((c) => c.gameId));
  if (top.length === 0) return null;
  return (
    <RetroGamingPCPanel title="Changed their mind">
      <View className="gap-1.5">
        {top.map((c) => (
          <RatingChangeRow key={c.gameId} change={c} record={lookup.data?.get(c.gameId)} />
        ))}
      </View>
    </RetroGamingPCPanel>
  );
}
