# Tini Time Club architecture

This is a living map of the system’s runtime boundaries and design decisions.
Use the code, `package.json`, `app.config.ts`, and Supabase migrations as the
authoritative sources when this document and the implementation disagree.
For product language, read [`CONTEXT.md`](CONTEXT.md).

## System shape

Tini Time Club has three cooperating surfaces:

```text
┌──────────────────────┐       ┌──────────────────────┐
│ Expo member app      │       │ Next.js admin app    │
│ app/, components/    │       │ admin/               │
└──────────┬───────────┘       └──────────┬───────────┘
           │                              │
           └──────────────┬───────────────┘
                          │
                 ┌────────▼────────┐
                 │ Supabase         │
                 │ Auth + Postgres  │
                 │ Storage + Realtime│
                 │ Edge Functions   │
                 └──────────────────┘
```

The member app is the primary product surface. The admin app is a separate
Next.js project with its own instructions and configuration. Supabase is the
system of record for identity, member data, reviews, social relationships,
notifications, analytics events, and server-side business rules.

For the step-by-step release runbook, versioning rules, environment variables,
TestFlight commands, and store checklist, read [`RELEASE.md`](RELEASE.md).

## Member app layers

The member app is organized as a one-way dependency flow:

```text
Routes (`app/`)
  → presentation (`components/`)
  → orchestration (`hooks/`, `context/`)
  → deep modules (`services/`)
  → adapters (`utils/supabase.ts`, storage, Edge Functions)
  → Supabase
```

### Routes

`app/` contains Expo Router screens and layouts. The root layout establishes
fonts, theme, gesture handling, authentication startup, and app-wide
providers. The tab layout owns the native tab bar, tab gating, push-token
registration, and notification-open routing.

Routes should coordinate presentation and navigation. New data access should
normally be placed behind a service module or hook rather than embedded in a
screen.

### Presentation

`components/` contains reusable UI. Shared controls use theme tokens from
`theme/` and semantic typography roles. Feature components own visual details
for their feature; shared components own behavior that must remain consistent
across screens.

### Orchestration

`context/` contains cross-screen state with lifecycle semantics:

- `profile-context` owns the signed-in profile, profile refresh, onboarding
  state, and sign-out invalidation.
- `membership-context` gates member-only actions and preserves the return path
  into membership.
- `activity-context` owns the Activity badge count, Realtime invalidation, and
  push-open receipt updates.

`hooks/` compose service calls into screen-friendly state, loading, refresh, and
mutation behavior. A hook is an orchestration module, not a second data layer.

### Deep modules and seams

The important seam is the service module interface. Services hide RPC names,
payload normalization, caching, error translation, and side effects from
callers. Keep these interfaces small and make them the test surface.

- `activityService` exposes page loading, unseen counts, receipt mutations, and
  Realtime subscription. It decodes untrusted JSON and hydrates review images.
- `reviewPublishingService` uploads the image, calls the transactional publish
  RPC, and removes uploads on confirmed database rejection. The v3 RPC
  returns the stored receipt for a repeated upload path. The composer retains
  that path for ambiguous retries until the draft is closed or the photo changes.
  Photo edits require the original path to match under a row lock.
- `databaseService` owns general cached reads and cache invalidation for
  profiles, reviews, and related data.
- `mentionService` owns mention candidate lookup, validation payloads, and
  server-backed mention metadata.
- `pushNotificationService` owns permission, token registration, and push
  routing concerns.

Pure transformations belong in `utils/` and should stay free of Supabase and
React state where possible. Examples include activity grouping, route parsing,
review validation, ranking, and share-card calculations.

Member identity projections pass through `decodeMemberSummary` at service
boundaries. Full profiles use `normalizeProfile`, which preserves settings and
the empty username used by onboarding. Both represent unavailable Passport
points as `null`; zero is a confirmed score. Review totals and venue standings
are separate from club rank. `MemberAvatar` takes member data and owns the rank
ring composition; the lower-level `Avatar` renders only the photo or fallback.
Screens should pass the member object rather than choose a numeric rank input.

