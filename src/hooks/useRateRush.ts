import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { SearchServiceError } from '@/services/igdb';
import {
  answerRateRush,
  countRateRushSkips,
  deleteListPost,
  deleteListSend,
  deleteRateRushChallenge,
  ensureRateRushPool,
  fetchBadgeProgress,
  fetchChallengeScores,
  fetchCommunityGames,
  fetchDailyBoard,
  fetchDailySet,
  fetchListGameInfo,
  fetchListPeople,
  fetchListPost,
  fetchListResults,
  fetchListSends,
  fetchMyGuesses,
  fetchOpenRateRushRounds,
  fetchRateRushChallenges,
  fetchRateRushCrowd,
  fetchRateRushBadges,
  fetchRateRushFriendScores,
  fetchRateRushItems,
  fetchRateRushStatus,
  fetchRoundShare,
  fetchTasteTwins,
  guessTheCrowd,
  postListGame,
  resetRateRushSkips,
  sendListToFriends,
  sendRateRushChallenge,
  setRateRushCardHidden,
  setRateRushPractice,
  setTasteTwinsVisible,
  shareRateRushRound,
  startRateRushRound,
  undoRateRush,
  unshareRateRushRound,
  type CrowdGuess,
  type RateRushAnswer,
  type RateRushItem,
  type RateRushRound,
} from '@/services/rateRush';
import type { RateRushGameId, RateRushTheme } from '@/types/database.types';
import { queryKeys } from '@/utils/queryKeys';
import { sourceKey, type RateRushSource } from '@/utils/rateRush';

import { useAuthStore, useMemberId } from './useAuth';
import { invalidateAfterRating } from './useRatings';
import { showToast } from './useToastStore';

/**
 * Rate Rush (migrations 000055–000058): the Play tab's quick-rating games.
 * Ratings made here are normal quick ratings; nothing here opens or creates a
 * review (the card's Write a review button goes to the Review Studio like the
 * game page's).
 */

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** IGDB's most played games, or one generation's list; built weekly by the proxy. Members only. */
export function useRateRushPool(theme?: RateRushTheme, enabled = true) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.pool(theme),
    queryFn: () => ensureRateRushPool(theme),
    enabled: memberId !== null && enabled,
    staleTime: 60 * 60_000,
    retry: (count, error) => !(error instanceof SearchServiceError && !error.retryable) && count < 2,
  });
}

/** The cache key of one source's round (answers and Undo write into it). */
export type RoundKey = ReturnType<typeof queryKeys.rateRush.round>;

export function useRoundKey(game: RateRushGameId, source: RateRushSource): RoundKey {
  const memberId = useMemberId();
  return queryKeys.rateRush.round(memberId ?? 'none', sourceKey(game, source));
}

/**
 * The open round of a game and source, or a new one (null = nothing left to
 * deal). Read once per visit: it's dropped when the screen closes, so coming
 * back resumes an unfinished round or starts the next one.
 */
export function useRateRushRound(game: RateRushGameId, source: RateRushSource, enabled: boolean) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: useRoundKey(game, source),
    queryFn: () => startRateRushRound(game, source),
    enabled: memberId !== null && enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });
}

/** What you've done with each game of a round so far. */
export function useRateRushItems(roundId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.items(memberId ?? 'none', roundId ?? 'none'),
    queryFn: () => fetchRateRushItems(roundId!),
    enabled: memberId !== null && roundId !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** Unfinished rounds with progress (the Play menu's Resume). */
export function useOpenRateRushRounds() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.openRounds(memberId ?? 'none'),
    queryFn: () => fetchOpenRateRushRounds(memberId!),
    enabled: memberId !== null,
  });
}

export function useRateRushCrowd(gameIds: readonly number[]) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.crowd(gameIds),
    queryFn: () => fetchRateRushCrowd(gameIds),
    enabled: memberId !== null && gameIds.length > 0,
    staleTime: 5 * 60_000,
  });
}

export function useRateRushFriendScores(gameIds: readonly number[]) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.friends(memberId ?? 'none', gameIds),
    queryFn: () => fetchRateRushFriendScores(gameIds),
    enabled: memberId !== null && gameIds.length > 0,
    staleTime: 60_000,
  });
}

