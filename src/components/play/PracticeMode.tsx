import { Text, View } from 'react-native';

import { RetroGamingPCBadge, RetroGamingPCCheckbox } from '@/components/ui';
import { useRateRushPractice, useSetRateRushPractice } from '@/hooks/useRateRush';

/**
 * Practice mode (000059): "Save my Rate Rush ratings to my profile", on by
 * default. Off = practice: scores count inside Rate Rush (results, friend
 * match, challenges, community games, badges) but are never saved as ratings.
 * The same switch sits in Settings → Rate Rush and on the Play tab.
 */
export function PracticeSwitch() {
  const practice = useRateRushPractice();
  const set = useSetRateRushPractice();
  return (
    <RetroGamingPCCheckbox
      checked={!practice}
      label="Save my Rate Rush ratings to my profile"
      description={
        practice
          ? "Practice mode: your Rate Rush scores stay in Rate Rush. They aren't on your profile, in Stats or in any game's score, and your saved ratings don't change."
          : 'Your Rate Rush scores are normal ratings: on your profile, in Stats and in each game’s score. Untick to practise without changing them.'
      }
      onToggle={() => set.mutate(!practice)}
      disabled={set.isPending}
    />
  );
}

/** On a card or results screen: this score isn't saved to your profile. */
export function PracticeNote({ text }: { text: string }) {
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      <RetroGamingPCBadge label="Practice" variant="draft" />
      <Text className="flex-1 text-retrogamingpc-xs text-retrogamingpc-text-muted">{text}</Text>
    </View>
  );
}
