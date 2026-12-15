import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchTierDropLeaderboard, fetchTierDropStatus, startTierDrop, submitTierDrop, type TierDropBoard } from '@/services/tierDrop';
import type { TierDropKind } from '@/types/database.types';
import { queryKeys } from '@/utils/queryKeys';

import { useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/** Tier Drop (migration 000070). Boards mirror the server: kept only while the screen is open. */

export function useTierDropStatus() {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.tierDrop.status(memberId ?? 'none'),
    queryFn: fetchTierDropStatus,
    enabled: memberId !== null,
    staleTime: 60_000,
  });
}

export function useTierDropBoard(kind: TierDropKind) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.tierDrop.board(memberId ?? 'none', kind),
    queryFn: () => startTierDrop(kind),
    enabled: memberId !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useSubmitTierDrop(kind: TierDropKind) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  return useMutation({
    mutationFn: ({ boardId, placements }: { boardId: string; placements: number[] }) => submitTierDrop(boardId, placements),
    onSuccess: (board: TierDropBoard) => {
      if (!memberId) return;
      queryClient.setQueryData(queryKeys.tierDrop.board(memberId, kind), board);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tierDrop.status(memberId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tierDrop.leaderboard(memberId, board.day) });
    },
    onError: (e) => showToast(e instanceof Error ? e.message : 'Could not lock in your tier list.', 'error'),
  });
}

export function useTierDropLeaderboard(day: string | null, enabled: boolean) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: queryKeys.tierDrop.leaderboard(memberId ?? 'none', day ?? 'none'),
    queryFn: () => fetchTierDropLeaderboard(day!),
    enabled: memberId !== null && day !== null && enabled,
    staleTime: 60_000,
  });
}
