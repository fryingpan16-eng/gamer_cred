import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { RetroGamingPCButton } from '@/components/ui';
import { TOUCH_SLOP } from '@/utils/platform';
import { useAuthStore } from '@/hooks/useAuth';
import { useRateRushStatus, useSetRateRushCardHidden } from '@/hooks/useRateRush';
import { useThemeColors } from '@/hooks/useTheme';
import { HOME_CARD_BLURB, homeCardLine } from '@/utils/rateRush';

/**
 * Pinned under Home's tab bar: a way into Rate Rush, with today's Daily and
 * challenges waiting (000056; no push notifications). ✕ hides it (members;
 * saved on the profile), Settings → Rate Rush brings it back. Guests see it
 * too and land on the Play tab's sign-up prompt.
 */
export function RateRushHomeCard() {
  const themeColors = useThemeColors();
  const isGuest = useAuthStore((s) => s.isGuest);
  const hidden = useAuthStore((s) => s.profile?.rate_rush_card_hidden ?? false);
  const setHidden = useSetRateRushCardHidden();
  const status = useRateRushStatus(!isGuest && !hidden);
  if (hidden && !isGuest) return null;
  const line = isGuest ? HOME_CARD_BLURB : homeCardLine(status.data);

  return (
    <View testID="rate-rush-home-card" className="retrogamingpc-bevel flex-row items-center gap-2 bg-retrogamingpc-card px-2 py-1.5">
      <MaterialCommunityIcons name="cards-playing-outline" size={24} color={themeColors.highlight} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Rate Rush: ${line}. Open Play`}
        onPress={() => router.navigate('/play')}
        className="flex-1"
      >
        <Text className="text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">Rate Rush</Text>
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text" numberOfLines={2}>
          {line}
        </Text>
      </Pressable>
      <RetroGamingPCButton variant="navigate" label="Play ›" onPress={() => router.navigate('/play')} />
      {isGuest ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide the Rate Rush card. Settings brings it back"
          hitSlop={TOUCH_SLOP}
          onPress={() => setHidden.mutate(true)}
          className="h-8 w-8 items-center justify-center"
        >
          <Text className="font-mono text-retrogamingpc-sm font-bold" style={{ color: themeColors.cancelText }}>
            ✕
          </Text>
        </Pressable>
      )}
    </View>
  );
}
