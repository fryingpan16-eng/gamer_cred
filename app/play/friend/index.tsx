import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { FriendPickList } from '@/components/play/GuessTheFriend';
import { useIsGuest } from '@/hooks/useAuth';

/** Guess the Friend (migration 000061): pick a friend. */
export default function GuessTheFriendPickScreen() {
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
      <FriendPickList />
    </ScrollView>
  );
}