Successful Passport reads and reconciliation publish confirmed totals to the
session-scoped `memberPoints` store. `useMemberPoints` makes those totals available
to mounted avatars, profile rank progress, and Passport screens without refetching
every feed or list. Embedded member totals remain the fallback until a Passport
total is confirmed. Request ordering rejects older responses; totals may decrease
after explicit award revocation. Sign-out clears the store and invalidates pending
reads. The profile provider invalidates its persisted cache when confirmed points
supersede the stored profile, and toast presentation does not own rank state.

`utils/supabase.ts` is the Supabase client adapter. It resolves runtime config,
persists auth through secure storage on native, and starts/stops token refresh
with app foreground state.

## Authentication and runtime environments

Authentication startup is centralized in `app/_layout.tsx`. It resolves the
stored Supabase session, handles auth callback deep links, loads the profile,
routes incomplete profiles to onboarding, and keeps the tab tree stable during
session transitions.

Environment selection has two independent axes:

- `APP_ENV` selects app configuration such as bundle identifier and EAS
  environment.
- `BACKEND_ENV` selects the Supabase backend the app talks to.

EAS profiles define the normal environment values. Before a database push,
verify `supabase/.temp/linked-project.json` against the backend selected by the
active EAS environment. Development, preview, and production are separate
backends and must be treated as separate deployment targets.

### Acquisition and onboarding analytics

