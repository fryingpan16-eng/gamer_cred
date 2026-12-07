import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { RetroGamingPCTierBadge } from '@/components/ui';
import { NUMERIC_MAX, NUMERIC_MIN } from '@/constants/ratingRubric';
import { HERO_SCORE } from '@/constants/scoreBox';
import { useThemeColors } from '@/hooks/useTheme';
import { numericToTier, tierDefinitionForNumeric } from '@/utils/rating';
import { clampScore, scoreFromPosition } from '@/utils/rateRush';

type WebKeyEvent = { key: string; preventDefault: () => void };

const THUMB_WIDTH = 20;

/**
 * Score Rush's 1–100 input: drag the slider for a rough score, fine-tune with
 * the big − / + buttons. No keyboard needed. Web: arrow keys ±1, Page Up/Down ±10.
 */
export function ScoreSlider({ value, onChange, disabled = false }: { value: number; onChange: (value: number) => void; disabled?: boolean }) {
  const themeColors = useThemeColors();
  const [width, setWidth] = useState(0);
  const tier = tierDefinitionForNumeric(value);
  const ratio = (value - NUMERIC_MIN) / (NUMERIC_MAX - NUMERIC_MIN);
  const step = (delta: number) => onChange(clampScore(value + delta));
  const setFromX = (x: number) => onChange(scoreFromPosition(x, width));

  const onKeyDown = (e: WebKeyEvent) => {
    const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    step(delta);
  };
  // react-native-web forwards tabIndex/onKeyDown to the DOM node; native ignores them.
  const webKeyboard = !disabled && Platform.OS === 'web' ? { tabIndex: 0, onKeyDown } : {};

  const stepButton = (delta: 1 | -1) => (
    <Pressable
      testID={`score-slider-${delta > 0 ? 'up' : 'down'}`}
      accessibilityRole="button"
      accessibilityLabel={delta > 0 ? 'Increase by 1' : 'Decrease by 1'}
      disabled={disabled}
      onPress={() => step(delta)}
      className="h-11 w-11 items-center justify-center"
    >
      <View className="retrogamingpc-bevel h-10 w-10 items-center justify-center bg-retrogamingpc-button">
        <Text className="text-retrogamingpc-xl font-bold text-retrogamingpc-text-bright">{delta > 0 ? '+' : '−'}</Text>
      </View>
    </Pressable>
  );

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-center gap-3">
        {stepButton(-1)}
        <View className="min-w-[96px] flex-row items-baseline justify-center">
          <Text className={`${HERO_SCORE.valueClass} text-retrogamingpc-text-bright`}>{value}</Text>
          <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text-muted"> /{NUMERIC_MAX}</Text>
        </View>
        {stepButton(1)}
        <RetroGamingPCTierBadge tier={numericToTier(value)} size="compact" />
      </View>
      <View
        {...(webKeyboard as object)}
        testID="score-slider"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Score, 1 to 100"
        accessibilityValue={{ min: NUMERIC_MIN, max: NUMERIC_MAX, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setFromX(e.nativeEvent.locationX)}
        onResponderMove={(e) => setFromX(e.nativeEvent.locationX)}
        className="h-11 justify-center"
      >
        <View pointerEvents="none" className="retrogamingpc-bevel-inset h-3 overflow-hidden bg-retrogamingpc-dark">
          <View className="h-full" style={{ width: `${ratio * 100}%`, backgroundColor: tier.color }} />
        </View>
        <View
          pointerEvents="none"
          className="retrogamingpc-bevel absolute h-8 bg-retrogamingpc-button"
          style={{ width: THUMB_WIDTH, left: Math.min(Math.max(0, ratio * width - THUMB_WIDTH / 2), Math.max(0, width - THUMB_WIDTH)) }}
        >
          <View className="mx-auto mt-1 h-6 w-1" style={{ backgroundColor: themeColors.highlight }} />
        </View>
      </View>
    </View>
  );
}
