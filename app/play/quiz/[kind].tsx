import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { Quiz } from '@/components/play/quiz/Quiz';
import { RetroGamingPCAlert } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { isQuizKind, quizInfo } from '@/utils/quiz';

/** A quiz game (migration 000062): /play/quiz/zoom, /studio, /platform, /odd, /timeline, /series. */
export default function QuizScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();
  const title = isQuizKind(kind) ? quizInfo(kind).name : 'Quiz';
  if (isGuest) return <GuestScreen title={title} feature="play quizzes" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title }} />
      {isQuizKind(kind) ? <Quiz key={kind} kind={kind} /> : <RetroGamingPCAlert message="That quiz doesn't exist." />}
    </ScrollView>
  );
}
