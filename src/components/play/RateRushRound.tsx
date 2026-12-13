import { router } from 'expo-router';
import { useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';

import { WriteReviewButton } from '@/components/game/WriteReviewButton';
import { CoverTile } from '@/components/profile/CoverTile';
import { PlayedOnControl } from '@/components/rating/PlayedOnControl';
import { QuickRating } from '@/components/rating/QuickRating';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { defaultPlayedOnPlatform } from '@/constants/platforms';
import { useMemberId } from '@/hooks/useAuth';
import { useGameLookup } from '@/hooks/useGames';
import { usePlatforms } from '@/hooks/useProfile';
import {
  useAnswerRateRush,
  useRateRushCrowd,
  useRateRushFriendScores,
  useRateRushItems,
  useRateRushPool,
  useRateRushPractice,
  useRateRushRound,
  useRoundKey,
  useUndoRateRush,
} from '@/hooks/useRateRush';
import { useCardFlip } from '@/hooks/useCardFlip';
import { useMyGameRatings } from '@/hooks/useRatings';
import type { RateRushCrowd } from '@/services/rateRush';
import type { RateRushGameId } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { cn } from '@/utils/cn';
import { RERATE_MIN_DAYS } from '@/utils/playGames';
import { successHaptic, tapHaptic } from '@/utils/haptics';
import { formatRatingInScale, toStoredRating, type StoredRating } from '@/utils/rating';
import { isHotTake, pickPlayedOn, rateRushGame, roundKindLabel, SCORE_RUSH_START, themeLabel, type FriendScore, type RateRushSource } from '@/utils/rateRush';

import { CrowdReveal, scoreInGame } from './CrowdReveal';
import { RerateReveal } from './Rerate';
import { listResults } from './ListGamePanel';
import { PracticeNote } from './PracticeMode';
import { RoundResults } from './RoundResults';
import { ScoreSlider } from './ScoreSlider';

/** `kept`: a rating you already had, confirmed as it is. */
type Reveal = {
  gameId: number;
  rating: StoredRating;
  platformId: number | null;
  kept?: boolean;
  /** Re-rate: your score from before, hidden until you answer. */
  before?: StoredRating | null;
};

/**
 * One Rate Rush round: 10 cards, then the results. Each card is rated in the
 * game's scale (Star / Tier / Score Rush), skipped ("Didn't play") or sent to
 * the Backlog ("Want to play"); a game you'd rated already can be kept as it
 * is. After a rating the card shows the crowd and your friends' scores until
 * Next. Undo steps back one answer at a time.
 *
 * `source`: a quick round, today's Daily, a themed (generation) round, a
 * challenge or a community game (a list, 000057: 10 of its games at a time).
 * A Daily started in another game, every challenge and every list is played
 * in the round's own game.
 */
export function RateRushRound({ game: routeGame, source }: { game: RateRushGameId; source: RateRushSource }) {
  const theme = source.kind === 'theme' ? source.theme : undefined;
  // Challenges and community games (lists) bring their own games.
  const needsPool = source.kind !== 'challenge' && source.kind !== 'list' && source.kind !== 'rerate';
  const pool = useRateRushPool(theme, needsPool);
  const ready = !needsPool || (pool.data?.size ?? 0) > 0;
  const roundKey = useRoundKey(routeGame, source);
  const roundQuery = useRateRushRound(routeGame, source, ready);
  const round = roundQuery.data ?? null;
  const game = round?.game ?? routeGame;
  const info = rateRushGame(game);
  const items = useRateRushItems(round?.id ?? null);
  const practiceOn = useRateRushPractice();
  const gameIds = round?.game_ids ?? [];
  const lookup = useGameLookup(gameIds);
  const crowd = useRateRushCrowd(gameIds);
  const friends = useRateRushFriendScores(gameIds);
  const mine = useMyGameRatings(gameIds);
  const platforms = usePlatforms(useMemberId());
  const answer = useAnswerRateRush(roundKey);
  const undo = useUndoRateRush(roundKey);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  // The card you just answered: rating moves straight on, so its crowd comparison shows above the next card.
  const [last, setLast] = useState<{ gameId: number; rating: StoredRating } | null>(null);

  if (needsPool && pool.isPending) {
    return (
      <RetroGamingPCSpinner
        label={
          theme
            ? `Loading ${themeLabel(theme)}'s most rated games… The first time takes a few seconds.`
            : "Loading IGDB's most played games… The first time takes a few seconds."
        }
      />
    );
  }
  if (needsPool && (pool.isError || !ready)) {
    return (
      <View className="gap-2">
        <RetroGamingPCAlert message={pool.error?.message ?? 'The game pool is empty right now. Try again in a minute.'} />
        <View className="flex-row justify-end">
          <RetroGamingPCButton label="Retry" onPress={() => void pool.refetch()} />
        </View>
      </View>
    );
  }
  if (roundQuery.isPending || (round !== null && items.isPending)) return <RetroGamingPCSpinner label="Dealing the cards…" />;
  if (roundQuery.isError || items.isError) {
    return (
      <View className="gap-2">
        <RetroGamingPCAlert message={(roundQuery.error ?? items.error)?.message ?? 'Could not start a round.'} />
        <View className="flex-row justify-end">
          <RetroGamingPCButton label="Retry" onPress={() => void (roundQuery.isError ? roundQuery.refetch() : items.refetch())} />
        </View>
      </View>
    );
  }
  if (round === null && source.kind === 'list') {
    return (
      <RetroGamingPCPanel title={info.name}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">
            You&apos;ve played every game in this list!
          </Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            <RetroGamingPCButton variant="navigate" label="See results ›" onPress={() => listResults(source.listId)} />
            <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
          </View>
        </View>
      </RetroGamingPCPanel>
    );
  }
  if (round === null && source.kind === 'rerate') {
    return (
      <RetroGamingPCPanel title={`${info.name} · Re-rate`}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">Nothing to re-rate yet.</Text>
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            Ratings come back {RERATE_MIN_DAYS} days after you give them, and {RERATE_MIN_DAYS} days after each re-rate.
          </Text>
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
    );
  }
  if (round === null) {
    return (
      <RetroGamingPCPanel title={info.name}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">
            {source.kind === 'daily'
              ? "Today's Daily Round isn't ready yet."
              : theme
                ? `You've been through every ${themeLabel(theme)} game on the list!`
                : "You've been through the whole pool!"}
          </Text>
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            {source.kind === 'daily'
              ? 'Try again in a minute.'
              : 'Every game here is rated, skipped or in your Backlog. Skipped games come back after 6 months, or reset them in Settings.'}
          </Text>
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
    );
  }

  const answered = new Map((items.data ?? []).map((i) => [i.game_id, i]));
  const currentId = reveal?.gameId ?? round.game_ids.find((id) => !answered.has(id)) ?? null;
  const busy = answer.isPending || undo.isPending;
  const doUndo = () =>
    undo.mutate(round.id, {
      onSuccess: () => {
        setReveal(null);
        setLast(null);
      },
    });

  if (currentId === null) {
    return (
      <RoundResults
        round={round}
        items={items.data ?? []}
        games={lookup.data}
        crowd={crowd.data}
        friends={friends.data ?? []}
        onPlayAgain={() => {
          setReveal(null);
          setLast(null);
          void roundQuery.refetch();
        }}
        onUndo={doUndo}
        busy={busy}
      />
    );
  }

  // Phones: a tap for every answer, a buzz when it finishes the round (phase 4).
  const finished = (r: { finished_at: string | null }) => {
    if (r.finished_at) successHaptic();
  };
  const isRerate = round.kind === 're_rate';
  const existing = mine.data?.[currentId] ?? null;
  const rate = (rating: StoredRating, platformId: number | null) => {
    const previous = reveal;
    tapHaptic();
    if (!isRerate) {
      // Straight on to the next card once it's saved (a failed save keeps this card, with a toast).
      const gameId = currentId;
      answer.mutate(
        { roundId: round.id, gameId, outcome: 'rated', rating, platformId },
        {
          onSuccess: (r) => {
            setLast({ gameId, rating });
            finished(r);
          },
        },
      );
      return;
    }
    // Re-rate: remember the old score at the first answer (your rating changes with it).
    const before = isRerate ? (reveal?.gameId === currentId ? (reveal.before ?? null) : existing) : undefined;
    setReveal({ gameId: currentId, rating, platformId, before });
    answer.mutate(
      {
        roundId: round.id,
        gameId: currentId,
        outcome: 'rated',
        rating,
        platformId,
      },
      { onSuccess: finished, onError: () => setReveal(previous) },
    );
  };
  const keep = () => {
    if (!existing) return;
    tapHaptic();
    const gameId = currentId;
    answer.mutate(
      { roundId: round.id, gameId, outcome: 'kept', rating: existing },
      {
        onSuccess: (r) => {
          setLast({ gameId, rating: existing });
          finished(r);
        },
      },
    );
  };
  // Re-rate: changed your mind about changing your mind. Undo the new score, keep the old one.
  const keepOld = () => {
    const before = reveal?.before;
    if (!before) return;
    tapHaptic();
    undo.mutate(round.id, {
      onSuccess: () => {
        setReveal({ gameId: currentId, rating: before, platformId: null, kept: true, before });
        answer.mutate({ roundId: round.id, gameId: currentId, outcome: 'kept', rating: before }, { onSuccess: finished, onError: () => setReveal(null) });
      },
    });
  };
  const pass = (outcome: 'skipped' | 'backlog') => {
    tapHaptic();
    answer.mutate(
      { roundId: round.id, gameId: currentId, outcome },
      {
        onSuccess: (r) => {
          setLast(null);
          finished(r);
        },
      },
    );
  };

  return (
    <View className="gap-3">
      <Progress total={round.game_ids.length} done={answered.size} current={round.game_ids.indexOf(currentId)} />
      {last && last.gameId !== currentId ? (
        <LastAnswer name={lookup.data?.get(last.gameId)?.name ?? `Game #${last.gameId}`} rating={last.rating} game={game} crowd={crowd.data?.get(last.gameId)} />
      ) : null}
      <RateRushCard
        // A fresh card (slider, platform pick) for every game.
        key={currentId}
        game={game}
        kindLabel={roundKindLabel(round.kind, round.theme)}
        gameId={currentId}
        position={round.game_ids.indexOf(currentId) + 1}
        total={round.game_ids.length}
        record={lookup.data?.get(currentId)}
        loading={lookup.isFetching}
        // Re-rate hides your old score until you answer.
        existing={isRerate ? null : existing}
        rerate={isRerate}
        onKeepOld={keepOld}
        // A given answer keeps its mode; a new one follows the setting.
        practice={answered.get(currentId)?.practice ?? practiceOn}
        reveal={reveal?.gameId === currentId ? reveal : null}
        crowd={crowd.data?.get(currentId)}
        friends={(friends.data ?? []).filter((f) => f.gameId === currentId)}
        myPlatforms={platforms.data ?? []}
        busy={busy}
        canUndo={answered.size > 0}
        onRate={rate}
        onKeep={keep}
        onSkip={() => pass('skipped')}
        onBacklog={() => pass('backlog')}
        onUndo={doUndo}
        onNext={() => setReveal(null)}
      />
      <IgdbAttribution />
    </View>
  );
}

/** The card you just rated, in one line above the next: your score, the crowd's, a hot take. */
function LastAnswer({ name, rating, game, crowd }: { name: string; rating: StoredRating; game: RateRushGameId; crowd: RateRushCrowd | undefined }) {
  const crowdValue = crowd?.crowd ?? null;
  return (
    <View testID="last-answer" className="retrogamingpc-bevel-inset bg-retrogamingpc-dark px-2 py-1.5" accessibilityLiveRegion="polite">
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text" numberOfLines={2}>
        <Text className="font-bold text-retrogamingpc-text-bright">{name}</Text>
        {' · You '}
        <Text className="font-mono font-bold text-retrogamingpc-text-bright">{formatRatingInScale(rating, game)}</Text>
        {' · Crowd '}
        <Text className="font-mono font-bold text-retrogamingpc-text-bright">{crowdValue === null ? '—' : scoreInGame(crowdValue, game)}</Text>
        {isHotTake(rating.numeric, crowdValue) ? ' · 🌶 Hot take' : ''}
      </Text>
    </View>
  );
}

/** Ten little segments: done, current, to go. */
function Progress({ total, done, current }: { total: number; done: number; current: number }) {
  return (
    <View
      className="flex-row gap-1"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Card ${current + 1} of ${total}, ${done} answered`}
      accessibilityValue={{ min: 0, max: total, now: done }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          className={cn(
            'h-2 flex-1',
            i === current
              ? 'bg-retrogamingpc-highlight'
              : i < done || i < current
                ? 'bg-retrogamingpc-active'
                : 'retrogamingpc-bevel-inset bg-retrogamingpc-dark',
          )}
        />
      ))}
    </View>
  );
}

type CardProps = {
  game: RateRushGameId;
  /** "Daily Round", "Gen 6 round"…; null for a quick round. */
  kindLabel: string | null;
  gameId: number;
  position: number;
  total: number;
  record: IgdbGameResult | undefined;
  loading: boolean;
  /** Your rating of this game from before (a Daily or challenge game, or a review written mid-round). */
  existing: StoredRating | null;
  /** A Re-rate round (000061): no Didn't play / Want to play; the reveal shows your old score. */
  rerate: boolean;
  onKeepOld: () => void;
  /** Practice mode (000059): the score stays in Rate Rush. */
  practice: boolean;
  reveal: Reveal | null;
  crowd: RateRushCrowd | undefined;
  friends: readonly FriendScore[];
  myPlatforms: readonly { platform_id: number; is_main?: boolean | null }[];
  busy: boolean;
  canUndo: boolean;
  onRate: (rating: StoredRating, platformId: number | null) => void;
  onKeep: () => void;
  onSkip: () => void;
  onBacklog: () => void;
  onUndo: () => void;
  onNext: () => void;
};

function RateRushCard({
  game,
  kindLabel,
  gameId,
  position,
  total,
  record,
  loading,
  existing,
  rerate,
  onKeepOld,
  practice,
  reveal,
  crowd,
  friends,
  myPlatforms,
  busy,
  canUndo,
  onRate,
  onKeep,
  onSkip,
  onBacklog,
  onUndo,
  onNext,
}: CardProps) {
  const info = rateRushGame(game);
  const fallbackPlatform = defaultPlayedOnPlatform(record?.releasePlatformIds);
  const suggested = pickPlayedOn(record?.releasePlatformIds, myPlatforms);
  const [pickedPlatform, setPickedPlatform] = useState<number | null | undefined>(undefined);
  const platformId = reveal?.platformId ?? (pickedPlatform !== undefined ? pickedPlatform : suggested);
  const [score, setScore] = useState<number | null>(null);
  const shown = reveal?.rating ?? existing;
  const scoreValue = score ?? shown?.numeric ?? SCORE_RUSH_START;
  const name = record?.name ?? `Game #${gameId}`;
  const openGame = () => router.push({ pathname: '/game/[id]', params: { id: String(gameId) } });
  // Phones: the card turns in when dealt and flips over to the reveal.
  const flip = useCardFlip(reveal !== null);

  const changePlatform = (next: number) => {
    setPickedPlatform(next);
    if (reveal) onRate(reveal.rating, next);
  };

  return (
    <Animated.View style={flip}>
      <RetroGamingPCPanel title={`${info.name}${kindLabel ? ` · ${kindLabel}` : ''} · Card ${position} of ${total}`}>
        <View className="gap-3 md:flex-row">
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${name}. Open game page`}
            onPress={openGame}
            className="w-[150px] self-center md:self-start"
          >
            <CoverTile game={record} gameId={gameId} loading={loading} />
          </Pressable>
          <View className="gap-2 md:flex-1">
            <View>
              <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{name}</Text>
              <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
                {[record?.releaseYear, record?.developers[0]].filter(Boolean).join(' · ') || ' '}
              </Text>
            </View>
            {practice ? (
              <PracticeNote
                text={
                  existing
                    ? "Not saved to your profile: your rating stays as it is."
                    : "Not saved to your profile. Turn practice off on the Play tab or in Settings."
                }
              />
            ) : (
              <PlayedOnControl
                gameId={gameId}
                platformId={platformId}
                isDefault={platformId === fallbackPlatform}
                defaultPlatformId={fallbackPlatform}
                onChange={changePlatform}
                compact
                // A kept rating keeps its platform; pick a new score to change it.
                disabled={busy || reveal?.kept === true}
              />
            )}
            {game === 'numeric' ? (
              <View className="gap-2">
                <ScoreSlider value={scoreValue} onChange={setScore} disabled={busy} />
                <View className="flex-row justify-center">
                  <RetroGamingPCButton
                    variant="save"
                    label={reveal ? (reveal.rating.numeric === scoreValue ? (reveal.kept ? 'Kept ✓' : 'Rated ✓') : 'Update') : 'Rate'}
                    disabled={busy || (reveal !== null && reveal.rating.numeric === scoreValue)}
                    onPress={() => onRate(toStoredRating({ scale: 'numeric', value: scoreValue }), platformId)}
                  />
                </View>
              </View>
            ) : (
              <QuickRating
                gameId={gameId}
                // Only this round's rating: an earlier one is in the hint, so tapping the same score still counts.
                value={reveal?.rating ?? null}
                // Tapping the same value again would clear it: in Rate Rush that's a no-op (use Undo).
                onChange={(next) => (next ? onRate(next, platformId) : undefined)}
                size="regular"
                scale={game}
                gameName={name}
                showTierBadge={game === 'stars'}
                // Tier Rush: one S (both S tiers are 5★); it's the perfect S, as 5★ is in Star Rush.
                oneS={game === 'tier'}
              />
            )}
            {existing && !reveal ? (
              <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
                You rated this <Text className="font-mono font-bold text-retrogamingpc-text-bright">{formatRatingInScale(existing, game)}</Text>{' '}
                before. Keep it, or pick a new score.
              </Text>
            ) : null}
            {reveal && rerate ? <RerateReveal reveal={reveal} game={game} onKeepOld={onKeepOld} busy={busy} /> : null}
            {reveal ? <CrowdReveal rating={reveal.rating} game={game} crowd={crowd} friends={friends} /> : null}
          </View>
        </View>
        <View className="mt-3 flex-row flex-wrap items-center gap-2">
          {reveal ? (
            <RetroGamingPCButton variant="primary" label={position === total ? 'See results ›' : 'Next card ›'} onPress={onNext} disabled={busy} />
          ) : existing ? (
            <RetroGamingPCButton variant="save" label={`Keep ${formatRatingInScale(existing, game)}`} onPress={onKeep} disabled={busy} />
          ) : rerate ? null : (
            <>
              <RetroGamingPCButton label="Didn't play" onPress={onSkip} disabled={busy} />
              <RetroGamingPCButton variant="create" label="+ Want to play" onPress={onBacklog} disabled={busy} />
            </>
          )}
          <RetroGamingPCButton label="↶ Undo" onPress={onUndo} disabled={busy || !canUndo} />
          <RetroGamingPCButton variant="navigate" label="Game page" onPress={openGame} />
          <WriteReviewButton gameId={gameId} />
        </View>
      </RetroGamingPCPanel>
    </Animated.View>
  );
}
