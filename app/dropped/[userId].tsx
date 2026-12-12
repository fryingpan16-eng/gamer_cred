import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { CoverGridScreen } from '@/components/games/CoverGridScreen';
import { RetroGamingPCAlert } from '@/components/ui';
import { useDrops } from '@/hooks/useDrops';
import { useProfile, useViewerId } from '@/hooks/useProfile';
import { DROPS_MAX } from '@/services/drops';
import { shownName } from '@/utils/nameRules';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A player's dropped games, newest first (seen like their Now Playing; RLS decides). */
export default function DroppedScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const validId = typeof userId === 'string' && UUID_PATTERN.test(userId);
  const viewerId = useViewerId();
  const profile = useProfile(validId ? userId : null);
  const isOwner = validId && userId === viewerId;
  const hidden = !isOwner && profile.data?.now_playing_visibility === 'private';
  const drops = useDrops(validId && !hidden ? userId : null);
  const ids = drops.data?.map((d) => d.game_id);
  const title = isOwner ? 'Your Dropped Games' : profile.data ? `${shownName(profile.data.username, profile.data.display_name)}’s Dropped Games` : 'Dropped Games';

  return (
    <View className="flex-1 bg-retrogamingpc-dark">
      <Stack.Screen options={{ title }} />
      {!validId ? (
        <View className="p-3">
          <RetroGamingPCAlert message="This player doesn't exist." />
        </View>
      ) : hidden ? (
        <View className="p-3">
          <RetroGamingPCAlert tone="info" message="This player keeps their games private." />
        </View>
      ) : (
        <CoverGridScreen
          gameIds={ids}
          total={ids?.length ?? 0}
          max={DROPS_MAX}
          isPending={drops.isPending || profile.isPending}
          error={drops.error}
          onRetry={() => void drops.refetch()}
          emptyText="No dropped games to show."
          filterLabel="Filter dropped games"
        />
      )}
    </View>
  );
}
