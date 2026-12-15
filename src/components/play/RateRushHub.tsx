import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useAuthStore, useMemberId } from '@/hooks/useAuth';
import { useOpenRateRushRounds, useRateRushPool, useRateRushStatus } from '@/hooks/useRateRush';
import { useThemeColors } from '@/hooks/useTheme';
import type { RateRushStatus } from '@/services/rateRush';
import type { RateRushGameId } from '@/types/database.types';
import { INDUSTRY_QUIZZES } from '@/utils/quiz';
import { nextDailyIn, RATE_RUSH_GAMES, rateRushGame } from '@/utils/rateRush';

import { ChallengesPanel } from './ChallengesPanel';
import { CommunityGamesPanel } from './CommunityGamesPanel';
import { MoreGames } from './MoreGames';
import { QuizzesPanel } from './quiz/Quiz';
import { PracticeSwitch } from './PracticeMode';
import { BadgesPanel } from './RateRushBadges';
import { TasteTwinsPanel } from './TasteTwinsPanel';
import { TierGamesPanel } from './TierGames';
import { ThemedRounds } from './ThemedRounds';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const playDaily = (game: RateRushGameId) => router.push({ pathname: '/play/[game]', params: { game, mode: 'daily' } });

/**
 * The Play tab: Rate Rush. Today's Daily Round, the four games (Star / Tier /
 * Score Rush deal 10 of IGDB's most played games you haven't rated yet; Guess
 * the Crowd plays the Daily's games), challenges, community games (lists,
 * 000057), themed rounds, taste twins and badges (000058).
 */
export function RateRushHub() {
  const pool = useRateRushPool();
  const ready = (pool.data?.size ?? 0) > 0;
  const status = useRateRushStatus(ready);
  const open = useOpenRateRushRounds();
  const memberId = useMemberId();
  const quick = (open.data ?? []).filter((r) => r.kind === 'quick');
  // The big Play button: the game you left a round open in, else the one matching your rating scale.
  const scale = useAuthStore((s) => s.profile?.primary_rating_scale);
  const resume = quick[0];
  const mainGame: RateRushGameId = resume?.game ?? (RATE_RUSH_GAMES.some((g) => g.id === scale) ? (scale as RateRushGameId) : 'stars');

  return (
    <ScrollView className="flex-1 bg-retrogamingpc-dark" contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[860px]">
      <RetroGamingPCPanel title="Rate Rush">
        <View className="gap-1">
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
            Rate popular games fast, 10 at a time, then see how you compare with the crowd and your friends.
          </Text>
          <View className="my-1 flex-row flex-wrap items-center gap-2">
            <RetroGamingPCButton
              testID="rate-rush-play"
              variant="create"
              label={resume ? `▶ Resume ${rateRushGame(mainGame).name} · ${resume.answered}/${resume.game_ids.length}` : `▶ Play ${rateRushGame(mainGame).name}`}
              disabled={!ready}
              onPress={() => router.push({ pathname: '/play/[game]', params: { game: mainGame } })}
            />
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">or pick a game below</Text>
          </View>
          <PracticeSwitch />
          {pool.isPending ? (
            <RetroGamingPCSpinner label="Loading IGDB's most played games…" />
          ) : pool.isError ? (
            <View className="gap-2">
              <RetroGamingPCAlert message={pool.error.message} />
              <View className="flex-row justify-end">
                <RetroGamingPCButton label="Retry" onPress={() => void pool.refetch()} />
              </View>
            </View>
          ) : (
            <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
              The pool: IGDB&apos;s {pool.data.size.toLocaleString()} most played games, refreshed weekly. Games you didn&apos;t play come back after 6 months.
            </Text>
          )}
        </View>
      </RetroGamingPCPanel>

      {ready ? <DailyPanel status={status.data} loading={status.isPending} error={status.error?.message ?? null} /> : null}

      <View className="gap-3 md:flex-row md:flex-wrap">
        {RATE_RUSH_GAMES.map((game) => {
          const round = quick.find((r) => r.game === game.id);
          const progress = round ? `${round.answered}/${round.game_ids.length}` : null;
          return (
            <GameTile
              key={game.id}
              testID={`rate-rush-${game.id}`}
              name={game.name}
              blurb={game.blurb}
              icon={game.icon}
              action={progress ? `Resume · ${progress} ›` : 'Play ›'}
              resuming={progress !== null}
              onPress={() => router.push({ pathname: '/play/[game]', params: { game: game.id } })}
            />
          );
        })}
        <GameTile
          testID="rate-rush-guess"
          name="Guess the Crowd"
          blurb="Guess how everyone rated today's Daily games."
          icon="account-group-outline"
          action={guessAction(status.data)}
          resuming={(status.data?.guessed ?? 0) > 0}
          onPress={() => router.push('/play/guess')}
        />
      </View>

      <TierGamesPanel />
      <MoreGames />
      <QuizzesPanel title="Industry" quizzes={INDUSTRY_QUIZZES} />
      <QuizzesPanel />
      <ChallengesPanel />
      <CommunityGamesPanel />
      <ThemedRounds open={open.data ?? []} />
      <TasteTwinsPanel />
      {memberId ? <BadgesPanel userId={memberId} /> : null}
      <IgdbAttribution />
    </ScrollView>
  );
}

