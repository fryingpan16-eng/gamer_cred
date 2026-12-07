import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { RetroGamingPCButton, RetroGamingPCPanel } from '@/components/ui';
import { generationGroup, generationTitle } from '@/constants/generations';
import type { OpenRateRushRound } from '@/services/rateRush';
import type { RateRushTheme } from '@/types/database.types';
import { RATE_RUSH_GAMES, RATE_RUSH_THEMES, themeLabel } from '@/utils/rateRush';

/**
 * Themed rounds (000056): pick a generation, then the game to play it in. Each
 * generation has its own list of most rated games, so old ones don't run dry.
 */
export function ThemedRounds({ open }: { open: readonly OpenRateRushRound[] }) {
  const [theme, setTheme] = useState<RateRushTheme>('6');
  const group = generationGroup(theme);

  return (
    <RetroGamingPCPanel title="Themed rounds">
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">One console generation at a time: 10 of its most rated games.</Text>
        <View className="flex-row flex-wrap gap-1.5" accessibilityRole="radiogroup" accessibilityLabel="Generation">
          {RATE_RUSH_THEMES.map((t) => {
            const resuming = open.some((r) => r.kind === 'theme' && r.theme === t);
            return (
              <RetroGamingPCButton
                key={t}
                variant={t === theme ? 'primary' : 'default'}
                label={`${themeLabel(t)}${resuming ? ' •' : ''}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: t === theme }}
                accessibilityHint={resuming ? 'You have an unfinished round here' : undefined}
                onPress={() => setTheme(t)}
              />
            );
          })}
        </View>
        {group ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{generationTitle(group)}</Text> : null}
        <View className="flex-row flex-wrap gap-2">
          {RATE_RUSH_GAMES.map((g) => {
            const round = open.find((r) => r.kind === 'theme' && r.theme === theme && r.game === g.id);
            return (
              <RetroGamingPCButton
                key={g.id}
                variant={round ? 'navigate' : 'create'}
                label={round ? `Resume ${g.name} · ${round.answered}/${round.game_ids.length} ›` : `${g.name} ›`}
                onPress={() => router.push({ pathname: '/play/[game]', params: { game: g.id, mode: 'theme', theme } })}
              />
            );
          })}
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}
