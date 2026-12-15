import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { IgdbAttribution } from '@/components/search/IgdbAttribution';
import { RetroGamingPCAlert, RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useGameLookup } from '@/hooks/useGames';
import { useAwardsMatch } from '@/hooks/useAwards';
import { useAnswerQuiz, useQuizAnswers, useQuizHint, useQuizRound, useQuizStatus } from '@/hooks/useQuiz';
import { useThemeColors } from '@/hooks/useTheme';
import type { IndustryQuestion as IndustryQ, QuizAnswer, QuizQuestion, QuizReveal, QuizRound } from '@/services/quiz';
import type { Json, QuizKind } from '@/types/database.types';
import { successHaptic, tapHaptic } from '@/utils/haptics';
import { isIndustryQuiz, quizInfo, type QuizInfo, quizScoreLabel, QUIZZES, quizVerdict } from '@/utils/quiz';

import { IndustryQuestion } from './IndustryQuestions';
import { OddQuestion, OrderQuestion, PlatformQuestion, StudioQuestion, ZoomQuestion } from './QuizQuestions';
import { LadderQuestion, OddTierQuestion } from './TierQuestions';

/** The games a question shows covers for (Zoom Out shows only its close-up). */
function coverIds(q: QuizQuestion): number[] {
  if ('from' in q) return [q.from.id, q.game.id];
  if ('items' in q) return q.items.flatMap((i) => (i.game === null ? [] : [i.game]));
  if ('games' in q) return q.games.map((g) => g.id);
  if ('game' in q) return q.game === null ? [] : [q.game];
  return [];
}

/** Industry quizzes: credit the sources (plain text), and match their games to IGDB covers. */
function IndustryCredit() {
  useAwardsMatch(); // the credits' and best-sellers' slugs share Awards Night's matching
  return (
    <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
      Studio owners and credits from Wikidata, best-sellers from Wikipedia. GamerCred isn&apos;t connected with any company named here.
    </Text>
  );
}

/**
 * One quiz round (migration 000062): questions one at a time, the answer
 * after each, then the results. Leave any time: the round waits.
 */
export function Quiz({ kind }: { kind: QuizKind }) {
  const info = quizInfo(kind);
  const roundQuery = useQuizRound(kind);
  const round = roundQuery.data ?? null;
  const answers = useQuizAnswers(round);
  const answer = useAnswerQuiz(round);
  const hint = useQuizHint(round);
  const [showing, setShowing] = useState<number | null>(null);
  const lookup = useGameLookup(round ? round.questions.flatMap(coverIds) : []);

  if (roundQuery.isPending || (round && answers.isPending)) return <RetroGamingPCSpinner label="Dealing the questions…" />;
  const error = roundQuery.error ?? answers.error;
  if (error) return <RetroGamingPCAlert message={error.message} />;
  if (!round) {
    return (
      <RetroGamingPCPanel title={info.name}>
        <View className="items-center gap-2 py-4">
          <Text className="text-center text-retrogamingpc-sm text-retrogamingpc-text">
            {kind === 'series'
              ? 'The series data is still arriving from IGDB. Try again in a little while.'
              : isIndustryQuiz(kind)
                ? 'The industry data is still arriving. Try again in a little while.'
                : "There aren't enough games for this quiz yet. Visit the Play tab, then try again in a minute."}
          </Text>
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
    );
  }

  const byQ = new Map((answers.data ?? []).map((a) => [a.q, a]));
  const answered = (q: number) => byQ.get(q)?.answeredAt != null;
  const firstOpen = round.questions.findIndex((_, i) => !answered(i));
  const current = showing ?? (firstOpen === -1 ? null : firstOpen);
  const again = () => {
    setShowing(null);
    void roundQuery.refetch();
  };
  if (current === null) return <QuizResults round={round} answers={byQ} onAgain={again} dealing={roundQuery.isFetching} />;

  const question = round.questions[current]!;
  const mine = byQ.get(current);
  const total = round.questions.length;
  const busy = answer.isPending || hint.isPending;
  const submit = (value: Json) => {
    tapHaptic();
    answer.mutate(
      { q: current, answer: value },
      {
        onSuccess: (row) => {
          if (row.correct) successHaptic();
          setShowing(current);
        },
      },
    );
  };
  const common = { answer: mine, busy, onAnswer: submit, games: lookup.data, loading: lookup.isFetching };

  return (
    <View className="gap-3">
      <RetroGamingPCPanel
        title={`${info.name} · ${current + 1} of ${total}${kind === 'series' && 'series' in question ? ` · ${question.series}` : ''}${
          kind === 'industry' && 'type' in question ? ` · ${quizInfo(question.type).name}` : ''
        }`}
      >
        {/* A fresh card per question: picks never carry over. */}
        <View key={current} className="gap-3">
          {isIndustryQuiz(kind) ? (
            <IndustryQuestion {...common} question={question as IndustryQ} />
          ) : kind === 'zoom' ? (
            <ZoomQuestion {...common} question={question as QuizQuestion<'zoom'>} onHint={() => hint.mutate(current)} />
          ) : kind === 'studio' ? (
            <StudioQuestion {...common} question={question as QuizQuestion<'studio'>} />
          ) : kind === 'platform' ? (
            <PlatformQuestion {...common} question={question as QuizQuestion<'platform'>} />
          ) : kind === 'odd_tier' ? (
            <OddTierQuestion {...common} question={question as QuizQuestion<'odd_tier'>} />
          ) : kind === 'ladder' ? (
            <LadderQuestion {...common} question={question as QuizQuestion<'ladder'>} fromTier={ladderFrom(round, byQ, current)} />
          ) : kind === 'odd' ? (
            <OddQuestion {...common} question={question as QuizQuestion<'odd'>} />
          ) : (
            <OrderQuestion {...common} question={question as QuizQuestion<'timeline'>} />
          )}
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {mine?.answeredAt ? (
            <RetroGamingPCButton
              variant="primary"
              label={round.questions.every((_, i) => answered(i)) ? 'See results ›' : 'Next ›'}
              onPress={() => setShowing(null)}
            />
          ) : null}
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </RetroGamingPCPanel>
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{info.how} Answers are final.</Text>
      {isIndustryQuiz(kind) ? <IndustryCredit /> : null}
      <IgdbAttribution />
    </View>
  );
}

