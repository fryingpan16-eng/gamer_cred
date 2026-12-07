import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { RateRushRound } from '@/components/play/RateRushRound';
import { RetroGamingPCAlert, RetroGamingPCButton } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { isRateRushGameId, rateRushGame, sourceFromParams } from '@/utils/rateRush';

/**
 * A Rate Rush round: `/play/stars` (Star Rush), `/play/tier` (Tier Rush),
 * `/play/numeric` (Score Rush). `?mode=daily`, `?mode=theme&theme=6` or
 * `?mode=challenge&challenge=<id>` pick the round (000056); none = a quick round.
 */
export default function RateRushRoundScreen() {
  const { game, mode, theme, challenge } = useLocalSearchParams<{ game?: string; mode?: string; theme?: string; challenge?: string }>();
  const source = sourceFromParams({ mode, theme, challenge });
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();

  if (!isRateRushGameId(game)) {
    return (
      <View className="flex-1 gap-2 bg-retrogamingpc-dark p-3">
        <Stack.Screen options={{ title: 'Rate Rush' }} />
        <RetroGamingPCAlert message="That game doesn't exist." />
        <View className="flex-row">
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </View>
    );
  }
  if (isGuest) return <GuestScreen title={rateRushGame(game).name} feature="play Rate Rush and rate games" />;

  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: rateRushGame(game).name }} />
      <RateRushRound
        // A new source is a new round screen.
        key={`${game}:${mode ?? ''}:${theme ?? ''}:${challenge ?? ''}`}
        game={game}
        source={source}
      />
    </ScrollView>
  );
}
