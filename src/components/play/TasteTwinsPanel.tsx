import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { FriendButton } from '@/components/profile/FriendButton';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useTasteTwins } from '@/hooks/useRateRush';
import type { TasteTwin } from '@/services/rateRush';

/**
 * Taste twins (000056): the players whose ratings are closest to yours, over
 * at least 5 games you've both rated. Players can opt out in Settings → Privacy.
 */
export function TasteTwinsPanel() {
  const twins = useTasteTwins();
  return (
    <RetroGamingPCPanel title="Taste twins">
      {twins.isPending ? (
        <RetroGamingPCSpinner label="Finding players who rate like you…" />
      ) : twins.isError ? (
        <RetroGamingPCAlert message={twins.error.message} />
      ) : twins.data.length === 0 ? (
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
          Rate more games to find players who rate like you (5 games in common to start).
        </Text>
      ) : (
        <View className="gap-2">
          {twins.data.map((t) => (
            <TwinRow key={t.userId} twin={t} />
          ))}
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
            Match = how close your scores are on the games you&apos;ve both rated. Settings → Privacy takes you off other players&apos; lists.
          </Text>
        </View>
      )}
    </RetroGamingPCPanel>
  );
}

function TwinRow({ twin }: { twin: TasteTwin }) {
  const name = useShownName(twin.userId, twin.username).name;
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${name}: ${twin.match}% match on ${twin.shared} games. Open profile`}
        onPress={() => router.push({ pathname: '/user/[id]', params: { id: twin.userId } })}
        className="min-w-[180px] flex-1 flex-row items-center gap-2"
      >
        <View className="w-8">
          <Thumbnail uri={twin.avatarUrl} fallback={twin.username} shape="square" accessibilityLabel="" />
        </View>
        <UserName userId={twin.userId} username={twin.username} className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={1} />
        <Text className="font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{twin.match}%</Text>
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{twin.shared} games</Text>
      </Pressable>
      <FriendButton otherId={twin.userId} otherName={name} />
    </View>
  );
}
