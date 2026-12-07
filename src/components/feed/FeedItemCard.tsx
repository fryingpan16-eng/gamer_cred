import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Thumbnail } from '@/components/search/Thumbnail';
import { RetroGamingPCBadge, RetroGamingPCButton, RetroGamingPCCard, RetroGamingPCRating } from '@/components/ui';
import { ReviewCard } from '@/components/review/ReviewCard';
import { ReportLink } from '@/components/safety/ReportLink';
import { UserName, useShownName } from '@/components/user/UserName';
import { cardFromFeedRow, type ReviewLikeInfo } from '@/services/reviewBrowser';
import type { ActivityFeedRow } from '@/types/database.types';
import { igdbImageUrl, type IgdbGameResult } from '@/types/igdb';
import { reviewRating, slotRating } from '@/utils/ratingColumns';
import { timeAgo } from '@/utils/time';
import { useThemeColors } from '@/hooks/useTheme';

/** Covers shown on a shared Rate Rush round. */
export const SHARE_COVERS = 5;

type FeedItemCardProps = {
  item: ActivityFeedRow;
  game: IgdbGameResult | undefined;
  /** Shared Rate Rush rounds: records for their cover strip. */
  games?: ReadonlyMap<number, IgdbGameResult>;
  viewerId: string | null;
  /** Your ♥ on this review (review items only). */
  like?: ReviewLikeInfo;
};

/**
 * One activity entry: avatar (→ profile) · "who did what" line · rating · excerpt · cover (→ game).
 * Reviews show stars; Now Playing entries show the preliminary score badge; likes show a ♥;
 * game-page replays (migration 000040) show a Replay badge; shared Rate Rush
 * rounds (000056) show the summary and covers, never single scores; community
 * game posts (000057) show the list, its caption and ▶ Play.
 */
export function FeedItemCard({ item, game, games, viewerId, like }: FeedItemCardProps) {
  if (item.kind === 'rate_rush') return <RateRushShareCard item={item} games={games} viewerId={viewerId} />;
  if (item.kind === 'rate_rush_list') return <RateRushListCard item={item} games={games} viewerId={viewerId} />;
  // Reviews use the app's one review card (tap opens the full review).
  if (item.kind === 'review' && item.review_id) {
    return (
      <ReviewCard
        review={cardFromFeedRow(item)}
        viewerId={viewerId}
        like={like}
        showGame
        game={game}
        excerptLines={3}
      />
    );
  }
  return <ActivityCard item={item} game={game} viewerId={viewerId} />;
}

/** A friend's shared Rate Rush round: "played Rate Rush", the server's summary line, and the games' covers. */
function RateRushShareCard({ item, games, viewerId }: Pick<FeedItemCardProps, 'item' | 'games' | 'viewerId'>) {
  const isMe = item.actor_id === viewerId;
  const actorName = useShownName(item.actor_id, item.actor_username).name;
  const openActor = () => router.push(isMe ? '/profile' : { pathname: '/user/[id]', params: { id: item.actor_id } });
  const ids = (item.game_ids ?? [item.game_id]).slice(0, SHARE_COVERS);
  const more = (item.game_ids?.length ?? 1) - ids.length;

  return (
    <RetroGamingPCCard className="flex-row gap-3">
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${actorName}'s profile`} onPress={openActor}>
        <Thumbnail uri={item.actor_avatar_url} fallback={item.actor_username} shape="square" accessibilityLabel="" />
      </Pressable>
      <View className="flex-1 gap-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          {isMe ? (
            <Text onPress={openActor} className="font-bold text-retrogamingpc-text-bright">
              You
            </Text>
          ) : (
            <Text onPress={openActor}>
              <UserName userId={item.actor_id} username={item.actor_username} className="font-bold text-retrogamingpc-text-bright" />
            </Text>
          )}{' '}
          played a round of Rate Rush
        </Text>
        {item.excerpt ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text">{item.excerpt}</Text> : null}
        <View className="flex-row flex-wrap items-center gap-1">
          {ids.map((id) => {
            const g = games?.get(id);
            const name = g?.name ?? `Game #${id}`;
            return (
              <Pressable
                key={id}
                accessibilityRole="link"
                accessibilityLabel={`Open ${name}`}
                onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
              >
                <Thumbnail uri={g?.coverImageId ? igdbImageUrl(g.coverImageId, 'cover_small', true) : null} fallback={name} shape="cover" accessibilityLabel="" />
              </Pressable>
            );
          })}
          {more > 0 ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">+{more}</Text> : null}
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <RetroGamingPCButton variant="navigate" label="Play Rate Rush ›" onPress={() => router.navigate('/play')} />
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{timeAgo(item.occurred_at)}</Text>
        </View>
      </View>
    </RetroGamingPCCard>
  );
}

