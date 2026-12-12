import { router } from 'expo-router';
import { View } from 'react-native';

import { CoverShowcase, SHOWCASE_PREVIEW } from '@/components/games/CoverShowcase';
import { RetroGamingPCButton } from '@/components/ui';
import { useDrops } from '@/hooks/useDrops';
import { dropTag } from '@/utils/drops';

/**
 * A player's dropped games on their profile (migration 000068), with the reason
 * under each cover. Seen like their Now Playing (RLS withholds the rows
 * otherwise); shown only when there's something to show.
 */
export function DroppedShowcase({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const drops = useDrops(userId);
  const rows = drops.data ?? [];
  if (rows.length === 0) return null;
  const byId = new Map(rows.map((d) => [d.game_id, d] as const));

  return (
    <CoverShowcase
      title={`Dropped (${rows.length})`}
      gameIds={rows.map((d) => d.game_id)}
      isPending={drops.isPending}
      error={drops.error}
      headerRight={isOwner ? <RetroGamingPCButton variant="navigate" label="Manage" onPress={() => router.push('/post')} /> : undefined}
      tagFor={(id) => {
        const d = byId.get(id);
        return d ? dropTag(d.reason, d.progress) : null;
      }}
      empty={null}
      footer={
        rows.length > SHOWCASE_PREVIEW ? (
          <View className="flex-row justify-end">
            <RetroGamingPCButton
              variant="navigate"
              label={`View all ${rows.length}`}
              onPress={() => router.push({ pathname: '/dropped/[userId]', params: { userId } })}
            />
          </View>
        ) : undefined
      }
    />
  );
}
