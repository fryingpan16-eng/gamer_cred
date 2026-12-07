# GamerCred — Project Status

The one list of next steps and to-dos. Claude reads this instead of re-deriving status, updates it when work lands, and reminds you of open items.

_Last updated: 2026-12-07_

## Tech stack
- Expo + React Native + Expo Router, TypeScript (strict); iOS, Android, web
- TanStack Query v5, Zustand, Zod; NativeWind v4 (RetroGamingPC theme)
- Supabase: Postgres + RLS, Edge Functions (igdb-proxy, avatar, account)
- Tests: Jest (app), Deno + PGlite (SQL migrations)

## Key entry points
- `app/(tabs)/` — Home, Search, Post (Review Studio), Stats, Profile
- `app/game/[id].tsx`, `app/review/[id].tsx`, `app/reviews/[gameId].tsx`
- `src/services/` (Supabase calls) · `src/hooks/` (queries) · `src/utils/queryKeys.ts`
- `supabase/migrations/` (000001–000061) · `supabase/tests/` · `supabase/name-rules/`

## Completed
- Auth, search, Review Studio, profiles, game and studio pages, feeds, trending, friends
- Quick ratings (one score per game), ratings spreadsheet, Now Playing, backlog, ♥ likes (games + reviews)
- Lists and admin smart lists; Stats tab (Postgres `stats_*`)
- Safety: blocking, reports, moderation, picture screening, guests, admin two-step + approved authenticator
- Security/privacy/performance hardening (000036–000037)
- Permanent + display names, name rules, gold official badge, admin name reset (000038–000039, 000041)
- Replays: Mark as Replayed, replay reviews, play counts, Stats → Replays (000040)
- Other versions (Director's Cut…) fold into their original like remasters; Persona re-releases stay separate; saved data moves over (000042)
- Review comments: flat thread with @replies, filtered like reviews, 60/hour, edit own ("edited"), private ♥, ⚑ report → admin removal, 💬 count on ReviewCard (000043); edits limited to 30/hour (000046)
- Light theme (colours only, Wii/3DS-inspired white + silver + sky blue): shown as "Cloud" (id `white`); status colours (errors, likes, gold) now follow the theme (000045)
- How long to beat (IGDB `game_time_to_beats`): "To beat: ~12h main story" in the game page header; Main story / Main + extras / Completionist in Game Details
- Settings → About: version, Terms, Privacy Policy (`/privacy`, public), Open-source licenses (`/licenses`, from `npm run licenses`), data credits. Terms now mention Cloudflare Turnstile (TERMS_VERSION 2026-11-10: everyone re-accepts once)
- IGDB credit: "Game data from IGDB · View on IGDB ↗" at the foot of game pages; studio pages and Search credit IGDB too
- Audit 2026-11-10 (000047): hourly caps on new reviews (30), lists (20), reports (30), friend requests (60); `game_merges` reads need a session; ratings/list pages and friendship queries reject non-UUID ids
- Spoiler reviews (000049): "Contains spoilers" tick box in the Review Studio; cards cover the text for other players, the review page shows it with a ⚠ Spoilers badge
- Audit pass 2 (000048): report indexes (faster account deletion), blocked authors' reviews left out of like/comment info; edited reviews refresh on Back; cancelled friend requests and uneditable comments now say so
- Now Playing: tapping a filled cover opens the game page; Change game is in the slot's ⋯ menu
- Bigger type (14px body on desktop, +10% on phones) in the device's standard sans-serif; `font-mono` = same font with tabular numbers. Game page cache (incl. time to beat) now 14 days
- Modernised chrome, step 1 (all themes): small rounded corners, a softer 1px bevel (dark edge at 60%), soft drop shadows (`useSoftShadow`: buttons, cards, panels, dialogs, toasts, desktop window), roomier cards/panels/dialogs; Cloud's sunken fields and raised buttons now show every edge
- App owner (000050): one admin is the owner; admins can't remove each other's accounts, nobody removes the owner's, and the owner can take an admin's role away without deleting the account (profile → ⋯ → Remove Admin Role)
- Console generations (000051): a badge in the top-right of the game page's main card ("Console Gen 6", or "PC · 2016" / "Arcade" / "Mobile" with the release year, over "Top 50 ›") from where the game first launched (a console beats PC on a shared launch, the oldest console wins; Switch = Gen 8; old computers and browser games = PC; remasters show the original's generation, remakes their own). Halo on the corner = the game's place in its Top 50 (from last night's list; 000054 cut the lists from 250). Tap opens the list; long-press (hover on web) shows details ("Remastered for Gen 8", "Remake of a Gen 1 game"). Twelve "Top 50" smart lists seeded for the app owner (games + remakes, rating bar measured inside each generation); smart lists can filter by generation. Stats → Games by Generation and Scores by Generation. Platform table: `public.platform_generations` (one row per IGDB platform)
- Library (000052): games you own, one copy per platform with optional Physical / Digital; private by default (🔒 / 🔓 on the Library page, profile card and Settings → Privacy; private = no rows, counts or preview for anyone else). + Library on game pages and Search results (platforms limited to the game's IGDB platforms), + Add games multi-add (one platform for a batch, then tap games), Library page with title search, platform / generation (of the owned platform) / format filters and date / title / year sort, owner's rating on each game. Separate from ratings and Backlog. Privacy Policy updated (PRIVACY_VERSION 2026-11-25)
- Rate Rush phase 1 (000055, built 2026-12-07; not deployed yet): Play tab (Stats moved to Profile → `/stats`), pinned Home card (✕ / Settings → Rate Rush), Star / Tier / Score Rush rounds of 10 from IGDB's 1,000 most played games (`igdb-proxy` `popular`, weekly), Didn't play (6 months) / Want to play (Backlog) / Undo / Game page / Write a review, played-on from your platforms, crowd reveal + 🌶 hot takes + friends' scores, results with Friend Match. Privacy Policy updated (PRIVACY_VERSION 2026-12-07)
- Rate Rush phase 2 (000056, built 2026-12-07; not deployed yet): Daily Round (same 10 for everyone, midnight UTC, once in any game, Keep a rating you had), Guess the Crowd (frozen targets hidden until guessed, 100 points a game, friends' board after you play), themed rounds by generation (per-generation lists via `igdb-proxy` `popular` + `generation`), ⚔ challenges (friends only, same game, side by side), taste twins (+ Settings → Privacy switch), Share to Friends (counts + covers in the Friends feed). Home card shows the Daily and challenges waiting. Privacy Policy updated
- Rate Rush phase 3 (000057, built 2026-12-07; not deployed yet): community games on Lists: ▶ Play in Rate Rush on any list of 1–100 games (smart lists too), 10 cards at a time with progress kept, Rate Rush game setting in the list editor (too-long note), Play → Community games (Create, games from friends, New / Popular / search), Send to friends (public lists), Post to feed with a filtered caption (⚑ Report `rush_post`, 5/hour, both feeds), results screen (players, averages, most divisive, side by side with creator + friends). Privacy Policy updated
- Rate Rush phase 4 (000058, built 2026-12-07; not deployed yet): cosmetic badges (Century, Generation Sweep, Completionist, Harsh Critic / Softie) on profiles + a badge case in Play; phones: haptic taps (`expo-haptics`, licenses regenerated) and a card flip (off with Reduce Motion)
- Rate Rush phase 5 (000059, built 2026-12-07; not deployed yet): practice mode. "Save my Rate Rush ratings to my profile" (Play tab + Settings → Rate Rush, on by default); practice scores stay in Rate Rush (results, friend match, challenge + community game side by side, badges; not dealt again) and never reach your ratings, Stats, crowd numbers, Trending, smart lists, taste twins or Backlog. Practice badge on cards and results; Played on hidden in practice. Privacy Policy updated
- Rating history (000060, built 2026-12-07; not deployed yet): every score kept (one per game per day, latest = your rating; trigger-written, existing ratings seeded), "Your history" on game pages, Stats → Taste Over Time, "Changed their mind" on profiles; Settings → Privacy → Who can see my rating history (Only me default / Friends / Everyone). Privacy Policy updated
- Play games (000061, built 2026-12-07; not deployed yet): Re-rate (ratings 30+ days old, old score hidden, then and now + consistency, Keep the old score), Higher or Lower (crowd score runs, friends' best today/ever), Guess the Friend (a friend's current ratings, ½–5 stars), Year Guess (release year or console generation). Crowd = IGDB until 5 GamerCred ratings, then GamerCred's average
- IGDB cache: service-role only, purge keeps 60 days to match the outage fallback (000044); game records saved on the device for instant covers

## Your to-do list (only you can do these)
- [ ] Rate Rush phases 1–5, rating history and the new games: push migrations 000055–000061 (`! npx supabase db push`, together with 000053 + 000054), then redeploy the proxy (`! npx supabase functions deploy igdb-proxy`). The first Play visit builds the pool from IGDB (a few seconds), and the first themed round of each generation builds that generation's list. Then restart Expo (`npx expo start --tunnel ngrok -c`; phase 4 added `expo-haptics`, so Expo Go needs the restart) and try a round on phone + desktop, a community game (▶ Play on a list, Send to friends, Post to feed), practice mode (untick the switch on the Play tab, rate a card, check your profile is unchanged), Higher or Lower, Year Guess, Guess the Friend (needs a friend with ratings), rating history (change a game's score on a later day, see "Your history" and Stats → Taste Over Time) and the flip + haptics on a phone. Re-rate only has games once ratings are 30 days old.
- [ ] Generations: push migrations 000053 + 000054 (`! npx supabase db push`): list descriptions, and the lists become Top 50. No function redeploy needed.
- [ ] Generations: check the IGDB platform ids once: `! cd supabase/functions/igdb-proxy && IGDB_CLIENT_ID=... IGDB_CLIENT_SECRET=... node tools/platform-generations-verify.mjs` and tell Claude about any line marked `!! NOT ON IGDB` or with the wrong name
- [ ] Phones (Expo Go): restart `npx expo start -c` and reload Expo Go to get comments + on-device game records
- [ ] Admin: Settings → Admin Security → set up, THEN approve the authenticator in the SQL Editor (README → Admins). Unlocks admin tools and the badge.
- [ ] Guest browsing, in this order: (1) Supabase → allow anonymous sign-ins; (2) Cloudflare Turnstile widget → `EXPO_PUBLIC_TURNSTILE_SITE_KEY` in `.env`; (3) LAST: Supabase CAPTCHA with the secret (earlier breaks every login)
- [ ] Supabase Auth: minimum password length 8+, leaked-password protection on
- [ ] Dev environment: replace the WSL setup with a Docker one (Docker Desktop + WSL integration, a dev container for the project). Then Claude can run Supabase locally (`npx supabase start`, IGDB keys in `supabase/functions/.env`) and add `npm run e2e` (Playwright) for the signed-in screens like Rate Rush, without touching the live database
- [ ] Ko-fi page (when monetization starts); tell Claude your country for "Where to buy"

## Alpha launch: web + Android APK together (next)
Done: migration 000049 pushed and `igdb-proxy` (14-day game page cache) redeployed 2026-11-15; `eas.json` (`preview` = APK for friends, `production` = Play AAB), app name GamerCred, dark splash + placeholder pixel "GC" icon; profile pictures limited to 1 check per hour; `igdb-proxy` (how long to beat) and `avatar` deployed 2026-11-10.
- [ ] You: review the Privacy Policy and Terms drafts (`src/constants/legal.ts`, also at `/privacy` and `/terms`); the Privacy Policy names Resend for email, so tell Claude if you pick another provider
- [ ] You: app logo (1024×1024 master; Claude makes the sizes) — placeholder is fine until then
- [ ] You: choose the permanent Android package name (e.g. `com.<you>.gamercred`); Claude adds it to `app.json`
- [ ] You: Expo account, then `! npx eas-cli login`; Claude runs `eas init` and stores `EXPO_PUBLIC_SUPABASE_URL` / `_ANON_KEY` as EAS env vars (`.env` never reaches builds)
- [ ] You: Google Vision key for picture checks (Cloud Vision API enabled, key restricted to it, budget alert), then `! npx supabase secrets set GOOGLE_VISION_API_KEY=...`. Without it every picture waits for admin review.
- [ ] You: custom SMTP (Resend) — Supabase's built-in email only reaches project members
- [ ] You: Supabase → Auth → URL Configuration → add `gamercred://auth/callback` and the web address's `/auth/callback`; set Site URL to the web address
- [ ] Claude + you: host the web build on the Cloudflare subdomain
- [ ] Claude: `eas build -p android --profile preview` → share the APK link and the web link the same day (friends allow "install unknown apps")

## Before alpha
- Visual check of Rate Rush on phone + desktop: Play menu, a round in each game, the reveal, results, the Home card; drag the Score Rush slider on a real phone (inside a scrolling page). Phase 2: the Daily in one game then another, Guess the Crowd to the end, a Gen 3 and a PC themed round, a challenge both ways with a second account, Share to Friends showing in the other account's Friends feed, taste twins
- Visual check of the light theme on every screen (phone + desktop)
- Visual check of the modernised chrome on signed-in screens and on a real phone (Expo Go): shadows and rounded bevels (only Sign In was checked, in all 6 themes on web)
- Visual check of the bigger text on every screen (phone + desktop): nothing cut off or crowded (game page already checked in code)
- Visual check of the Library: game page button row (6 buttons on phones), + Library on Search cards (title room), the Library page filters on a narrow phone, and the multi-add picker's platform header (picker list gets shorter)
- Visual check of the replay screens and the review page (action bar, ⋯ menus, comments), profile, list, friends and Now Playing ⋯ on phone and desktop

## Before closed testing (Google Play beta)
Needs the alpha list above, plus:
- Claude: `eas.json`, AAB build, `android.package` (permanent; choose the name first), confirm target API 36+
- Privacy policy public URL: `https://<web address>/privacy` once the web build is hosted
- You: Play developer account ($25; personal or organization)
- You: Data safety, content rating, target audience and app access forms; test login for Google that gets past email confirmation and CAPTCHA
- You: store listing (icon, feature graphic, screenshots, descriptions)
- Test Turnstile and the Supabase CAPTCHA on a real Android build

## Before store submission
- Personal account: 12+ testers opted in for 14 straight days, then apply for production (recruit extras)
- Publish the privacy policy; have the Terms reviewed
- Hosted web build so `/delete-account` has a public URL (Google Play)
- Reports handled within 24 hours

## Still open
- Decide how standalone expansions are grouped
- Ratings don't appear in the activity feed (reviews, likes, replays do)
- Trending posts rank by game popularity, not review likes
- "Add to list" button on game pages (today: added from the list page)
- Modernise step 2 (maybe): more breathing room screen by screen, bigger covers; then retro accents (pixel score badges, subtle desktop backdrop)
- Comments: players can't delete their own (only edit); add "Delete own" if testers ask

## Play: Rate Rush game (decided 2026-12-07; all phases built)
A game for rating a big backlog fast: random popular games, 10 at a time, with social extras.

**The Play menu: four games**
- **Star Rush:** stars, ½ to 5; quick taps.
- **Tier Rush:** tier chips, one card at a time. On purpose not a tier-list board: each game is rated on its own, without seeing the others.
- **Score Rush:** 1–100 with a slider + big −/+ buttons, then Rate (no keyboard).
- **Guess the Crowd:** the daily set of 10 games; guess the community average on a star scale (½ steps), scored by closeness; friends' leaderboard for the day, shown after you play. Each game's crowd number is frozen when the daily set is made, so everyone guesses the same target.
- The three rating games share one pool, skips and Backlog rules: a game rated in any of them is done in all three. Ratings convert between scales, so results and friend match compare across games.

**Navigation**
- Play tab replaces Stats: Home, Search, Play, Post, Profile (phone bottom bar + desktop sidebar). Stats moves into Profile as its own section; `/stats` links redirect there.
- Pinned Home card above the Community / Friends / Lists bar: Daily Round ready, challenges waiting, Play button. ✕ hides it, Settings brings it back. Guests get the members-only prompt.

**The pool**
- IGDB's top 1,000 by "Played" popularity (not rating), through `igdb-proxy`, cached for a week. Remasters merged, `game_overrides` respected. Later: switch to GamerCred's own rating counts once there are enough players.
- Next card: skips games you've rated or reviewed, games in your Backlog and games skipped in the last 6 months; leans toward the most popular first.

**A round (10 cards)**
- The scale comes from the game you picked (Star / Tier / Score Rush). Saved as normal quick ratings (`game_ratings`), counted everywhere, Trending included.
- Played on: the first of the game's platforms that's also in your profile platforms, else its first release platform; small picker to change it.
- Buttons: Didn't play (back after 6 months; reset in Settings), Want to play (adds to Backlog), Undo (back one card), Game page, Write a review (opens the Review Studio via `resolveStudioTarget`).
- After rating: crowd average with 🌶 Hot take when far off, plus friends' scores for the game (tap → their review).
- Results: your ratings, hot takes, skips, friend match % and biggest disagreement; Challenge a friend, Share to Friends, Play another round. Leaving mid-round resumes it.

**Rounds inside each rating game**
- Quick Round (random from the pool).
- Daily Round: one set of 10 for everyone each day (the same set Guess the Crowd uses). You play it once, in whichever of the three rating games you like.
- Themed rounds: one console generation (Gen 3 … Gen 9, PC) from the generation data, with a per-generation popularity list so old generations don't run dry.

**Social**
- Challenge a friend: send your round's 10 games; it waits in their Play hub and Home card (no push); they play it in the same game you sent it from; side-by-side results.
- Taste twins: players whose ratings match yours most, with Add friend; blocked players hidden.
- Share to Friends: opt-in round summary in the Friends feed (no free text). Single ratings still never appear in feeds.

**Community games (built on Lists)**
- Any list with up to 100 games gets **▶ Play in Rate Rush** (lists allow 250 and smart lists 500; longer ones can't be played, and the list editor says so). Existing lists, including the generation Top 50s, are playable straight away. No second list system.
- **Play → Create** opens the normal list editor for a new list.
- The creator sets which game it's played in (Star / Tier / Score Rush): a new list setting. Lists without one play as Star Rush until the owner picks.
- Played 10 cards at a time with progress saved; results fill in as you go. Games you've already rated show your rating: Keep it or pick a new score.
- Send to friends: it waits in their Play hub and Home card, like a challenge. Everyone else finds it through the feed or Play → Community games (New / Popular / search). Public share links come with roadmap C. Only public lists can be sent or posted; private lists are for you to play.
- Post to feed (opt-in): a post in both Community and Friends ("Sam made a Rate Rush game: Best 90s shooters · 25 games · ▶ Play") with an optional short caption. The caption passes the word filters (`containsObjectionable` + `reject_objectionable` trigger), has ⚑ Report and hides blocked players; posts get an hourly cap.
- Results: totals for everyone (players, average for each game, most divisive game), plus side-by-side comparisons with the creator and your friends. Strangers' names are never listed.
- The list page itself stays score-free (list rule in CLAUDE.md); scores only show on the results screen.

**Achievements and polish**
- Cosmetic profile badges: Century, Generation Sweep, Harsh Critic / Softie, Completionist.
- Phones: haptic taps + card-flip animation (`expo-haptics`; run `npm run licenses`; flip via `style` transforms, not classes).

**Backend and rules**
- Tables: skips, rounds + round items, daily rounds, challenges, shared rounds, achievements. RLS (`to authenticated` reads), members-only writes, blocked players hidden, cascade from `profiles`, rate limits on challenges and shares.
- Postgres functions: next cards, crowd + friend scores for a card, round results + friend match, taste twins, daily leaderboard, community game results (totals + you vs creator and friends).
- Lists get a "Rate Rush game" column; community game plays use the same rounds tables (with the list id); feed posts get their own table.
- Docs: CLAUDE.md (tab list; quick ratings now also made in Play, reviews still only in the Review Studio), `src/components/rating/README.md`, `src/components/stats/README.md` (Stats lives in Profile), Privacy Policy (skips, guesses, challenges; bump `PRIVACY_VERSION`).

**Phases** (each a labelled commit on main)
1. ✅ Core (built 2026-12-07): pool, Play tab + Stats into Profile, Home card, Star / Tier / Score Rush with Quick Rounds, card buttons, crowd reveal, friends' scores, results with friend match.
2. ✅ Social and modes (built 2026-12-07): Daily Round, Guess the Crowd + leaderboard, themed rounds, challenges, taste twins, Share to Friends.
3. ✅ Community games (built 2026-12-07): ▶ Play on lists, Play → Create, the game setting on lists, send to friends, Community games browser, feed posts with captions, results screen.
4. ✅ Polish (built 2026-12-07): achievements, haptics, card flip.
5. ✅ Practice mode (built 2026-12-07): play without changing your ratings (Settings → Rate Rush / Play tab switch, on = saved, the default).
6. ✅ Rating history + more games (built 2026-12-07, 000060–000061): rating history with a privacy setting; Re-rate, Higher or Lower, Guess the Friend, Year Guess.

**Decided (2026-12-07)**
- Names: tab **Play**, menu **Rate Rush** with four games: Star Rush, Tier Rush, Score Rush, Guess the Crowd
- Tier Rush is card by card (no tier-list board): each game is rated without seeing the others
- One Daily Round a day, played once in any of the three rating games; Guess the Crowd is its own game on the same daily set
- Daily Round resets at midnight UTC: everyone gets the same round at the same moment
- "The crowd": GamerCred's average once a game has 5+ ratings, IGDB's community score until then (credited to IGDB)
- Daily Round games you've already rated: the card shows your rating; Keep it or pick a new score
- Settings → Privacy: "Show me in taste twins" (on by default)
- Score Rush (1–100): slider + big −/+ buttons, then Rate (no keyboard); the game page keeps its typed field
- Backlog games are left out of the pool
- Rating history: every score kept, latest active; private by default, Friends / Everyone in Settings → Privacy. Re-rate after 30 days. Games use the crowd number (IGDB until 5 GamerCred ratings, then GamerCred's average)
- Practice mode: ratings are saved by default; a switch keeps Rate Rush scores out of your profile. Practice scores count inside Rate Rush (results, challenges, community games, badges) and nowhere else
- Community games are built on Lists (up to 100 games playable); the creator sets the game; posts go to both feeds with an optional caption; results show totals to everyone and side-by-side only with the creator and your friends

**Later (not chosen this time):** daily streak, pool progress with milestones, This or That (pick the better of two games you've rated); from the 2026-12-07 brainstorm: Bracket, Top 5 Draft, Sort It, Tier Sweep, Whose Take?, Defend Your Take, Weekly Crowd Pick, Taste Duel.

## After alpha (planned)
- **Where to buy:** plain-text store chips filtered to the game's platforms; locale region with a Settings override; affiliate codes later with a "may earn a commission" note
- **Support:** web-only Ko-fi "Buy the dev a tea"; cosmetic supporter tier (badge, card trim, themes, banner); never pay-to-rank
- Tasteful "Sponsored" feed cards only at real scale
- **Steam library import** (decided 2026-11-25: after alpha; roadmap B). The Library (000052) is ready for it: `library_entries.source` = 'steam', and server-side writes skip the hourly cap.
  - Ownership check: Steam OpenID sign-in → SteamID, through a new Edge Function (never trust a typed SteamID)
  - Matching: Steam app id → IGDB game via IGDB `external_games` (through `igdb-proxy`, rate limited); skip DLC, soundtracks, tools and editions; fold remasters/versions into their original; platform = PC (Windows)
  - The player's Steam profile must have game details set to public (not the default): explain this in the import screen
  - Import screen: preview the matched games, untick any you don't want, re-import without duplicates (upsert on user + game + platform)
  - You: Steam Web API key (`npx supabase secrets set ...`), read Valve's API terms; credit Steam in plain text, no logos
  - Privacy Policy: add Valve/Steam as a provider and bump PRIVACY_VERSION
  - Signal to move it earlier: alpha testers find adding big PC collections by hand too slow

## Roadmap after alpha (reshuffle freely)
- **A — learn and polish:** tester feedback; crash reporting + privacy-friendly analytics; notifications (friend requests, likes, featured lists); "Download my data"
- **B — core gaming:** Played / Dropped statuses; play diary (start date, hours; replays done); Steam library import; SQL recommendations; Year in review
- **C — growth:** shareable image cards; public share pages; release calendar + "Notify me"; series, platform and creator pages
- **D — store launch:** EAS builds (Android APK, then TestFlight); push notifications; store listings; store payments
- **E — community depth:** follow critics; comment notifications; achievements; moderation tooling (search, suspensions, appeals, spam flags)
- **Ongoing:** precomputed stats, keyset paging, image caching; accessibility and translations; optional weekly digest

## To do later (your list)
_Add items here yourself, or tell Claude "remind me to … later" / "add … to the to-do list". Claude adds them here (dated) and reminds you._
- [ ] Switch `src/types/database.types.ts` to generated types (`npx supabase gen types`) once the schema settles, around alpha; keep a small override layer for exact shapes such as feed `kind` (added 2026-11-04)
