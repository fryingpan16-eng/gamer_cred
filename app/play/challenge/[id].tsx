import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { ChallengeCompare } from '@/components/play/ChallengeCompare';
import { playChallenge } from '@/components/play/ChallengesPanel';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCConfirmModal, RetroGamingPCSpinner } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { useDeleteRateRushChallenge, useRateRushChallenges } from '@/hooks/useRateRush';

/** One Rate Rush challenge (migration 000056), side by side. Seen by the two players only. */
export default function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  const challenges = useRateRushChallenges();
  const remove = useDeleteRateRushChallenge();
  const [confirming, setConfirming] = useState(false);
  const challenge = challenges.data?.find((c) => c.id === id);

  if (isGuest) return <GuestScreen title="Challenge" feature="play Rate Rush" />;
  const back = <RetroGamingPCButton variant="navigate" label="Back to Play" onPress={() => router.navigate('/play')} />;

  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      {challenges.isPending ? (
        <RetroGamingPCSpinner label="Loading the challenge…" />
      ) : challenges.isError ? (
        <RetroGamingPCAlert message={challenges.error.message} />
      ) : !challenge ? (
        <View className="gap-2">
          <RetroGamingPCAlert message="This challenge has gone." />
          <View className="flex-row">{back}</View>
        </View>
      ) : (
        <>
          <ChallengeCompare challenge={challenge} />
          <View className="flex-row flex-wrap gap-2">
            {challenge.direction === 'received' && challenge.playedAt === null ? (
              <RetroGamingPCButton variant="create" label="Play ›" onPress={() => playChallenge(challenge)} />
            ) : null}
            {challenge.playedAt === null ? (
              <RetroGamingPCButton
                variant="cancel"
                label={challenge.direction === 'received' ? 'Decline' : 'Cancel challenge'}
                disabled={remove.isPending}
                onPress={() => setConfirming(true)}
              />
            ) : null}
            {back}
          </View>
          <RetroGamingPCConfirmModal
            visible={confirming}
            title={challenge.direction === 'received' ? 'Decline this challenge?' : 'Cancel this challenge?'}
            message="It goes away for both of you. Ratings already made stay."
            confirmLabel={challenge.direction === 'received' ? 'Decline' : 'Cancel challenge'}
            busy={remove.isPending}
            onConfirm={() =>
              remove.mutate(challenge.id, {
                onSuccess: () => router.navigate('/play'),
                onSettled: () => setConfirming(false),
              })
            }
            onCancel={() => setConfirming(false)}
          />
        </>
      )}
    </ScrollView>
  );
}
