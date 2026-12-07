import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchGameRatingHistory, fetchRatingChanges, fetchRatingsByYear, updateRatingHistoryVisibility } from '@/services/ratingHistory';
import type { RatingHistoryVisibility } from '@/types/database.types';
import { queryKeys } from '@/utils/queryKeys';

import { useAuthStore, useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/**
 * Rating history (migration 000060). Reads return nothing when the player
 * hides it from you (RLS); rating changes invalidate it (invalidateAfterRating).
 */

/** One player's scores for one game, oldest first. */
export function useGameRatingHistory(userId: string | null, gameId: number) {
  return useQuery({
    queryKey: queryKeys.ratingHistory.game(userId ?? 'none', gameId),
    queryFn: () => fetchGameRatingHistory(userId!, gameId),
    enabled: userId !== null,
  });
}

export function useRatingChanges(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.ratingHistory.changes(userId ?? 'none'),
    queryFn: () => fetchRatingChanges(userId!),
    enabled: userId !== null,
  });
}

export function useRatingsByYear(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.ratingHistory.byYear(userId ?? 'none'),
    queryFn: () => fetchRatingsByYear(userId!),
    enabled: userId !== null,
  });
}

/** Settings → Privacy: who can see your rating history. */
export function useUpdateRatingHistoryVisibility() {
  const queryClient = useQueryClient();
  const viewerId = useMemberId();
  return useMutation({
    mutationFn: (visibility: RatingHistoryVisibility) => {
      if (!viewerId) throw new Error('You must be signed in.');
      return updateRatingHistoryVisibility(viewerId, visibility);
    },
    onMutate: (visibility) => {
      const previous = useAuthStore.getState().profile;
      if (previous) useAuthStore.setState({ profile: { ...previous, rating_history_visibility: visibility } });
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) useAuthStore.setState({ profile: ctx.previous });
      showToast(error.message, 'error');
    },
    onSuccess: (profile) => {
      useAuthStore.setState({ profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ratingHistory.all() });
    },
  });
}
