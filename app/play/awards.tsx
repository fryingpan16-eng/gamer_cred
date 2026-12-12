import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { AwardsNight, AwardsPicker } from '@/components/play/awards/AwardsNight';
import { useIsGuest } from '@/hooks/useAuth';
import { ceremonyName, ceremonyParam, parseCeremony } from '@/utils/awards';

/** Awards Night (migration 000064): the ceremony list, or `?ceremony=tga-2018` / `spike-2007` / `mix`. */
export default function AwardsScreen() {
  const { ceremony } = useLocalSearchParams<{ ceremony?: string }>();
  const picked = parseCeremony(ceremony);
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  if (isGuest) return <GuestScreen title="Awards Night" feature="play games" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title: picked ? ceremonyName(picked) : 'Awards Night' }} />
      {picked ? <AwardsNight key={ceremonyParam(picked)} ceremony={picked} /> : <AwardsPicker />}
    </ScrollView>
  );
}
