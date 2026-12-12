import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { answerQuiz, fetchQuizAnswers, fetchQuizStatus, quizHint, startQuiz, type QuizAnswer, type QuizRound } from '@/services/quiz';
import type { Json, QuizKind } from '@/types/database.types';
import { queryKeys } from '@/utils/queryKeys';

import { useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/** The quiz games (migration 000062). Rounds and answers mirror the server: kept only while the screen is open. */

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function useQuizStatus() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.quiz.status(memberId ?? 'none'),
    queryFn: fetchQuizStatus,
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}

export function useQuizRound(kind: QuizKind) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.quiz.round(memberId ?? 'none', kind),
    queryFn: () => startQuiz(kind),
    enabled: memberId !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useQuizAnswers(round: QuizRound | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.quiz.answers(memberId ?? 'none', round?.id ?? 'none'),
    queryFn: () => fetchQuizAnswers(round!),
    enabled: memberId !== null && round !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** Keeps the answers cache in step with one returned row. */
function useMirrorAnswer(round: QuizRound | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return (row: QuizAnswer) => {
    if (!memberId || !round) return;
    queryClient.setQueryData<QuizAnswer[]>(queryKeys.quiz.answers(memberId, round.id), (old = []) =>
      [...old.filter((a) => a.q !== row.q), row].sort((a, b) => a.q - b.q),
    );
  };
}

export function useQuizHint(round: QuizRound | null) {
  const mirror = useMirrorAnswer(round);
  return useMutation({
    mutationFn: (q: number) => quizHint(round!, q),
    onSuccess: mirror,
    onError: (e) => showToast(errorText(e, 'Could not zoom out.'), 'error'),
  });
}

export function useAnswerQuiz(round: QuizRound | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  const mirror = useMirrorAnswer(round);
  return useMutation({
    mutationFn: ({ q, answer }: { q: number; answer: Json }) => answerQuiz(round!, q, answer),
    onSuccess: (row) => {
      mirror(row);
      if (memberId) void queryClient.invalidateQueries({ queryKey: queryKeys.quiz.status(memberId) });
    },
    onError: (e) => showToast(errorText(e, 'Could not save that answer.'), 'error'),
  });
}
