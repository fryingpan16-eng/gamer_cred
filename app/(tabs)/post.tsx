import { View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/ui';
import { GuestScreen } from '@/components/auth/MembersOnly';
import { BacklogPanel } from '@/components/backlog/BacklogPanel';
import { DraftList } from '@/components/studio/DraftList';
import { DroppedPanel } from '@/components/studio/DroppedPanel';
import { NowPlayingGrid } from '@/components/studio/NowPlayingGrid';
import { ReviewStudio } from '@/components/studio/ReviewStudio';
import { useIsGuest } from '@/hooks/useAuth';

/**
 * Quest Log tab (route /post): Now Playing, Backlog and the Review Studio.
 *   1. Now Playing — 4 slots with running notes & preliminary scores (⋯ → Drop game)
 *      Dropped — games you stopped playing, with Pick up (shown once there are any)
 *   2. Backlog — games you want to play next (public or private)
 *   3. Review Studio — "Review a Game…"; the writer opens as a top-aligned overlay
 *   4. Drafts — saved backlog notes to resume
 * Desktop places the studio and drafts side by side beneath the grid.
 */
export default function PostScreen() {
  const isGuest = useIsGuest();
  if (isGuest) return <GuestScreen title="Quest Log" feature="track what you're playing and write reviews" />;
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="gap-3 p-3"
    >
      <NowPlayingGrid />
      <DroppedPanel />
      <BacklogPanel />
      <View className="gap-3 md:flex-row md:items-start">
        <View className="md:flex-[3]">
          <ReviewStudio />
        </View>
        <View className="md:flex-[2]">
          <DraftList />
        </View>
      </View>
    </KeyboardAwareScrollView>
  );
}
