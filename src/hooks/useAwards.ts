import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { answerAwards, fetchAwardsAnswers, fetchCeremonies, matchAwardGames, startAwards, type AwardsAnswer, type AwardsRound } from '@/services/awards';
import { ceremonyParam, type Ceremony } from '@/utils/awards';
import { queryKeys } from '@/utils/queryKeys';

import { useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/** Awards Night (migration 000064). Rounds and answers mirror the server: kept only while the screen is open. */

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** New nominees matched to games first (the proxy answers at once when there's nothing new). */
export function useAwardsMatch() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.awards.match(),
    queryFn: matchAwardGames,
    enabled: memberId !== null,
    staleTime: 60 * 60_000,
    retry: 1,
  });
}

export function useCeremonies() {
  const memberId = useMemberId();
  const match = useAwardsMatch();
  return useQuery({
    queryKey: queryKeys.awards.ceremonies(memberId ?? 'none'),
    queryFn: fetchCeremonies,
    // Wait for the match (a failed one still shows what's ready).
    enabled: memberId !== null && !match.isPending,
    staleTime: 60_000,
  });
}

export function useAwardsRound(ceremony: Ceremony) {
  const memberId = useMemberId();
  const match = useAwardsMatch();
  return useQuery({
    queryKey: queryKeys.awards.round(memberId ?? 'none', ceremonyParam(ceremony)),
    queryFn: () => startAwards(ceremony),
    enabled: memberId !== null && !match.isPending,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useAwardsAnswers(round: AwardsRound | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.awards.answers(memberId ?? 'none', round?.id ?? 'none'),
    queryFn: () => fetchAwardsAnswers(round!.id),
    enabled: memberId !== null && round !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useAnswerAwards(round: AwardsRound | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ q, answer }: { q: number; answer: number }) => answerAwards(round!.id, q, answer),
    onSuccess: (row) => {
      if (!memberId || !round) return;
      queryClient.setQueryData<AwardsAnswer[]>(queryKeys.awards.answers(memberId, round.id), (old = []) =>
        [...old.filter((a) => a.q !== row.q), row].sort((a, b) => a.q - b.q),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.awards.ceremonies(memberId) });
    },
    onError: (e) => showToast(errorText(e, 'Could not save that answer.'), 'error'),
  });
}
