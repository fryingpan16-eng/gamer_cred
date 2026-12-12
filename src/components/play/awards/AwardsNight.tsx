import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useAnswerAwards, useAwardsAnswers, useAwardsMatch, useAwardsRound, useCeremonies } from '@/hooks/useAwards';
import { useGameLookup } from '@/hooks/useGames';
import { useThemeColors } from '@/hooks/useTheme';
import type { AwardQuestion, AwardsAnswer, AwardsRound, CeremonyStatus } from '@/services/awards';
import type { IgdbGameResult } from '@/types/igdb';
import { successHaptic, tapHaptic } from '@/utils/haptics';
import { AWARD_SHOWS, awardPrompt, awardResultLine, awardsVerdict, ceremonyName, ceremonyParam, showName, type Ceremony } from '@/utils/awards';
import { TOUCH_SLOP } from '@/utils/platform';
import { quizScoreLabel } from '@/utils/quiz';

/**
 * Awards Night (migration 000064): guess the nominees and winners of The Game
 * Awards and the Spike Video Game Awards. Pick a ceremony (or the All-time
 * mix), answer one question at a time, see the nominees after each.
 */

const open = (ceremony: Ceremony) => router.push({ pathname: '/play/awards', params: { ceremony: ceremonyParam(ceremony) } });

/** The award history's sources, credited in plain text. */
export function AwardsCredit() {
  return (
    <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
      Award history from Wikipedia and Wikidata. GamerCred isn&apos;t connected with either award show.
    </Text>
  );
}

// ---- the ceremony list ------------------------------------------------------------------------------