function guessAction(status: RateRushStatus | undefined): string {
  if (!status || status.dailySize === 0) return 'Play ›';
  if (status.guessed >= status.dailySize) return `Done · ${status.guessPoints} pts ›`;
  if (status.guessed > 0) return `Resume · ${status.guessed}/${status.dailySize} ›`;
  return 'Play ›';
}

/** Today's Daily Round: the same 10 games for everyone, played once in any of the three rating games. */
function DailyPanel({ status, loading, error }: { status: RateRushStatus | undefined; loading: boolean; error: string | null }) {
  let body: React.ReactNode;
  if (loading) body = <RetroGamingPCSpinner label="Dealing today's Daily…" />;
  else if (error || !status) body = <RetroGamingPCAlert message={error ?? 'Could not load the Daily Round.'} />;
  else if (status.dailySize === 0) body = <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">Today&apos;s Daily isn&apos;t ready yet.</Text>;
  else if (status.dailyRoundId && status.dailyGame) {
    const game = status.dailyGame;
    body = status.dailyFinished ? (
      <View className="flex-row flex-wrap items-center gap-2">
        <RetroGamingPCBadge label={`Done ✓ · ${rateRushGame(game).name}`} variant="published" />
        <RetroGamingPCButton variant="navigate" label="See results ›" onPress={() => playDaily(game)} />
      </View>
    ) : (
      <View className="flex-row flex-wrap">
        <RetroGamingPCButton
          variant="navigate"
          label={`Resume in ${rateRushGame(game).name} · ${status.dailyAnswered}/${status.dailySize} ›`}
          onPress={() => playDaily(game)}
        />
      </View>
    );
  } else {
    body = (
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Play it once, in any game:</Text>
        <View className="flex-row flex-wrap gap-2">
          {RATE_RUSH_GAMES.map((g) => (
            <RetroGamingPCButton key={g.id} variant="create" label={`${g.name} ›`} onPress={() => playDaily(g.id)} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <RetroGamingPCPanel title="Daily Round">
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Today&apos;s 10 games, the same for everyone. Games you&apos;ve rated show your score: keep it or change it.
        </Text>
        {body}
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">New Daily in {nextDailyIn()} (midnight UTC).</Text>
      </View>
    </RetroGamingPCPanel>
  );
}

function GameTile({
  testID,
  name,
  blurb,
  icon,
  action,
  resuming,
  onPress,
}: {
  testID: string;
  name: string;
  blurb: string;
  icon: IconName;
  action: string;
  resuming: boolean;
  onPress: () => void;
}) {
  const themeColors = useThemeColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${blurb} ${action.replace(' ›', '')}.`}
      onPress={onPress}
      className="md:min-w-[190px] md:flex-1 md:basis-[40%]"
    >
      <RetroGamingPCPanel title={name}>
        <View className="items-center gap-2 py-2">
          <MaterialCommunityIcons name={icon} size={40} color={themeColors.highlight} />
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">{blurb}</Text>
          <View pointerEvents="none">
            <RetroGamingPCButton
              variant={resuming ? 'navigate' : 'create'}
              label={action}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          </View>
        </View>
      </RetroGamingPCPanel>
    </Pressable>
  );
}
