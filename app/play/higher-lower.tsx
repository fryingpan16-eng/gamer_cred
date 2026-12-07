import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { HigherOrLower } from '@/components/play/HigherOrLower';
import { useIsGuest } from '@/hooks/useAuth';

/** Higher or Lower (migration 000061): is the next game rated higher or lower by the crowd? */
export default function HigherOrLowerScreen() {
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  if (isGuest) return <GuestScreen title="Higher or Lower" feature="play games" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title: 'Higher or Lower' }} />
      <HigherOrLower />
    </ScrollView>
  );
}
