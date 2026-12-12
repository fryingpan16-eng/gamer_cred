import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { FavoritesShowcase } from '@/components/profile/FavoritesShowcase';
import { LikedGamesShowcase } from '@/components/profile/LikedGamesShowcase';
import { BacklogShowcase } from '@/components/backlog/BacklogShowcase';
import { LibraryShowcase } from '@/components/library/LibraryShowcase';
import { DroppedShowcase } from '@/components/profile/DroppedShowcase';
import { NowPlayingShowcase } from '@/components/profile/NowPlayingShowcase';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { ProfileLists } from '@/components/profile/ProfileLists';
import { ProfileRatings } from '@/components/profile/ProfileRatings';
import { PublishedReviews } from '@/components/profile/PublishedReviews';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { useAuthStore } from '@/hooks/useAuth';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useProfile } from '@/hooks/useProfile';
import { GuestScreen } from '@/components/auth/MembersOnly';

/**
 * Own profile: the public gamer card (as others see it) plus editing controls.
 * Desktop: Now Playing + Top 4 (left), reviews (right). Stats open from here (/stats). Platforms show in the header;
 * editing them, like all settings, lives on /settings.
 */
export default function ProfileScreen() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const isGuest = useAuthStore((s) => s.isGuest);
  const profile = useProfile(isGuest ? null : userId);
  const isDesktop = useIsDesktop();

  if (isGuest) return <GuestScreen title="Profile" feature="get a profile with your games, ratings, reviews and friends" />;

  if (!userId || profile.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-retrogamingpc-dark">
        <RetroGamingPCSpinner label="Loading profile…" />
      </View>
    );
  }

  if (profile.isError || !profile.data) {
    return (
      <View className="flex-1 bg-retrogamingpc-dark p-3">
        <RetroGamingPCPanel title="Profile unavailable">
          <View className="gap-2">
            <RetroGamingPCAlert
              message={
                profile.error?.message ??
                'No profile row exists for this account. Apply migration 000002 (profile provisioning) and sign in again.'
              }
            />
            <View className="flex-row justify-end">
              <RetroGamingPCButton label="Retry" onPress={() => void profile.refetch()} />
            </View>
          </View>
        </RetroGamingPCPanel>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-retrogamingpc-dark" contentContainerClassName="gap-3 p-3" keyboardShouldPersistTaps="handled">
      <ProfileHeader profile={profile.data} actions={<RetroGamingPCButton label="⚙ Settings" onPress={() => router.push('/settings')} />} />
      <View className="gap-3 md:flex-row md:items-start">
        <View className="gap-3 md:flex-[3]">
          <NowPlayingShowcase userId={userId} isOwner visibility={profile.data.now_playing_visibility} />
          <DroppedShowcase userId={userId} isOwner />
          <FavoritesShowcase userId={userId} editable />
          <LikedGamesShowcase userId={userId} isOwner />
          <LibraryShowcase profile={profile.data} isOwner />
          {isDesktop ? <BacklogShowcase profile={profile.data} isOwner /> : null}
        </View>
        <View className="gap-3 md:flex-[2]">
          <ProfileRatings userId={userId} isOwner />
          <RetroGamingPCPanel
            title="Stats"
            onTitlePress={() => router.push('/stats')}
            titleAccessibilityLabel="Stats. Open charts of your gaming history"
            headerRight={<RetroGamingPCButton variant="navigate" label="Open ▸" onPress={() => router.push('/stats')} />}
          >
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
              Charts of your gaming history: scores, platforms, studios, genres, generations, replays and more.
            </Text>
          </RetroGamingPCPanel>
          {isDesktop ? null : <BacklogShowcase profile={profile.data} isOwner />}
          <ProfileLists userId={userId} isOwner />
          <PublishedReviews userId={userId} isOwner />
        </View>
      </View>
    </ScrollView>
  );
}
