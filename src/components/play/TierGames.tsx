import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { RetroGamingPCButton } from '@/components/ui';
import { useTierDropStatus } from '@/hooks/useTierDrop';
import { useThemeColors } from '@/hooks/useTheme';
import { TIER_QUIZZES } from '@/utils/quiz';
import { TIER_DROP_MAX } from '@/utils/tierDrop';

import { QuizzesPanel } from './quiz/Quiz';

/** The Play tab's Tier games (migration 000070): Tier Drop, then Odd Tier Out and Tier Ladder. */
export function TierGamesPanel() {
  return <QuizzesPanel title="Tier games" quizzes={TIER_QUIZZES} lead={<TierDropRow />} />;
}

function TierDropRow() {
  const status = useTierDropStatus();
  const themeColors = useThemeColors();
  const s = status.data;
  const daily = s?.dailyDone ? `Done · ${s.dailyScore ?? 0}/${TIER_DROP_MAX} ›` : s?.dailyStarted ? 'Resume Daily ›' : 'Daily ›';
  return (
    <View className="flex-row items-center gap-3 md:min-w-[230px] md:flex-1 md:basis-[45%]">
      <MaterialCommunityIcons name="format-list-bulleted-type" size={32} color={themeColors.highlight} />
      <View className="flex-1">
        <Text className="text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">Tier Drop</Text>
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text">Put 8 games on a tier list the way the crowd would. A new Daily every day.</Text>
        {s && s.practiceBest > 0 ? <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">Practice best {s.practiceBest}</Text> : null}
      </View>
      <View className="gap-1">
        <RetroGamingPCButton
          testID="tier-drop-daily"
          variant={s?.dailyStarted && !s.dailyDone ? 'navigate' : 'create'}
          label={daily}
          onPress={() => router.push({ pathname: '/play/tier-drop', params: { mode: 'daily' } })}
        />
        <RetroGamingPCButton
          testID="tier-drop-practice"
          variant={s?.practiceOpen ? 'navigate' : 'default'}
          label={s?.practiceOpen ? 'Resume practice ›' : 'Practice ›'}
          onPress={() => router.push({ pathname: '/play/tier-drop', params: { mode: 'practice' } })}
        />
      </View>
    </View>
  );
}
