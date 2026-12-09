# Venue cards in the feed

Planned 9 December 2026. Goal: give members a reason to open the app when they
are not posting, without sending more notifications.

## Problem

The Home feed (`get_feed_page_v1`, `app/(tabs)/(home)/home.tsx`) is every
member's reviews in time order, or only followed members on the People tab. It
is not filtered by location. Production gets roughly one review a day across
all cities, so a Vancouver member sees the same few posts for days, many from
other cities. Only 39 of 92 members (26 of 48 active in the last 90 days) have
notifications on, so push can't solve this, and the owner doesn't want more
pushes anyway.

## Proposal

Mix local venue cards into the Club feed. They are fresh and local on every
open, need nobody to post, and lead to venue pages and saves.

### Card types, in build order

| Phase | Card                     | Example                                    | Data source                                                                                       |
| ----- | ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 1     | **Top near you**         | "Prophecy · #1 Golden Glass in Vancouver"  | `golden_glass_snapshot` for the viewer's region, minus venues they reviewed or saved              |
| 1     | **News at your places**  | "2 new reviews at Bevel"                   | `location_favorites` plus public reviews newer than the viewer's last card view                   |
| ~~2~~ | ~~**Martini Hour now**~~ | Dropped 9 Dec 2026, see "Phase 2: dropped" | —                                                                                                 |
| 3     | **Golden Glass movers**  | "Prophecy is the new #1 in Vancouver"      | New rank-history table; `refresh_golden_glass_v1` currently replaces the snapshot with no history |
| 3     | **Popular this week**    | "Bevel · saved by 4 members this week"     | Favorites saved and reviews posted in the last 14 days within 25 km                               |

Phase 1 uses only data that already exists, so it tests the idea before
building new data for Phases 2 and 3.

### Placement rules

- Club tab only. The People tab stays all people.
- First card after the 3rd review, then one after every 6 reviews. Never two
  cards in a row, and never one at the very top.
- At most 5 cards are fetched per refresh and placed into pages as they load.
  Review pagination and cursors are unchanged.
- A venue shown as a card isn't shown again for 7 days. Keep this
  per-installation in AsyncStorage (venue id → last shown), and send the
  recent ids to the RPC so it can skip them.
- If a page has no eligible card, show none. Never pad with weak cards.
- When the feed has no reviews at all, show up to 3 cards as the empty state
  instead of the welcome stamps.
- No payment can buy a place in the feed (the growth review defers paid
  placement), and cards never trigger a push.

### Who sees what

- **Members:** region from home city, falling back to device location if
  permission was already granted (never prompt for it), then to Vancouver.
  News cards only for members with favorites.
- **Visitors:** Top near you only, using device location if already granted,
  otherwise Vancouver. Tapping Save goes through the existing membership
  gate, and the save journey (`venue_save_requested` → `venue_save_resumed`)
  completes it after sign-up.

## Backend

New RPC `get_feed_venue_cards_v1(p_lat double precision, p_lon double
precision, p_exclude_venue_ids bigint[], p_limit int)`:

- `SECURITY DEFINER`, granted to `authenticated` and `anon`, with execute
  revoked from `PUBLIC` explicitly (see memory: default function privileges).
- Resolves the region: the viewer's `profiles.home_city`, otherwise the region
  whose radius contains `p_lat/p_lon`, otherwise the default region.
  **Open question:** `home_city` stores name, region, country and place_id but
  maybe no coordinates. Confirm how to match it to `regions` (by place_id,
  name, or adding coordinates at write time).
- Returns `{ kind, venue: {id, name, city, rating, total_ratings,
is_golden_glass, rank}, detail: {...per kind} }[]`, ordered by kind priority
  and then score.
- Counts and previews follow the public-content rules already used by
  `fetchPublicLocation` and the feed: approved reviews (`state = 1`) by
  non-deleted members, excluding members the viewer blocked, and excluding
  private-profile content for visitors.
- "News at your places" needs a high-water mark. Store
  `profiles.feed_cards_seen_at` (members only), updated when a news card is
  shown, so the same reviews aren't announced twice.

Migration: one timestamped file with the RPC and the column, plus
`journey_source` widened to allow `'feed_card'` in the analytics check
constraint, following `20261202213003_favorites_follow_through.sql`.

