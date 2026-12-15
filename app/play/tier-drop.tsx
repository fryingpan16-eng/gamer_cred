import { useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { TierDrop } from '@/components/play/TierDrop';
import { useIsGuest } from '@/hooks/useAuth';

/** Tier Drop (migration 000070): today's Daily board, or a practice board with ?mode=practice. */
export default function TierDropScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  const kind = mode === 'practice' ? 'practice' : 'daily';
  if (isGuest) return <GuestScreen title="Tier Drop" feature="play Tier Drop" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      {/* A fresh board per mode: Daily and practice never share placements. */}
      <TierDrop key={kind} kind={kind} />
    </ScrollView>
  );
}