export function AwardsPicker() {
  const match = useAwardsMatch();
  const ceremonies = useCeremonies();
  if (match.isPending || ceremonies.isPending) return <RetroGamingPCSpinner label="Rolling out the red carpet…" />;
  if (ceremonies.error) return <RetroGamingPCAlert message={ceremonies.error.message} />;
  const list = ceremonies.data;
  const mix = list.find((c) => c.ceremony === 'mix');
  if (!mix) {
    return (
      <RetroGamingPCPanel title="Awards Night">
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            {match.error ? match.error.message : 'The nominees are still arriving from IGDB. Try again in a minute.'}
          </Text>
          <RetroGamingPCButton label="Retry" onPress={() => void match.refetch().then(() => ceremonies.refetch())} />
        </View>
      </RetroGamingPCPanel>
    );
  }
  return (
    <View className="gap-3">
      <RetroGamingPCPanel title="Awards Night">
        <View className="gap-2">
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
            Pick a ceremony: one question per category, ending on Game of the Year. Spot the nominee, pick the winner, find the snub.
            The All-time mix asks across every year, and when things won too.
          </Text>
          <View className="flex-row flex-wrap items-center gap-2">
            <RetroGamingPCButton variant={mix.openTotal ? 'navigate' : 'create'} label={`▶ All-time mix${progress(mix)}`} onPress={() => open('mix')} />
            {mix.best > 0 ? <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">Best {mix.best.toLocaleString()}</Text> : null}
          </View>
        </View>
      </RetroGamingPCPanel>
      {AWARD_SHOWS.map((s) => {
        const years = list.filter((c): c is CeremonyStatus & { ceremony: Exclude<Ceremony, 'mix'> } => c.ceremony !== 'mix' && c.ceremony.show === s.id);
        if (years.length === 0) return null;
        return (
          <RetroGamingPCPanel key={s.id} title={`${s.name} · ${s.years}`}>
            <View className="flex-row flex-wrap gap-2">
              {years.map((c) => (
                <RetroGamingPCButton
                  key={c.ceremony.year}
                  testID={`awards-${ceremonyParam(c.ceremony)}`}
                  variant={c.openTotal ? 'navigate' : 'default'}
                  label={`${c.ceremony.year}${c.best > 0 ? ` · ${c.best}` : ''}${progress(c)}`}
                  accessibilityLabel={`${ceremonyName(c.ceremony)}${c.best > 0 ? `, best ${c.best}` : ''}${c.openTotal ? ', in progress' : ''}`}
                  onPress={() => open(c.ceremony)}
                />
              ))}
            </View>
            {years.some((c) => !c.hasWinners) ? (
              <Text className="mt-2 text-retrogamingpc-xs text-retrogamingpc-text-muted">
                No winners yet for {years.filter((c) => !c.hasWinners).map((c) => c.ceremony.year).join(', ')}: nominees only.
              </Text>
            ) : null}
          </RetroGamingPCPanel>
        );
      })}
      <AwardsCredit />
      <IgdbAttribution />
    </View>
  );
}

const progress = (c: CeremonyStatus) => (c.openTotal ? ` · ${c.openAnswered}/${c.openTotal}` : '');

// ---- one round --------------------------------------------------------------------------------------

export function AwardsNight({ ceremony }: { ceremony: Ceremony }) {
  const roundQuery = useAwardsRound(ceremony);
  const round = roundQuery.data ?? null;
  const answers = useAwardsAnswers(round);
  const answer = useAnswerAwards(round);
  const [showing, setShowing] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const lookup = useGameLookup(round ? round.questions.flatMap((q) => (q.type === 'year' ? [q.game.id] : q.choices.map((c) => c.id))) : []);

  if (roundQuery.isPending || (round && answers.isPending)) return <RetroGamingPCSpinner label="Opening the envelopes…" />;
  const error = roundQuery.error ?? answers.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!round) {
    return (
      <RetroGamingPCPanel title={ceremonyName(ceremony)}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            This one isn&apos;t ready yet: too few of its nominees are matched to games. Try another ceremony.
          </Text>
          <RetroGamingPCButton variant="navigate" label="Pick a ceremony" onPress={() => router.replace('/play/awards')} />
        </View>
      </RetroGamingPCPanel>
    );
  }

  const byQ = new Map((answers.data ?? []).map((a) => [a.q, a]));
  const firstOpen = round.questions.findIndex((_, i) => !byQ.has(i));
  const current = showing ?? (firstOpen === -1 ? null : firstOpen);
  if (current === null) {
    return (
      <AwardsResults
        round={round}
        answers={byQ}
        dealing={roundQuery.isFetching}
        onAgain={() => {
          setShowing(null);
          void roundQuery.refetch();
        }}
      />
    );
  }

  const question = round.questions[current]!;
  const mine = byQ.get(current);
  const total = round.questions.length;
  const submit = () => {
    if (picked === null) return;
    tapHaptic();
    answer.mutate(
      { q: current, answer: picked },
      {
        onSuccess: (row) => {
          if (row.correct) successHaptic();
          setShowing(current);
        },
      },
    );
  };
  const next = () => {
    setPicked(null);
    setShowing(null);
  };
  const where = question.type === 'year' ? showName(question.show) : `${showName(question.show, question.year)} ${question.year}`;

  return (
    <View className="gap-3">
      <RetroGamingPCPanel title={`${ceremonyName(ceremony)} · ${current + 1} of ${total}`}>
        {/* A fresh card per question: picks never carry over. */}
        <View key={current} className="gap-3">
          <View className="gap-1">
            <Text className="text-retrogamingpc-xs uppercase text-retrogamingpc-text-muted">
              {where} · {question.category}
            </Text>
            <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright" accessibilityRole="header">
              {awardPrompt(question)}
            </Text>
          </View>
          {question.type === 'year' ? (
            <YearChoices question={question} answer={mine} picked={picked} onPick={setPicked} busy={answer.isPending} games={lookup.data} loading={lookup.isFetching} />
          ) : (
            <GameChoices question={question} answer={mine} picked={picked} onPick={setPicked} busy={answer.isPending} games={lookup.data} loading={lookup.isFetching} />
          )}
          {mine ? <Reveal question={question} answer={mine} /> : null}
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {mine ? (
            <RetroGamingPCButton variant="primary" label={byQ.size >= total ? 'See results ›' : 'Next ›'} onPress={next} />
          ) : (
            <RetroGamingPCButton variant="save" label="Lock in" disabled={picked === null || answer.isPending} onPress={submit} />
          )}
          <RetroGamingPCButton variant="navigate" label="Ceremonies" onPress={() => router.navigate('/play/awards')} />
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">100 points a question. Answers are final; leave any time and the round waits.</Text>
      <AwardsCredit />
      <IgdbAttribution />
    </View>
  );
}

type ChoiceProps<Q> = {
  question: Q;
  answer: AwardsAnswer | undefined;
  picked: number | null;
  onPick: (value: number) => void;
  busy: boolean;
  games: ReadonlyMap<number, IgdbGameResult> | undefined;
  loading: boolean;
};

