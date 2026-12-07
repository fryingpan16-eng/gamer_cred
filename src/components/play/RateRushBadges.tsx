import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import { RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useBadgeProgress, useRateRushBadges } from '@/hooks/useRateRush';
import { useThemeColors } from '@/hooks/useTheme';
import { cn } from '@/utils/cn';
import { BADGE_CENTURY, RATE_RUSH_BADGES, RATE_RUSH_THEMES, rateRushBadge, type RateRushBadge } from '@/utils/rateRush';

/**
 * Rate Rush badges (000058) on a profile: cosmetic only, earned by playing.
 * Nothing shows until a player has one.
 */
export function RateRushBadgesRow({ userId }: { userId: string }) {
  const badges = useRateRushBadges(userId);
  if (!badges.data || badges.data.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-1" accessibilityLabel="Rate Rush badges">
      {badges.data.map((b) => (
        <BadgeChip key={b.badge} badge={rateRushBadge(b.badge)} earned />
      ))}
    </View>
  );
}

function BadgeChip({ badge, earned }: { badge: RateRushBadge; earned: boolean }) {
  const themeColors = useThemeColors();
  return (
    <View
      accessible
      accessibilityLabel={`${badge.name} badge${earned ? '' : ', not earned yet'}: ${badge.how}`}
      className={cn('retrogamingpc-bevel min-h-[24px] flex-row items-center gap-1 bg-retrogamingpc-button px-1.5', !earned && 'opacity-50')}
    >
      <MaterialCommunityIcons name={badge.icon} size={14} color={earned ? themeColors.highlight : themeColors.textMuted} />
      <Text className="text-retrogamingpc-xs font-bold text-retrogamingpc-text-bright">{badge.name}</Text>
    </View>
  );
}

/** The Play tab's badge case: every badge, how to earn it and how far along you are. */
export function BadgesPanel({ userId }: { userId: string }) {
  const badges = useRateRushBadges(userId);
  const progress = useBadgeProgress();
  const earned = new Set((badges.data ?? []).map((b) => b.badge));
  const note = (id: RateRushBadge['id']): string | null => {
    if (!progress.data || earned.has(id)) return null;
    if (id === 'century') return `${Math.min(progress.data.rated, BADGE_CENTURY)} / ${BADGE_CENTURY}`;
    if (id === 'generation_sweep') return `${progress.data.generations} / ${RATE_RUSH_THEMES.length}`;
    return null;
  };

  return (
    <RetroGamingPCPanel title={`Badges · ${earned.size} of ${RATE_RUSH_BADGES.length}`}>
      {badges.isPending ? (
        <RetroGamingPCSpinner label="Loading badges…" />
      ) : (
        <View className="gap-2">
          {RATE_RUSH_BADGES.map((b) => (
            <View key={b.id} className="flex-row flex-wrap items-center gap-2">
              <BadgeChip badge={b} earned={earned.has(b.id)} />
              <Text className="min-w-[160px] flex-1 text-retrogamingpc-xs text-retrogamingpc-text">{b.how}</Text>
              {earned.has(b.id) ? (
                <Text className="text-retrogamingpc-xs font-bold text-retrogamingpc-text-bright">Earned ✓</Text>
              ) : note(b.id) ? (
                <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">{note(b.id)}</Text>
              ) : null}
            </View>
          ))}
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
            Badges show on your profile. They&apos;re just for fun: they never change scores, rankings or lists.
          </Text>
        </View>
      )}
    </RetroGamingPCPanel>
  );
}
