import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCInput, RetroGamingPCModal, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { useListGameInfo, useListPost, useSendList, useToggleListPost } from '@/hooks/useRateRush';
import type { ListDetail } from '@/services/lists';
import { RATE_RUSH_CAPTION_MAX, rateRushCaptionSchema } from '@/utils/listSchemas';
import { listPlayLabel, RATE_RUSH_LIST_MAX, rateRushGame } from '@/utils/rateRush';

import { FriendPickerModal } from './FriendPickerModal';

export const playList = (listId: string) => router.push({ pathname: '/play/list/[id]', params: { id: listId } });
export const listResults = (listId: string) => router.push({ pathname: '/play/results/[id]', params: { id: listId } });

/**
 * Rate Rush on a list page (000057): ▶ Play / Resume / Results, Send to
 * friends and, for the creator, Post to feed. No scores here: they only show
 * on the results screen.
 */
export function ListGamePanel({ list, isOwner }: { list: ListDetail; isOwner: boolean }) {
  const isGuest = useIsGuest();
  const info = useListGameInfo(isGuest ? null : list.id);
  const post = useListPost(list.id, isOwner && list.isPublic);
  const togglePost = useToggleListPost(list.id);
  const send = useSendList();
  const [sending, setSending] = useState(false);
  const [posting, setPosting] = useState(false);

  if (isGuest) return null;
  let body: React.ReactNode;
  if (info.isPending) body = <RetroGamingPCSpinner label="Loading…" />;
  else if (info.isError) body = <RetroGamingPCAlert message={info.error.message} />;
  else if (!info.data) return null;
  else if (!info.data.playable) {
    body = (
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
        {info.data.gameCount === 0
          ? 'Add games to play this list in Rate Rush.'
          : `Lists of up to ${RATE_RUSH_LIST_MAX} games can be played in Rate Rush. This one has ${info.data.gameCount}.`}
      </Text>
    );
  } else {
    const d = info.data;
    const done = d.answered >= d.gameCount;
    const postId = post.data?.id ?? null;
    body = (
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Rate its {d.gameCount} game{d.gameCount === 1 ? '' : 's'} in {rateRushGame(d.game).name}, 10 at a time.{' '}
          {d.players > 0 ? `${d.players} player${d.players === 1 ? ' has' : 's have'} played it.` : 'Be the first to play it.'}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <RetroGamingPCButton
            variant={done ? 'navigate' : 'create'}
            label={listPlayLabel(d)}
            onPress={() => (done ? listResults(list.id) : playList(list.id))}
          />
          {d.answered > 0 && !done ? <RetroGamingPCButton variant="navigate" label="Results so far ›" onPress={() => listResults(list.id)} /> : null}
          {list.isPublic ? <RetroGamingPCButton label="Send to friends" onPress={() => setSending(true)} /> : null}
          {isOwner && list.isPublic ? (
            <RetroGamingPCButton
              variant={postId ? 'default' : 'create'}
              label={postId ? 'Posted ✓ · Take down' : 'Post to feed'}
              accessibilityHint={postId ? 'Takes the post off the Community and Friends feeds' : 'Posts this game to the Community and Friends feeds'}
              disabled={post.isPending || togglePost.isPending}
              onPress={() => (postId ? togglePost.mutate({ postId }) : setPosting(true))}
            />
          ) : null}
        </View>
        {!list.isPublic ? (
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">Private lists are yours to play. Make it public to send it or post it.</Text>
        ) : null}
      </View>
    );
  }

  return (
    <RetroGamingPCPanel title="Rate Rush game">
      {body}
      <FriendPickerModal
        visible={sending}
        title="Send to friends"
        intro={`“${list.title}” waits in their Play tab and Home card until they've played it. Then you can compare scores.`}
        sending={send.isPending}
        onSend={(friendIds, done) => send.mutate({ listId: list.id, friendIds }, { onSuccess: done })}
        onClose={() => setSending(false)}
      />
      <PostListModal
        visible={posting}
        title={list.title}
        saving={togglePost.isPending}
        onPost={(caption) => togglePost.mutate({ caption }, { onSuccess: () => setPosting(false) })}
        onClose={() => setPosting(false)}
      />
    </RetroGamingPCPanel>
  );
}

/** Post to feed: an optional short caption (word filter here and in the database). */
function PostListModal({
  visible,
  title,
  saving,
  onPost,
  onClose,
}: {
  visible: boolean;
  title: string;
  saving: boolean;
  onPost: (caption: string | null) => void;
  onClose: () => void;
}) {
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setCaption('');
    setError(null);
    onClose();
  };
  const submit = () => {
    const parsed = rateRushCaptionSchema.safeParse(caption);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the caption.');
      return;
    }
    setError(null);
    onPost(parsed.data);
  };
  return (
    <RetroGamingPCModal
      visible={visible}
      title="Post to feed"
      onClose={close}
      className="max-w-[480px]"
      footer={
        <View className="flex-row flex-wrap justify-end gap-2">
          <RetroGamingPCButton variant="cancel" label="Cancel" onPress={close} disabled={saving} />
          <RetroGamingPCButton variant="save" label="Post" loading={saving} onPress={submit} />
        </View>
      }
    >
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          “{title}” goes in the Community and Friends feeds as a Rate Rush game anyone can play. Take it down any time.
        </Text>
        <RetroGamingPCInput
          label="Caption (optional)"
          value={caption}
          onChangeText={setCaption}
          maxLength={RATE_RUSH_CAPTION_MAX}
          placeholder="e.g. How many of these did you play?"
          hint={`${caption.length} / ${RATE_RUSH_CAPTION_MAX}`}
          error={error ?? undefined}
          editable={!saving}
        />
      </View>
    </RetroGamingPCModal>
  );
}
