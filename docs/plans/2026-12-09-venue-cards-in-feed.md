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

| Phase | Card                    | Example                                   | Data source                                                                                       |
| ----- | ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1     | **Top near you**        | "Prophecy · #1 Golden Glass in Vancouver" | `golden_glass_snapshot` for the viewer's region, minus venues they reviewed or saved              |
| 1     | **News at your places** | "2 new reviews at Bevel"                  | `location_favorites` plus public reviews newer than the viewer's last card view                   |
| 2     | **Martini Hour now**    | "Dovetail · $13 Martinis until 6pm"       | New `venue_martini_hours` table, seeded from `origin/dot/vancouver-martini-hours`                 |
| 3     | **Golden Glass movers** | "Prophecy is the new #1 in Vancouver"     | New rank-history table; `refresh_golden_glass_v1` currently replaces the snapshot with no history |
| 3     | **New in your city**    | "The Moon just joined the map"            | `locations.inserted_at` within the region                                                         |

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
2. **Martini Hour now.** A `venue_martini_hours` table (days, start/end in
   venue-local time, price text, menu URL, `verified_at`), admin editing,
   seeding from the branch data, and hiding entries not verified in 90 days.
   About 2–3 days. Merge `origin/dot/vancouver-martini-hours` first so the
   website and app share the same data.
3. **Movers and New in your city.** Rank-history capture in
   `refresh_golden_glass_v1` plus the two card kinds. About 2 days.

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
