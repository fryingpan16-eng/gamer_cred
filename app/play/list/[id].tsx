import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { RateRushRound } from '@/components/play/RateRushRound';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCSpinner } from '@/components/ui';
import { UserName } from '@/components/user/UserName';
import { useIsGuest } from '@/hooks/useAuth';
import { useList } from '@/hooks/useLists';
import { useListGameInfo } from '@/hooks/useRateRush';
import { isUuid } from '@/utils/ids';
import { RATE_RUSH_LIST_MAX } from '@/utils/rateRush';

/**
 * A community game (migration 000057): a list played in Rate Rush, 10 cards at
 * a time in the game its creator picked. Progress carries over between rounds.
 */
export default function ListGameScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const listId = isUuid(params.id) ? params.id : null;
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  const info = useListGameInfo(isGuest ? null : listId);
  const list = useList(listId);

  if (isGuest) return <GuestScreen title="Community game" feature="play Rate Rush and rate games" />;
  const back = <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />;

  let body: React.ReactNode;
  if (listId !== null && info.isPending) body = <RetroGamingPCSpinner label="Loading the game…" />;
  else if (info.isError) body = <RetroGamingPCAlert message={info.error.message} />;
  else if (!info.data) {
    body = (
      <View className="gap-2">
        <RetroGamingPCAlert message="This list was deleted, or it is private." />
        <View className="flex-row">{back}</View>
      </View>
    );
  } else if (!info.data.playable) {
    body = (
      <View className="gap-2">
        <RetroGamingPCAlert
          message={
            info.data.gameCount === 0
              ? 'This list has no games yet.'
              : `Only lists of up to ${RATE_RUSH_LIST_MAX} games can be played. This one has ${info.data.gameCount}.`
          }
        />
        <View className="flex-row">{back}</View>
      </View>
    );
  } else {
    const owner = list.data?.owner ?? null;
    body = (
      <>
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          <Text
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/list/[id]', params: { id: listId! } })}
            className="font-bold text-retrogamingpc-text-bright underline"
          >
            {list.data?.title ?? 'The list'}
          </Text>
          {owner ? (
            <>
              {' by '}
              <UserName userId={owner.id} username={owner.username} handle="never" className="text-retrogamingpc-text" />
            </>
          ) : null}
          {` · ${info.data.answered} of ${info.data.gameCount} played`}
        </Text>
        <RateRushRound key={listId} game={info.data.game} source={{ kind: 'list', listId: listId! }} />
      </>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: list.data?.title ?? 'Community game' }} />
      {body}
    </ScrollView>
  );
}