## App

- `services/feedVenueCardService.ts`: calls the RPC, decodes it strictly like
  `reviewFeedService.ts`, and on failure returns `[]` with a warn, never an
  error. The feed must never fail because cards failed.
- `utils/interleaveFeedCards.ts`: a pure function `(reviews, cards, offset) →
items` that implements the placement rules, with unit tests.
- `components/feed/VenueFeedCard.tsx`: one component with a variant per kind.
  Uses theme tokens via `makeStyles` and `expo-image`, and is clearly a venue,
  not a review (no avatar, venue name first, rating pips, Save button). It
  opens `/places/[id]`.
- `home.tsx`: the FlatList data becomes a union type with keys
  `review:<id>` / `venue-card:<kind>:<id>`. Cards are fetched in parallel with
  the first page on refresh. `renderItem` switches on the item type.
- Shipping: the RPC goes out first, and old clients ignore it. The app change
  is JavaScript only, so it can ship as an OTA to 5.1.x after the backend is
  live (check RELEASE.md for the OTA flow).

## Measurement

Add events: `feed_venue_card_shown`, `feed_venue_card_opened`, and
`favorite_saved` with `journey_source = 'feed_card'`. Use the existing
production-only analytics boundary and send no free text.

| Question                   | Metric                                                                            |
| -------------------------- | --------------------------------------------------------------------------------- |
| Do people use the cards?   | opened ÷ shown, and saves from cards, per kind                                    |
| Do they bring people back? | weekly return of installations that saw a card, against the 4 weeks before launch |
| Do visitors convert?       | card save → auth start → onboarding complete                                      |
| Do they crowd out reviews? | review likes and comments per feed session, before and after                      |

There is no A/B infrastructure, and cohorts are small (about 48 active
members). Report the raw counts with a before/after comparison rather than
claiming significance. Optionally hold out 10% of installations (by
installation_id hash) for a cleaner comparison.

## Tests

- pgTAP: region resolution and fallback; excluded ids honored; no counts from
  private, deleted or unapproved reviews; blocked members excluded; anon gets
  no news cards; grants (no `PUBLIC` execute).
- Jest: interleave rules (spacing, no two in a row, empty-feed case, offset
  across pages), service decoding and failure-to-empty behavior, and card
  rendering per kind.
- Simulator check: Club feed with cards, People tab without them, visitor
  save → gate → resumed save.

## Phases and rough effort

1. **Top near you and News at your places.** Migration, RPC, service,
   interleave, card, events. About 3–4 days including tests and simulator
   checks.
2. **Martini Hour now: dropped.** See "Phase 2: dropped" below.
3. **Golden Glass movers and Popular this week.** See "Phase 3 in detail"
   below. About 2 days.

Review the Phase 1 numbers after 4 weeks before starting Phase 3.

## Decisions for the owner

- Card frequency: one per 6 reviews, or sparser?
- Show cards to visitors (recommended, because saves feed the sign-up path)?
- Allow dismissing a card ("not interested")? Recommended for Phase 1, stored
  with the 7-day exclusion.
- Which region do members without a home city see: Vancouver, or no cards?

## Phase 1 as built (9 December 2026)

Changes from the plan above, decided while building:

- **No saved-place high-water mark column.** News counts approved reviews by
  others since the later of the save time and 14 days ago, and the 7-day
  per-installation exclusion stops the same news repeating. No writes from a
  read RPC.
- **No Save button on the card.** A tap opens the venue with
  `source=feed_card`, and saving there uses the existing journey, membership
  gate and confirmation. This keeps attribution (`journey_source = 'feed_card'`)
  without duplicating the save flow in the feed.
- **"Top near you" isn't limited to Golden Glass.** Only Vancouver and
  Whistler have Golden Glass rankings, and only 4 of 92 members have a home
  city. The RPC ranks venues with 2+ approved reviews within 25 km of a
  center: device location if already granted (rounded to about 1 km), else the
  home city matched by name to `regions`, else Vancouver. The Golden Glass
  rank is shown when a venue has one.
- **Impressions count only when visible.** `feed_venue_card_shown` fires when
  50% of the card is on screen, not when FlatList pre-mounts it.
