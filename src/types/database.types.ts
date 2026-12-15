/**
 * Supabase database types — hand-synced with supabase/migrations/000001_init_schema.sql.
 *
 * Shape matches `supabase gen types typescript` output so it can be replaced with
 * generated output later:
 *   npx supabase gen types typescript --local > src/types/database.types.ts
 *
 * NOTE: these must be `type` aliases (not interfaces) so they satisfy supabase-js's
 * `Record<string, …>` generic constraints.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

/** ISO-8601 timestamp string as returned by PostgREST for `timestamptz`. */
type Timestamp = string;

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '13';
  };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          avatar_url: string | null;
          /** Scale the user enters ratings in (migration 000007). */
          primary_rating_scale: Database['public']['Enums']['rating_scale'];
          /** RetroGamingPC colour palette (migration 000009). */
          ui_theme: Database['public']['Enums']['ui_theme'];
          /** Who can see this player's Now Playing (RLS, migration 000010). */
          now_playing_visibility: Database['public']['Enums']['now_playing_visibility'];
          /** Who can see this player's backlog (migration 000035). */
          backlog_visibility: 'public' | 'private';
          /** Who can see this player's Library (migration 000052; default private). */
          library_visibility: 'public' | 'private';
          /** Who can see this player's rating history (000060). */
          rating_history_visibility: RatingHistoryVisibility;
          /** Unused since the Home card was removed (Rate Rush has its own Play tab); kept in the schema (000055). */
          rate_rush_card_hidden: boolean;
          /** Rate Rush practice mode (000059): scores aren't saved as ratings. */
          rate_rush_practice: boolean;
          /** Listed in other players' Rate Rush taste twins (migration 000056; on by default). */
          taste_twins_visible: boolean;
          /** Changeable name, any alphabet; null = show `username` (migration 000038). */
          display_name: string | null;
          /** Server-stamped; the display name can change once a day. */
          display_name_changed_at: Timestamp | null;
          /** false = a player_xxxxxx account that hasn't picked its permanent name yet. */
          username_chosen: boolean;
          updated_at: Timestamp;
        };
        Insert: {
          id: string;
          username: string;
          avatar_url?: string | null;
          primary_rating_scale?: Database['public']['Enums']['rating_scale'];
          ui_theme?: Database['public']['Enums']['ui_theme'];
          now_playing_visibility?: Database['public']['Enums']['now_playing_visibility'];
          backlog_visibility?: 'public' | 'private';
          library_visibility?: 'public' | 'private';
          rating_history_visibility?: RatingHistoryVisibility;
          rate_rush_card_hidden?: boolean;
          rate_rush_practice?: boolean;
          taste_twins_visible?: boolean;
          display_name?: string | null;
          display_name_changed_at?: Timestamp | null;
          username_chosen?: boolean;
          updated_at?: Timestamp;
        };
        Update: {
          id?: string;
          username?: string;
          avatar_url?: string | null;
          primary_rating_scale?: Database['public']['Enums']['rating_scale'];
          ui_theme?: Database['public']['Enums']['ui_theme'];
          now_playing_visibility?: Database['public']['Enums']['now_playing_visibility'];
          backlog_visibility?: 'public' | 'private';
          library_visibility?: 'public' | 'private';
          rating_history_visibility?: RatingHistoryVisibility;
          rate_rush_card_hidden?: boolean;
          rate_rush_practice?: boolean;
          taste_twins_visible?: boolean;
          display_name?: string | null;
          display_name_changed_at?: Timestamp | null;
          username_chosen?: boolean;
          updated_at?: Timestamp;
        };
        Relationships: [];
      };

      friendships: {
        Row: {
          id: string;
          user_id: string;
          friend_id: string;
          status: Database['public']['Enums']['friendship_status'];
          created_at: Timestamp;
        };
        Insert: {
          id?: string;
          user_id: string;
          friend_id: string;
          status?: Database['public']['Enums']['friendship_status'];
          created_at?: Timestamp;
        };
        Update: {
          id?: string;
          user_id?: string;
          friend_id?: string;
          status?: Database['public']['Enums']['friendship_status'];
          created_at?: Timestamp;
        };
        Relationships: [
          {
            foreignKeyName: 'friendships_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_friend_id_fkey';
            columns: ['friend_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      reviews: {
        Row: {
          id: string;
          user_id: string;
          game_id: number;
          /** Canonical numeric score 1–100 (migration 000007). */
          rating: number | null;
          /** Scale the rating was entered in; null when unrated. */
          rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          /** Raw input exactly as entered, e.g. "A+", "4.5", "NOT GOOD". */
          rating_input: string | null;
          /** Pre-000007 1–10 score, preserved for audit. */
          legacy_rating_10: number | null;
          /** Platform played on (catalog id; migration 000012). */
          platform_id: number | null;
          content: string | null;
          status: Database['public']['Enums']['review_status'];
          created_at: Timestamp;
          updated_at: Timestamp;
          /** Set by trigger when status first becomes 'published'; null for drafts. */
          published_at: Timestamp | null;
          /** A later playthrough (migration 000040): server-set when an earlier review of the game exists. */
          is_replay: boolean;
          /** When this playthrough was finished (replays; today unless backdated). */
          finished_on: string | null;
          /** The author marked it as containing spoilers (migration 000049): feeds hide the text. */
          has_spoilers: boolean;
        };
        Insert: {
          id?: string;
          user_id: string;
          game_id: number;
          rating?: number | null;
          rating_input_scale?: Database['public']['Enums']['rating_scale'] | null;
          rating_input?: string | null;
          legacy_rating_10?: number | null;
          platform_id?: number | null;
          content?: string | null;
          status?: Database['public']['Enums']['review_status'];
          created_at?: Timestamp;
          updated_at?: Timestamp;
          published_at?: Timestamp | null;
          is_replay?: boolean;
          finished_on?: string | null;
          has_spoilers?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          game_id?: number;
          rating?: number | null;
          rating_input_scale?: Database['public']['Enums']['rating_scale'] | null;
          rating_input?: string | null;
          legacy_rating_10?: number | null;
          platform_id?: number | null;
          content?: string | null;
          status?: Database['public']['Enums']['review_status'];
          created_at?: Timestamp;
          updated_at?: Timestamp;
          published_at?: Timestamp | null;
          is_replay?: boolean;
          finished_on?: string | null;
          has_spoilers?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'reviews_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      now_playing: {
        Row: {
          user_id: string;
          slot_index: NowPlayingSlot;
          game_id: number;
          notes: string | null;
          /** Canonical numeric score 1–100 (migration 000007). */
          preliminary_score: number | null;
          preliminary_input_scale: Database['public']['Enums']['rating_scale'] | null;
          preliminary_input: string | null;
          legacy_preliminary_score_10: number | null;
          updated_at: Timestamp;
        };
        Insert: {
          user_id: string;
          slot_index: NowPlayingSlot;
          game_id: number;
          notes?: string | null;
          preliminary_score?: number | null;
          preliminary_input_scale?: Database['public']['Enums']['rating_scale'] | null;
          preliminary_input?: string | null;
          legacy_preliminary_score_10?: number | null;
          updated_at?: Timestamp;
        };
        Update: {
          user_id?: string;
          slot_index?: NowPlayingSlot;
          game_id?: number;
          notes?: string | null;
          preliminary_score?: number | null;
          preliminary_input_scale?: Database['public']['Enums']['rating_scale'] | null;
          preliminary_input?: string | null;
          legacy_preliminary_score_10?: number | null;
          updated_at?: Timestamp;
        };
        Relationships: [
          {
            foreignKeyName: 'now_playing_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      user_favorites: {
        Row: {
          user_id: string;
          game_id: number;
          rank: FavoriteRank;
        };
        Insert: {
          user_id: string;
          game_id: number;
          rank: FavoriteRank;
        };
        Update: {
          user_id?: string;
          game_id?: number;
          rank?: FavoriteRank;
        };
        Relationships: [
          {
            foreignKeyName: 'user_favorites_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      user_platforms: {
        Row: {
          user_id: string;
          platform_id: number;
          is_main: boolean;
          pc_specs: string | null;
          /** Specific hardware owned for this entry, e.g. ["Steam Deck OLED"] (migration 000008). */
          devices: string[];
        };
        Insert: {
          user_id: string;
          platform_id: number;
          is_main?: boolean;
          pc_specs?: string | null;
          devices?: string[];
        };
        Update: {
          user_id?: string;
          platform_id?: number;
          is_main?: boolean;
          pc_specs?: string | null;
          devices?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'user_platforms_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      /**
       * Quick ratings (migrations 000015–000016): one overall score + platform per
       * (user, game), separate from reviews. RLS: public read, owner write. Kept
       * equal to the score / platform on the user's review by sync triggers.
       */
      /**
       * Games a player dropped (migration 000068): one row per game, written by drop_game; visible like
       * Now Playing (profiles.now_playing_visibility). Going back into Now Playing removes the row.
       */
      game_drops: {
        Row: { user_id: string; game_id: number; reason: DropReason | null; progress: DropProgress | null; dropped_at: Timestamp };
        Insert: { user_id: string; game_id: number; reason?: DropReason | null; progress?: DropProgress | null; dropped_at?: Timestamp };
        Update: { reason?: DropReason | null; progress?: DropProgress | null };
        Relationships: [];
      };
      /** Games a player wants to play next (migration 000035). */
      game_backlog: {
        Row: { user_id: string; game_id: number; created_at: Timestamp };
        Insert: { user_id: string; game_id: number; created_at?: Timestamp };
        Update: { user_id?: string; game_id?: number; created_at?: Timestamp };
        Relationships: [];
      };
      /**
       * Games a player owns, one row per platform (migration 000052). Private unless
       * profiles.library_visibility = 'public'; owner-only writes; added_at is server-set.
       */
      library_entries: {
        Row: {
          user_id: string;
          game_id: number;
          platform_id: number;
          format: 'physical' | 'digital' | null;
          source: string | null;
          added_at: Timestamp;
        };
        Insert: {
          user_id: string;
          game_id: number;
          platform_id: number;
          format?: 'physical' | 'digital' | null;
          source?: string | null;
          added_at?: Timestamp;
        };
        Update: {
          user_id?: string;
          game_id?: number;
          platform_id?: number;
          format?: 'physical' | 'digital' | null;
          source?: string | null;
          added_at?: Timestamp;
        };
        Relationships: [];
      };
      /** Rate Rush pool: IGDB's most played games (migration 000055). Read-only for players; igdb-proxy writes it. */
      rate_rush_pool: {
        Row: { game_id: number; rank: number; igdb_rating: number | null; igdb_rating_count: number; refreshed_at: Timestamp };
        Insert: { game_id: number; rank: number; igdb_rating?: number | null; igdb_rating_count?: number; refreshed_at?: Timestamp };
        Update: { game_id?: number; rank?: number; igdb_rating?: number | null; igdb_rating_count?: number; refreshed_at?: Timestamp };
        Relationships: [];
      };
      /** Rate Rush "Didn't play" (migration 000055): private; a skip lasts 6 months. */
      rate_rush_skips: {
        Row: { user_id: string; game_id: number; skipped_at: Timestamp };
        Insert: { user_id: string; game_id: number; skipped_at?: Timestamp };
        Update: { user_id?: string; game_id?: number; skipped_at?: Timestamp };
        Relationships: [];
      };
      /** Rate Rush rounds (migration 000055; kinds 000056): written through the rate_rush_start* / _answer / _undo functions. Private. */
      rate_rush_rounds: {
        Row: {
          id: string;
          user_id: string;
          game: RateRushGameId;
          game_ids: number[];
          kind: RateRushRoundKind;
          /** Themed rounds: the generation. */
          theme: RateRushTheme | null;
          /** Daily Rounds: the UTC day (YYYY-MM-DD). */
          daily_day: string | null;
          challenge_id: string | null;
          /** Community games (000057): the list being played. */
          list_id: string | null;
          created_at: Timestamp;
          finished_at: Timestamp | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          game: RateRushGameId;
          game_ids: number[];
          kind?: RateRushRoundKind;
          theme?: RateRushTheme | null;
          daily_day?: string | null;
          challenge_id?: string | null;
          list_id?: string | null;
          created_at?: Timestamp;
          finished_at?: Timestamp | null;
        };
        Update: { finished_at?: Timestamp | null };
        Relationships: [];
      };
      rate_rush_round_items: {
        Row: {
          round_id: string;
          user_id: string;
          game_id: number;
          outcome: RateRushOutcome;
          rating: number | null;
          rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          rating_input: string | null;
          prev_rating: number | null;
          prev_rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          prev_rating_input: string | null;
          prev_platform_id: number | null;
          answered_at: Timestamp;
          /** Given in practice mode (000059): the score lives only in the round. */
          practice: boolean;
        };
        Insert: { round_id: string; user_id: string; game_id: number; outcome: RateRushOutcome; practice?: boolean };
        Update: { rating?: number | null };
        Relationships: [];
      };
      /** Themed rounds (migration 000056): each generation's most rated games. igdb-proxy writes it. */
      rate_rush_theme_pool: {
        Row: { theme: RateRushTheme; game_id: number; rank: number; refreshed_at: Timestamp };
        Insert: { theme: RateRushTheme; game_id: number; rank: number; refreshed_at?: Timestamp };
        Update: { rank?: number; refreshed_at?: Timestamp };
        Relationships: [];
      };
      /** The Daily Round's games, one set per UTC day (migration 000056). Made by rate_rush_daily_today(). */
      rate_rush_daily: {
        Row: { day: string; game_ids: number[]; created_at: Timestamp };
        Insert: { day: string; game_ids: number[]; created_at?: Timestamp };
        Update: { game_ids?: number[] };
        Relationships: [];
      };
      /** Each daily game's frozen crowd number. Readable once you've guessed it, or the day after. */
      rate_rush_daily_targets: {
        Row: { day: string; game_id: number; crowd: number; crowd_count: number; source: 'gamercred' | 'igdb'; crowd_tier: number };
        Insert: { day: string; game_id: number; crowd: number; crowd_count?: number; source: 'gamercred' | 'igdb'; crowd_tier?: number };
        Update: { crowd?: number; crowd_tier?: number };
        Relationships: [];
      };
      /** Guess the Crowd (migration 000056): final; the server sets day and points. Owner-only. */
      rate_rush_guesses: {
        Row: { user_id: string; day: string; game_id: number; guess: number; points: number; guessed_at: Timestamp };
        Insert: { user_id: string; day: string; game_id: number; guess: number };
        Update: { guess?: number };
        Relationships: [];
      };
      /** Rate Rush challenges (migration 000056): seen by the two players only. */
      rate_rush_challenges: {
        Row: {
          id: string;
          from_user: string;
          to_user: string;
          from_round: string | null;
          game: RateRushGameId;
          game_ids: number[];
          created_at: Timestamp;
          played_at: Timestamp | null;
        };
        Insert: { from_user: string; to_user: string; from_round: string; game?: RateRushGameId; game_ids?: number[] };
        Update: { played_at?: Timestamp | null };
        Relationships: [];
      };
      /** Share to Friends (migration 000056): a round summary; the server fills in everything but the round. */
      rate_rush_shares: {
        Row: {
          id: string;
          user_id: string;
          round_id: string;
          game: RateRushGameId;
          kind: RateRushRoundKind;
          theme: RateRushTheme | null;
          rated: number;
          skipped: number;
          wanted: number;
          hot_takes: number;
          game_ids: number[];
          created_at: Timestamp;
        };
        Insert: { user_id: string; round_id: string };
        Update: { round_id?: string };
        Relationships: [];
      };
      /** Community games sent to friends (migration 000057): public lists only, seen by the two players. */
      rate_rush_list_sends: {
        Row: { id: string; list_id: string; from_user: string; to_user: string; created_at: Timestamp };
        Insert: { list_id: string; from_user: string; to_user: string };
        Update: { list_id?: string };
        Relationships: [];
      };
      /** A creator's feed post for a community game (migration 000057). One per list; caption is public text. */
      rate_rush_list_posts: {
        Row: { id: string; user_id: string; list_id: string; caption: string | null; created_at: Timestamp };
        Insert: { user_id: string; list_id: string; caption?: string | null };
        Update: { caption?: string | null };
        Relationships: [];
      };
      /** Cosmetic profile badges (migration 000058). Written only by the database. */
      /** Every score a player gave a game, one per UTC day (000060). Trigger-written; read per rating_history_visibility. */
      rating_history: {
        Row: {
          user_id: string;
          game_id: number;
          rated_day: string;
          rating: number;
          rating_input_scale: Database['public']['Enums']['rating_scale'];
          rating_input: string;
          rated_at: Timestamp;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Higher or Lower runs (000061). Written by rate_rush_hol_start / _guess only. */
      rate_rush_hol_runs: {
        Row: {
          id: string;
          user_id: string;
          current_game: number;
          current_crowd: number;
          next_game: number | null;
          score: number;
          seen: number[];
          started_at: Timestamp;
          ended_at: Timestamp | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Guess the Friend rounds (000061): private to the guesser. */
      rate_rush_friend_rounds: {
        Row: { id: string; user_id: string; friend_id: string; game_ids: number[]; created_at: Timestamp; finished_at: Timestamp | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      rate_rush_friend_guesses: {
        Row: {
          round_id: string;
          user_id: string;
          game_id: number;
          guess: number;
          actual: number | null;
          actual_scale: Database['public']['Enums']['rating_scale'] | null;
          actual_input: string | null;
          points: number;
          guessed_at: Timestamp;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Year Guess rounds (000061). */
      rate_rush_year_rounds: {
        Row: { id: string; user_id: string; mode: YearGuessMode; game_ids: number[]; created_at: Timestamp; finished_at: Timestamp | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Tier Drop (000070): each UTC day's Daily board, the same 8 games for everyone. */
      tier_drop_daily: {
        Row: { day: string; game_ids: number[]; created_at: Timestamp };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Tier Drop boards (000070): written only by tier_drop_start / tier_drop_submit; the answers arrive with the score. */
      tier_drop_boards: {
        Row: {
          id: string;
          user_id: string;
          kind: TierDropKind;
          day: string;
          game_ids: number[];
          placements: number[] | null;
          tiers: number[] | null;
          crowds: number[] | null;
          points: number[] | null;
          score: number;
          created_at: Timestamp;
          finished_at: Timestamp | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Quiz games (migration 000062): written only by quiz_start / quiz_hint / quiz_answer. `questions` never holds the answers. */
      quiz_rounds: {
        Row: {
          id: string;
          user_id: string;
          kind: QuizKind;
          questions: Json;
          score: number;
          created_at: Timestamp;
          finished_at: Timestamp | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** One answered (or, in Zoom Out, zoomed) question. `reveal` is the answer, filled in once you've answered. */
      quiz_answers: {
        Row: {
          round_id: string;
          user_id: string;
          q: number;
          hints: number;
          answer: Json | null;
          reveal: Json | null;
          correct: boolean | null;
          points: number | null;
          answered_at: Timestamp | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Awards Night (migration 000064): written only by awards_start / awards_answer. `questions` never holds the answers. Ceremony null = the All-time mix. */
      awards_rounds: {
        Row: {
          id: string;
          user_id: string;
          show: AwardShow | null;
          year: number | null;
          questions: Json;
          score: number;
          created_at: Timestamp;
          finished_at: Timestamp | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** One answered question: `answer` is a game id (or a year), `reveal` the answer. */
      awards_answers: {
        Row: {
          round_id: string;
          user_id: string;
          q: number;
          answer: number;
          reveal: Json;
          correct: boolean;
          points: number;
          answered_at: Timestamp;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** guess / actual: a year ('1998') or a generation ('3'–'9', 'pc'). */
      rate_rush_year_guesses: {
        Row: { round_id: string; user_id: string; game_id: number; guess: string; actual: string | null; points: number; guessed_at: Timestamp };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      rate_rush_badges: {
        Row: { user_id: string; badge: RateRushBadgeId; earned_at: Timestamp };
        Insert: { user_id: string; badge: RateRushBadgeId; earned_at?: Timestamp };
        Update: { earned_at?: Timestamp };
        Relationships: [];
      };
      /** "Mark as Replayed" on the game page (migration 000040): no score or text. Add or delete only. */
      game_replays: {
        Row: { id: string; user_id: string; game_id: number; platform_id: number | null; finished_on: string; created_at: Timestamp };
        Insert: { id?: string; user_id: string; game_id: number; platform_id?: number | null; finished_on?: string; created_at?: Timestamp };
        Update: { id?: string; user_id?: string; game_id?: number; platform_id?: number | null; finished_on?: string; created_at?: Timestamp };
        Relationships: [];
      };
      /** Comments on a published review (migration 000043). Writer edits `content` only; no deletes. */
      review_comments: {
        Row: {
          id: string;
          review_id: string;
          user_id: string;
          content: string;
          created_at: Timestamp;
          updated_at: Timestamp;
          edited_at: Timestamp | null;
        };
        Insert: { review_id: string; user_id: string; content: string };
        Update: { content?: string };
        Relationships: [];
      };
      /** ♥ on a comment (migration 000043). Private: you only read your own rows. */
      review_comment_likes: {
        Row: { user_id: string; comment_id: string; created_at: Timestamp };
        Insert: { user_id: string; comment_id: string };
        Update: { user_id?: string; comment_id?: string };
        Relationships: [];
      };
      /** ♥ on a review (migration 000030). Private: you only read your own rows. */
      review_likes: {
        Row: { user_id: string; review_id: string; created_at: Timestamp };
        Insert: { user_id: string; review_id: string; created_at?: Timestamp };
        Update: { user_id?: string; review_id?: string; created_at?: Timestamp };
        Relationships: [];
      };
      /** ♥ likes: one per player per game (migration 000029). */
      game_likes: {
        Row: { user_id: string; game_id: number; created_at: Timestamp };
        Insert: { user_id: string; game_id: number; created_at?: Timestamp };
        Update: { user_id?: string; game_id?: number; created_at?: Timestamp };
        Relationships: [];
      };
      game_ratings: {
        Row: {
          user_id: string;
          game_id: number;
          /** Canonical numeric score 1–100. */
          rating: number;
          rating_input_scale: Database['public']['Enums']['rating_scale'];
          /** Raw input exactly as entered, e.g. "4.5". */
          rating_input: string;
          /** Played on (catalog id = IGDB platform id; migration 000016). */
          platform_id: number | null;
          created_at: Timestamp;
          updated_at: Timestamp;
        };
        Insert: {
          user_id: string;
          game_id: number;
          rating: number;
          rating_input_scale: Database['public']['Enums']['rating_scale'];
          rating_input: string;
          platform_id?: number | null;
          created_at?: Timestamp;
          updated_at?: Timestamp;
        };
        Update: {
          user_id?: string;
          game_id?: number;
          rating?: number;
          rating_input_scale?: Database['public']['Enums']['rating_scale'];
          rating_input?: string;
          platform_id?: number | null;
          created_at?: Timestamp;
          updated_at?: Timestamp;
        };
        Relationships: [
          {
            foreignKeyName: 'game_ratings_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      /** App admins (migration 000019): may pin lists to Home. Readable only for your own row. */
      app_admins: {
        Row: { user_id: string; created_at: Timestamp; mfa_factor_id: string | null; is_owner: boolean };
        Insert: { user_id: string; created_at?: Timestamp; mfa_factor_id?: string | null; is_owner?: boolean };
        Update: { user_id?: string; created_at?: Timestamp; mfa_factor_id?: string | null; is_owner?: boolean };
        Relationships: [];
      };

      /** Game lists (migration 000019). Public lists readable by all; private by the owner only. */
      lists: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string | null;
          /** Show positions as #1, #2 … */
          is_ranked: boolean;
          is_public: boolean;
          /** Home "Featured Lists" position (admin-only); null = not pinned. */
          pinned_rank: number | null;
          /** Smart list rule (admin-only, migration 000023); null = hand-picked games. */
          smart_rule: Json | null;
          /** Lists the database seeds, e.g. 'generation:6' (migration 000051); set only by the database. */
          system_key: string | null;
          /** Rate Rush game for this list (migration 000057); null plays as Star Rush. */
          rate_rush_game: RateRushGameId | null;
          created_at: Timestamp;
          updated_at: Timestamp;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          description?: string | null;
          is_ranked?: boolean;
          is_public?: boolean;
          pinned_rank?: number | null;
          smart_rule?: Json | null;
          rate_rush_game?: RateRushGameId | null;
          created_at?: Timestamp;
          updated_at?: Timestamp;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          description?: string | null;
          is_ranked?: boolean;
          is_public?: boolean;
          pinned_rank?: number | null;
          smart_rule?: Json | null;
          rate_rush_game?: RateRushGameId | null;
          created_at?: Timestamp;
          updated_at?: Timestamp;
        };
        Relationships: [
          {
            foreignKeyName: 'lists_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };

      list_items: {
        Row: { list_id: string; game_id: number; position: number; added_at: Timestamp };
        Insert: { list_id: string; game_id: number; position: number; added_at?: Timestamp };
        Update: { list_id?: string; game_id?: number; position?: number; added_at?: Timestamp };
        Relationships: [
          {
            foreignKeyName: 'list_items_list_id_fkey';
            columns: ['list_id'];
            isOneToOne: false;
            referencedRelation: 'lists';
            referencedColumns: ['id'];
          },
        ];
      };

      /** Reports on user content (migration 000021). Reporter + admins read; admins resolve. */
      content_reports: {
        Row: {
          id: string;
          reporter_id: string | null;
          target_type: ReportTarget;
          target_id: string;
          target_user_id: string;
          reason: ReportReason;
          details: string | null;
          status: 'open' | 'actioned' | 'dismissed';
          created_at: Timestamp;
          resolved_at: Timestamp | null;
          resolved_by: string | null;
          resolution_note: string | null;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          target_type: ReportTarget;
          target_id: string;
          target_user_id: string;
          reason: ReportReason;
          details?: string | null;
        };
        Update: {
          status?: 'open' | 'actioned' | 'dismissed';
          resolved_at?: Timestamp | null;
          resolved_by?: string | null;
          resolution_note?: string | null;
        };
        Relationships: [];
      };

      terms_acceptances: {
        Row: { user_id: string; version: string; accepted_at: Timestamp };
        Insert: { user_id: string; version: string; accepted_at?: Timestamp };
        Update: { version?: string; accepted_at?: Timestamp };
        Relationships: [];
      };

      /** Durable IGDB metadata for Stats (migration 000014). Public read; Edge Function writes. */
      games: {
        Row: {
          igdb_id: number;
          name: string;
          release_year: number | null;
          community_rating: number | null;
          genres: string[];
          developers: string[];
          entry_type: string | null;
          /** IGDB franchises (migration 000029). */
          series: string[];
          /** Generation badge inputs (migration 000051): IGDB platform ids. */
          release_platform_ids: number[];
          launch_platform_ids: number[];
          remake_of: number | null;
          remake_of_platform_ids: number[];
          remaster_platform_ids: number[];
          /** Quiz games (migration 000062): IGDB cover image id and series ("collections"). */
          cover_image_id: string | null;
          collections: string[];
          /** Industry quizzes (migration 000066): IGDB engines and publishers. */
          engines: string[];
          publishers: string[];
          updated_at: Timestamp;
        };
        Insert: {
          igdb_id: number;
          name: string;
          release_year?: number | null;
          community_rating?: number | null;
          genres?: string[];
          developers?: string[];
          entry_type?: string | null;
          updated_at?: Timestamp;
        };
        Update: {
          igdb_id?: number;
          name?: string;
          release_year?: number | null;
          community_rating?: number | null;
          genres?: string[];
          developers?: string[];
          entry_type?: string | null;
          updated_at?: Timestamp;
        };
        Relationships: [];
      };

      /** Curation overrides (migration 000013). Service-role only: RLS has no client policies. */
      game_overrides: {
        Row: { igdb_id: number; action: 'include' | 'exclude'; note: string | null; created_at: Timestamp };
        Insert: { igdb_id: number; action: 'include' | 'exclude'; note?: string | null; created_at?: Timestamp };
        Update: { igdb_id?: number; action?: 'include' | 'exclude'; note?: string | null; created_at?: Timestamp };
        Relationships: [];
      };

      igdb_cache: {
        Row: {
          cache_key: string;
          data: Json;
          updated_at: Timestamp;
        };
        /** Writes are service-role only (Edge Functions); RLS blocks client writes. */
        Insert: {
          cache_key: string;
          data: Json;
          updated_at?: Timestamp;
        };
        Update: {
          cache_key?: string;
          data?: Json;
          updated_at?: Timestamp;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      is_username_available: {
        Args: { candidate: string };
        Returns: boolean;
      };
      set_main_platform: {
        /** null clears the Main platform. */
        Args: { p_platform_id: number | null };
        Returns: undefined;
      };
      set_favorite: {
        Args: { p_rank: FavoriteRank; p_game_id: number };
        Returns: undefined;
      };
      swap_favorite_ranks: {
        Args: { p_rank_a: FavoriteRank; p_rank_b: FavoriteRank };
        Returns: undefined;
      };
      game_review_stats: {
        Args: { p_game_id: number };
        Returns: {
          /** Number of ratings: one score per user, from reviews and quick ratings (migration 000015). */
          review_count: number;
          average_rating: number | null;
          /** Counts per numeric score 1..100 (index 0 = score 1); bucket into tiers via the rubric. */
          distribution: number[];
        }[];
      };
      // ---- Stats (migration 000014): all scoped to auth.uid() ----
      stats_rating_histogram: { Args: Record<string, never>; Returns: { score: number; games: number }[] };
      stats_platforms: { Args: Record<string, never>; Returns: { platform_id: number | null; games: number }[] };
      stats_developers: {
        Args: { p_limit?: number | null };
        Returns: { developer: string; games: number; total_studios: number }[];
      };
      /** Whether you like each review; like counts only for your own reviews (migration 000030). */
      review_like_info: {
        Args: { p_review_ids: string[] };
        /** comment_count (migration 000043): visible comments on a published review. */
        Returns: { review_id: string; liked: boolean; like_count: number | null; comment_count: number }[];
      };
      /** One review's comments, oldest first (migration 000043). like_count only on your own. */
      review_comments_page: {
        Args: { p_review_id: string; p_offset?: number; p_limit?: number };
        Returns: {
          id: string;
          review_id: string;
          user_id: string;
          content: string;
          created_at: string;
          edited_at: string | null;
          author_username: string;
          author_avatar_url: string | null;
          liked: boolean;
          like_count: number | null;
        }[];
      };
      /** One game's published reviews for the review browser (migration 000030). */
      game_reviews_browse: {
        Args: {
          p_game_id: number;
          p_scope?: 'community' | 'friends';
          p_sort?: 'popular' | 'recent' | 'highest' | 'lowest';
          p_offset?: number;
          p_limit?: number;
        };
        Returns: {
          id: string;
          user_id: string;
          game_id: number;
          rating: number | null;
          rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          rating_input: string | null;
          content: string | null;
          platform_id: number | null;
          published_at: string | null;
          updated_at: string;
          author_username: string;
          author_avatar_url: string | null;
          /** Migration 000040: each player's newest review only. */
          is_replay: boolean;
          /** Migration 000049. */
          has_spoilers: boolean;
        }[];
      };
      /** The author's published reviews of the review's game, oldest first (migration 000040). */
      review_playthroughs: {
        Args: { p_review_id: string };
        Returns: {
          id: string;
          n: number;
          total: number;
          rating: number | null;
          rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          rating_input: string | null;
          is_replay: boolean;
          finished_on: string | null;
          published_at: string | null;
        }[];
      };
      /** A player's most replayed game, if any (migration 000040). */
      most_replayed_game: { Args: { p_user_id: string }; Returns: { game_id: number; replays: number }[] };
      /** Replay counts for some of a player's games (migration 000040). Games with none are left out. */
      replay_counts: { Args: { p_user_id: string; p_game_ids: number[] }; Returns: { game_id: number; replays: number }[] };
      /** Your replays (migration 000040): parsed with Zod in services/stats.ts. */
      stats_replays: { Args: { p_limit?: number }; Returns: Json };
      /** Your liked games by series / studios / genres / era (migration 000029). */
      stats_liked: {
        Args: { p_dimension: 'series' | 'studios' | 'genres' | 'era'; p_limit?: number | null };
        Returns: { label: string; games: number; total_labels: number }[];
      };
      stats_genres: {
        Args: Record<string, never>;
        Returns: { genre: string; games: number; rated_games: number; average_rating: number | null }[];
      };
      /** Your logged games per console generation / PC / arcade / mobile / 'unknown' (migration 000051). */
      stats_generations: {
        Args: Record<string, never>;
        Returns: { generation: string; games: number; rated_games: number; average_rating: number | null }[];
      };
      /** A player's Library with title, year, platform generation and their rating (migration 000052; RLS applies). */
      library_of: {
        Args: { p_user_id: string };
        Returns: {
          game_id: number;
          platform_id: number;
          format: 'physical' | 'digital' | null;
          source: string | null;
          added_at: string;
          name: string | null;
          release_year: number | null;
          generation: string | null;
          rating: number | null;
          rating_input_scale: Database['public']['Enums']['rating_scale'] | null;
          rating_input: string | null;
        }[];
      };
      /** Rate Rush (migration 000055): the open round for this game, or a new one; null = nothing left to rate. */
      rate_rush_start: { Args: { p_game: RateRushGameId }; Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] | null };
      rate_rush_answer: {
        Args: {
          p_round_id: string;
          p_game_id: number;
          p_outcome: RateRushOutcome;
          p_rating?: number | null;
          p_rating_input_scale?: Database['public']['Enums']['rating_scale'] | null;
          p_rating_input?: string | null;
          p_platform_id?: number | null;
        };
        Returns: Database['public']['Tables']['rate_rush_rounds']['Row'];
      };
      /** Undo the round's latest answer; the game id, or null when nothing is left to undo. */
      rate_rush_undo: { Args: { p_round_id: string }; Returns: number | null };
      /** Phase 2 (migration 000056). Null = nothing to deal (empty pool / list). */
      rate_rush_start_theme: {
        Args: { p_game: RateRushGameId; p_theme: RateRushTheme };
        Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] | null;
      };
      rate_rush_start_daily: { Args: { p_game: RateRushGameId }; Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] | null };
      rate_rush_start_challenge: { Args: { p_challenge_id: string }; Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] };
      rate_rush_daily_today: { Args: Record<string, never>; Returns: Database['public']['Tables']['rate_rush_daily']['Row'] | null };
      rate_rush_guess: {
        Args: { p_game_id: number; p_guess: number };
        Returns: { game_id: number; guess: number; points: number; crowd: number; crowd_count: number; source: 'gamercred' | 'igdb'; crowd_tier: number }[];
      };
      /** You + friends' totals for a day; empty until you've guessed every game. */
      rate_rush_daily_board: {
        Args: { p_day?: string | null };
        Returns: { user_id: string; username: string; avatar_url: string | null; points: number; guessed: number; is_me: boolean }[];
      };
      rate_rush_status: {
        Args: Record<string, never>;
        Returns: {
          day: string;
          daily_size: number;
          daily_round_id: string | null;
          daily_game: RateRushGameId | null;
          daily_answered: number;
          daily_finished: boolean;
          guessed: number;
          guess_points: number;
          challenges_waiting: number;
          /** Community games sent to you that you haven't finished (000057). */
          list_sends_waiting: number;
        }[];
      };
      /** How many friends it went to (non-friends and repeats are skipped). */
      rate_rush_send_challenge: { Args: { p_round_id: string; p_friend_ids: string[] }; Returns: number };
      rate_rush_my_challenges: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          direction: 'sent' | 'received';
          other_id: string;
          other_username: string;
          other_avatar_url: string | null;
          game: RateRushGameId;
          game_ids: number[];
          created_at: Timestamp;
          played_at: Timestamp | null;
        }[];
      };
      /** Community games (000057): your round for the list, or the next 10 games; null when you've played them all. */
      rate_rush_start_list: { Args: { p_list_id: string }; Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] | null };
      rate_rush_send_list: { Args: { p_list_id: string; p_friend_ids: string[] }; Returns: number };
      rate_rush_my_list_sends: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          direction: 'sent' | 'received';
          other_id: string;
          other_username: string;
          other_avatar_url: string | null;
          list_id: string;
          list_title: string;
          game: RateRushGameId;
          game_count: number;
          /** The receiver's progress. */
          answered: number;
          created_at: Timestamp;
        }[];
      };
      rate_rush_community_games: {
        Args: { p_sort?: 'new' | 'popular'; p_search?: string | null; p_limit?: number; p_offset?: number };
        Returns: {
          list_id: string;
          title: string;
          owner_id: string;
          owner_username: string;
          owner_avatar_url: string | null;
          game: RateRushGameId;
          game_count: number;
          players: number;
          preview_game_ids: number[];
          posted_at: Timestamp | null;
          created_at: Timestamp;
        }[];
      };
      rate_rush_list_info: {
        Args: { p_list_id: string };
        Returns: { game: RateRushGameId; game_count: number; playable: boolean; answered: number; open_round_id: string | null; players: number }[];
      };
      rate_rush_list_results: {
        Args: { p_list_id: string };
        Returns: {
          game_id: number;
          game_order: number;
          my_outcome: RateRushOutcome | null;
          my_rating: number | null;
          players: number | null;
          average: number | null;
          spread: number | null;
          creator_rating: number | null;
        }[];
      };
      rate_rush_list_people: {
        Args: { p_list_id: string };
        Returns: { user_id: string; username: string; avatar_url: string | null; is_creator: boolean; game_id: number; rating: number }[];
      };
      rate_rush_badge_progress: { Args: Record<string, never>; Returns: { rated: number; generations: number }[] };
      rating_history_changes: {
        Args: { p_user_id: string; p_limit?: number };
        Returns: {
          game_id: number;
          entries: number;
          first_rating: number;
          first_input_scale: Database['public']['Enums']['rating_scale'];
          first_input: string;
          first_at: Timestamp;
          last_rating: number;
          last_input_scale: Database['public']['Enums']['rating_scale'];
          last_input: string;
          last_at: Timestamp;
        }[];
      };
      rating_history_by_year: { Args: { p_user_id: string }; Returns: { year: number; ratings: number; average: number }[] };
      rate_rush_start_rerate: { Args: { p_game: string }; Returns: Database['public']['Tables']['rate_rush_rounds']['Row'] };
      rate_rush_hol_start: { Args: Record<string, never>; Returns: Database['public']['Tables']['rate_rush_hol_runs']['Row'] | null };
      rate_rush_hol_guess: {
        Args: { p_run_id: string; p_higher: boolean };
        Returns: {
          correct: boolean;
          revealed_game: number;
          revealed_crowd: number | null;
          run: Database['public']['Tables']['rate_rush_hol_runs']['Row'];
        }[];
      };
      rate_rush_hol_board: {
        Args: Record<string, never>;
        Returns: { user_id: string; username: string; avatar_url: string | null; best_today: number; best_ever: number; is_me: boolean }[];
      };
      rate_rush_friend_start: { Args: { p_friend_id: string }; Returns: Database['public']['Tables']['rate_rush_friend_rounds']['Row'] | null };
      rate_rush_friend_guess: {
        Args: { p_round_id: string; p_game_id: number; p_guess: number };
        Returns: Database['public']['Tables']['rate_rush_friend_guesses']['Row'];
      };
      rate_rush_year_start: { Args: { p_mode: YearGuessMode }; Returns: Database['public']['Tables']['rate_rush_year_rounds']['Row'] | null };
      rate_rush_year_guess: {
        Args: { p_round_id: string; p_game_id: number; p_guess: string };
        Returns: Database['public']['Tables']['rate_rush_year_guesses']['Row'];
      };
      quiz_start: {
        Args: { p_kind: QuizKind };
        Returns: Database['public']['Tables']['quiz_rounds']['Row'] | null;
      };
      drop_game: {
        Args: { p_slot: number; p_reason?: DropReason | null; p_progress?: DropProgress | null; p_leave_backlog?: boolean };
        Returns: number;
      };
      quiz_hint: {
        Args: { p_round_id: string; p_q: number };
        Returns: Database['public']['Tables']['quiz_answers']['Row'];
      };
      quiz_answer: {
        Args: { p_round_id: string; p_q: number; p_answer: Json };
        Returns: Database['public']['Tables']['quiz_answers']['Row'];
      };
      tier_drop_start: {
        Args: { p_kind: TierDropKind };
        Returns: Database['public']['Tables']['tier_drop_boards']['Row'] | null;
      };
      tier_drop_submit: {
        Args: { p_board_id: string; p_placements: number[] };
        Returns: Database['public']['Tables']['tier_drop_boards']['Row'];
      };
      tier_drop_daily_board: {
        Args: { p_day?: string | null };
        Returns: { user_id: string; username: string; avatar_url: string | null; score: number; is_me: boolean }[];
      };
      tier_drop_status: {
        Args: Record<string, never>;
        Returns: {
          daily_started: boolean;
          daily_score: number | null;
          daily_done: boolean;
          practice_open: boolean;
          practice_best: number;
          practice_played: number;
        }[];
      };
      quiz_status: {
        Args: Record<string, never>;
        Returns: {
          kind: QuizKind;
          best: number;
          last_score: number | null;
          played: number;
          open_answered: number;
          open_total: number | null;
        }[];
      };
      awards_start: {
        Args: { p_show: AwardShow | null; p_year: number | null };
        Returns: Database['public']['Tables']['awards_rounds']['Row'] | null;
      };
      awards_answer: {
        Args: { p_round_id: string; p_q: number; p_answer: number };
        Returns: Database['public']['Tables']['awards_answers']['Row'];
      };
      /** Ceremonies you can play, and the mix (show and year null). */
      awards_ceremonies: {
        Args: Record<string, never>;
        Returns: {
          show: AwardShow | null;
          year: number | null;
          categories: number | null;
          has_winners: boolean | null;
          best: number;
          played: number;
          open_answered: number;
          open_total: number | null;
        }[];
      };
      rate_rush_more_status: {
        Args: Record<string, never>;
        Returns: {
          rerate_ready: number;
          hol_best: number;
          hol_best_today: number;
          hol_open: boolean;
          year_best: number;
          generation_best: number;
        }[];
      };
      rate_rush_challenge_scores: {
        Args: { p_challenge_id: string };
        Returns: { game_id: number; game_order: number; from_rating: number | null; to_rating: number | null }[];
      };
      rate_rush_taste_twins: {
        Args: { p_limit?: number };
        Returns: { user_id: string; username: string; avatar_url: string | null; shared: number; match: number }[];
      };
      rate_rush_crowd: {
        Args: { p_game_ids: number[] };
        Returns: { game_id: number; crowd: number | null; crowd_count: number; source: 'gamercred' | 'igdb' | null }[];
      };
      rate_rush_friend_ratings: {
        Args: { p_game_ids: number[] };
        Returns: {
          game_id: number;
          user_id: string;
          username: string;
          avatar_url: string | null;
          rating: number;
          rating_input_scale: Database['public']['Enums']['rating_scale'];
          rating_input: string;
          review_id: string | null;
        }[];
      };
      /** The game page's generation badge (migration 000051); null = no listed platform. */
      game_generation_badge: { Args: { p_game_id: number }; Returns: Json | null };
      stats_vs_community: { Args: { p_limit?: number }; Returns: Json };
      stats_release_years: { Args: Record<string, never>; Returns: { release_year: number | null; games: number }[] };
      stats_logged_over_time: { Args: Record<string, never>; Returns: { month: string; games: number }[] };
      /** Caller's logged games: reviewed or quick-rated (migration 000015). */
      my_logged_games: {
        Args: Record<string, never>;
        Returns: { game_id: number; first_logged: string; rating: number | null; platform_id: number | null }[];
      };
      friend_reviews_for_game: {
        Args: { p_game_id: number };
        Returns: FriendReviewRow[];
      };
      /** In app_admins AND the session is two-step verified (aal2) — migration 000025. */
      is_app_admin: { Args: Record<string, never>; Returns: boolean };
      /** In app_admins (grants nothing; lets the app offer the code prompt). */
      is_app_admin_member: { Args: Record<string, never>; Returns: boolean };
      /** The owner approved (pinned) your authenticator, migration 000037. */
      admin_factor_approved: { Args: Record<string, never>; Returns: boolean };
      /** You are the verified app owner and p_user is another admin (migration 000050). */
      admin_can_demote: { Args: { p_user: string }; Returns: boolean };
      /** Owner only: takes the admin role away, keeps the account (migration 000050). */
      admin_demote: { Args: { p_user: string }; Returns: undefined };
      /** Admin activity log, newest first (verified admins only). */
      admin_activity: {
        Args: { p_limit?: number };
        Returns: {
          id: number;
          created_at: string;
          admin_id: string | null;
          admin_name: string | null;
          action: string;
          target_type: string | null;
          target_id: string | null;
          details: Json | null;
        }[];
      };
      /** Safety (migration 000021). */
      block_user: { Args: { p_user: string }; Returns: undefined };
      unblock_user: { Args: { p_user: string }; Returns: undefined };
      my_blocked_users: {
        Args: Record<string, never>;
        Returns: { user_id: string; username: string; avatar_url: string | null; blocked_at: string }[];
      };
      block_state: { Args: { p_user: string }; Returns: 'none' | 'blocked_by_me' };
      admin_reports: {
        Args: { p_status?: 'open' | 'actioned' | 'dismissed'; p_limit?: number };
        Returns: {
          id: string;
          created_at: string;
          target_type: ReportTarget;
          target_id: string;
          target_user_id: string;
          target_username: string | null;
          reporter_username: string | null;
          reason: ReportReason;
          details: string | null;
          preview: string | null;
          content_exists: boolean;
          status: 'open' | 'actioned' | 'dismissed';
          open_reports_on_target: number;
          /** A comment's review id (migration 000043), for "Open"; null for other targets. */
          context_id: string | null;
        }[];
      };
      admin_resolve_reports: {
        Args: { p_target_type: ReportTarget; p_target_id: string; p_target_user: string; p_remove: boolean; p_note?: string | null };
        Returns: number;
      };
      /** Games most players rated or reviewed recently (migration 000020). */
      trending_games: {
        Args: { p_days?: number; p_limit?: number };
        Returns: { game_id: number; players: number; activity: number; average_rating: number | null; last_activity: string }[];
      };
      /** Recent published reviews of trending games (migration 000020). */
      trending_posts: { Args: { p_days?: number; p_limit?: number }; Returns: ActivityFeedRow[] };
      add_list_item: { Args: { p_list_id: string; p_game_id: number }; Returns: undefined };
      move_list_item: { Args: { p_list_id: string; p_game_id: number; p_to: number }; Returns: undefined };
      set_list_pin: { Args: { p_list_id: string; p_rank: number | null }; Returns: undefined };
      /** A smart list's games, live (migration 000023). Null when not smart / not visible. */
      smart_list_games: { Args: { p_list_id: string }; Returns: Json | null };
      /** List cards: each visible smart list's game count + first 4 game ids (migration 000036). */
      /** What's wrong with a name, or null (migration 000038). Callable before sign-in. */
      check_name: {
        Args: { p_kind: 'permanent' | 'display'; p_name: string };
        Returns: 'format' | 'taken' | 'too_close' | 'language' | 'reserved' | null;
      };
      /** Names + official badge for up to 200 players (migration 000038). */
      profile_names: {
        Args: { p_ids: string[] };
        Returns: { id: string; username: string; display_name: string | null; is_official: boolean }[];
      };
      official_user_ids: { Args: Record<string, never>; Returns: string[] };
      /** Verified admins only; logged (migration 000038). */
      admin_reset_display_name: { Args: { p_user: string }; Returns: undefined };
      smart_list_previews: {
        Args: { p_list_ids: string[] };
        Returns: { list_id: string; game_count: number; preview_game_ids: number[] }[];
      };
      /** A player's whole ratings list with game metadata (migration 000016). */
      user_ratings_table: {
        Args: { p_user_id: string };
        Returns: {
          game_id: number;
          rating: number;
          rating_input_scale: Database['public']['Enums']['rating_scale'];
          rating_input: string;
          platform_id: number | null;
          rated_at: string;
          name: string | null;
          release_year: number | null;
          genres: string[];
          developers: string[];
          community_rating: number | null;
          review_id: string | null;
          /** Replays of the game (migration 000040). */
          replays: number;
        }[];
      };
      /** Friends' ratings of a game — quick or reviewed (migration 000016). */
      friend_ratings_for_game: {
        Args: { p_game_id: number };
        Returns: FriendRatingRow[];
      };
      activity_feed: {
        Args: {
          p_scope?: 'friends' | 'community';
          p_before?: string | null;
          p_before_key?: string | null;
          p_limit?: number;
        };
        Returns: ActivityFeedRow[];
      };
    };
    Enums: {
      friendship_status: 'pending' | 'accepted' | 'rejected';
      review_status: 'draft' | 'published';
      rating_scale: 'numeric' | 'tier' | 'stars' | 'rounded';
      ui_theme: 'olive' | 'blue' | 'red' | 'yellow' | 'pink' | 'white';
      now_playing_visibility: 'public' | 'friends' | 'private';
    };
    CompositeTypes: { [_ in never]: never };
  };
};

/** Row returned by the friend_reviews_for_game RPC (migration 000012). */
/** Rate Rush games (migration 000055): Star Rush, Tier Rush, Score Rush — named by their rating scale. */
export type RateRushGameId = 'stars' | 'tier' | 'numeric';
/** 'kept' (000056): a rating you already had, confirmed as it is. */
export type RateRushOutcome = 'rated' | 'kept' | 'skipped' | 'backlog';
export type RateRushRoundKind = 'quick' | 'daily' | 'theme' | 'challenge' | 'list' | 're_rate';
/** Who can see a player's rating history (000060). */
export type RatingHistoryVisibility = 'private' | 'friends' | 'public';
/** Year Guess: the release year, or the console generation (000061). */
export type YearGuessMode = 'year' | 'generation';
/** The quiz games (migration 000062). */
export type QuizKind =
  | 'zoom'
  | 'studio'
  | 'platform'
  | 'odd'
  | 'timeline'
  | 'series'
  // Industry quizzes (migration 000066).
  | 'owner'
  | 'engine'
  | 'country'
  | 'first'
  | 'devpub'
  | 'sales'
  | 'credits'
  | 'industry'
  // Tier quizzes (migration 000070): Odd Tier Out, Tier Ladder.
  | 'odd_tier'
  | 'ladder';
/** Tier Drop boards (000070): the Daily (one a day, the same for everyone) or practice. */
export type TierDropKind = 'daily' | 'practice';
/** Awards Night (000064): The Game Awards / the Spike Video Game Awards. */
export type AwardShow = 'tga' | 'spike';
/** Cosmetic profile badges (migration 000058). */
export type RateRushBadgeId = 'century' | 'generation_sweep' | 'completionist' | 'harsh_critic' | 'softie';
/** Themed rounds: console generations 3–9, or PC. */
export type RateRushTheme = '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'pc';

/** 'rush_post': a community game's feed post (migration 000057). */
export type ReportTarget = 'review' | 'list' | 'rating' | 'user' | 'comment' | 'rush_post';
export type ReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'self_harm' | 'impersonation' | 'spoilers' | 'other';

export type FriendRatingRow = {
  user_id: string;
  username: string;
  avatar_url: string | null;
  rating: number;
  rating_input_scale: Database['public']['Enums']['rating_scale'];
  rating_input: string;
  platform_id: number | null;
  /** The friend's newest PUBLISHED review of this game, if any. */
  review_id: string | null;
  rated_at: string;
  /** Replays of the game (migration 000040). */
  replays: number;
};

export type FriendReviewRow = {
  review_id: string;
  user_id: string;
  username: string;
  avatar_url: string | null;
  rating: number | null;
  rating_input_scale: RatingScaleValue | null;
  rating_input: string | null;
  platform_id: number | null;
  published_at: Timestamp;
};

/** Row returned by the activity_feed RPC (migration 000006). */
export type ActivityFeedRow = {
  item_key: string;
  /** 'rate_rush': a shared round summary (migration 000056). 'rate_rush_list': a community game post (000057). */
  kind: 'review' | 'now_playing' | 'like' | 'replay' | 'rate_rush' | 'rate_rush_list';
  occurred_at: Timestamp;
  actor_id: string;
  actor_username: string;
  actor_avatar_url: string | null;
  game_id: number;
  review_id: string | null;
  rating: number | null;
  rating_input_scale: RatingScaleValue | null;
  rating_input: string | null;
  excerpt: string | null;
  slot_index: NowPlayingSlot | null;
  preliminary_score: number | null;
  preliminary_input_scale: RatingScaleValue | null;
  preliminary_input: string | null;
  /** A replay review, or a 'replay' item (migration 000040). */
  is_replay: boolean;
  /** A review marked as containing spoilers (migration 000049). */
  has_spoilers: boolean;
  /** 'rate_rush' items: the round's rated games (covers only, never scores); 'rate_rush_list': the list's first 4. Not on trending posts. */
  game_ids?: number[] | null;
  /** 'rate_rush_list' items (migration 000057): the list, its title and size. */
  list_id?: string | null;
  list_title?: string | null;
  list_game_count?: number | null;
};

type RatingScaleValue = 'numeric' | 'tier' | 'stars' | 'rounded';

/** Slot range enforced by `check (slot_index between 1 and 4)`. */
export type NowPlayingSlot = 1 | 2 | 3 | 4;
/** Rank range enforced by `check (rank between 1 and 4)`. */
export type FavoriteRank = 1 | 2 | 3 | 4;

// -----------------------------------------------------------------------------
// Convenience helpers (same names as Supabase CLI output)
// -----------------------------------------------------------------------------
type PublicSchema = Database['public'];

export type TableName = keyof PublicSchema['Tables'];
export type Tables<T extends TableName> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends TableName> = PublicSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends TableName> = PublicSchema['Tables'][T]['Update'];
export type Enums<T extends keyof PublicSchema['Enums']> = PublicSchema['Enums'][T];

export type Profile = Tables<'profiles'>;
export type Friendship = Tables<'friendships'>;
export type Review = Tables<'reviews'>;
export type GameRating = Tables<'game_ratings'>;
export type GameList = Tables<'lists'>;
export type ListItem = Tables<'list_items'>;
export type NowPlaying = Tables<'now_playing'>;
/** Dropped games (migration 000068). */
export type DropReason = 'lost_interest' | 'too_hard' | 'buggy' | 'no_time' | 'not_for_me';
export type DropProgress = 'just_started' | 'partway' | 'nearly_done';
export type GameDrop = Tables<'game_drops'>;
export type UserFavorite = Tables<'user_favorites'>;
export type UserPlatform = Tables<'user_platforms'>;
export type IgdbCacheEntry = Tables<'igdb_cache'>;

export type FriendshipStatus = Enums<'friendship_status'>;
export type ReviewStatus = Enums<'review_status'>;
export type RatingScaleEnum = Enums<'rating_scale'>;
