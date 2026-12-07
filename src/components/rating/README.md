# Quick ratings vs. reviews

GamerCred has two separate actions with separate code paths:

| | Quick rating | Full review |
|---|---|---|
| What | One overall score per game, entered in **your chosen scale** (Settings): 1–100, Tier, Stars (½ steps) or Rounded /10 | Score + written review (draft or published), entered in the same chosen scale |
| Where it's set | The **game page** hero (`QuickRating`) and **Rate Rush** (Play tab, see below). Game lists (search, studio pages, user lists) show no ratings; tapping a game opens its page | **Review Studio** only (Post tab) |
| Visibility | **Public** (migration 000016). Shown on the player's profile (**Ratings** panel), in **Friends' Ratings** on game pages, and in the **Gamer Cred score** average. Never in the profile's Reviews list or the activity feed: a rating is not a review. | Published reviews are public, as before. Drafts are author-only. |
| Played on | Platform picker under the rating (game page). Defaults to the game's **earliest release platform** in the catalog. | The review form's platform picker. A new review starts on the rating's platform. |
| Table | `public.game_ratings` (migrations 000015–000016; public read, owner-only write) | `public.reviews` |
| Code | `services/ratings.ts` → `rateGame`, `clearGameRating`, `fetchMyRatings`; `hooks/useRatings.ts` → `useRateGame`, `useMyGameRatings` | `services/reviews.ts` → `saveReview`; `hooks/useReviews.ts` → `useSaveReview` |

## One score per game

A user's quick rating and the score on their **current review** of that game are always the same number, and since 000016 the same "played on" platform too. Since migration 000040 a player can have several reviews of one game (replays). The current review is the newest one, not counting an unpublished replay draft. Triggers keep the two in sync (a "not specified" platform on either side keeps the other's):
- Saving the current review with a score sets the quick rating. Older reviews keep their own scores.
- Changing the stars updates the score on the current review only.
- A new review starts from the quick rating.
- Publishing a replay review makes its score the quick rating. Unpublishing or deleting it puts back the score of the review before it.
- Clearing the stars is refused while any **published** review exists, because published reviews need a score. A draft's score is cleared along with the stars.
- Deleting your only review keeps the quick rating.

Replays from the game page (**Mark as Replayed**, `game_replays`) never change the score.

Both controls use the viewer's primary scale (`usePrimaryRatingScale`, Settings → Rating scale):
- **Stars:** tap a half or full star.
- **Tier:** tap a tier chip, in the tier colours.
- **Rounded:** tap 5–10 or NOT GOOD.
- **1–100:** type a score and press Enter, or tap − / +.

The value is stored as entered (canonical 1–100 + input scale + raw input), so it converts to every scale. A score entered on one scale shows in yours: a review rated `92` shows as A+, 4.5★ or 9/10.

## Where a review can be started (and nowhere else)

- **Review Studio**:
  - "Review a Game…",
  - a Now Playing slot's **Review** button,
  - **Resume** on a draft.
- **Game page**: the **Write a review** button in the hero (`components/game/WriteReviewButton.tsx`). It opens the Review Studio for that game. Once you've published a review, it reads **Edit or review again** and the Studio asks whether to edit it or write a replay review (`utils/studioTarget.ts`).

The quick-rating controls never open, embed or suggest the review form, and there are no prompts after rating.

## Rate Rush (Play tab, migrations 000055–000061)

A second place to set quick ratings, made for rating a big backlog fast: rounds of 10 of IGDB's most played games.
- **Three games, one scale each:** Star Rush (stars, `QuickRating`), Tier Rush (tier chips, `QuickRating`) and Score Rush (1–100, `ScoreSlider`: drag, then − / +, then **Rate**). Ratings are stored in the game's scale like any quick rating and show in each player's own scale everywhere else.
- **Writes:** only through `rate_rush_answer` (security invoker), which upserts `game_ratings`, so every trigger runs as usual (review sync, leaving the backlog). `rate_rush_undo` puts the previous rating back, or removes it.
- **Played on:** your Main platform if the game came out on it, else the first of its platforms in your profile, else its first release platform (`pickPlayedOn`); changeable on the card.
- **Games you'd rated already** (Daily Rounds and challenges deal them): the card shows your score with **Keep** (a `kept` answer: nothing is written) or pick a new score.
- **Community games** (000057): a list played 10 cards at a time. Same cards, same writes (normal quick ratings). The list page stays score-free like every game list; scores show only on the community game's results screen (`/play/results/[id]`).
- **Practice mode** (000059): with "Save my Rate Rush ratings to my profile" unticked, `rate_rush_answer` keeps the score in the round item (`practice = true`) and never writes `game_ratings`, so nothing outside Rate Rush sees it (no review sync, no Backlog change). The mode is per answer: Undo of a practice score only removes the item.
- **Re-rate** (000061): a round kind (`re_rate`) of your own ratings 30+ days old. The card hides the old score until you answer (each answer keeps `prev_*`); Keep my old score = Undo + `kept`.
- **Rating history** (000060): every change to `game_ratings` is kept in `rating_history` by a trigger, one entry per day, so the game page, Rate Rush and review scores all land there. Nothing in the app writes it.
- **Guess the Crowd** is not a rating: guesses live in `rate_rush_guesses` and never touch `game_ratings`.
- **The card's Write a review** is the same `WriteReviewButton` as the game page: it opens the Review Studio. Rating a card never opens a review.
- Code: `services/rateRush.ts`, `hooks/useRateRush.ts`, `utils/rateRush.ts`, `components/play/`.

## Behaviour notes

- **Search:** one batched query loads the viewer's ratings for all visible results, using the `(user_id, game_id)` primary key.
- **Saving:**
  - Taps update the screen straight away and save in the background, debounced so the last tap wins.
  - Saves for the same game never overlap (`utils/ratingQueue.ts`).
  - A failure rolls the stars back and shows an error toast.
- **Keyboard (web):** ↑/↓ move to a better or worse value, ← → move along the chips as laid out, Enter sets, Delete clears, Escape cancels. For 1–100, type and press Enter. Screen readers get one adjustable control.
- **Signed out:** a tap remembers the rating, goes to sign-in and applies the rating afterwards (`useApplyPendingRating`). Search and game pages currently require sign-in, so this path is a safeguard.
- **Stats:** a game is "logged" if it has a quick rating or a review. Every score-based stat uses the one score. Platforms come from reviews, so quick-rated-only games show as Unknown.