- **Heavy reviewers can see no cards.** A member who has reviewed every
  well-rated venue nearby gets none, which is intended.

Files: `supabase/migrations/20261209120000_feed_venue_cards.sql`,
`supabase/tests/feed_venue_cards.test.sql`,
`services/feedVenueCardService.ts`, `utils/interleaveFeedCards.ts`,
`components/feed/VenueFeedCard.tsx`, `app/(tabs)/(home)/home.tsx`, and the
`feed_card` journey source in `supabase/functions/_shared/venueJourney.ts`
and `app-events`.

## Areas with no venues nearby (built 9 December 2026)

Follow-up migration `20261209190000_feed_venue_cards_fallback.sql`. The RPC now
returns `{cards, context}`, where context gives the basis (device, home_city
or default), whether the search widened, and whether the area is empty.

- **Honest labels.** "TOP NEAR YOU" only for a local search from the member's
  own position. Otherwise the card names the venue's city ("TOP IN NORTH
  VANCOUVER"), with no distance shown (owner's call). Without a city it reads
  "TOP RATED". The RPC still returns `distanceKm`; the app ignores it. This fixes Vancouver
  venues being labelled "near you" for members elsewhere without location.
- **Wider search.** Search within 25 km; if nothing qualifies, within 100 km;
  if still nothing, around the nearest qualifying venue anywhere.
- **"Be the first" card.** When the member's own position has no venue with
  an approved review within 100 km, a "Review the first Martini near you"
  card leads the cards, at most once a week. It opens the review composer
  through the existing sign-up gate. Events: `feed_review_prompt_shown` and
  `feed_review_prompt_opened`.

Checked on dev with the simulator's location moved to Calgary: the prompt
appeared after the 3rd review, then the far-away label above.

## Frequency, rotation and design (9 December 2026)

- **More often.** The first card comes after the 2nd review, then one every 3
  reviews (was 3rd, then every 6), with up to 10 cards per refresh (was 5).
  Still never two in a row and never at the very top.
- **Rotation instead of exclusion.** Migration
  `20261209200000_feed_venue_cards_rotation.sql`: venues the app showed in the
  last week now go to the back of the top list instead of being excluded.
  Production has only 23 venues with 2+ reviews within 25 km of Vancouver, so
  excluding them at the new frequency would empty the cards within a session
  or two, then widen the search to other cities. Saved-place news still skips
  venues shown in the last week.
