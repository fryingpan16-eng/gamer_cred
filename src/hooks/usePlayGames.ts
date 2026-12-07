import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  fetchFriendGuesses,
  fetchHolBoard,
  fetchMoreStatus,
  fetchYearGuesses,
  guessFriendRating,
  guessHigherOrLower,
  guessYear,
  startFriendRound,
  startHolRun,
  startYearRound,
  type FriendGuess,
  type HolRun,
  type YearGuess,
} from '@/services/playGames';
import type { YearGuessMode } from '@/types/database.types';
import { queryKeys } from '@/utils/queryKeys';

import { useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/**
 * Play games beside the Rate Rush rounds (migration 000061): Higher or Lower,
 * Guess the Friend and Year Guess. Re-rate is a Rate Rush round
 * (useRateRush). None of these write ratings.
 */

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The Play tab's tiles: Re-rate games waiting and your bests. */
export function useMoreStatus() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.moreStatus(memberId ?? 'none'),
    queryFn: fetchMoreStatus,
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}

// ---- Higher or Lower ----------------------------------------------------------------------------

/** Your run in progress, or a new one (read once per visit). */
export function useHolRun(enabled: boolean) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.holRun(memberId ?? 'none'),
    queryFn: startHolRun,
    enabled: memberId !== null && enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function useHolBoard() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.holBoard(memberId ?? 'none'),
    queryFn: fetchHolBoard,
    enabled: memberId !== null,
  });
}

export function useGuessHigherOrLower() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ runId, higher }: { runId: string; higher: boolean }) => guessHigherOrLower(runId, higher),
    onSuccess: (result) => {
      if (!memberId) return;
      queryClient.setQueryData<HolRun | null>(queryKeys.rateRush.holRun(memberId), result.run);
      if (result.run.ended_at) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.holBoard(memberId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.moreStatus(memberId) });
      }
    },
    onError: (e) => showToast(errorText(e, 'Could not check that.'), 'error'),
  });
}

// ---- Guess the Friend ---------------------------------------------------------------------------

export function useFriendRound(friendId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.friendRound(memberId ?? 'none', friendId ?? 'none'),
    queryFn: () => startFriendRound(friendId!),
    enabled: memberId !== null && friendId !== null,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function useFriendGuesses(roundId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.friendGuesses(memberId ?? 'none', roundId ?? 'none'),
    queryFn: () => fetchFriendGuesses(roundId!),
    enabled: memberId !== null && roundId !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useGuessFriend(roundId: string | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ gameId, guess }: { gameId: number; guess: number }) => guessFriendRating(roundId!, gameId, guess),
    onSuccess: (result) => {
      if (!memberId || !roundId) return;
      queryClient.setQueryData<FriendGuess[]>(queryKeys.rateRush.friendGuesses(memberId, roundId), (old = []) => [
        ...old.filter((g) => g.gameId !== result.gameId),
        result,
      ]);
    },
    onError: (e) => showToast(errorText(e, 'Could not save that guess.'), 'error'),
  });
}

// ---- Year Guess ------------------------------------------------------------------------------------

export function useYearRound(mode: YearGuessMode) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.yearRound(memberId ?? 'none', mode),
    queryFn: () => startYearRound(mode),
    enabled: memberId !== null,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function useYearGuesses(roundId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.yearGuesses(memberId ?? 'none', roundId ?? 'none'),
    queryFn: () => fetchYearGuesses(roundId!),
    enabled: memberId !== null && roundId !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useGuessYear(roundId: string | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ gameId, guess }: { gameId: number; guess: string }) => guessYear(roundId!, gameId, guess),
    onSuccess: (result) => {
      if (!memberId || !roundId) return;
      queryClient.setQueryData<YearGuess[]>(queryKeys.rateRush.yearGuesses(memberId, roundId), (old = []) => [
        ...old.filter((g) => g.gameId !== result.gameId),
        result,
      ]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.moreStatus(memberId) });
    },
    onError: (e) => showToast(errorText(e, 'Could not save that guess.'), 'error'),
  });
}
