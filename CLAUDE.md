# GAMER_CRED — PROJECT RULES

Cross-platform video game social review app (Expo Router + TypeScript, `gamer_cred`). Status, next steps and to-dos: `PROJECT_STATUS.md`. Feature detail: `README.md` and the component READMEs (`src/components/{rating,stats}/README.md`).

## Devices & layout
Targets iOS, Android and desktop web. Layouts adapt with Tailwind `md:` / `lg:`. Desktop: a retro early-2000s game-client window (centred fixed-width shell, multi-column, sidebar nav). Phones: single column with bottom tabs.
Phone rules (keep when adding UI):
- Touch targets ≥ ~40px: `TOUCH_SLOP` / `hitSlop` on compact controls (`RetroGamingPCButton` and tabs already have it).
- Text ≥ 10px via the `text-retrogamingpc-*` scale (10% larger below `md`, set in `tailwind.config.js`). No fixed px sizes.
- Every `TextInput` gets `noZoomInputStyle` (`src/utils/platform.ts`).
- Dialogs use `RetroGamingPCModal` (`scrollable={false}` only for bodies with their own list). Long-text writers use `RetroGamingPCSheet`; dialogs opened from it go inside it.
- Scrolling screens with inputs: `KeyboardAwareScrollView` (`src/components/ui`; iOS insets + Android edge-to-edge, which never resizes for the keyboard). Plain `automaticallyAdjustKeyboardInsets` is iOS-only.
- Anything wider than ~300px wraps (`flex-wrap`) or scrolls sideways. Full-screen pages keep the bottom safe-area inset.
- Never toggle classes that set CSS variables or animations (`translate-*`, `rotate-*`, `scale-*`, `shadow-*`, `transition-*`, `animate-*`) after first render; NativeWind crashes on native. Use a `style` transform.