/** Tier Ladder: the tier a card climbs from (the first card's comes with it; later ones from the answer before). */
function ladderFrom(round: QuizRound, answers: ReadonlyMap<number, QuizAnswer>, q: number): number | null {
  if (q === 0) {
    const first = round.questions[0] as QuizQuestion<'ladder'>;
    return first.from_tier ?? null;
  }
  const before = answers.get(q - 1)?.reveal as QuizReveal<'ladder'> | null | undefined;
  return before?.tier ?? null;
}

/** A line per question in the results. */
function questionLabel(question: QuizQuestion, reveal: QuizReveal | null, index: number): string {
  if ('from' in question) return `${question.from.name} → ${question.game.name}`;
  if ('games' in question && reveal && 'odd_tier' in reveal) {
    const odd = question.games.find((g) => g.id === reveal.answers[0]);
    if (odd) return `Odd one: ${odd.name}`;
  }
  if ('type' in question) {
    if (question.type === 'sales') return question.items.map((i) => i.name).join(' vs ');
    if (question.type === 'owner' || question.type === 'country') return question.studio;
    return question.name;
  }
  if ('series' in question) return question.series;
  if ('name' in question) return question.name;
  if (reveal && 'name' in reveal) return reveal.name;
  if (reveal && 'link' in reveal) return reveal.link;
  return `Question ${index + 1}`;
}

function QuizResults({
  round,
  answers,
  onAgain,
  dealing,
}: {
  round: QuizRound;
  answers: ReadonlyMap<number, QuizAnswer>;
  onAgain: () => void;
  /** The next round is on its way: one tap deals one round. */
  dealing: boolean;
}) {
  const info = quizInfo(round.kind);
  const status = useQuizStatus();
  const total = [...answers.values()].reduce((n, a) => n + (a.points ?? 0), 0);
  const best = status.data?.find((s) => s.kind === round.kind)?.best ?? 0;
  return (
    <RetroGamingPCPanel title={`${info.name} · Results`}>
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCBadge label={`${quizScoreLabel(total, round.questions.length)} · ${quizVerdict(total, round.questions.length)}`} variant="published" />
          {best > 0 ? <RetroGamingPCBadge label={total >= best ? 'Your best!' : `Best ${best.toLocaleString()}`} /> : null}
        </View>
        {round.questions.map((q, i) => {
          const a = answers.get(i);
          return (
            <View key={i} className="flex-row items-center gap-2">
              {/* Timeline, Series Order and Platform Detective give part marks. */}
              <Text className="w-5 text-retrogamingpc-sm text-retrogamingpc-text-bright">{a?.correct ? '✓' : (a?.points ?? 0) > 0 ? '~' : '✗'}</Text>
              <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text" numberOfLines={1}>
                {questionLabel(q, a?.reveal ?? null, i)}
              </Text>
              <Text className="w-12 text-right font-mono text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">+{a?.points ?? 0}</Text>
            </View>
          );
        })}
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton variant="create" label={dealing ? 'Dealing…' : 'Play again'} disabled={dealing} onPress={onAgain} />
          <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}

/** The Play tab: a set of quizzes (the six, or the Industry ones), with your best and a round you left open. */
export function QuizzesPanel({
  title = 'Quizzes',
  quizzes = QUIZZES,
  lead,
}: {
  title?: string;
  quizzes?: readonly QuizInfo[];
  /** A row before the quizzes (the Tier games panel's Tier Drop). */
  lead?: React.ReactNode;
}) {
  const status = useQuizStatus();
  const themeColors = useThemeColors();
  return (
    <RetroGamingPCPanel title={title}>
      <View className="gap-3 md:flex-row md:flex-wrap">
        {lead}
        {quizzes.map((quiz) => {
          const s = status.data?.find((x) => x.kind === quiz.id);
          const open = s?.openTotal ? `${s.openAnswered}/${s.openTotal}` : null;
          return (
            <View key={quiz.id} className="flex-row items-center gap-3 md:min-w-[230px] md:flex-1 md:basis-[45%]">
              <MaterialCommunityIcons name={quiz.icon} size={32} color={themeColors.highlight} />
              <View className="flex-1">
                <Text className="text-retrogamingpc-base font-bold text-retrogamingpc-text-bright">{quiz.name}</Text>
                <Text className="text-retrogamingpc-xs text-retrogamingpc-text">{quiz.blurb}</Text>
                {s && s.best > 0 ? <Text className="font-mono text-retrogamingpc-xs text-retrogamingpc-text-muted">Best {s.best.toLocaleString()}</Text> : null}
              </View>
              <RetroGamingPCButton
                testID={`quiz-${quiz.id}`}
                variant={open ? 'navigate' : 'create'}
                label={open ? `Resume ${open} ›` : 'Play ›'}
                onPress={() => router.push({ pathname: '/play/quiz/[kind]', params: { kind: quiz.id } })}
              />
            </View>
          );
        })}
      </View>
    </RetroGamingPCPanel>
  );
}