/** Everything a rated / kept / skipped / backlogged game can change elsewhere in the app. */
function invalidateAfterAnswer(queryClient: QueryClient, userId: string, gameId: number) {
  invalidateAfterRating(queryClient, userId, gameId);
  void queryClient.invalidateQueries({ queryKey: queryKeys.ratings.byUser(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.openRounds(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.skips(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.status(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.challenges(userId) });
  // Community games (000057): progress, results, games from friends; badges (000058) come with a finished round.
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listInfoAll(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listResultsAll(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listPeopleAll(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listSends(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.badges(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.badgeProgress(userId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.moreStatus(userId) }); // Re-rate games waiting (000061)
}

export function useAnswerRateRush(roundKey: RoundKey) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: (answer: RateRushAnswer) => answerRateRush(answer),
    onSuccess: (round, answer) => {
      if (!memberId) return;
      queryClient.setQueryData<RateRushRound | null>(roundKey, round);
      queryClient.setQueryData<RateRushItem[]>(queryKeys.rateRush.items(memberId, round.id), (old = []) => {
        const previous = old.find((i) => i.game_id === answer.gameId);
        const item: RateRushItem = {
          round_id: round.id,
          user_id: memberId,
          game_id: answer.gameId,
          outcome: answer.outcome,
          rating: answer.rating?.numeric ?? previous?.rating ?? null,
          rating_input_scale: answer.rating?.inputScale ?? previous?.rating_input_scale ?? null,
          rating_input: answer.rating?.input ?? previous?.rating_input ?? null,
          prev_rating: null,
          prev_rating_input_scale: null,
          prev_rating_input: null,
          prev_platform_id: null,
          answered_at: new Date().toISOString(),
          // As the server decides: a changed score keeps its mode, a new answer takes the setting.
          practice: previous?.practice ?? useAuthStore.getState().profile?.rate_rush_practice ?? false,
        };
        return [...old.filter((i) => i.game_id !== answer.gameId), item];
      });
      // A kept rating's stored value is the server's: re-read it.
      // Re-rate shows the score from before each answer (prev_*), also the server's.
      if (answer.outcome === 'kept' || round.kind === 're_rate') void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.items(memberId, round.id) });
      invalidateAfterAnswer(queryClient, memberId, answer.gameId);
    },
    onError: (e) => showToast(errorText(e, 'Could not save that answer.'), 'error'),
  });
}

/** Undo the round's latest answer (the round reopens if it was finished). */
export function useUndoRateRush(roundKey: RoundKey) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: (roundId: string) => undoRateRush(roundId),
    onSuccess: (gameId, roundId) => {
      if (!memberId) return;
      queryClient.setQueryData<RateRushRound | null>(roundKey, (old) => (old ? { ...old, finished_at: null } : old));
      queryClient.setQueryData<RateRushItem[]>(queryKeys.rateRush.items(memberId, roundId), (old = []) =>
        old.filter((i) => i.game_id !== gameId),
      );
      if (gameId !== null) invalidateAfterAnswer(queryClient, memberId, gameId);
    },
    onError: (e) => showToast(errorText(e, 'Could not undo.'), 'error'),
  });
}

export function useRateRushSkipCount() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.skips(memberId ?? 'none'),
    queryFn: () => countRateRushSkips(memberId!),
    enabled: memberId !== null,
  });
}

export function useResetRateRushSkips() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: () => {
      if (!memberId) throw new Error('You must be signed in.');
      return resetRateRushSkips(memberId);
    },
    onSuccess: () => {
      if (memberId) void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.skips(memberId) });
      showToast('Skipped games can come up again.', 'success');
    },
    onError: (e) => showToast(errorText(e, 'Could not reset your skipped games.'), 'error'),
  });
}

type ProfileFlag = 'rate_rush_card_hidden' | 'taste_twins_visible' | 'rate_rush_practice';

/** A profile switch, optimistic on the auth snapshot. */
function useProfileFlag(flag: ProfileFlag, save: (userId: string, value: boolean) => ReturnType<typeof setRateRushCardHidden>) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: (value: boolean) => {
      if (!memberId) throw new Error('You must be signed in.');
      return save(memberId, value);
    },
    onMutate: (value) => {
      const previous = useAuthStore.getState().profile;
      if (previous) useAuthStore.setState({ profile: { ...previous, [flag]: value } });
      return { previous };
    },
    onError: (e, _value, ctx) => {
      if (ctx?.previous) useAuthStore.setState({ profile: ctx.previous });
      showToast(errorText(e, 'Could not save that setting.'), 'error');
    },
    onSuccess: (profile) => {
      useAuthStore.setState({ profile });
      queryClient.setQueryData(queryKeys.profiles.detail(profile.id), profile);
    },
  });
}

