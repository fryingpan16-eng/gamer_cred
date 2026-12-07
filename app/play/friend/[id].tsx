import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { GuessTheFriend } from '@/components/play/GuessTheFriend';
import { RetroGamingPCAlert } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { isUuid } from '@/utils/ids';

/** Guess the Friend (migration 000061): guess one friend's ratings. */
export default function GuessTheFriendScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  if (isGuest) return <GuestScreen title="Guess the Friend" feature="play games" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title: 'Guess the Friend' }} />
      {/* A new friend is a new round screen. */}
      {id && isUuid(id) ? <GuessTheFriend key={id} friendId={id} /> : <RetroGamingPCAlert message="That player doesn't exist." />}
    </ScrollView>
  );
}
