import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { dropGame, fetchDrops, forgetDrop, type DropGameInput } from '@/services/drops';
import { assignGameToSlot } from '@/services/nowPlaying';
import type { GameDrop, NowPlaying } from '@/types/database.types';
import { firstFreeSlot } from '@/utils/drops';
import { queryKeys } from '@/utils/queryKeys';

import { useMemberId } from './useAuth';
import { showToast } from './useToastStore';

/** A player's dropped games, newest first. */
export function useDrops(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.drops.byUser(userId ?? 'none'),
    queryFn: () => fetchDrops(userId!),
    enabled: userId !== null,
    staleTime: 60_000,
  });
}

/** Refresh everything a drop or pick-up touches. */
function useRefreshAfterDrop() {
  const queryClient = useQueryClient();
  const viewerId = useMemberId();
  return () => {
    if (!viewerId) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.drops.byUser(viewerId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.nowPlaying.byUser(viewerId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.backlog.byUser(viewerId) });
  };
}

/** Drop a Now Playing slot's game (frees the slot). */
export function useDropGame() {
  const refresh = useRefreshAfterDrop();
  return useMutation({
    mutationFn: (input: DropGameInput) => dropGame(input),
    onSettled: refresh,
  });
}

/** "Pick it back up": into the first free Now Playing slot, which clears the drop (database trigger). */
export function usePickBackUp() {
  const viewerId = useMemberId();
  const queryClient = useQueryClient();
  const refresh = useRefreshAfterDrop();
  return useMutation({
    mutationFn: async (gameId: number) => {
      if (!viewerId) throw new Error('You must be signed in.');
      const rows = queryClient.getQueryData<NowPlaying[]>(queryKeys.nowPlaying.byUser(viewerId)) ?? [];
      const slot = firstFreeSlot(rows);
      if (slot === null) throw new Error('All four Now Playing slots are full. Free one first.');
      return assignGameToSlot(viewerId, slot, gameId);
    },
    onError: (error) => showToast(error.message, 'error'),
    onSettled: refresh,
  });
}

/** Take a game off your Dropped list, instantly (rolled back if it fails). */
export function useForgetDrop() {
  const viewerId = useMemberId();
  const queryClient = useQueryClient();
  const key = queryKeys.drops.byUser(viewerId ?? 'none');
  return useMutation({
    mutationFn: (gameId: number) => {
      if (!viewerId) throw new Error('You must be signed in.');
      return forgetDrop(viewerId, gameId);
    },
    onMutate: async (gameId) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<GameDrop[]>(key);
      if (previous) queryClient.setQueryData<GameDrop[]>(key, previous.filter((d) => d.game_id !== gameId));
      return { previous };
    },
    onError: (error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      showToast(error.message, 'error');
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}