/** Hide or show the pinned Home card. */
export function useSetRateRushCardHidden() {
  return useProfileFlag('rate_rush_card_hidden', setRateRushCardHidden);
}

/** Practice mode (000059): true = Rate Rush scores stay in Rate Rush, off your profile. */
export function useRateRushPractice(): boolean {
  return useAuthStore((s) => s.profile?.rate_rush_practice ?? false);
}

/** Settings → Rate Rush and the Play tab: "Save my Rate Rush ratings to my profile". */
export function useSetRateRushPractice() {
  return useProfileFlag('rate_rush_practice', setRateRushPractice);
}

/** Settings → Privacy: show me in other players' taste twins. */
export function useSetTasteTwinsVisible() {
  return useProfileFlag('taste_twins_visible', setTasteTwinsVisible);
}

// ---- phase 2 (migration 000056) ------------------------------------------------------------

/** Today's Daily, your Guess the Crowd progress and challenges waiting. */
export function useRateRushStatus(enabled = true) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.status(memberId ?? 'none'),
    queryFn: fetchRateRushStatus,
    enabled: memberId !== null && enabled,
    staleTime: 60_000,
  });
}

/** Today's Daily set (Guess the Crowd). */
export function useDailySet(enabled = true) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.daily(),
    queryFn: fetchDailySet,
    enabled: memberId !== null && enabled,
    staleTime: 5 * 60_000,
  });
}

export function useMyGuesses(day: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.guesses(memberId ?? 'none', day ?? 'none'),
    queryFn: () => fetchMyGuesses(memberId!, day!),
    enabled: memberId !== null && day !== null,
  });
}

export function useGuessTheCrowd(day: string | null) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ gameId, guess }: { gameId: number; guess: number }) => guessTheCrowd(gameId, guess),
    onSuccess: (result) => {
      if (!memberId || !day) return;
      queryClient.setQueryData<CrowdGuess[]>(queryKeys.rateRush.guesses(memberId, day), (old = []) => [
        ...old.filter((g) => g.gameId !== result.gameId),
        result,
      ]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.status(memberId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.board(memberId, day) });
    },
    onError: (e) => showToast(errorText(e, 'Could not save your guess.'), 'error'),
  });
}

/** You and your friends' totals for the day; only after you've played. */
export function useDailyBoard(day: string | null, enabled: boolean) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.board(memberId ?? 'none', day ?? 'none'),
    queryFn: () => fetchDailyBoard(day!),
    enabled: memberId !== null && day !== null && enabled,
    staleTime: 60_000,
  });
}

export function useRateRushChallenges() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.challenges(memberId ?? 'none'),
    queryFn: fetchRateRushChallenges,
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}

export function useSendRateRushChallenge() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ roundId, friendIds }: { roundId: string; friendIds: readonly string[] }) => sendRateRushChallenge(roundId, friendIds),
    onSuccess: (sent) => {
      if (memberId) void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.challenges(memberId) });
      showToast(sent === 0 ? 'They already have this round.' : `Challenge sent to ${sent} friend${sent === 1 ? '' : 's'}.`, 'success');
    },
    onError: (e) => showToast(errorText(e, 'Could not send the challenge.'), 'error'),
  });
}

export function useDeleteRateRushChallenge() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: (id: string) => deleteRateRushChallenge(id),
    onSuccess: () => {
      if (!memberId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.challenges(memberId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.status(memberId) });
    },
    onError: (e) => showToast(errorText(e, 'Could not remove the challenge.'), 'error'),
  });
}

export function useChallengeScores(challengeId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.challengeScores(memberId ?? 'none', challengeId ?? 'none'),
    queryFn: () => fetchChallengeScores(challengeId!),
    enabled: memberId !== null && challengeId !== null,
    staleTime: 30_000,
  });
}

export function useTasteTwins() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.twins(memberId ?? 'none'),
    queryFn: () => fetchTasteTwins(),
    enabled: memberId !== null,
    staleTime: 10 * 60_000,
  });
}

/** Your share of a round (Share to Friends), or null. */
export function useRoundShare(roundId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.share(memberId ?? 'none', roundId ?? 'none'),
    queryFn: () => fetchRoundShare(memberId!, roundId!),
    enabled: memberId !== null && roundId !== null,
  });
}

