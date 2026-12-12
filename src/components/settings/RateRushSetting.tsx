import { useState } from 'react';
import { Text, View } from 'react-native';

import { PracticeSwitch } from '@/components/play/PracticeMode';
import { RetroGamingPCButton, RetroGamingPCConfirmModal } from '@/components/ui';
import { useRateRushSkipCount, useResetRateRushSkips } from '@/hooks/useRateRush';

/** Settings → Rate Rush: practice mode and skipped ("Didn't play") games. */
export function RateRushSetting() {
  const skips = useRateRushSkipCount();
  const reset = useResetRateRushSkips();
  const [confirming, setConfirming] = useState(false);
  const count = skips.data ?? 0;

  return (
    <View className="gap-3">
      <PracticeSwitch />
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text">
          {skips.isPending
            ? 'Counting skipped games…'
            : `${count.toLocaleString()} skipped game${count === 1 ? '' : 's'}. Each comes back after 6 months, or reset them now.`}
        </Text>
        <RetroGamingPCButton
          variant="danger"
          label="Reset skipped games"
          disabled={count === 0 || reset.isPending}
          onPress={() => setConfirming(true)}
        />
      </View>
      <RetroGamingPCConfirmModal
        visible={confirming}
        title="Reset skipped games?"
        message="Every game you marked Didn't play can come up in Rate Rush again. Your ratings and Backlog don't change."
        confirmLabel="Reset"
        destructive
        busy={reset.isPending}
        onConfirm={() => reset.mutate(undefined, { onSettled: () => setConfirming(false) })}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}
