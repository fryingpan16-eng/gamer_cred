import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { NewListButton } from '@/components/lists/HomeLists';
import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCInput, RetroGamingPCPanel, RetroGamingPCSpinner } from '@/components/ui';
import { UserName, useShownName } from '@/components/user/UserName';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useGameLookup } from '@/hooks/useGames';
import { useCommunityGames, useDeleteListSend, useListSends } from '@/hooks/useRateRush';
import type { CommunityGame, ListSend } from '@/services/rateRush';
import { igdbImageUrl, type IgdbGameResult } from '@/types/igdb';
import { COMMUNITY_GAME_MIN, RATE_RUSH_LIST_MAX, rateRushGame } from '@/utils/rateRush';

import { playList } from './ListGamePanel';

const SORTS = [
  { id: 'new', label: 'New' },
  { id: 'popular', label: 'Popular' },
] as const;

/**
 * Play → Community games (000057): lists played as Rate Rush games. Games
 * friends sent you wait at the top; then browse New / Popular or search.
 * Create opens the normal list editor: a community game is just a list.
 */
export function CommunityGamesPanel() {
  const [sort, setSort] = useState<'new' | 'popular'>('new');
  const [term, setTerm] = useState('');
  const search = useDebouncedValue(term, 350).trim();
  const games = useCommunityGames(sort, search);
  const sends = useListSends();
  const lookup = useGameLookup((games.data ?? []).flatMap((g) => g.previewGameIds));
  const waiting = (sends.data ?? []).filter((s) => s.direction === 'received' && s.answered < s.gameCount);

  return (
    <RetroGamingPCPanel title={waiting.length > 0 ? `Community games · ${waiting.length} from friends` : 'Community games'}>
      <View className="gap-3">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          Players&apos; lists, played as Rate Rush games. Any list of up to {RATE_RUSH_LIST_MAX} games works: make one, pick its game, then send it
          to friends or post it.
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <NewListButton label="Create" />
        </View>

        {waiting.length > 0 ? (
          <View className="gap-2">
            <Text className="retrogamingpc-label">From friends</Text>
            {waiting.map((s) => (
              <WaitingSend key={s.id} send={s} />
            ))}
          </View>
        ) : null}

        <View className="gap-2">
          <View className="flex-row flex-wrap items-center gap-1.5" accessibilityRole="radiogroup" accessibilityLabel="Sort community games">
            {SORTS.map((s) => (
              <RetroGamingPCButton
                key={s.id}
                variant={sort === s.id ? 'primary' : 'default'}
                label={s.label}
                accessibilityRole="radio"
                accessibilityState={{ selected: sort === s.id }}
                onPress={() => setSort(s.id)}
              />
            ))}
          </View>
          <RetroGamingPCInput
            value={term}
            onChangeText={setTerm}
            placeholder="Search community games by title…"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search community games"
          />
          {games.isPending ? (
            <RetroGamingPCSpinner label="Loading community games…" />
          ) : games.isError ? (
            <RetroGamingPCAlert message={games.error.message} />
          ) : games.data.length === 0 ? (
            <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">
              {search ? 'No community games match that.' : `No community games yet. Lists of ${COMMUNITY_GAME_MIN} to ${RATE_RUSH_LIST_MAX} games show up here.`}
            </Text>
          ) : (
            games.data.map((g) => <CommunityGameCard key={g.listId} game={g} covers={lookup.data} />)
          )}
        </View>
      </View>
    </RetroGamingPCPanel>
  );
}

function WaitingSend({ send }: { send: ListSend }) {
  const remove = useDeleteListSend();
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      <View className="w-8">
        <Thumbnail uri={send.otherAvatarUrl} fallback={send.otherUsername} shape="square" accessibilityLabel="" />
      </View>
      <Text className="min-w-[160px] flex-1 text-retrogamingpc-sm text-retrogamingpc-text">
        <UserName userId={send.otherId} username={send.otherUsername} handle="never" className="font-bold text-retrogamingpc-text-bright" /> sent you{' '}
        <Text className="font-bold text-retrogamingpc-text-bright">{send.listTitle}</Text> · {rateRushGame(send.game).name} · {send.answered}/{send.gameCount}
      </Text>
      <RetroGamingPCButton variant="create" label={send.answered > 0 ? 'Resume ›' : 'Play ›'} onPress={() => playList(send.listId)} />
      <RetroGamingPCButton variant="cancel" label="Decline" disabled={remove.isPending} onPress={() => remove.mutate(send.id)} />
    </View>
  );
}

/** A community game: covers, title, creator, size, game and players. The card opens the list; ▶ Play starts it. */
function CommunityGameCard({ game, covers }: { game: CommunityGame; covers: ReadonlyMap<number, IgdbGameResult> | undefined }) {
  const owner = useShownName(game.ownerId, game.ownerUsername).name;
  const meta = `${game.gameCount} games · ${rateRushGame(game.game).name} · ${game.players} player${game.players === 1 ? '' : 's'}`;
  return (
    <View className="retrogamingpc-bevel flex-row flex-wrap items-center gap-2 bg-retrogamingpc-card p-1.5">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${game.title}, by ${owner}. ${meta}. Open list`}
        onPress={() => router.push({ pathname: '/list/[id]', params: { id: game.listId } })}
        className="min-w-[200px] flex-1 flex-row items-center gap-2"
      >
        <View className="flex-row gap-0.5">
          {game.previewGameIds.map((id) => {
            const g = covers?.get(id);
            return (
              <Thumbnail
                key={id}
                uri={g?.coverImageId ? igdbImageUrl(g.coverImageId, 'cover_small', true) : null}
                fallback={g?.name ?? '?'}
                shape="cover"
                accessibilityLabel=""
              />
            );
          })}
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-retrogamingpc-base font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
            {game.title}
          </Text>
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted" numberOfLines={1}>
            by {owner}
          </Text>
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{meta}</Text>
        </View>
      </Pressable>
      <RetroGamingPCButton variant="create" label="▶ Play" onPress={() => playList(game.listId)} />
    </View>
  );
}
