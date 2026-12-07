import { Text, View } from 'react-native';

import {
  RetroGamingPCAlert,
  RetroGamingPCCheckbox,
  RetroGamingPCSaveStatus,
  type RetroGamingPCTabItem,
  RetroGamingPCTabs,
  saveStatusOf,
} from '@/components/ui';
import {
  DEFAULT_NOW_PLAYING_VISIBILITY,
  NOW_PLAYING_VISIBILITIES,
  NOW_PLAYING_VISIBILITY_OPTIONS,
  type NowPlayingVisibility,
} from '@/constants/privacy';
import { useAuthStore } from '@/hooks/useAuth';
import { useUpdateBacklogVisibility } from '@/hooks/useBacklog';
import { useUpdateLibraryVisibility } from '@/hooks/useLibrary';
import { LIBRARY_PRIVATE_TEXT, LIBRARY_PUBLIC_TEXT } from '@/components/library/LibraryPrivacyToggle';
import { useUpdateNowPlayingVisibility } from '@/hooks/useProfile';
import { useSetTasteTwinsVisible } from '@/hooks/useRateRush';
import { useUpdateRatingHistoryVisibility } from '@/hooks/useRatingHistory';
import type { BacklogVisibility } from '@/services/backlog';
import type { RatingHistoryVisibility } from '@/types/database.types';

const BACKLOG_TABS: readonly RetroGamingPCTabItem<BacklogVisibility>[] = [
  { key: 'public', label: 'Public' },
  { key: 'private', label: 'Private' },
];

const HISTORY_TABS: readonly RetroGamingPCTabItem<RatingHistoryVisibility>[] = [
  { key: 'private', label: 'Only me' },
  { key: 'friends', label: 'Friends' },
  { key: 'public', label: 'Everyone' },
];

const HISTORY_TEXT: Record<RatingHistoryVisibility, string> = {
  private: 'Only you can see your rating history. Your current ratings stay public.',
  friends: 'Your friends can see your rating history on your profile. Your current ratings stay public.',
  public: 'Signed-in players can see your rating history on your profile. Blocked players never can.',
};

const TABS: readonly RetroGamingPCTabItem<NowPlayingVisibility>[] = NOW_PLAYING_VISIBILITIES.map((key) => ({
  key,
  label: NOW_PLAYING_VISIBILITY_OPTIONS[key].label,
}));

/**
 * Who can see your Now Playing. Enforced server-side (RLS, migration 000010):
 * anyone not allowed gets no rows — on your profile and in activity feeds.
 * You always see your own slots.
 */
export function PrivacySetting() {
  const visibility = useAuthStore((s) => s.profile?.now_playing_visibility ?? DEFAULT_NOW_PLAYING_VISIBILITY);
  const update = useUpdateNowPlayingVisibility();
  const backlogVisibility = useAuthStore((s) => s.profile?.backlog_visibility ?? 'public');
  const backlog = useUpdateBacklogVisibility();
  const libraryVisibility = useAuthStore((s) => s.profile?.library_visibility ?? 'private');
  const library = useUpdateLibraryVisibility();
  const twinsVisible = useAuthStore((s) => s.profile?.taste_twins_visible ?? true);
  const historyVisibility = useAuthStore((s) => s.profile?.rating_history_visibility ?? 'private');
  const history = useUpdateRatingHistoryVisibility();
  const twins = useSetTasteTwinsVisible();

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="retrogamingpc-label">Who can see my Now Playing</Text>
        <RetroGamingPCSaveStatus {...saveStatusOf(update)} />
      </View>
      <RetroGamingPCTabs items={TABS} value={visibility} onChange={(v) => v !== visibility && update.mutate(v)} fill />
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text">{NOW_PLAYING_VISIBILITY_OPTIONS[visibility].description}</Text>
      {update.isError ? <RetroGamingPCAlert message={update.error.message} /> : null}

      <View className="mt-2 flex-row items-center justify-between gap-2">
        <Text className="retrogamingpc-label">Who can see my Backlog</Text>
        <RetroGamingPCSaveStatus {...saveStatusOf(backlog)} />
      </View>
      <RetroGamingPCTabs
        items={BACKLOG_TABS}
        value={backlogVisibility}
        onChange={(v) => v !== backlogVisibility && backlog.mutate(v)}
        fill
      />
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text">
        {backlogVisibility === 'public' ? 'Signed-in players can see your backlog on your profile.' : 'Only you can see your backlog.'}
      </Text>
      {backlog.isError ? <RetroGamingPCAlert message={backlog.error.message} /> : null}

      <View className="mt-2 flex-row items-center justify-between gap-2">
        <Text className="retrogamingpc-label">Who can see my Library</Text>
        <RetroGamingPCSaveStatus {...saveStatusOf(library)} />
      </View>
      <RetroGamingPCTabs
        items={BACKLOG_TABS}
        value={libraryVisibility}
        onChange={(v) => v !== libraryVisibility && library.mutate(v)}
        fill
      />
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text">
        {libraryVisibility === 'public' ? LIBRARY_PUBLIC_TEXT : LIBRARY_PRIVATE_TEXT}.
      </Text>

      <View className="mt-2 flex-row items-center justify-between gap-2">
        <Text className="retrogamingpc-label">Who can see my rating history</Text>
        <RetroGamingPCSaveStatus {...saveStatusOf(history)} />
      </View>
      <RetroGamingPCTabs
        items={HISTORY_TABS}
        value={historyVisibility}
        onChange={(v) => v !== historyVisibility && history.mutate(v)}
        fill
      />
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text">{HISTORY_TEXT[historyVisibility]}</Text>

      <RetroGamingPCCheckbox
        className="mt-2"
        checked={twinsVisible}
        label="Show me in taste twins"
        description="Rate Rush lists players whose ratings match theirs. Off: you're never on anyone's list (you still see yours)."
        onToggle={() => twins.mutate(!twinsVisible)}
        disabled={twins.isPending}
      />
    </View>
  );
}