/** "Sam made a Rate Rush game: Best 90s shooters · 25 games · ▶ Play", the optional caption, covers and ⚑ Report. */
function RateRushListCard({ item, games, viewerId }: Pick<FeedItemCardProps, 'item' | 'games' | 'viewerId'>) {
  const isMe = item.actor_id === viewerId;
  const actorName = useShownName(item.actor_id, item.actor_username).name;
  const openActor = () => router.push(isMe ? '/profile' : { pathname: '/user/[id]', params: { id: item.actor_id } });
  const listId = item.list_id ?? null;
  const title = item.list_title ?? 'a list';
  const count = item.list_game_count ?? 0;
  const ids = (item.game_ids ?? []).slice(0, SHARE_COVERS);
  const postId = item.item_key.startsWith('rush_post:') ? item.item_key.slice('rush_post:'.length) : null;

  return (
    <RetroGamingPCCard className="flex-row gap-3">
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${actorName}'s profile`} onPress={openActor}>
        <Thumbnail uri={item.actor_avatar_url} fallback={item.actor_username} shape="square" accessibilityLabel="" />
      </Pressable>
      <View className="flex-1 gap-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          {isMe ? (
            <Text onPress={openActor} className="font-bold text-retrogamingpc-text-bright">
              You
            </Text>
          ) : (
            <Text onPress={openActor}>
              <UserName userId={item.actor_id} username={item.actor_username} className="font-bold text-retrogamingpc-text-bright" />
            </Text>
          )}{' '}
          made a Rate Rush game:{' '}
          <Text
            accessibilityRole="link"
            onPress={listId ? () => router.push({ pathname: '/list/[id]', params: { id: listId } }) : undefined}
            className="font-bold text-retrogamingpc-text-bright underline"
          >
            {title}
          </Text>{' '}
          · {count} game{count === 1 ? '' : 's'}
        </Text>
        {item.excerpt ? <Text className="text-retrogamingpc-sm text-retrogamingpc-text">{item.excerpt}</Text> : null}
        <View className="flex-row flex-wrap items-center gap-1">
          {ids.map((id) => {
            const g = games?.get(id);
            const name = g?.name ?? `Game #${id}`;
            return (
              <Pressable
                key={id}
                accessibilityRole="link"
                accessibilityLabel={`Open ${name}`}
                onPress={() => router.push({ pathname: '/game/[id]', params: { id: String(id) } })}
              >
                <Thumbnail uri={g?.coverImageId ? igdbImageUrl(g.coverImageId, 'cover_small', true) : null} fallback={name} shape="cover" accessibilityLabel="" />
              </Pressable>
            );
          })}
          {count > ids.length ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">+{count - ids.length}</Text> : null}
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          {listId ? (
            <RetroGamingPCButton variant="create" label="▶ Play" onPress={() => router.push({ pathname: '/play/list/[id]', params: { id: listId } })} />
          ) : null}
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{timeAgo(item.occurred_at)}</Text>
          {!isMe && postId ? (
            <ReportLink
              subject={{ targetType: 'rush_post', targetId: postId, targetUserId: item.actor_id, label: 'this post', ownerName: actorName }}
            />
          ) : null}
        </View>
      </View>
    </RetroGamingPCCard>
  );
}

/** Now Playing, ♥ like and replay entries. */
function ActivityCard({ item, game, viewerId }: Omit<FeedItemCardProps, 'like' | 'games'>) {
  const themeColors = useThemeColors();
  const isMe = item.actor_id === viewerId;
  const actorName = useShownName(item.actor_id, item.actor_username).name;
  const gameName = game?.name ?? `Game #${item.game_id}`;
  const openActor = () => router.push(isMe ? '/profile' : { pathname: '/user/[id]', params: { id: item.actor_id } });
  const openGame = () => router.push({ pathname: '/game/[id]', params: { id: String(item.game_id) } });

  return (
    <RetroGamingPCCard className="flex-row gap-3">
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${actorName}'s profile`} onPress={openActor}>
        <Thumbnail uri={item.actor_avatar_url} fallback={item.actor_username} shape="square" accessibilityLabel="" />
      </Pressable>

      <View className="flex-1 gap-1">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">
          {isMe ? (
            <Text onPress={openActor} className="font-bold text-retrogamingpc-text-bright">
              You
            </Text>
          ) : (
            <Text onPress={openActor}>
              <UserName userId={item.actor_id} username={item.actor_username} className="font-bold text-retrogamingpc-text-bright" />
            </Text>
          )}
          {item.kind === 'review'
            ? ' reviewed '
            : item.kind === 'like'
              ? ' liked '
              : item.kind === 'replay'
                ? ' replayed '
                : ' is playing '}
          <Text onPress={openGame} className="font-bold text-retrogamingpc-text-bright">
            {gameName}
          </Text>
        </Text>

        {item.kind === 'review' ? (
          <RetroGamingPCRating rating={reviewRating(item)} size="compact" />
        ) : item.kind === 'like' ? (
          <Text className="text-retrogamingpc-sm font-bold" style={{ color: themeColors.like }} accessibilityLabel="Liked">
            ♥
          </Text>
        ) : item.kind === 'replay' ? (
          <View className="flex-row">
            <RetroGamingPCBadge label="↻ Replay" />
          </View>
        ) : (
          <View className="flex-row flex-wrap gap-1">
            <RetroGamingPCBadge label={`Now Playing · Slot ${item.slot_index ?? '?'}`} variant="nowPlaying" />
            {item.preliminary_score !== null ? <RetroGamingPCRating rating={slotRating(item)} size="compact" suffix="so far" /> : null}
          </View>
        )}

        {item.excerpt && !item.has_spoilers ? (
          <Text className="text-retrogamingpc-xs text-retrogamingpc-text" numberOfLines={3}>
            {item.kind === 'now_playing' ? `Notes: ${item.excerpt}` : item.excerpt}
          </Text>
        ) : null}
        <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{timeAgo(item.occurred_at)}</Text>
      </View>

      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${gameName}`} onPress={openGame}>
        <Thumbnail
          uri={game?.coverImageId ? igdbImageUrl(game.coverImageId, 'cover_small', true) : null}
          fallback={gameName}
          shape="cover"
          accessibilityLabel=""
        />
      </Pressable>
    </RetroGamingPCCard>
  );
}
