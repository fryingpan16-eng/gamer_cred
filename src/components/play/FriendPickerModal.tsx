import { useState } from 'react';
import { Text, View } from 'react-native';

import { RetroGamingPCButton, RetroGamingPCCheckbox, RetroGamingPCModal, RetroGamingPCSpinner } from '@/components/ui';
import { useShownName } from '@/components/user/UserName';
import { useMemberId } from '@/hooks/useAuth';
import { useFriendsList } from '@/hooks/useFriends';

/** Most friends one send goes to (the server's limit too). */
export const MAX_FRIEND_PICK = 20;

/**
 * Pick friends to send something to (a challenge, a community game). Nothing
 * is pushed: it waits in each friend's Play tab and Home card.
 */
export function FriendPickerModal({
  visible,
  title,
  intro,
  sending,
  onSend,
  onClose,
}: {
  visible: boolean;
  title: string;
  intro: string;
  sending: boolean;
  /** Call `done` once sent to close the dialog. */
  onSend: (friendIds: string[], done: () => void) => void;
  onClose: () => void;
}) {
  const memberId = useMemberId();
  const friends = useFriendsList(visible ? memberId : null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const list = friends.data?.friends ?? [];

  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_FRIEND_PICK) next.add(id);
      return next;
    });
  const close = () => {
    setPicked(new Set());
    onClose();
  };

  return (
    <RetroGamingPCModal
      visible={visible}
      title={title}
      onClose={close}
      footer={
        <View className="flex-row flex-wrap justify-end gap-2">
          <RetroGamingPCButton variant="cancel" label="Cancel" onPress={close} />
          <RetroGamingPCButton
            variant="save"
            label={picked.size > 1 ? `Send to ${picked.size}` : 'Send'}
            disabled={picked.size === 0 || sending}
            onPress={() => onSend([...picked], close)}
          />
        </View>
      }
    >
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">{intro}</Text>
        {friends.isPending ? (
          <RetroGamingPCSpinner label="Loading your friends…" />
        ) : list.length === 0 ? (
          <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">Add some friends first: find players in Search.</Text>
        ) : (
          list.map((f) => <FriendPick key={f.person.id} id={f.person.id} username={f.person.username} checked={picked.has(f.person.id)} onToggle={toggle} />)
        )}
        {picked.size >= MAX_FRIEND_PICK ? (
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">Up to {MAX_FRIEND_PICK} friends at a time.</Text>
        ) : null}
      </View>
    </RetroGamingPCModal>
  );
}

function FriendPick({ id, username, checked, onToggle }: { id: string; username: string; checked: boolean; onToggle: (id: string) => void }) {
  const name = useShownName(id, username).name;
  return <RetroGamingPCCheckbox checked={checked} label={name} onToggle={() => onToggle(id)} />;
}
