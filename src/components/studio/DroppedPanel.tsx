import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { CoverShowcase, SHOWCASE_PREVIEW } from '@/components/games/CoverShowcase';
import { RetroGamingPCButton } from '@/components/ui';
import { useMemberId } from '@/hooks/useAuth';
import { useDrops, useForgetDrop, usePickBackUp } from '@/hooks/useDrops';
import { useNowPlaying } from '@/hooks/useNowPlaying';
import { showToast } from '@/hooks/useToastStore';
import { dropTag, firstFreeSlot } from '@/utils/drops';

/**
 * Your dropped games on the Quest Log (below Now Playing, migration 000068):
 * the reason under each cover, "Pick up" back into a free Now Playing slot, ✕ to
 * take it off the list. Hidden until you've dropped something.
 */
export function DroppedPanel() {
  const viewerId = useMemberId();
  const drops = useDrops(viewerId);
  const nowPlaying = useNowPlaying();
  const pickUp = usePickBackUp();
  const forget = useForgetDrop();
  const rows = drops.data ?? [];
  if (rows.length === 0) return null;

  const byId = new Map(rows.map((d) => [d.game_id, d] as const));
  const full = firstFreeSlot(nowPlaying.data ?? []) === null;

  return (
    <CoverShowcase
      title={`Dropped (${rows.length})`}
      gameIds={rows.map((d) => d.game_id)}
      isPending={drops.isPending}
      error={drops.error}
      tagFor={(id) => {
        const d = byId.get(id);
        return d ? dropTag(d.reason, d.progress) : null;
      }}
      onRemove={(id, name) => {
        forget.mutate(id);
        showToast(`Took ${name} off your dropped games`, 'info');
      }}
      actionFor={(id, name) => (
        <RetroGamingPCButton
          variant="create"
          label="Pick up"
          accessibilityLabel={`Pick ${name} back up into Now Playing`}
          disabled={full || pickUp.isPending}
          onPress={() => pickUp.mutate(id, { onSuccess: () => showToast(`${name} is back in Now Playing`, 'success') })}
          className="px-1"
        />
      )}
      empty={null}
      footer={
        <View className="gap-1">
          {full ? (
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">All four Now Playing slots are full. Free one to pick a game back up.</Text>
          ) : null}
          {rows.length > SHOWCASE_PREVIEW && viewerId ? (
            <View className="flex-row justify-end">
              <RetroGamingPCButton
                variant="navigate"
                label={`View all ${rows.length}`}
                onPress={() => router.push({ pathname: '/dropped/[userId]', params: { userId: viewerId } })}
              />
            </View>
          ) : null}
        </View>
      }
    />
  );
}
