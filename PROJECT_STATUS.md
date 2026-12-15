# GamerCred — Project Status

The one list of next steps and to-dos. Claude reads this instead of re-deriving status, updates it when work lands, and reminds you of open items.

_Last updated: 2026-12-11_

## Tech stack
- Expo + React Native + Expo Router, TypeScript (strict); iOS, Android, web
- TanStack Query v5, Zustand, Zod; NativeWind v4 (RetroGamingPC theme)
- Supabase: Postgres + RLS, Edge Functions (igdb-proxy, avatar, account)
- Tests: Jest (app), Deno + PGlite (SQL migrations)

## Key entry points
- `app/(tabs)/` — Home, Search, Post (Review Studio), Stats, Profile
- `app/game/[id].tsx`, `app/review/[id].tsx`, `app/reviews/[gameId].tsx`
- `src/services/` (Supabase calls) · `src/hooks/` (queries) · `src/utils/queryKeys.ts`
- `supabase/migrations/` (000001–000069) · `supabase/tests/` · `supabase/name-rules/` · `supabase/awards/` · `supabase/industry/`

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
- Rate Rush phase 1 (000055, built and deployed 2026-12-07): Play tab (Stats moved to Profile → `/stats`), pinned Home card (✕ / Settings → Rate Rush), Star / Tier / Score Rush rounds of 10 from IGDB's 1,000 most played games (`igdb-proxy` `popular`, weekly), Didn't play (6 months) / Want to play (Backlog) / Undo / Game page / Write a review, played-on from your platforms, crowd reveal + 🌶 hot takes + friends' scores, results with Friend Match. Privacy Policy updated (PRIVACY_VERSION 2026-12-07)
- Rate Rush phase 2 (000056, built and deployed 2026-12-07): Daily Round (same 10 for everyone, midnight UTC, once in any game, Keep a rating you had), Guess the Crowd (frozen targets hidden until guessed, 100 points a game, friends' board after you play), themed rounds by generation (per-generation lists via `igdb-proxy` `popular` + `generation`), ⚔ challenges (friends only, same game, side by side), taste twins (+ Settings → Privacy switch), Share to Friends (counts + covers in the Friends feed). Home card shows the Daily and challenges waiting. Privacy Policy updated
- Rate Rush phase 3 (000057, built and deployed 2026-12-07): community games on Lists: ▶ Play in Rate Rush on any list of 1–100 games (smart lists too), 10 cards at a time with progress kept, Rate Rush game setting in the list editor (too-long note), Play → Community games (Create, games from friends, New / Popular / search), Send to friends (public lists), Post to feed with a filtered caption (⚑ Report `rush_post`, 5/hour, both feeds), results screen (players, averages, most divisive, side by side with creator + friends). Privacy Policy updated
- Rate Rush phase 4 (000058, built and deployed 2026-12-07): cosmetic badges (Century, Generation Sweep, Completionist, Harsh Critic / Softie) on profiles + a badge case in Play; phones: haptic taps (`expo-haptics`, licenses regenerated) and a card flip (off with Reduce Motion)
- Rate Rush phase 5 (000059, built and deployed 2026-12-07): practice mode. "Save my Rate Rush ratings to my profile" (Play tab + Settings → Rate Rush, on by default); practice scores stay in Rate Rush (results, friend match, challenge + community game side by side, badges; not dealt again) and never reach your ratings, Stats, crowd numbers, Trending, smart lists, taste twins or Backlog. Practice badge on cards and results; Played on hidden in practice. Privacy Policy updated
- Rating history (000060, built and deployed 2026-12-07): every score kept (one per game per day, latest = your rating; trigger-written, existing ratings seeded), "Your history" on game pages, Stats → Taste Over Time, "Changed their mind" on profiles; Settings → Privacy → Who can see my rating history (Only me default / Friends / Everyone). Privacy Policy updated
- Play games (000061, built and deployed 2026-12-07): Re-rate (ratings 30+ days old, old score hidden, then and now + consistency, Keep the old score), Higher or Lower (crowd score runs, friends' best today/ever), Guess the Friend (a friend's current ratings, ½–5 stars), Year Guess (release year or console generation). Crowd = IGDB until 5 GamerCred ratings, then GamerCred's average
- Quiz games (000062, built 2026-12-09; deployed 2026-12-11): Zoom Out, Studio Match, Platform Detective, Odd One Out, Timeline, Series Order on the Play tab (Quizzes panel, `/play/quiz/[kind]`). One server engine, answers hidden until you answer. igdb-proxy now saves each game's cover and IGDB series in `public.games` and rebuilds the pool once to fill them. Privacy Policy updated (2026-12-09)
- Industry quizzes (000066–000067, built 2026-12-10; deployed 2026-12-11): a new Industry panel on the Play tab with Who Owns Them Now?, Engine Room, Made Where?, First Out, Dev or Publisher, Best-Seller Showdown, Who Scored It? and Industry Mix, all on the quiz engine (`/play/quiz/[kind]`). igdb-proxy now also saves each game's engines, publishers and its developers' countries (filled for the pool at its next weekly rebuild; those four quizzes say "still arriving" until then). Owners (131 studios, Wikidata's current parent companies walked up to a known owner, checked by hand), 78 best-sellers (Wikipedia) and ~1,740 composer / director credits (Wikidata) are a generated migration: `python3 scripts/generate-industry.py fetch`, check the TSV diffs (owners most of all), then `python3 scripts/generate-industry.py sql <new migration>`
- Dropped games (000068, built 2026-12-10; deployed 2026-12-11): Now Playing ⋯ → Drop game (optional reason and how far, optional Backlog removal); a Dropped panel under Now Playing (Pick up, ✕) and on profiles, seen like Now Playing. Not in Stats yet. Privacy Policy revised the same day: dropped games, a "How we use your data" section, and "Ads, store links and your data" setting the rules for future Google ads, Premium and affiliate links (no ads today; GamerCred activity never used for ads; never sell personal data).
- Tier Rush has one S (the perfect S, 100, like 5★ in Star Rush), built 2026-12-12. Guess the Crowd guesses the tier instead of stars (000069, built 2026-12-12, deployed 2026-12-13): star guesses didn't fit crowd averages (nearly all land around 60–92) and the scoring disagreed with the stars shown. Now the crowd's average falls in a tier (rubric ranges, both S as one); the right tier is 100, one off 40, else 0; old guesses became their tier and kept their points. The crowd's tier is the most rated tier (the mode) once a game has 10 GamerCred ratings, ties to the tier nearest the average, then the higher one; else the average's tier. Game pages show the same as "Most rated S · 48% of ratings" above the tier histogram (from 10 ratings).
- Tier games (000070, deployed 2026-12-14): a Tier games panel at the top of the Play tab's games. **Tier Drop** (`/play/tier-drop`): put 8 games on an F–S tier list (tap a game, tap a tier; tap a placed game to move it), scored against the crowd's tiers (100 right, 40 one off, best 800). One Daily board a day for everyone with a friends' board, plus practice boards any time (never count). **Odd Tier Out** and **Tier Ladder** are quiz kinds (`odd_tier`, `ladder`) on the quiz engine: three games share a crowd tier, find the odd one (2+ tiers away in questions 1–5, one tier in 6–10); and 10 cards of Higher / Same / Lower by crowd tier (only the first starting tier shown up front). Crowd tier = 000069's (most rated from 10 GamerCred ratings, else the average's tier). Today's Daily games (Guess the Crowd's and Tier Drop's) never show up in practice boards or the tier quizzes. Privacy Policy updated (2026-12-14). Until launch every crowd tier comes from IGDB averages, which bunch in B / A / A+.
- Awards Night (000064–000065, built 2026-12-10; deployed 2026-12-11): its own Play game (tile in More games, `/play/awards`). Pick a ceremony of The Game Awards (2014–2026) or the Spike Video Game Awards (2003–2013) for up to 10 questions, one per category, ending on Game of the Year; or the All-time mix (any year, plus "which year did it win?"). Questions: spot the nominee (the others are well-known games from that year that weren't nominated), pick the winner, find the snub. 2,682 nominations from Wikipedia (each year's The Game Awards article; the Spike article), matched to IGDB by slug through Wikidata (Wikidata's own award data proved incomplete and was dropped); renamed categories share an `award` key; igdb-proxy's new `awards` action turns them into games on the first visit. Credited in plain text. Privacy Policy updated (2026-12-10). Each December: `python3 scripts/generate-awards.py fetch`, check the TSV diff, then `python3 scripts/generate-awards.py sql <new migration>`
- Play tab tidy-up (2026-12-07, app only): ▶ Play / Resume button on the Rate Rush panel (your rating scale's game), Home's pinned Rate Rush card and its setting removed, the Now Playing tab renamed **Quest Log** (the slots inside keep the name Now Playing), and the Daily no longer sticks on "isn't ready yet" when it was checked before the game pool was built. Rating (or Keep) moves straight to the next card, with a one-line "you vs crowd" strip for the card you just rated (Re-rate keeps its reveal step for Keep my old score). Fixed the phone card layout collapsing (title, slider and Rate button piled onto the buttons).
- IGDB cache: service-role only, purge keeps 60 days to match the outage fallback (000044); game records saved on the device for instant covers

## Your to-do list (only you can do these)
- [ ] Try the tier games (000070, deployed) on phone + desktop: Tier Drop's Daily and a practice board (the tap-to-place board, the results, the friends' board), Odd Tier Out and Tier Ladder.
- [ ] Guess the Crowd by tier is deployed (000069, 2026-12-13): try a Daily's Guess the Crowd on phone + desktop (tier chips, reveal badges, results list). The Most rated label needs a game with 10 GamerCred ratings, so it shows only after launch. Also try Tier Rush's single S.
- [ ] Test what was deployed 2026-12-11 (migrations 000062–000068 and igdb-proxy are live): The first Awards Night visit then matches the ~1,340 nominees to IGDB games (up to half a minute, once). Then play one ceremony and one mix on phone + desktop. The first Play visit afterwards rebuilds the game pool in the background (about a minute) so covers and series fill in; Series Order says "still arriving" until then. Then try each quiz on phone + desktop (Zoom Out's zoom, Platform Detective's multi-pick, the tap-to-order in Timeline / Series Order). Industry: Who Owns Them Now?, Best-Seller Showdown and Who Scored It? work at once; Engine Room, Made Where?, First Out and Dev or Publisher need the pool's next rebuild (weekly) to fill engines / publishers / countries. Play the Industry Mix on phone + desktop (Dev or Publisher's two rows of picks). Dropped: drop a Now Playing game (reasons, Backlog box), then Pick up from the Dropped panel, on phone + desktop.
- [ ] Rate Rush, rating history and the new games are live (migrations 000053–000061 pushed and igdb-proxy deployed 2026-12-07). Restart Expo (`npx expo start --tunnel ngrok -c`; `expo-haptics` is new, so Expo Go needs the restart) and try: a round on phone + desktop (the first Play visit builds the pool from IGDB, a few seconds), a community game (▶ Play on a list, Send to friends, Post to feed), practice mode (untick the switch on the Play tab, rate a card, check your profile is unchanged), Higher or Lower, Year Guess, Guess the Friend (needs a friend with ratings), rating history (change a game's score on a later day, see "Your history" and Stats → Taste Over Time) and the flip + haptics on a phone. Re-rate only has games once ratings are 30 days old.
- [ ] Generations: check the IGDB platform ids once: `! cd supabase/functions/igdb-proxy && IGDB_CLIENT_ID=... IGDB_CLIENT_SECRET=... node tools/platform-generations-verify.mjs` and tell Claude about any line marked `!! NOT ON IGDB` or with the wrong name
- [ ] Phones (Expo Go): restart `npx expo start -c` and reload Expo Go to get comments + on-device game records
- [ ] Admin: Settings → Admin Security → set up, THEN approve the authenticator in the SQL Editor (README → Admins). Unlocks admin tools and the badge.
- [ ] Guest browsing, in this order: (1) Supabase → allow anonymous sign-ins; (2) Cloudflare Turnstile widget → `EXPO_PUBLIC_TURNSTILE_SITE_KEY` in `.env`; (3) LAST: Supabase CAPTCHA with the secret (earlier breaks every login)
- [ ] Supabase Auth: minimum password length 8+, leaked-password protection on
- [ ] Dev environment: replace the WSL setup with a Docker one (Docker Desktop + WSL integration, a dev container for the project). Then Claude can run Supabase locally (`npx supabase start`, IGDB keys in `supabase/functions/.env`) and add `npm run e2e` (Playwright) for the signed-in screens like Rate Rush, without touching the live database
- [ ] When monetization starts: Ko-fi page (until Premium), Google AdSense / AdMob accounts and a Google-certified consent banner, App Store / Google Play subscription setup for Premium; tell Claude your country for "Where to buy"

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
- Visual check of Rate Rush on phone + desktop: Play menu, a round in each game, the reveal, results; drag the Score Rush slider on a real phone (inside a scrolling page). Phase 2: the Daily in one game then another, Guess the Crowd to the end, a Gen 3 and a PC themed round, a challenge both ways with a second account, Share to Friends showing in the other account's Friends feed, taste twins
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
- **Guess the Crowd:** the daily set of 10 games; guess the crowd's tier (most rated tier from 10 GamerCred ratings, else the average's), 100 right / 40 one off; friends' leaderboard for the day, shown after you play. Each game's crowd number is frozen when the daily set is made, so everyone guesses the same target.
- The three rating games share one pool, skips and Backlog rules: a game rated in any of them is done in all three. Ratings convert between scales, so results and friend match compare across games.

**Navigation**
- Play tab replaces Stats: Home, Search, Play, Post, Profile (phone bottom bar + desktop sidebar). Stats moves into Profile as its own section; `/stats` links redirect there.
- ~~Pinned Home card~~ removed 2026-12-07: Rate Rush has its own Play tab (▶ Play on the Rate Rush panel). `profiles.rate_rush_card_hidden` is unused.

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
- Challenge a friend: send your round's 10 games; it waits in their Play hub (no push); they play it in the same game you sent it from; side-by-side results.
- Taste twins: players whose ratings match yours most, with Add friend; blocked players hidden.
- Share to Friends: opt-in round summary in the Friends feed (no free text). Single ratings still never appear in feeds.

**Community games (built on Lists)**
- Any list with up to 100 games gets **▶ Play in Rate Rush** (lists allow 250 and smart lists 500; longer ones can't be played, and the list editor says so). Existing lists, including the generation Top 50s, are playable straight away. No second list system.
- **Play → Create** opens the normal list editor for a new list.
- The creator sets which game it's played in (Star / Tier / Score Rush): a new list setting. Lists without one play as Star Rush until the owner picks.
- Played 10 cards at a time with progress saved; results fill in as you go. Games you've already rated show your rating: Keep it or pick a new score.
- Send to friends: it waits in their Play hub, like a challenge. Everyone else finds it through the feed or Play → Community games (New / Popular / search). Public share links come with roadmap C. Only public lists can be sent or posted; private lists are for you to play.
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

## Possible adds (ideas to bring back later)

**Quiz games from public data** (brainstorm 2026-12-09, nothing decided). Every quiz credits its source in plain text, and answers stay on the server until you guess (like Year Guess).

From IGDB (already fetched through `igdb-proxy`):
1. ✅ Zoom Out (built 2026-12-09): a cover starts zoomed into a corner and zooms out step by step; fewer steps, more points.
2. Blur Reveal: a blurred screenshot or artwork sharpens over time.
3. ✅ Studio Match (built 2026-12-09): which studio made it? 4 choices, the wrong ones from the same genre and years.
4. ✅ Platform Detective (built 2026-12-09): which consoles did it launch on? Pick all that apply (uses generations).
5. Blurb Guess: IGDB's summary with the title, characters and studio blanked out; guess the game.
6. ✅ Odd One Out (built 2026-12-09): 4 games, 3 share a hidden link (studio, series, year, engine, theme); spot the odd one.
7. ✅ Timeline (built 2026-12-09): drag 5 games into release order (a harder Year Guess).
8. How Long to Beat?: guess the main-story length band (IGDB time-to-beat).
9. ✅ Series Order (built 2026-12-09): put a series' entries in order.
10. Character Line-up: a character portrait, pick the game (IGDB character data is patchy: popular games only).

From Steam's public data (PC only; needs Steam ↔ IGDB matching and a new proxy section):
11. Achievement Rarity: guess what % of players unlocked an achievement.
12. Player Peak: which of two games has more players right now (live Higher or Lower).
13. Review Split: guess a game's Steam review rating (Overwhelmingly Positive … Mixed).

From Wikidata (open licence, uneven coverage):
14. ✅ Who Composed It? → built as Who Scored It? (2026-12-10, 000066).
15. ✅ Sales Ladder → built as Best-Seller Showdown (2026-12-10, 000066): which of two sold more (Wikipedia's best-selling games and consoles).
16. ✅ Award Winners → built as Awards Night (2026-12-10, 000064): The Game Awards + Spike, nominees, winners, snubs and years.

From GamerCred's own data (once there are enough players):
17. Most Divisive: which game has the biggest gap between GamerCred players and IGDB?
18. Backlog Roulette: what % of players have this game in their Backlog?
19. Genre Taste Test: guess your own average score for a genre before Stats reveals it.

Built 2026-12-09: 1, 3, 4, 6, 7, 9 (migration 000062). Most shareable next: Achievement Rarity.

**Daily puzzles** (brainstorm 2026-12-10, still being thought through; nothing decided). One puzzle per UTC day for everyone (like `rate_rush_daily_today()`), scored on the server, in our own look and names (no copies of existing daily games):
1. Mystery Game: guess today's game in 6 tries; each guess shows year higher or lower, plus whether genre, platform, studio, engine, series and owner match.
2. Four Shelves: 16 games into 4 hidden groups of four (composer, engine, owner, year…), 4 mistakes allowed, easy to sneaky.
3. Daily Zoom: one cover a day, zooming out after each wrong guess (reuses Zoom Out).
4. Daily Timeline: 6 games in release order, 3 tries, each check shows which are in place.
5. Studio Chain: get from game A to game B through shared studios, composers, directors or series.
Around them: streaks, a chart of how many guesses your wins took, a share card of counts and covers only (Friends feed), a friends leaderboard for the day, an archive to replay past days as practice, and a Daily panel on Play with a check mark beside each one finished. First idea: start with Mystery Game and Four Shelves.

**Daily reasons to come back** (brainstorm 2026-12-10, to narrow down together later; nothing decided). Each takes 2–5 minutes and gives a reason to return tomorrow. Within our rules: no popups or nags, never pay-to-rank.
- Something new today: the daily puzzles above and the existing daily Rate Rush; **Question of the Day** ("Best final boss?", answered by picking a game, results revealed tomorrow); **On This Day** ("20 years ago today, X came out", from IGDB release dates, one-tap rate).
- Something that's yours: a **play diary** (one-tap "played today" check-in on Now Playing games, optional note; builds hours, streaks and a year in review); **out today** (Backlog games releasing today or getting a new version); visible progress (Gamer Cred score, ratings this week, badges).
- Other people: today's friend results ("Sam got Mystery Game in 3. Beat it?"); a waiting-for-you list (challenges, replies to your reviews, new reviews of games you've rated); a daily taste-twin pick (one game a taste twin loved that you haven't played).
- The pull back: **one streak for everything** (any daily action counts, a few free skip days); an **opt-in daily reminder** (push, at most once a day at a chosen time, a quiet summary, never "you're about to lose your streak!"; needs a push setup and a Privacy Policy update).
- First idea: a **Today** panel at the top of Home that gathers the daily puzzles, Question of the Day, the Now Playing check-in, out today and friends' results, with the streak counter on it.

**Dropped in Stats** (2026-12-10): dropped games are built (000068); still to add: a Stats card (reasons, how far, drop rate by genre).

**Play without an account** (proposed 2026-12-07, not decided): guests (anonymous sessions) play Rate Rush, the Daily, Guess the Crowd, Higher or Lower and Year Guess, always in practice mode (never in crowd scores or Trending). Registering upgrades the guest account in place and offers to save their practice scores as real ratings (a panel on the results, no popups). Guess the Friend, Re-rate, challenges and posting stay members-only. Unused guest accounts cleared after 30 days; Privacy Policy guest section. Pairs with public share links for community games (open a link, play as a guest).

## After alpha (planned)
- **Where to buy:** plain-text store chips filtered to the game's platforms; locale region with a Settings override; affiliate codes later with a "may earn a commission" note
- **Support:** web-only Ko-fi "Buy the dev a tea" until Premium exists (may fold into it); never pay-to-rank
- **Monetization: trust first, then Google ads + Premium** (decided 2026-12-10; replaces the earlier ads-and-data plan). Player data is never used for advertising or sold, and no insights reports.
  1. Build the user base with no ads.
  2. Then standard Google ads: AdSense (web) / AdMob (apps), labelled slots only (never in rankings, scores, review lists, smart lists or feed order; never popups, interstitials or autoplay; never in the review writer, Settings or dialogs). Google's own ad personalisation needs a Google-certified consent banner in the EU / UK, a "Do Not Sell or Share" option for California and Apple's tracking prompt (ATT) on iOS; without consent, Google serves non-personalised ads. Under-18s get non-personalised ads only.
  3. Premium subscription: no ads, plus extras such as deeper personal Stats (year in review, rating trends, history charts) and cosmetic perks. Today's Stats stay free. Web pays through a payment provider (e.g. Stripe); the iOS / Android apps must use the stores' own subscriptions (no external payment links in the apps). Never pay-to-rank.
  4. Affiliate "Where to buy" links (below) fit alongside either.
  The Privacy Policy already sets these rules (2026-12-10, "Ads, store links and your data"). When ads or Premium actually start: update it with the real providers (Google, the payment provider, e.g. RevenueCat to sync store and web subscriptions), bump PRIVACY_VERSION and tell players in the app.
  Launch status: no users yet (nothing launched as of 2026-12-10), so everyone signs up under this policy; there's no earlier data to get permission for.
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
- [ ] Narrow down the daily puzzles and daily reasons to come back (both under "Possible adds") into build targets, when you ask (added 2026-12-10)
