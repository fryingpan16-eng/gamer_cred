import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { GuessTheCrowd } from '@/components/play/GuessTheCrowd';
import { useIsGuest } from '@/hooks/useAuth';

/** Rate Rush's fourth game (migration 000056): guess the crowd's score for today's Daily games. */
export default function GuessTheCrowdScreen() {
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  if (isGuest) return <GuestScreen title="Guess the Crowd" feature="play Rate Rush" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <GuessTheCrowd />
    </ScrollView>
  );
}