export function useShareRateRushRound() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: async ({ roundId, shareId }: { roundId: string; shareId: string | null }) => {
      if (!memberId) throw new Error('You must be signed in.');
      if (shareId) {
        await unshareRateRushRound(shareId);
        return null;
      }
      return shareRateRushRound(memberId, roundId);
    },
    onSuccess: (shareId, { roundId }) => {
      if (!memberId) return;
      queryClient.setQueryData(queryKeys.rateRush.share(memberId, roundId), shareId);
      showToast(shareId ? 'Shared with your friends.' : 'Removed from the Friends feed.', 'success');
    },
    onError: (e) => showToast(errorText(e, 'Could not share the round.'), 'error'),
  });
}

// ---- Community games (000057) -------------------------------------------------------------------

/** A list's Rate Rush game, size and your progress (null: you can't see it). */
export function useListGameInfo(listId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.listInfo(memberId ?? 'none', listId ?? 'none'),
    queryFn: () => fetchListGameInfo(listId!),
    enabled: memberId !== null && listId !== null,
    staleTime: 30_000,
  });
}

export function useListResults(listId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.listResults(memberId ?? 'none', listId ?? 'none'),
    queryFn: () => fetchListResults(listId!),
    enabled: memberId !== null && listId !== null,
    staleTime: 30_000,
  });
}

export function useListPeople(listId: string | null) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.listPeople(memberId ?? 'none', listId ?? 'none'),
    queryFn: () => fetchListPeople(listId!),
    enabled: memberId !== null && listId !== null,
    staleTime: 30_000,
  });
}

/** Community games sent to you and by you. */
export function useListSends(enabled = true) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.listSends(memberId ?? 'none'),
    queryFn: fetchListSends,
    enabled: memberId !== null && enabled,
    staleTime: 60_000,
  });
}

export function useSendList() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ listId, friendIds }: { listId: string; friendIds: readonly string[] }) => sendListToFriends(listId, friendIds),
    onSuccess: (sent) => {
      if (memberId) void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listSends(memberId) });
      showToast(sent === 0 ? 'They already have this game.' : `Sent to ${sent} friend${sent === 1 ? '' : 's'}.`, 'success');
    },
    onError: (e) => showToast(errorText(e, 'Could not send the game.'), 'error'),
  });
}

export function useDeleteListSend() {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: (id: string) => deleteListSend(id),
    onSuccess: () => {
      if (!memberId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listSends(memberId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.status(memberId) });
    },
    onError: (e) => showToast(errorText(e, 'Could not remove that.'), 'error'),
  });
}

/** Play → Community games: New / Popular, or a title search. */
export function useCommunityGames(sort: 'new' | 'popular', search: string) {
  const memberId = useMemberId();
  const term = search.trim();
  return useQuery({
    queryKey: queryKeys.rateRush.community(sort, term),
    queryFn: () => fetchCommunityGames(sort, term),
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}

/** Your feed post for a list, or null. */
export function useListPost(listId: string | null, enabled = true) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.listPost(memberId ?? 'none', listId ?? 'none'),
    queryFn: () => fetchListPost(memberId!, listId!),
    enabled: memberId !== null && listId !== null && enabled,
  });
}

/** Post a list to the feeds (caption optional), or take the post down. */
export function useToggleListPost(listId: string) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: async (action: { postId: string } | { caption: string | null }) => {
      if (!memberId) throw new Error('You must be signed in.');
      if ('postId' in action) await deleteListPost(action.postId);
      else await postListGame(memberId, listId, action.caption);
      return 'postId' in action ? 'removed' : 'posted';
    },
    onSuccess: (result) => {
      if (!memberId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.listPost(memberId, listId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.feed.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rateRush.communityAll() });
      showToast(result === 'posted' ? 'Posted to the Community and Friends feeds.' : 'Taken off the feeds.', 'success');
    },
    onError: (e) => showToast(errorText(e, 'Could not post the game.'), 'error'),
  });
}

// ---- Badges (000058) ----------------------------------------------------------------------------

export function useRateRushBadges(userId: string | null | undefined) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.badges(userId ?? 'none'),
    queryFn: () => fetchRateRushBadges(userId!),
    enabled: memberId !== null && !!userId,
    staleTime: 5 * 60_000,
  });
}

export function useBadgeProgress() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.rateRush.badgeProgress(memberId ?? 'none'),
    queryFn: fetchBadgeProgress,
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}
