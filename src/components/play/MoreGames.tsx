import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';

import { RetroGamingPCButton, RetroGamingPCPanel } from '@/components/ui';
import { useMoreStatus } from '@/hooks/usePlayGames';
import { useThemeColors } from '@/hooks/useTheme';
import type { MoreStatus } from '@/services/playGames';
import { RERATE_MIN_DAYS, YEAR_GUESS_MODES } from '@/utils/playGames';
import { RATE_RUSH_GAMES } from '@/utils/rateRush';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/**
 * The Play tab's other games (migration 000061): Re-rate, Higher or Lower,
 * Guess the Friend and Year Guess; and Awards Night (000064).
 */
export function MoreGames() {
  const status = useMoreStatus();
  const s: MoreStatus | undefined = status.data;
  return (
    <View className="gap-3 md:flex-row md:flex-wrap">
      <Tile
        name="Re-rate"
        icon="history"
        blurb={`Games you rated ${RERATE_MIN_DAYS}+ days ago, your old score hidden. Has your taste changed?`}
        note={s ? (s.rerateReady > 0 ? `${s.rerateReady.toLocaleString()} ready` : 'Nothing to re-rate yet') : null}
      >
        {RATE_RUSH_GAMES.map((g) => (
          <RetroGamingPCButton
            key={g.id}
            variant="create"
            label={`${g.name} ›`}
            disabled={s !== undefined && s.rerateReady === 0}
            onPress={() => router.push({ pathname: '/play/[game]', params: { game: g.id, mode: 'rerate' } })}
          />
        ))}
      </Tile>
      <Tile
        name="Higher or Lower"
        icon="swap-vertical-bold"
        blurb="Is the next game rated higher or lower by the crowd? Keep going until you're wrong."
        note={s ? `Best today ${s.holBestToday} · ever ${s.holBest}` : null}
      >
        <RetroGamingPCButton variant={s?.holOpen ? 'navigate' : 'create'} label={s?.holOpen ? 'Resume ›' : 'Play ›'} onPress={() => router.push('/play/higher-lower')} />
      </Tile>
      <Tile name="Guess the Friend" icon="account-question-outline" blurb="Guess how a friend rated their games, then see how well you know them." note={null}>
        <RetroGamingPCButton variant="create" label="Pick a friend ›" onPress={() => router.push('/play/friend')} />
      </Tile>
      <Tile
        name="Year Guess"
        icon="calendar-question"
        blurb="Guess when a game came out, or which console generation it launched in."
        note={s ? `Best: year ${s.yearBest} · generation ${s.generationBest}` : null}
      >
        {YEAR_GUESS_MODES.map((m) => (
          <RetroGamingPCButton key={m.id} variant="create" label={`${m.name} ›`} onPress={() => router.push({ pathname: '/play/year', params: { mode: m.id } })} />
        ))}
      </Tile>
      <Tile
        name="Awards Night"
        icon="trophy-outline"
        blurb="The Game Awards and the Spike Video Game Awards: spot the nominees, pick the winners, find the snubs."
        note={null}
      >
        <RetroGamingPCButton testID="awards-night" variant="create" label="Pick a ceremony ›" onPress={() => router.push('/play/awards')} />
        <RetroGamingPCButton variant="create" label="All-time mix ›" onPress={() => router.push({ pathname: '/play/awards', params: { ceremony: 'mix' } })} />
      </Tile>
    </View>
  );
}

function Tile({ name, icon, blurb, note, children }: { name: string; icon: IconName; blurb: string; note: string | null; children: React.ReactNode }) {
  const themeColors = useThemeColors();
  return (
    <View className="md:min-w-[190px] md:flex-1 md:basis-[40%]">
      <RetroGamingPCPanel title={name}>
        <View className="items-center gap-2 py-2">
          <MaterialCommunityIcons name={icon} size={40} color={themeColors.highlight} />
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">{blurb}</Text>
          {note ? <Text className="text-center font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">{note}</Text> : null}
          <View className="flex-row flex-wrap justify-center gap-2">{children}</View>
        </View>
      </RetroGamingPCPanel>
    </View>
  );
}
