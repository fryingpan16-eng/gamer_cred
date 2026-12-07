import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { YearGuess } from '@/components/play/YearGuess';
import { useIsGuest } from '@/hooks/useAuth';
import { isYearGuessMode } from '@/utils/playGames';

/** Year Guess (migration 000061): `?mode=year` (default) or `?mode=generation`. */
export default function YearGuessScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const picked = isYearGuessMode(mode) ? mode : 'year';
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  if (isGuest) return <GuestScreen title="Year Guess" feature="play games" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title: 'Year Guess' }} />
      <YearGuess key={picked} mode={picked} />
    </ScrollView>
  );
}