- **Design.** Venue cards are drawn as a small copy of the venue page header:
  `headerBrand` purple, the name in title type with the Golden Glass mark,
  the city in mono, and OVERALL with the score, olive pips and review count on
  one row (sized down from the page header so the card stays compact), and a pill for the new-review count on news cards. Golden Glass venues show
  the gold glass by the name; the rank pill was removed (owner's call).

## Past-drink card (9 December 2026)

Members who haven't posted in 14 days (including those who never have) get a
a chartreuse card, "Had a great Martini lately? You can post a Tini Time
Review from the past", on every feed load while the member qualifies, in the
second card slot. Tapping it opens the review composer with the photo library already open
(`routes.review({ start: "library", startToken })`; the token lets the
already-mounted Review tab open the picker again). The "Review the first
Martini near you" card wins when both are due, and only one prompt shows per
refresh. Both prompts now share `components/feed/FeedPromptCard.tsx`.

Venue search for an older drink works anywhere: Places autocomplete only biases
towards the member's location. Events `feed_past_drink_prompt_shown` and
`feed_past_drink_prompt_opened`; allowlist migration
`20261209210000_feed_past_drink_prompt_events.sql`.

Follow-up idea: iOS passes the photo's location with the pick ("Location
Included"), so the composer could suggest the venue where the photo was taken.

## Invite card (9 December 2026)

Members who have posted in the last 14 days get the same compact chartreuse
card instead: "Know someone who loves a Martini? Invite a friend to Tini Time
Club", on every feed load while the member qualifies, in the second card
slot. After a successful share (from the card or Settings) it rests for 30
days. Tapping it opens
the existing invite share sheet (`shareInviteViaSheet`, the same flow as
Settings, which already logs `log_invite_share` and `shared_app`). Quiet
members get the past-drink card and active members the invite card, so a
member never sees both. Events `feed_invite_prompt_shown` and
`feed_invite_prompt_opened`; migration
`20261209220000_feed_invite_prompt_events.sql`.

## Phase 2: dropped (9 December 2026)

Martini Hour cards needed someone to check menus by hand. That work grows with
every venue and city rather than with usage, and stale prices would mislead
members. The owner dropped it. If deals return, the data must come from venues
(claimed venues editing their own deals) or from members (an optional price
field on reviews), never from manual upkeep. The verified Vancouver list stays
on branch `origin/dot/vancouver-martini-hours` for the website guide only.

## Phase 3 in detail

Both card types are built only from data the app already produces, so they
need no upkeep and work in any city with activity.

### What the data supports (production, 9 December 2026)

- Golden Glass rankings exist for Vancouver (10 venues) and Whistler (3). A pg_cron job refreshes them weekly
  (Mondays 08:15 UTC), and
  `refresh_golden_glass_v1` deletes and rebuilds `golden_glass_snapshot` with
  no history.
- 19 venues were added in the last 30 days, 4 of them within 25 km of
  Vancouver. Every venue is created by a member's first review of it, so a
  "new venue" card would repeat a review already in the feed. That is why
  "New in your city" is replaced by **Popular this week**.

### Card: Golden Glass movers

"Prophecy is the new #1 in Vancouver" / "Night Jar joined the Golden Glass at
#8".

- **History:** a new table `golden_glass_rank_history (region_id, location_id,
rank, refreshed_at)`, filled by `refresh_golden_glass_v1` before it
  rebuilds the snapshot. Only service-role access, like the snapshot. Keep
  26 weeks.
- **What counts as a move,** comparing the latest refresh with the one before:
  a new #1; a venue entering the list; or a rise of 2 or more places into the
  top 5. Drops never become cards.
- **Eligibility:** venues in the viewer's region (the same center as Phase 1),
  the move in the last 7 days, and not excluded by the 7-day shown list.
  Members who reviewed or saved the venue still see it, because a move is news
  even about a known place.
- **Expected volume:** low. One refresh a week across 13 ranked venues gives
  perhaps 0–3 moves a week, and only Vancouver and Whistler viewers see them.
  That's fine, because cards are a bonus and fall back to "Top near you".
- **Card text:** an eyebrow "GOLDEN GLASS", the venue, and "New #1 in
  Vancouver" / "Up 3 to #2" / "New to the Golden Glass at #8".

### Card: Popular this week

"Bevel · saved by 4 members and reviewed twice this week".

- **Signal:** distinct members who saved the venue (`location_favorites
.saved_at`) or posted an approved review there in the last 14 days, within
  25 km of the viewer's center.
- **Threshold:** at least 3 distinct members, so one enthusiastic reviewer
  can't make a venue "popular". Counts only, never names, so no member's
  activity is exposed.
- **Eligibility:** excludes venues the viewer reviewed or saved, as Phase 1
  does, and anything already chosen as another card.
- **Volume:** depends on activity. In quiet cities it simply shows nothing.

### Order and mix

Per refresh, still at most 5 cards: saved-place news (up to 2), then movers
(up to 1), then popular this week (up to 1), then top near you to fill. A
venue appears once per refresh, under its highest-priority kind.

### Build and checks

- One migration: the history table, the change to `refresh_golden_glass_v1`
  (also seeding history from the current snapshot so the first comparison
  works a week later), and `get_feed_venue_cards_v1` gaining the two kinds.
  Recreating the function resets privileges, so grants must be reissued.
- App: two more variants in `VenueFeedCard` and their decoder cases. The
  existing shown/opened events stay as they are. They record the venue but not
  the card kind; reporting by kind would need a validated kind field added to
  the analytics allowlist.
- pgTAP: move detection (new #1, entry, +2 into top 5, drops ignored), the
  popularity threshold and 14-day window, exclusions, and grants.
- Ship as Phase 1 did: database first, then an over-the-air update.

### When to build it

After 4 weeks of Phase 1 data. If members open fewer than about 1 in 20 shown
cards, more card kinds won't help, and the next step is the card's design or
placement instead.
