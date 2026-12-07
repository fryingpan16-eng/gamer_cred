import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestScreen } from '@/components/auth/MembersOnly';
import { ListResults } from '@/components/play/ListResults';
import { RetroGamingPCAlert } from '@/components/ui';
import { useIsGuest } from '@/hooks/useAuth';
import { isUuid } from '@/utils/ids';

/** A community game's results (migration 000057). Scores show here, never on the list page. */
export default function ListResultsScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const listId = isUuid(params.id) ? params.id : null;
  const isGuest = useIsGuest();
  const insets = useSafeAreaInsets();

  if (isGuest) return <GuestScreen title="Results" feature="play Rate Rush" />;
  return (
    <ScrollView
      className="flex-1 bg-retrogamingpc-dark"
      contentContainerClassName="w-full gap-3 self-center p-3 md:max-w-[760px]"
      contentContainerStyle={{ paddingBottom: 12 + insets.bottom }}
    >
      <Stack.Screen options={{ title: 'Results' }} />
      {listId ? <ListResults listId={listId} /> : <RetroGamingPCAlert message="This list was deleted, or it is private." />}
    </ScrollView>
  );
}