## App invariants
- Tabs: Home `app/(tabs)/index.tsx` (`?tab=` Community / Friends / Lists; the Rate Rush card is pinned under its tab bar), Search, Play (Rate Rush), Post (Now Playing, Backlog, Review Studio), Profile. Stats is `app/stats.tsx` (`/stats`), opened from Profile.
- **Reviews are created only in the Review Studio** (also opened by the game page's Write a review button). Quick ratings (`game_ratings`: the game page and Rate Rush) never create or open a review. Game lists (search, studio pages, user lists) show no scores; the whole card opens the game page. See `src/components/rating/README.md`.
- **One review system:** every preview is `ReviewCard`; a game's reviews are `app/reviews/[gameId].tsx`; one review is `app/review/[id].tsx`. Never build another review list or card. Review likes are private (counts only for the author).
- **Replays** (000040): several reviews per game, one draft; a later review is a replay (server-set, `finished_on`). Your score is the score of your current review (newest, not counting an unpublished replay draft); older reviews keep theirs. Never assume one review per game: pick the newest (`created_at desc`) in SQL, and use `useMyReviewsForGame` + `resolveStudioTarget` (`src/utils/studioTarget.ts`) in the app. Mark as Replayed is `game_replays` (date + platform, no score). Replay count = `game_replays` + published replay reviews; plays = replays + 1.
- Backlog leaves when the game is rated or replayed, never just by starting it.
- **Rate Rush** (000055, Play tab): Star / Tier / Score Rush deal rounds of 10 from `rate_rush_pool` (IGDB's most PLAYED games, rebuilt weekly by `igdb-proxy` `popular`). Every move goes through `rate_rush_start` / `_answer` / `_undo` (security invoker): a rating is a normal quick rating, Didn't play is `rate_rush_skips` (6 months), Want to play is the Backlog. The crowd number is GamerCred's average once 5 other players rated it, else IGDB's (credit IGDB). Rate Rush cards and results show scores (a rating screen, not a game list). Rounds have a kind (000056): quick, daily (one set for everyone per UTC day from `rate_rush_daily_today()`, its crowd frozen for Guess the Crowd, whose targets stay hidden until guessed), theme (per-generation `rate_rush_theme_pool`, proxy `popular` + `generation`) and challenge (friends only, played in the sender's game). Shares are counts + covers only (Friends feed `rate_rush` items); taste twins honour `profiles.taste_twins_visible`. **Community games** (000057) are just lists (no second list system): any list of 1–100 games plays as kind `list` rounds, 10 cards at a time in `lists.rate_rush_game` (null = Star Rush), progress = answers across that list's rounds; games come from `private.rate_rush_list_game_ids` (smart lists from their saved result). Only public lists can be sent (`rate_rush_list_sends`) or posted (`rate_rush_list_posts`, creator only, caption filtered + ⚑ `rush_post`, both feeds as `rate_rush_list`). The list page stays score-free; scores show on `/play/results/[id]`, which names only the creator and the viewer's friends, and only for games the viewer has answered. Badges (000058, `rate_rush_badges`) are cosmetic, written only by the round-finished trigger. **Practice mode** (000059, `profiles.rate_rush_practice`, per answer in `rate_rush_round_items.practice`): the score stays in the round and never reaches `game_ratings`; it counts inside Rate Rush (results, friend match, challenge and community game side by side, badges, not dealt again) and nowhere else (profile, Stats, crowd, Trending, smart lists, taste twins, Backlog). Anything in Rate Rush that reads another player's score uses their latest answer's score when that was practice, else `game_ratings`. **Re-rate** (000061) is a Rate Rush round kind `re_rate` (ratings 30+ days old, old score hidden; every new answer keeps `prev_*`). **Higher or Lower, Guess the Friend, Year Guess** (000061) have their own tables, written only by security-definer functions that score server-side (`rate_rush_hol_*`, `_friend_*`, `_year_*`); players read their own rows; Guess the Friend reads only the friend's current `game_ratings` (never practice or history). Every crowd number is `rate_rush_crowd()` (IGDB until 5 GamerCred ratings). Haptics: `utils/haptics.ts`; the card flip is `useCardFlip` (a `style` transform, phones only, off with Reduce Motion).
- **Rating history** (000060, `rating_history`): one entry per game per UTC day, written only by the `game_ratings` trigger (no app writes); `game_ratings` stays the one active rating. Visibility is `profiles.rating_history_visibility` (private default / friends / public), enforced by RLS; current ratings stay public regardless. Same-day changes collapse, a change back to the previous score drops today's entry, and merges move it.
- **Library** (000052, `library_entries`): owned games, one row per game + platform; independent of ratings and Backlog (never share logic). Private by default (`profiles.library_visibility`); counts, previews and stats must go through RLS (`security invoker`), never leak a private Library. Exceptions to the list rules: Search cards carry the **+ Library** control, and the Library page shows the owner's rating.
- Remasters are never their own entries: one entry per game (`igdb-proxy/remasters.ts`).
- Smart lists: the SQL tier bands mirror `ratingRubric.ts` (test-enforced).
- Stats run in Postgres (`stats_*`); add stats as described in `src/components/stats/README.md`.

## Visual theme (RetroGamingPC)
An original early-2000s desktop game-client look: olive palette, beveled chrome, compact type. Never use third-party brand names, logos, icons, fonts or artwork in UI or code identifiers. Product names may appear only when referring to that real product (e.g. a "Steam Deck" device entry).
- Themes: Mega (`blue`, default), Chief (`olive`, the base), Super (`red`), Pika (`yellow`), Peach (`pink`), and the light theme Cloud (`white`, 000045; label in `THEME_LABELS`). Source of truth: `src/constants/themePalettes.json`, generated by `scripts/generate-theme-palettes.py` (edit the script, not the JSON).
- Surfaces (`retrogamingpc-dark`, `-card`, `-panel`, `-button`, `-accent`, `-button-border`, `-bevel-light`, `-bevel-dark`) are near-black and tinted in the dark themes, white/silver in the light one. `-highlight` / `-active` carry the theme colour.
- Never hard-code a colour that sits on a theme surface: use `useThemeColors()` / the tokens. Status tokens `error`, `save-text`, `cancel-text`, `navigate-text`, `like`, `gold` (a full 5/5 and the perfect S) are darker in the light theme. Faint row lines: `useDividerColor()`.
- Text tokens (`-text-bright`, `-text`, `-text-muted`, `-ink`) are neutral grey: one set for the dark themes, dark text for the light theme. Never colour text with a theme token; links are `text-bright` + underline.
- Contrast (enforced by `src/utils/__tests__/themes.test.ts`): text ≥ 7:1, muted ≥ 4.5:1 on every surface.
- Action button faces, fixed in every theme (`src/constants/actionColors.ts`, contrast-tested). Use the matching `RetroGamingPCButton` variant:
  - `save` (green): save, publish, update, confirm, accept, log in / register.
  - `cancel` (red): cancel, close, exit, decline, sign out; also title-bar ✕ and small ✕ controls.
  - `danger` (deep red + ⚠): delete, remove, discard.
  - `create` (green): start or add something.
  - `navigate` (blue): go somewhere.
  - `default` / `primary` (themed): everything else.
  - Status colours use the same hues: errors red, info blue, success green; badges Published solid green, Draft green outline, Now Playing blue.
- Bevels: lighter `border-t` / `border-l`, darker `border-b` / `border-r` (the shared classes soften the dark edge to 60% and round corners slightly). Depth: `useSoftShadow()` as a `style`, never `shadow-*` classes. Type: the device's standard sans-serif (`font-mono` = same font with tabular numbers), 14px body on desktop (`tailwind.config.js`).
- Icons: `@expo/vector-icons` (`MaterialCommunityIcons`, `Feather`).

## Code rules
- **No `.js` / `.jsx` source files** (config files excepted). UI in `.tsx`, everything else in `.ts`. Strict TypeScript, no unhandled `any`.
- Stack: Expo managed + Expo Router, TanStack Query v5, Zustand, Supabase JS, NativeWind v4, Zod.
- Folders: `app/` routes only · `src/components` · `src/services` (Supabase + Edge Function wrappers) · `src/hooks` (TanStack Query) · `src/types` (incl. `database.types.ts`, hand-maintained) · `src/utils` · `supabase/functions` · `supabase/migrations`.
- Every query key comes from `src/utils/queryKeys.ts`.
- NativeWind: `global.css` at the root (imported in `app/_layout.tsx`), plus `nativewind-env.d.ts`.
- Checks: `npm run check` (typecheck + lint + Jest) and `npm run test:sql [-- <file filter>]`.

## Backend rules
- The client never calls IGDB or Twitch directly; game, company and creator search goes through the `igdb-proxy` Edge Function, cached in `igdb_cache` (`cache_key`, `data` JSONB, `updated_at`).
- Credit data sources in plain text (no logos): `IgdbAttribution` on game, studio and game/studio search pages; a RAWG link wherever RAWG data shows (`RawgAttribution`, PC requirements).
- Edge Functions return `{ success: boolean, data?: T, error?: string }`; env types live in `src/types/env.d.ts`.
- Migrations include indexes for `reviews`, `favorites`, `igdb_cache`, `now_playing`, `user_platforms`, `user_favorites`, and `friendships(user_id, friend_id, status)`. Never edit a migration that has been pushed.

## Security rules
- Session storage: `expo-secure-store`. Root error boundary: `app/+error.tsx`. Typed routes are on in `app.json`.
- Every new table enables RLS with explicit policies. SELECT policies are `to authenticated` (never `public` / anon).
- New security-definer functions: `revoke execute … from public, anon`, then grant to `authenticated` (or to nobody, for service-role helpers).
- Policy speed (000031): never call a helper per row. Hide blocked players with `not (col = any ((select private.hidden_user_ids())::uuid[]))`; never expose that helper in `public`. Wrap `is_guest()` / `is_app_admin()` / `auth.uid()` as `(select …)`.
- Zod for all user input. Text other players can read must pass `containsObjectionable`, and every new public text column gets the `reject_objectionable` trigger. Keep `supabase/tests/fixtures/objectionable_samples.json` passing in both filters; the database must never block what the app allows.
- `created_at` / `updated_at` / `published_at` are stamped by triggers (000036); new tables whose times order feeds need the same.
- Guests (000027) are read-only. Wrap new write actions in `MembersOnly`, and give new user-writable tables the restrictive `members insert/update/delete` policies. Sign-in, sign-up and guest sessions pass a Turnstile token (`HumanCheck`).
- Public content needs a ⚑ Report entry point (`ReportLink`, a `content_reports` target) and a restrictive `<table>: hide blocked` select policy.
- Profile pictures are screened by the `avatar` Edge Function (Vision SafeSearch, JPEG only, 1 per hour). Only that function writes `avatars` or `profiles.avatar_url`.
- `igdb-proxy` needs a signed-in user and is rate limited (`take_rate_limit`).
- Admin powers need `is_app_admin()`: an aal2 session plus an owner-approved authenticator (000025, 000037; `_shared/admin-auth.ts` in Edge Functions). Log each admin action with `log_admin_action`.
- Names (000038): `username` is the PERMANENT name (locked, the only thing search matches); `display_name` changes once a day. Show any player's name with `UserName` / `useShownName`, never `username` alone. Name lists live in `supabase/name-rules/*.txt`; regenerate them with `scripts/generate-name-rules.py <new migration>`. The app asks `check_name`; the lists never ship in the app.
- Account deletion is the `account` Edge Function; new user tables cascade from `profiles` / `auth.users`.
- Contact, terms and the Privacy Policy live in `src/constants/legal.ts` (`/terms`, `/privacy`, both public; Settings → About). Bump `TERMS_VERSION` / `PRIVACY_VERSION` when they change; update the Privacy Policy whenever the app collects something new or adds a service provider.
- Open-source licenses (Settings → About, `/licenses`): run `npm run licenses` after adding or upgrading dependencies (test-enforced). New native-only Android libraries go in `NATIVE_LIBRARIES` in `scripts/generate-licenses.ts`.

## Monetization rules (after alpha)
- Never pay-to-rank: payments, supporters or affiliates never affect rankings, Popular, feed order, the Gamer Cred score or smart lists. Supporter perks are cosmetic only.
- Payment links are web-only (`Platform.OS === 'web'`); no external payment links in the iOS or Android apps.
- Where to buy: store names as plain text (no logos), filtered to the game's platforms, region from the device locale with a Settings override (never location permission). Show a "may earn a commission" note when affiliate codes are present.
- No popups, interstitials, autoplay or nags, and never in the review writer, Settings or dialogs.
