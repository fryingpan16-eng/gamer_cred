import { useSendRateRushChallenge } from '@/hooks/useRateRush';
import type { RateRushGameId } from '@/types/database.types';
import { rateRushGame } from '@/utils/rateRush';

import { FriendPickerModal } from './FriendPickerModal';

/**
 * Challenge a friend: send this round's games. They wait in each friend's Play
 * tab and Home card (no push), played in the same game; side by side after.
 */
export function ChallengeFriendsModal({
  visible,
  roundId,
  game,
  onClose,
}: {
  visible: boolean;
  roundId: string;
  game: RateRushGameId;
  onClose: () => void;
}) {
  const send = useSendRateRushChallenge();
  return (
    <FriendPickerModal
      visible={visible}
      title="Challenge friends"
      intro={`They get the same games to play in ${rateRushGame(game).name}, waiting in their Play tab. Once they've played, you'll see your scores side by side.`}
      sending={send.isPending}
      onSend={(friendIds, done) => send.mutate({ roundId, friendIds }, { onSuccess: done })}
      onClose={onClose}
    />
  );
}