/** Four games as cover cards (2 × 2 on phones, a row on wide screens). */
function GameChoices({ question, answer, picked, onPick, busy, games, loading }: ChoiceProps<Exclude<AwardQuestion, { type: 'year' }>>) {
  const themeColors = useThemeColors();
  const done = answer !== undefined;
  const chosen = done ? answer.answer : picked;
  return (
    <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup" accessibilityLabel={awardPrompt(question)}>
      {question.choices.map((c) => {
        const right = done && c.id === answer.reveal.answer;
        const selected = chosen === c.id;
        const border = right ? themeColors.saveText : selected ? themeColors.highlight : 'transparent';
        return (
          <Pressable
            key={c.id}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: done || busy }}
            accessibilityLabel={`${c.name}${done ? (right ? ', the answer' : selected ? ', your pick' : '') : ''}`}
            disabled={done || busy}
            hitSlop={TOUCH_SLOP}
            onPress={() => onPick(c.id)}
            className="w-[47%] md:w-[23%]"
          >
            <View className="gap-1 rounded p-1" style={{ borderWidth: 2, borderColor: border }}>
              <CoverTile game={games?.get(c.id)} gameId={c.id} loading={loading} />
              <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text-bright" numberOfLines={2}>
                {done ? (right ? '✓ ' : selected ? '✗ ' : '') : ''}
                {c.name}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function YearChoices({ question, answer, picked, onPick, busy, games, loading }: ChoiceProps<Extract<AwardQuestion, { type: 'year' }>>) {
  const done = answer !== undefined;
  const chosen = done ? answer.answer : picked;
  const won = answer?.reveal.years ?? [];
  return (
    <View className="flex-row items-center gap-3">
      <View className="w-20">
        <CoverTile game={games?.get(question.game.id)} gameId={question.game.id} loading={loading} />
      </View>
      <View className="flex-1 flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={awardPrompt(question)}>
        {question.choices.map((y) => {
          const right = done && won.includes(y);
          const selected = chosen === y;
          return (
            <RetroGamingPCButton
              key={y}
              variant={done ? (right ? 'save' : 'default') : selected ? 'primary' : 'default'}
              label={`${done ? (right ? '✓ ' : selected ? '✗ ' : '') : ''}${y}`}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: done || busy }}
              disabled={done || busy}
              onPress={() => onPick(y)}
            />
          );
        })}
      </View>
    </View>
  );
}

/** After answering: right or not, then the full list of nominees (winner first). */
function Reveal({ question, answer }: { question: AwardQuestion; answer: AwardsAnswer }) {
  const themeColors = useThemeColors();
  const nominees = answer.reveal.nominees ?? [];
  return (
    <View className="gap-2" accessibilityLiveRegion="polite">
      <View className="flex-row flex-wrap items-center gap-2">
        <RetroGamingPCBadge label={`${answer.correct ? 'Right!' : 'Not quite'} · +${answer.points}`} variant={answer.correct ? 'published' : 'neutral'} />
        {question.type === 'year' && answer.reveal.years ? (
          <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text">
            It won in {answer.reveal.years.join(' and ')}.
          </Text>
        ) : null}
      </View>
      {nominees.length > 0 ? (
        <View className="gap-1">
          <Text className="text-retrogamingpc-xs uppercase text-retrogamingpc-text-muted">The nominees</Text>
          {nominees.map((n) => (
            <View key={n.name} className="flex-row items-center gap-2">
              {n.won ? (
                <MaterialCommunityIcons name="trophy" size={14} color={themeColors.gold} accessibilityLabel="Winner" />
              ) : (
                <View style={{ width: 14 }} />
              )}
              <Text className={`flex-1 text-retrogamingpc-sm ${n.won ? 'font-bold text-retrogamingpc-text-bright' : 'text-retrogamingpc-text'}`}>{n.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AwardsResults({
  round,
  answers,
  onAgain,
  dealing,
}: {
  round: AwardsRound;
  answers: ReadonlyMap<number, AwardsAnswer>;
  onAgain: () => void;
  dealing: boolean;
}) {
  const ceremony: Ceremony = round.show && round.year ? { show: round.show, year: round.year } : 'mix';
  const ceremonies = useCeremonies();
  const total = [...answers.values()].reduce((n, a) => n + a.points, 0);
  const best = ceremonies.data?.find((c) => ceremonyParam(c.ceremony) === ceremonyParam(ceremony))?.best ?? 0;
  return (
    <RetroGamingPCPanel title={`${ceremonyName(ceremony)} · Results`}>
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCBadge label={`${quizScoreLabel(total, round.questions.length)} · ${awardsVerdict(total, round.questions.length)}`} variant="published" />
          {best > 0 ? <RetroGamingPCBadge label={total >= best ? 'Your best!' : `Best ${best.toLocaleString()}`} /> : null}
        </View>
        {round.questions.map((q, i) => {
          const a = answers.get(i);
          return (
            <View key={i} className="flex-row items-center gap-2">
              <Text className="w-5 text-retrogamingpc-sm text-retrogamingpc-text-bright">{a?.correct ? '✓' : '✗'}</Text>
              <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text" numberOfLines={1}>
                {awardResultLine(ceremony === 'mix' ? q : { ...q, year: undefined })}
              </Text>
              <Text className="w-12 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">+{a?.points ?? 0}</Text>
            </View>
          );
        })}
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton variant="create" label={dealing ? 'Dealing…' : 'Play again'} disabled={dealing} onPress={onAgain} />
          <RetroGamingPCButton variant="navigate" label="Pick a ceremony" onPress={() => router.navigate('/play/awards')} />
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}