`app/_layout.tsx` sends `auth_signed_in` after a successful authentication
callback for all providers. Delivery is deferred outside the Auth callback
lock and uses that callback's access token. Restoring an initial session does
not itself send a login event. The `app-events` Edge Function verifies the
user and JWT session, then stores `auth_signup` (a new account's first session),
`auth_login` (a later session or a pre-rollout account), or
`auth_unclassified` (missing classification history). A unique database index
prevents repeated callbacks/token refreshes from counting the same auth session
more than once per environment. Historical `login` events retain their old,
provider-specific meaning; do not combine them into the new funnel.

`app_auth_acquisition` remembers the first session even after Auth deletes it
on sign-out. Existing accounts are baselined during migration, so this is
forward-looking measurement, not a historical signup backfill. These events
measure authenticated signups, not unconfirmed `auth.users` account creation.
The marker and member-linked events are removed with account deletion.

Onboarding emits entry, attempt, success, and failure events for profile and
terms, supplementing the existing city opened/saved/skipped events with save
attempts and failures. Development preview navigation is excluded. Confirmed
quit and terms-decline actions have requested/success/failure outcomes;
cancelling a confirmation and closing the app are not recorded as abandonment.
City save failure includes the subsequent profile refresh, so a persisted city
can have a saved event followed by a failure to advance. Exit outcomes after
sign-out/deletion are anonymous and can only be associated by installation;
account deletion deliberately removes the member-linked history.

Delivery remains best-effort and nonblocking, without an offline queue. Missing
events alone are not proof of abandonment; compare the same account cohort and
environment with persisted profile/EULA state. Deploy the acquisition migration
first, then `app-events`, then the app update. Older clients remain supported.

### Onboarding restart recovery

The app stores the current onboarding screen in device SecureStore, keyed by
member ID. Reopening restores that screen after the profile loads; a missing
username always requires profile setup. Without a checkpoint, a saved username
advances to Home City and a saved city advances to Terms. Continue and Skip both
checkpoint Terms, including when no city was saved. Back navigation is remembered.
Terms must be read and explicitly accepted again after reopening; the checkpoint
never grants membership. Completion and account deletion remove the checkpoint.
Signing out preserves it for that account's next attempt. Preview screens do not
read or write progress. Storage failures fall back to profile state and do not
block signup. Unsaved form drafts and cross-device progress are not persisted.

Same-account profile refreshes keep the active onboarding screen mounted, so
Home City's mount-time detection does not repeat or discard its selection.

### Venue save journeys

Venue views, visitor save requests, membership gates, authentication/onboarding,
and save attempts/outcomes can share a random `journey_id`, numeric `venue_id`,
and allowlisted `journey_source` (`venue`, `shared_venue`, `golden_glass`, `favorites_own`, `favorites_other`, or `feed_card`). The client and
`app-events` share the same decoder; arbitrary properties remain excluded.
Public venue pages mark their installed-app links as `shared_venue`. This is
client-reported attribution, not verified acquisition or deferred install linking.

The membership gate persists a save only when the visitor chooses to continue.
`venueSaveJourney` stores it independently of the consumed navigation return,
with the same 30-minute expiry. Once the matching venue is focused and onboarding
is complete, the favorite hook serializes explicit saves of `true` through the
authenticated RPC. A confirmed save clears only the matching intent. Interrupted
or failed saves can retry on focus until expiry. Sign-out clears the intent.

Track `venue_viewed` → `venue_save_requested` → `membership_auth_started` →
`auth_signup`/`auth_login` → `onboarding_completed` (new/incomplete profiles) →
`venue_save_resumed` → `favorite_save_started` → `favorite_saved` or
`favorite_save_failed`. Returning complete members skip onboarding. Group by
journey and environment, not just installation, and deduplicate success by member
when reporting first save. A save confirmation may refer to an already-saved
venue; it is not itself proof of a first-ever favorite. Events remain best-effort;
receipt timestamps may differ from action order. Missing events are not proven
abandonment, and expiry/sign-out intentionally end context propagation.

Deploy `20261202204853_venue_save_journey.sql` before `app-events`, then the app
and public website changes. Old clients remain valid with null journey columns.
The migration adds no public grants or changes to favorite-write authorization.
Installation-to-venue recovery remains out of scope.

### Golden Glass visitor preview

Explore allows Map and Golden Glass without membership; Members remains gated
on taps and deep links. Anonymous Golden Glass reads use the narrow
`get_public_golden_glass_v1` RPC: at most ten current snapshot entries, in rank
order, filtered to enabled regions and currently eligible venues. It exposes
venue details and aggregate ratings/reviewer counts, with no member identities,
review images, or internal weighted score. Member reads keep their existing RPC
and Regulars enrichment. Visitor cards never render Regulars, including cached
rows from a previously signed-in render. Raw snapshot tables stay private.

Ranking rules are unchanged. The refresh function explicitly revokes PUBLIC,
anon, and authenticated execution, grants service_role, and no longer exempts
`current_user = postgres` inside its SECURITY DEFINER body. Database-owner
scheduled refreshes with no caller JWT retain their existing execution path.

List success, empty, and failure events distinguish an open from usable content.
A venue selection creates a journey ID with source `golden_glass`, passed to the
venue screen and then through the existing signup/save recovery. These remain
client-reported, best-effort events; measure signup and first save separately.
Deploy the pending venue-journey migration before the Golden Glass preview
migration, then the updated app-events function, then the app. Production is
held for the coordinated iOS/Android release.

### Following through after a save

A confirmed favorite write shows a dismissible venue-screen confirmation, including
signup recovery. Reads of already-saved venues do not announce a new save. The
confirmation links to the existing Profile Favorites tab using a fresh request
ID; the profile consumes each request once so later manual tab changes are kept.
Dismissal does not remove a favorite. Eligible rating requests wait until the
confirmation is dismissed or its shortcut is used, so they do not cover it.
Blur, venue/account changes, and confirmed
removal clear or hide the confirmation.

`favorite_save_confirmation_shown` and `favorites_shortcut_opened` carry the
save journey. `favorites_own_opened` and `favorites_other_opened` distinguish list
opens without exposing the viewed profile ID. `favorites_venue_opened` creates a
new journey with source `favorites_own` or `favorites_other` and carries it into
the venue view. These events report navigation, not a physical visit or proof
of retention; the legacy `profile_favorites_open` remains for older reports.
Deploy the additive `favorites_follow_through` migration after the Golden Glass
preview migration, then app-events, then the app. Production remains on hold.

## Release topology: Supabase branches, EAS builds, and OTA

The release topology has two Supabase branches/backends and three app release
targets. Preview is a release build of the development backend; production is
always built from `main` against the production backend.

| Target                          | Git source                | Supabase branch | EAS environment | Channel / update branch | Native profile  |
| ------------------------------- | ------------------------- | --------------- | --------------- | ----------------------- | --------------- |
| Development simulator           | working branch            | development     | `development`   | `development`           | `ios-simulator` |
| Preview/TestFlight              | release branch under test | development     | `preview`       | `preview`               | `preview`       |
| Production/TestFlight/App Store | `main`                    | production      | `production`    | `production`            | `production`    |

The `development` and `ios-simulator` EAS profiles are internal development
clients. They use the `development` channel while JavaScript normally iterates
through Metro. The `preview` profile is a store-distributed build that still
uses development Supabase data. The `production` profile is the only release
target that uses production Supabase data and it must be built from `main`.

An EAS environment is not a Supabase branch. The preview EAS environment must
contain development backend values even though its EAS environment name is
`preview`; `BACKEND_ENV` records that distinction in the runtime config.

### Native builds

A native build produces the binary, bundle identifier, URL scheme, native
permissions, embedded runtime configuration, and the channel that receives
updates. Use a new build for Expo SDK upgrades, native dependencies, config
plugins, permissions, bundle identity, or any other native change:

```sh
npx eas build --profile ios-simulator --platform ios
npx eas build --profile preview --platform ios
npx eas build --profile production --platform ios
```

EAS owns platform build numbers because `eas.json` uses
`appVersionSource: "remote"`. The marketing version in `app.config.ts` is also
the `runtimeVersion` because the app uses `runtimeVersion.policy: "appVersion"`.
Never reuse a shipped version for a binary with incompatible native code.

### OTA updates

An OTA update publishes JavaScript and assets to an EAS update branch. The
channel on an installed build points it at that branch:

```sh
npx eas update --branch preview --platform ios --environment preview --message "fix: ..."
npx eas update --branch production --platform ios --environment production --message "fix: ..."
```

In this project, channels and update branches are named `development`,
`preview`, and `production`. An update reaches only builds whose
`runtimeVersion` matches, so a JS-only fix can ship without a store review
while remaining isolated to its target. The update environment must match the
target channel’s EAS variables.

An OTA update cannot change native code, native configuration, permissions,
bundle identity, or the runtime version. Database changes sent with an OTA
must already be deployed compatibly; use additive migrations and preserve
older-client behavior until the new binary/update is available.

The practical flow is:

```text
working branch → development simulator / Metro
      ↓
release branch → preview build → development Supabase
      ↓ merge
main → production build or production OTA → production Supabase
```

There are no automated EAS release integrations in the repository. The exact
manual commands, required EAS variables, and production safety checklist live
in [`RELEASE.md`](RELEASE.md).

## Supabase architecture

### Postgres is the business-rule layer

Complex writes and privacy-sensitive reads belong in Postgres functions and
are exposed through small RPC interfaces. Migrations define tables, indexes,
RLS, triggers, functions, grants, and Realtime publication membership.

Use `SECURITY DEFINER` only where the function intentionally mediates access;
set an explicit `search_path`, validate the authenticated user, and keep the
function’s allowed input and output narrow.

### Activity is a projection

Activity uses `notifications` as an immutable delivery ledger and derives the
member-visible projection through RPCs:

```text
social event
  → notifications ledger
  → activity_supported_notification + source/privacy filters
  → get_activity_page / get_activity_unseen_count
  → Activity service decoder/grouping
  → Activity UI
```

`activity_receipts` tracks seen/read state per member and notification.
`activity_withdrawals` hides reversible, blocked, deleted, or otherwise
invalidated events without deleting the delivery ledger. Realtime changes to
the ledger, receipts, and withdrawals invalidate the app’s Activity cache.

When adding an Activity kind, update the complete contract together:

1. notification producer and event data;
2. supported-kind helper and all Activity RPC eligibility rules;
3. TypeScript kind/decoder/grouping/UI behavior;
4. withdrawal/privacy behavior;
5. pgTAP and focused app tests.

### Storage and media

Storage paths are not presentation URLs. Services hydrate paths into signed or
public delivery URLs at the appropriate seam. Keep that conversion out of
individual screens so caching and expiration behavior stay consistent.

Profile editing and onboarding share `avatarService`. Each upload gets a fresh
path. The profile write checks the member ID and previous avatar path together.
Only a confirmed replacement retires the old file. A rejected write can discard
the new upload. An uncertain response retains both files and the profile
provider reloads the stored path. Cleanup failures do not undo a saved photo.

### Edge Functions

Edge Functions handle server-only integrations and controlled gateways,
including public content delivery, app events, app usage, push delivery, and
account deletion. They are not a substitute for a Postgres transaction when
the operation changes relational application state.

## Testing strategy

- Pure rules and decoders: Jest tests beside the relevant utility or service.
- Hook and component orchestration: Jest tests with mocked service seams.
- Database contracts and RLS/RPC behavior: pgTAP files in `supabase/tests/`.
- Edge Function behavior: tests in the function directory where provided.
- End-to-end/manual checks: use the development EAS environment and confirm
  the runtime Supabase project before testing data-dependent behavior.

For a feature that crosses layers, test at the deepest correct seam first,
then add a UI test only for presentation behavior. For network or data-fetching
changes, read the `native-data-fetching` skill before implementation.

## Change recipes

### Add a data-backed feature

Define the domain output first, add the migration/RPC and its database test,
then expose a small service interface, compose it in a hook/context, and add
the route/component behavior. Keep authorization and privacy checks server-side
and make the client decoder defensive.

### Change an existing database contract

Add a new timestamped migration; do not rewrite an applied migration. Run
`supabase db push --dry-run`, verify the linked project, push to the intended
environment, and confirm with `supabase migration list`. Add or update pgTAP
coverage before treating the change as complete.

### Change shared UI

Prefer a semantic prop or variant on the shared component when behavior or
geometry is intentionally shared. Use a feature-local variant when only one
surface needs a different density or layout. Validate with typecheck, focused
tests, lint, and a simulator check when native layout is involved.

## Operational guardrails

- Preserve unrelated working-tree changes.
- Keep secrets in environment variables and redact them from logs and reports.
- Use `git diff --check` before handoff.
- Report which environment was changed when a Supabase migration or EAS
  configuration was involved.

### Venue sharing and recipient actions

Venue header sharing forwards its validated venue journey to the existing
`share_location` event, including `favorites_own` / `favorites_other` context.
The existing share RPC retains channel and outcome. These are handoffs (including
unavailable destinations), not confirmed sends, deliveries, or recipient visits.
The Instagram venue action copies text and opens Instagram; it does not create a
Story. Existing internal channel values remain compatible with Passport tracking.

Public venue pages no longer attempt an automatic app launch. They offer explicit
Open in app and store actions, and tell new installers to return to the original
link. Installation recovery remains deferred. Other public share pages retain
their existing behavior.

The existing website GA integration receives `venue_recipient_action` with a
numeric `venue_id` and bounded `action`: view, open_app, app_store, or google_play.
Admin previews are excluded; early events queue until GA initializes. Existing
store click events remain separate. Views include direct visits, not only shared
links; clicks are attempts, not successful app launches or installs. Sender and
recipient events are separate aggregate measurements, with no person-level join
or share token. No new database migration is required for these additions.
Production deployment remains held for the coordinated builds.

### City-guide attribution

Guide venue links carry `?guide=<city-slug>` and emit `guide_venue_click` with
numeric venue ID and city campaign. Public venue pages resolve that slug against
published guides; unknown, malformed, or duplicate query values fall back to
ordinary venue attribution. Valid context is forwarded to both store links and
recipient action events. Canonical venue URLs remain free of campaign context.

Store campaign names remain the requested city campaign on both platforms, even
for Meta visitors. Website events record `traffic_source` separately as `meta`
or `unattributed`; the latter must not be reported as proven organic traffic.
This replaces the previous iOS-only Meta campaign override. Existing Meta visit
session memory is retained. GA events queue before initialization, and analytics
failures do not block navigation. No account identity or installation recovery
is added; store downloads and app signups remain separate measurement stages.
