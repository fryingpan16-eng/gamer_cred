import { normalizeSearchQuery, type IgdbEntityType } from '@/types/igdb';

/**
 * Centralized TanStack Query key factory.
 * Every useQuery/useMutation/invalidateQueries call MUST build its key here.
 */
/** Search tabs: IGDB-backed `games` / `companies`, Supabase-backed `users`. */
export type SearchEntity = 'games' | 'companies' | 'users' | 'lists';

export const queryKeys = {
  all: ['gamercred'] as const,

  auth: {
    all: () => [...queryKeys.all, 'auth'] as const,
    session: () => [...queryKeys.auth.all(), 'session'] as const,
  },

  profiles: {
    all: () => [...queryKeys.all, 'profiles'] as const,
    detail: (userId: string) => [...queryKeys.profiles.all(), 'detail', userId] as const,
    platforms: (userId: string) => [...queryKeys.profiles.all(), 'platforms', userId] as const,
    favorites: (userId: string) => [...queryKeys.profiles.all(), 'favorites', userId] as const,
  },

  /** Display names + official badge, one entry per player (batched fetch, migration 000038). */
  names: {
    all: () => [...queryKeys.all, 'names'] as const,
    one: (userId: string) => [...queryKeys.names.all(), userId] as const,
  },

  nowPlaying: {
    all: () => [...queryKeys.all, 'nowPlaying'] as const,
    byUser: (userId: string) => [...queryKeys.nowPlaying.all(), userId] as const,
  },

  reviews: {
    all: () => [...queryKeys.all, 'reviews'] as const,
    /** The signed-in user's own reviews (drafts included), optionally filtered by status. */
    mineAll: (userId: string) => [...queryKeys.reviews.all(), 'mine', userId] as const,
    mine: (userId: string, status?: 'draft' | 'published') => [...queryKeys.reviews.mineAll(userId), status ?? 'all'] as const,
    mineForGame: (userId: string, gameId: number) => [...queryKeys.reviews.mineAll(userId), 'game', gameId] as const,
    byGame: (gameId: number) => [...queryKeys.reviews.all(), 'game', gameId] as const,
    /** Published reviews on a profile. */
    byUser: (userId: string) => [...queryKeys.reviews.all(), 'user', userId] as const,
    detail: (reviewId: string) => [...queryKeys.reviews.all(), 'detail', reviewId] as const,
    /** "Review 2 of 3" on a review page (migration 000040). */
    playthroughs: (reviewId: string) => [...queryKeys.reviews.all(), 'playthroughs', reviewId] as const,
    /** The review browser: one game, Community or Friends, in a sort order (migration 000030). */
    browseAll: () => [...queryKeys.reviews.all(), 'browse'] as const,
    /** Every browser + preview of one game. */
    browseGame: (gameId: number) => [...queryKeys.reviews.browseAll(), gameId] as const,
    browse: (gameId: number, scope: string, sort: string) => [...queryKeys.reviews.browseGame(gameId), scope, sort] as const,
    /** The game page's first few community reviews. */
    preview: (gameId: number, sort: string, count: number) =>
      [...queryKeys.reviews.browse(gameId, 'community', sort), 'preview', count] as const,
    /** ♥ on reviews: yours, plus counts on your own reviews. Ids sorted so equal sets share an entry. */
    likesAll: () => [...queryKeys.reviews.all(), 'likes'] as const,
    likes: (viewerId: string, reviewIds: readonly string[]) =>
      [...queryKeys.reviews.likesAll(), viewerId, [...new Set(reviewIds)].sort()] as const,
    /** One review's comments, paged (migration 000043). */
    commentsAll: () => [...queryKeys.reviews.all(), 'comments'] as const,
    comments: (reviewId: string, viewerId: string) => [...queryKeys.reviews.commentsAll(), reviewId, viewerId] as const,
  },

  /** The signed-in user's own quick ratings (private; migration 000015). */
  ratings: {
    all: () => [...queryKeys.all, 'ratings'] as const,
    byUser: (userId: string) => [...queryKeys.ratings.all(), userId] as const,
    /** One batched lookup; ids are sorted + de-duplicated so equal sets share a cache entry. */
    mine: (userId: string, gameIds: readonly number[]) =>
      [...queryKeys.ratings.byUser(userId), [...new Set(gameIds)].sort((a, b) => a - b)] as const,
    /** A player's public ratings list (profiles). Separate prefix from the viewer's batches. */
    ofUserAll: () => [...queryKeys.ratings.all(), 'ofUser'] as const,
    ofUser: (userId: string) => [...queryKeys.ratings.ofUserAll(), userId] as const,
    /** The full spreadsheet list (same prefix, so rating changes refresh it). */
    table: (userId: string) => [...queryKeys.ratings.ofUserAll(), userId, 'table'] as const,
  },

  /** Game lists (migration 000019). */
  lists: {
    all: () => [...queryKeys.all, 'lists'] as const,
    pinned: () => [...queryKeys.lists.all(), 'pinned'] as const,
    /** Recently updated public lists (Home → Lists browser, before a search). */
    recent: () => [...queryKeys.lists.all(), 'recent'] as const,
    byUser: (userId: string) => [...queryKeys.lists.all(), 'user', userId] as const,
    detail: (listId: string) => [...queryKeys.lists.all(), 'detail', listId] as const,
    /** A smart list's live games (migration 000023). */
    smart: (listId: string) => [...queryKeys.lists.all(), 'smart', listId] as const,
    search: (term: string) => [...queryKeys.lists.all(), 'search', term] as const,
    /** Kept outside lists.all(), so list edits don't re-check admin status. */
    isAdminAll: () => [...queryKeys.all, 'listAdmin'] as const,
    isAdmin: (userId: string) => [...queryKeys.lists.isAdminAll(), userId] as const,
  },

  /** Blocking, reports, moderation, terms (migration 000021). */
  safety: {
    all: () => [...queryKeys.all, 'safety'] as const,
    blocked: (userId: string) => [...queryKeys.safety.all(), 'blocked', userId] as const,
    blockState: (viewerId: string, otherId: string) => [...queryKeys.safety.all(), 'blockState', viewerId, otherId] as const,
    reports: (status: string) => [...queryKeys.safety.all(), 'reports', status] as const,
    /** Admin: profile pictures held by the screening check (migration 000022). */
    heldAvatars: () => [...queryKeys.safety.all(), 'heldAvatars'] as const,
    terms: (userId: string, version: string) => [...queryKeys.safety.all(), 'terms', userId, version] as const,
    /** Admin membership + two-step status for this sign-in (migration 000025). */
    adminStatus: (userId: string) => [...queryKeys.safety.all(), 'adminStatus', userId] as const,
    /** Owner: may the viewer take this player's admin role away (migration 000050). */
    canDemote: (viewerId: string, userId: string) => [...queryKeys.safety.all(), 'canDemote', viewerId, userId] as const,
    /** Admin activity log. */
    adminActivity: () => [...queryKeys.safety.all(), 'adminActivity'] as const,
  },

  friendships: {
    all: () => [...queryKeys.all, 'friendships'] as const,
    byUser: (userId: string) => [...queryKeys.friendships.all(), userId] as const,
    pending: (userId: string) => [...queryKeys.friendships.all(), userId, 'pending'] as const,
    /** Viewer's relationship to another player (direction-aware). */
    relation: (viewerId: string, otherId: string) => [...queryKeys.friendships.all(), viewerId, 'relation', otherId] as const,
    count: (userId: string) => [...queryKeys.friendships.all(), 'count', userId] as const,
    /** A player's friends page (plus pending requests when it's your own). */
    list: (userId: string) => [...queryKeys.friendships.all(), 'list', userId] as const,
  },

  feed: {
    all: () => [...queryKeys.all, 'feed'] as const,
    community: () => [...queryKeys.feed.all(), 'community'] as const,
    friends: (userId: string) => [...queryKeys.feed.all(), 'friends', userId] as const,
    /** Home → Community (migration 000020). */
    trendingGames: () => [...queryKeys.feed.all(), 'trendingGames'] as const,
    trendingPosts: () => [...queryKeys.feed.all(), 'trendingPosts'] as const,
  },

  /** Stats page aggregates — always the signed-in user's own (keyed per viewer). */
  /** Dropped games (migration 000068). */
  drops: {
    all: () => [...queryKeys.all, 'drops'] as const,
    byUser: (userId: string) => [...queryKeys.drops.all(), userId] as const,
  },

  /** Want-to-play backlog (migration 000035). */
  backlog: {
    all: () => [...queryKeys.all, 'backlog'] as const,
    byUser: (userId: string) => [...queryKeys.backlog.all(), userId] as const,
  },

  /** Rate Rush (migration 000055): the pool, rounds, the crowd number and friends' scores. */
  rateRush: {
    all: () => [...queryKeys.all, 'rateRush'] as const,
    /** The main pool, or one generation's list (themed rounds). */
    pool: (theme?: string) => [...queryKeys.rateRush.all(), 'pool', theme ?? 'top'] as const,
    byUser: (userId: string) => [...queryKeys.rateRush.all(), 'user', userId] as const,
    /** The open (or just finished) round of one source (`sourceKey`: quick + game, daily, theme, challenge). */
    round: (userId: string, source: string) => [...queryKeys.rateRush.byUser(userId), 'round', source] as const,
    openRounds: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'openRounds'] as const,
    items: (userId: string, roundId: string) => [...queryKeys.rateRush.byUser(userId), 'items', roundId] as const,
    skips: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'skips'] as const,
    crowd: (gameIds: readonly number[]) => [...queryKeys.rateRush.all(), 'crowd', [...gameIds].sort((a, b) => a - b).join(',')] as const,
    friends: (userId: string, gameIds: readonly number[]) =>
      [...queryKeys.rateRush.byUser(userId), 'friends', [...gameIds].sort((a, b) => a - b).join(',')] as const,
    /** Today's Daily, your guesses so far and challenges waiting (000056). */
    status: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'status'] as const,
    /** Today's Daily set: the same for everyone. */
    daily: () => [...queryKeys.rateRush.all(), 'daily'] as const,
    guesses: (userId: string, day: string) => [...queryKeys.rateRush.byUser(userId), 'guesses', day] as const,
    board: (userId: string, day: string) => [...queryKeys.rateRush.byUser(userId), 'board', day] as const,
    challenges: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'challenges'] as const,
    challengeScores: (userId: string, challengeId: string) => [...queryKeys.rateRush.byUser(userId), 'challengeScores', challengeId] as const,
    twins: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'twins'] as const,
    share: (userId: string, roundId: string) => [...queryKeys.rateRush.byUser(userId), 'share', roundId] as const,
    /** Community games (000057): a list's game, size and your progress. */
    listInfoAll: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'listInfo'] as const,
    listInfo: (userId: string, listId: string) => [...queryKeys.rateRush.listInfoAll(userId), listId] as const,
    listResultsAll: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'listResults'] as const,
    listResults: (userId: string, listId: string) => [...queryKeys.rateRush.listResultsAll(userId), listId] as const,
    listPeopleAll: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'listPeople'] as const,
    listPeople: (userId: string, listId: string) => [...queryKeys.rateRush.listPeopleAll(userId), listId] as const,
    /** Your feed post for a list (or none). */
    listPost: (userId: string, listId: string) => [...queryKeys.rateRush.byUser(userId), 'listPost', listId] as const,
    listSends: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'listSends'] as const,
    communityAll: () => [...queryKeys.rateRush.all(), 'community'] as const,
    community: (sort: string, search: string) => [...queryKeys.rateRush.communityAll(), sort, search] as const,
    /** A player's badges (000058); anyone's, so outside byUser of the viewer. */
    badges: (userId: string) => [...queryKeys.rateRush.all(), 'badges', userId] as const,
    badgeProgress: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'badgeProgress'] as const,
    /** More games (000061): tiles, Higher or Lower, Guess the Friend, Year Guess. */
    moreStatus: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'moreStatus'] as const,
    holRun: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'holRun'] as const,
    holBoard: (userId: string) => [...queryKeys.rateRush.byUser(userId), 'holBoard'] as const,
    friendRound: (userId: string, friendId: string) => [...queryKeys.rateRush.byUser(userId), 'friendRound', friendId] as const,
    friendGuesses: (userId: string, roundId: string) => [...queryKeys.rateRush.byUser(userId), 'friendGuesses', roundId] as const,
    yearRound: (userId: string, mode: string) => [...queryKeys.rateRush.byUser(userId), 'yearRound', mode] as const,
    yearGuesses: (userId: string, roundId: string) => [...queryKeys.rateRush.byUser(userId), 'yearGuesses', roundId] as const,
  },

  /** Awards Night (000064): the proxy's nominee match, the ceremonies list, your round and its answers. */
  awards: {
    all: () => [...queryKeys.all, 'awards'] as const,
    match: () => [...queryKeys.awards.all(), 'match'] as const,
    ceremonies: (userId: string) => [...queryKeys.awards.all(), 'ceremonies', userId] as const,
    round: (userId: string, ceremony: string) => [...queryKeys.awards.all(), 'round', userId, ceremony] as const,
    answers: (userId: string, roundId: string) => [...queryKeys.awards.all(), 'answers', userId, roundId] as const,
  },
  /** Tier Drop (000070): your boards (Daily / practice), the Play tile's status and the Daily's friends board. */
  tierDrop: {
    all: () => [...queryKeys.all, 'tierDrop'] as const,
    byUser: (userId: string) => [...queryKeys.tierDrop.all(), userId] as const,
    status: (userId: string) => [...queryKeys.tierDrop.byUser(userId), 'status'] as const,
    board: (userId: string, kind: string) => [...queryKeys.tierDrop.byUser(userId), 'board', kind] as const,
    leaderboard: (userId: string, day: string) => [...queryKeys.tierDrop.byUser(userId), 'leaderboard', day] as const,
  },
  /** The quiz games (000062): rounds and answers are the player's own; status feeds the Play tab. */
  quiz: {
    all: () => [...queryKeys.all, 'quiz'] as const,
    status: (userId: string) => [...queryKeys.quiz.all(), 'status', userId] as const,
    round: (userId: string, kind: string) => [...queryKeys.quiz.all(), 'round', userId, kind] as const,
    answers: (userId: string, roundId: string) => [...queryKeys.quiz.all(), 'answers', userId, roundId] as const,
  },

  /** Every score a player gave a game (000060); read per their rating_history_visibility. */
  ratingHistory: {
    all: () => [...queryKeys.all, 'ratingHistory'] as const,
    byUser: (userId: string) => [...queryKeys.ratingHistory.all(), userId] as const,
    game: (userId: string, gameId: number) => [...queryKeys.ratingHistory.byUser(userId), 'game', gameId] as const,
    changes: (userId: string) => [...queryKeys.ratingHistory.byUser(userId), 'changes'] as const,
    byYear: (userId: string) => [...queryKeys.ratingHistory.byUser(userId), 'byYear'] as const,
  },

  /** Owned games, one row per platform (migration 000052). */
  library: {
    all: () => [...queryKeys.all, 'library'] as const,
    byUser: (userId: string) => [...queryKeys.library.all(), userId] as const,
  },

  /** Replays (migration 000040): game-page replays, counts, a player's most replayed game. */
  replays: {
    all: () => [...queryKeys.all, 'replays'] as const,
    /** Your plain replays of one game, newest first. */
    mineForGame: (userId: string, gameId: number) => [...queryKeys.replays.all(), 'mine', userId, gameId] as const,
    mostReplayed: (userId: string) => [...queryKeys.replays.all(), 'most', userId] as const,
  },

  /** ♥ likes (migration 000029). */
  likes: {
    all: () => [...queryKeys.all, 'likes'] as const,
    /** A game's like count + whether the viewer likes it. */
    game: (gameId: number, viewerId: string) => [...queryKeys.likes.all(), 'game', gameId, viewerId] as const,
    /** A player's liked games, newest first. */
    byUser: (userId: string) => [...queryKeys.likes.all(), 'user', userId] as const,
  },

  stats: {
    all: () => [...queryKeys.all, 'stats'] as const,
    byUser: (userId: string) => [...queryKeys.stats.all(), userId] as const,
    stat: (userId: string, stat: string, ...params: (string | number | null)[]) =>
      [...queryKeys.stats.byUser(userId), stat, ...params] as const,
  },

  games: {
    all: () => [...queryKeys.all, 'games'] as const,
    /** Per-game records primed by lookups and searches. */
    detailAll: () => [...queryKeys.games.all(), 'detail'] as const,
    detail: (gameId: number) => [...queryKeys.games.detailAll(), gameId] as const,
    /** Full game page record (IGDB detail + RAWG requirements). */
    fullDetail: (gameId: number) => [...queryKeys.games.all(), 'fullDetail', gameId] as const,
    /** A game's aggregate review stats. */
    reviewStatsAll: () => [...queryKeys.games.all(), 'reviewStats'] as const,
    /** The viewer's friends' reviews of a game (per viewer: depends on their friend list). */
    friendReviewsAll: () => [...queryKeys.games.all(), 'friendReviews'] as const,
    friendReviews: (viewerId: string, gameId: number) => [...queryKeys.games.friendReviewsAll(), viewerId, gameId] as const,
    /** Friends' ratings (quick or reviewed) — same prefix, so rating / review changes refresh both. */
    friendRatings: (viewerId: string, gameId: number) => [...queryKeys.games.friendReviewsAll(), 'ratings', viewerId, gameId] as const,
    reviewStats: (gameId: number) => [...queryKeys.games.reviewStatsAll(), gameId] as const,
    /** Generation badge + Top 50 rank (migration 000051). */
    generationBadge: (gameId: number) => [...queryKeys.games.all(), 'generationBadge', gameId] as const,
    /** Batch lookup; ids are sorted so [2,1] and [1,2] share a cache entry. */
    lookup: (gameIds: readonly number[]) =>
      [...queryKeys.games.all(), 'lookup', [...new Set(gameIds)].sort((a, b) => a - b).join(',')] as const,
  },

  /** Studio pages (IGDB companies + their games). */
  companies: {
    all: () => [...queryKeys.all, 'companies'] as const,
    detail: (companyId: number) => [...queryKeys.companies.all(), 'detail', companyId] as const,
  },

  search: {
    all: () => [...queryKeys.all, 'search'] as const,
    entity: (entity: SearchEntity) => [...queryKeys.search.all(), entity] as const,
    /** Proxy-backed catalogue search (IGDB games/companies, RAWG creators). Viewer-independent. */
    igdb: (entity: IgdbEntityType, term: string) => [...queryKeys.search.all(), 'catalog', entity, normalizeSearchQuery(term)] as const,
    /** User search embeds the viewer's friendship state, so it is keyed per viewer. */
    users: (viewerId: string, term: string) => [...queryKeys.search.entity('users'), viewerId, term.trim().toLowerCase()] as const,
  },
} as const;
