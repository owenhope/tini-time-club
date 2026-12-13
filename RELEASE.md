# Release process

Three environments, each with its own bundle identifier, URL scheme, icon,
Supabase project, EAS environment and EAS update channel. They install
side-by-side on one device.

| Environment | Bundle id                        | Scheme                | EAS env / channel | Branch         |
| ----------- | -------------------------------- | --------------------- | ----------------- | -------------- |
| development | `com.ohope.tinitimeclub.dev`     | `tini-time-club-dev`  | `development`     | working branch |
| preview     | `com.ohope.tinitimeclub.preview` | `tini-time-club-prev` | `preview`         | release branch |
| production  | `com.ohope.tinitimeclub`         | `tini-time-club`      | `production`      | `main`         |

## Branch flow

```
working branch ──npm run verify + development/preview testing──▶ merge to main
                                                                   │
                                                     production build or OTA
```

There is no shared `development` release branch and there are no automated EAS
release integrations. Development happens on working branches and preview
builds are created directly from the branch under test. `main` is always the
latest live source, including production OTA fixes.

Validation is local. The GitHub Actions workflows (`Main audit` in `ci.yml`
and `Database tests` in `db.yml`) are disabled, so pull requests and pushes to
`main` run no checks. Run `npm run verify` before merging or building, and
`supabase test db` for database changes. Root Jest excludes the separately
tested admin application.

The workflow files remain in `.github/workflows/`. To re-enable one, run
`gh workflow enable "Main audit"` or `gh workflow enable "Database tests"`.
`ci.yml` validates release config with placeholder variables, so add a
placeholder for any newly required release variable (currently
`EXPO_PUBLIC_META_CLIENT_TOKEN` is missing) before re-enabling it. Its iOS
bundle export proves compilation only and must never be published.

## Test policy

Automated tests protect behavior that can break accounts, releases, or stored
data: authentication and startup routing, Supabase boundaries, upload/write
orchestration, permissions, deep links, membership gates, calculations, and
accessibility contracts. Pure presentation belongs in simulator and preview
build review. Do not add mock-heavy renderer tests whose only assertion is an
exact color, spacing value, font token, or other implementation detail.

## Versioning

`version` in `app.config.ts` is the single source of truth for the marketing
version. `package.json` mirrors it for tidiness; nothing reads it.

Build numbers are **not** in the repo. `eas.json` sets
`appVersionSource: "remote"`, so EAS owns `buildNumber` / `versionCode` per
platform and `autoIncrement` bumps it on every `preview` and `production`
build. Never hand-edit a build number.

**Bump `version` for every native release**, using semver against user-visible
change:

- **patch** (3.0.1) — bug fixes only
- **minor** (3.1.0) — new features and backward-compatible data additions
- **major** (4.0.0) — Expo SDK upgrade or a breaking route, deep-link, stored-data, or data-model change

This matters beyond bookkeeping: `runtimeVersion.policy` is `appVersion`, so
the version string is what pairs an OTA update with a native binary. Two
native builds sharing one version can be served each other's JS. That is
exactly the trap 3.0.0 avoids — 2.2.7 already shipped as production build 58
on SDK 52, and this tree is SDK 57.

Rule of thumb: **changed anything native (SDK, plugin, permission, native
dep)? bump at least the minor and never reuse a shipped version.**

## Building

```bash
# Build the dev client once for a simulated device (JS iterates over Metro
# afterwards). Simulated devices are booted and managed via Device Hub —
# Xcode's replacement for the Simulator app — the EAS profile name is
# unchanged.
npx eas build --profile ios-simulator --platform ios

# Use the installed dev client against development Supabase
npm run start:dev

# Use that same dev client against production Supabase
npm run start:prod

# Branch preview → TestFlight, points at the dev Supabase project
npx eas build --profile preview --platform ios
npx eas submit --profile preview --platform ios --latest

# Production → TestFlight → App Store
EXPO_NO_DOTENV=1 npx eas build --profile production --platform ios
npx eas submit --profile production --platform ios --latest

# Or build and submit the production TestFlight build in one command
npm run release:testflight

# Production Android → Google Play production track (auto-submit)
npm run release:android
```

Production builds must not read `.env.local`. Expo CLI loads it while
evaluating `app.config.ts` on your machine, and its `BACKEND_ENV=development`
pairs the production app with the dev backend, which the config rejects
("Release app identity does not match its required backend environment").
The release scripts set `EXPO_NO_DOTENV=1`; add it to any production
`eas build` you run by hand.

Android submission uses a Google Play service account whose JSON key is
stored in EAS credentials (Android → production → Google Service Account), not
in the repo. The `production` submit profile publishes to the production track
as a completed release, so it goes live once Google's review passes; change
`releaseStatus` to `draft` in `eas.json` to stage it in Play Console instead.

`preview-adhoc` exists for the occasional ad-hoc install on a registered
device without going through TestFlight review.

### Android development and preview

Android uses the same environment identities in the table above as package
names. The `android-development` profile produces a development-client APK;
`android-preview` produces a standalone APK against development Supabase.
Both explicitly declare their app and backend environments.

```bash
# Cloud development build; install the APK on an emulator or physical device.
npm run build:android:dev
npm run start:dev
# Press a in Metro to open the installed client on a connected Android device.

# Alternatively, compile and launch locally with Android SDK and Java installed.
npm run android

# Standalone preview APK, without Metro.
npm run build:android:preview
```

Use a supported Node runtime in the shell that launches Gradle (Node 24 is
verified locally). If Expo's config generation fails with `parseEnv is not a
function`, check `which -a node`: an older system Node can be selected by a
previously started Gradle daemon. Stop that daemon with `cd android &&
./gradlew --stop`, select the supported Node runtime, then rerun `npm run android`.
The local build installs missing SDK/NDK components on its first run and needs
an emulator with a complete system image or a connected device.

Before testing native integrations, configure these in the matching EAS
environment:

- `GOOGLE_MAPS_API_KEY_ANDROID`: enable Maps SDK for Android and restrict the
  key to the package name and signing certificate used by that build.
- `GOOGLE_SERVICES_JSON`: an EAS file variable containing the Firebase Android
  app configuration for that package. Upload the FCM v1 service-account
  credential separately through EAS credentials for push delivery.

These are optional for the initial development build, but maps and remote push
must not be considered working until configured and tested. Development push
also requires `EXPO_PUBLIC_ENABLE_DEV_PUSH_NOTIFICATIONS=1`.
Never commit Firebase or service-account credential files.

Android Google sign-in also needs OAuth clients registered for each package
and signing certificate. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in each EAS
environment to an OAuth client of type **Web application** in the same Google
project, and include that client ID in Supabase's Google provider allowlist.
Restart Metro after changing it; an OTA or rebuilt binary is needed for
standalone apps. The iOS client ID must not be used as Android's web client ID.
Include the
Play App Signing certificate when testing a future Play-distributed build.

Android is not yet production-qualified. Before publishing, test startup,
visitor discovery, email/Google login, auth callback links, onboarding,
review/photo publishing, maps/location, push-open routing, sharing, account
deletion, system back navigation, and keyboard/safe-area layout on devices.
Resolve access for existing Apple-only accounts, configure Play submission,
and validate a Play-installed release. The existing production profile remains
the production-backend target; preview APKs must never be uploaded as the
production package.

### Photo upload limits

Hosted development accepts JPEG and PNG uploads up to 1 MiB (1,048,576 bytes)
for public `avatars` and 3 MiB (3,145,728 bytes) for private `review_images`.
These are Storage API bucket settings. Database migration history does not
track them. The client bounds the long edge at 512 and 1,080 pixels respectively
and checks encoded bytes in `utils/photoUpload.ts`.

Before changing another environment, verify its project and supported clients,
including older app builds and import jobs. Read each bucket with `getBucket`,
retain its visibility and record the previous limits. Use `updateBucket` on
the approved environment only. Verify both MIME types, the exact size boundary,
one byte over, and a disallowed type using disposable objects. Remove only test
objects. For rollback restore the recorded settings on the same buckets.

### 4.0 visitor preview backend

The signed-out **Discover Martinis** path requires the `is_public` profile
migration and sanitized `public-content` Edge Function in every backend serving
a 4.0 build. Their production rollout is additive: the migration leaves the
legacy six-argument `feed_reviews` RPC in place for the currently live app, and
the new Edge Function is read-only.

The privacy-safe app-usage tables and `app-usage` heartbeat are deployed in
development and production. Their rollout is additive: older clients do not
call the endpoint, and heartbeat failures never block startup or navigation.

```bash
supabase db push
supabase functions deploy public-content
supabase functions deploy app-usage
supabase functions deploy app-events
```

The shared migration directory contains two independently deployed versions:

- `20260820120000_public_profile_visibility.sql` — required in development and
  production before distributing 4.0.
- `20260820143000_app_usage_presence.sql` — additive usage tables and the
  service-role-only admin summary RPC.
- `20260822220000_product_analytics_events.sql` — allowlisted product events
  plus service-role-only retention, auth-health, and version summaries.

Never run an unreviewed bare `supabase db push` against production while those
versions are pending. Stage only reviewed production migrations in an isolated
workdir, run `supabase db push --dry-run` there, and confirm the exact allowlist
before applying it. Production Edge Functions are deployed by explicit name.

The function accepts the app's project-scoped anonymous JWT, then exposes only
its explicit public projection. The Edge gateway rejects requests without a
valid project JWT. Raw profile/review/comment tables and the private review
image bucket remain unavailable to anonymous clients. Existing and new profiles
default to visitor-visible; members can opt out in Edit Profile.
The usage endpoint requires the project's JWT, stores a random per-installation
UUID and app metadata, but no IP address, advertising identifier, or device
fingerprint. It derives visitor/member status from Supabase Auth on the server.
The admin dashboard labels anonymous totals as installations rather than people
and treats a heartbeat within 15 minutes as active now.

The product-event endpoint uses the same project-JWT requirement and derives
member identity on the server. The client may send only an allowlisted event
name plus installation/session/version metadata; arbitrary properties,
usernames, review text, and client-asserted user IDs are never persisted.
Delivery failures are contained by the analytics module and must not block app
behavior. Deploy the database migration before `app-events`, then release the
matching JavaScript instrumentation.

## OTA updates

Channels map 1:1 to environments. An update only reaches builds whose
`runtimeVersion` matches, so JS-only fixes can ship without a store review:

```bash
npx eas update --branch preview --platform ios --environment preview \
  --message "fix: ..."
npx eas update --branch production --platform ios --environment production \
  --message "fix: ..."
```

Anything touching native code needs a new build, not an update.

## Environment variables

Managed in EAS (`npx eas env:list <env>`), not in the repo. `.env.local` is
for local Metro only and is gitignored. The `start:dev` and `start:prod`
scripts execute Metro with the selected EAS environment, so those values take
precedence over `.env.local`.

`APP_ENV` controls the native app identity. `BACKEND_ENV` records which backend
that app instance is using. `start:prod` deliberately keeps `APP_ENV=development`
so the installed development client still opens through its `.dev` URL scheme,
while its Supabase URL and anon key come from the production EAS environment.

Configuration rejects unknown environment names. Preview defaults to and must
use `BACKEND_ENV=development`; production must use `BACKEND_ENV=production`.
Development clients can use either backend. These checks validate declared
targets, not the Supabase project's actual identity: before any release, still
verify the URL/key project, EAS channel, runtime version, and selected commit.

Each environment must define:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_META_APP_ID`
- `EXPO_PUBLIC_META_CLIENT_TOKEN`
- `EXPO_PUBLIC_SENTRY_DSN`
- `SENTRY_ORG`
- `SENTRY_PROJECT`
- `SENTRY_AUTH_TOKEN` (secret)

The Supabase URL and anon key must **match** — the anon key is a JWT signed for
one project ref, so a key from another project is rejected. The Meta app ID is
required for the Instagram Stories handoff. The Meta app ID and client token
(Meta app → Settings → Advanced → Security) configure the Meta SDK, which
reports installs through SKAdNetwork/AEM so iOS 14+ app install campaigns can
run. It forwards only `onboarding_completed`, `new_review`, and
`view_location` as Meta standard events, without properties. Development
builds may omit the client token; the SDK then records nothing from JS. Preview and production config
generation fails when any of these variables is missing. Verify every EAS
environment with:

```bash
npx eas env:list development
npx eas env:list preview
npx eas env:list production
```

Sentry's Metro and native config plugins upload release source maps during
preview and production builds. Development and simulator profiles disable the
upload; release profiles require the Sentry organization, project, and secret
auth token above so stack traces resolve to the checked-in TypeScript source.

Push events are generated by database triggers, so notification behavior is
consistent across app builds. Use a separate Supabase project when development
activity must not notify production users.

### Sign in with Apple account deletion

The `delete-account` Edge Function exchanges a fresh Apple authorization code
and revokes the resulting token before deleting an Apple-linked account. It
requires these function secrets in every Supabase project used by the app:

- `APPLE_TEAM_ID` — Apple Developer team identifier
- `APPLE_KEY_ID` — identifier of a Sign in with Apple `.p8` key
- `APPLE_PRIVATE_KEY` — the complete private `.p8` key contents

These values are server-only and must never use an `EXPO_PUBLIC_` prefix or be
committed to the repository. Do not deploy the updated deletion function until
all three are configured in both the development and production Supabase
projects. The function creates a five-minute client secret for each deletion;
the private key itself does not leave Supabase. Every Apple-linked deletion must
include the fresh authorization payload; the pre-3.2 path that skipped
revocation was retired in 4.9.2.

## Minimum supported version

`app_release_policy` holds one row per platform: the minimum supported app
version and its store URL. Builds from 4.9.2 read it through
`get_app_release_policy_v1` at launch and on every return to the foreground,
and show a blocking "Update required" screen when their `version` is lower.
Equal passes, and the check fails open: offline, a missing or malformed
policy, or an unparsable version never blocks. Builds before 4.9.2 have no
check and are not affected by the floor.

The floor is always the **oldest version that still works against the current
backend**. Do not raise it for a new feature that older builds can live
without. Raise it only when a backend change breaks older builds (a dropped
RPC, a changed response shape, a newly required field), and set it to the first
version that works with that change.

When a release needs a higher floor, per platform:

1. Ship the new version and wait until it is live in that platform's store.
2. Raise the floor with the service role:

   ```sql
   update app_release_policy
   set min_supported_version = '4.10.0', updated_at = now()
   where platform = 'ios';
   ```

3. Only then deploy the backend change that breaks older builds.

Raising the floor before the store has the version strands users on a store
page with nothing to install; deploying the breaking change first breaks older
builds without telling them to update. Until most installs run 4.9.2 or newer,
keep backend changes compatible with older builds anyway, because those builds
never see the gate.

## Review and admin refactor rollout

Preparation ends at the release decision. Keep the mobile, database and web
rollouts separate. A push to main may publish the website. Record the last
working web deployment, per-platform build numbers, runtime versions, OTA
groups and database migration history before any approved change.

1. Compare the target project and branch with the release environment.
   Stage only the approved versions in an isolated migration directory.
   Stop on unexpected drift or a dry run that lists any other version.
   Check migration history after each stage. Never replay the index cleanup
   (`20261211223000`) just because it appears between release migrations.
2. Before distributing **any** client using v3, including an OTA, apply
   `20261211220000_review_photo_integrity.sql` separately. Keep v2 available.
   On development, run `review_photo_integrity.test.sql` to verify retries,
   mixed-version edits and stale-photo conflicts. On the target verify
   authenticated access to both versions, anonymous denial and private
   receipts. A v2 edit can still overwrite a concurrent edit. Only v3 checks
   the expected photo. Keep Storage limits unchanged until older uploader
   compatibility has been verified separately.
3. For the website, verify the service-only sitemap and Members RPCs
   (`20261211230000`, `20261211231000`). Compare the sitemap with visible
   venues and all seven member totals with the previous reads. Apply
   `20261211232000_admin_marketing_screens.sql` before enabling the new
   admin tracker. Verify the four Marketing rankings and absence of Health.
   Keep historical events. Check signed-out redirects, signed-in pages,
   guide invalidation and private profile exclusion before proceeding.
4. Test the candidate on physical iOS and Android devices against development.
   Include a cold cache, sign-in and switching accounts, interrupted photo
   publication and retry, edit conflict, pagination, comments and sign-out.
   Confirm the same tests on representative supported store builds. Check
   native dependencies and runtime against each installed binary before
   selecting a distribution method. Obtain explicit release approval.

### Monitoring and rollback

Compare errors, request latency, duplicate submissions, missing photos and
admin event failures with the pre-release baseline after each stage.
Stop expansion on any data loss, visibility regression, login failure, v2
regression or sustained error increase. Keep the minimum version unchanged.

- **Web** — restore the last verified deployment and recheck public visibility,
  redirects and operator access. Keep the additive RPCs and historical events.
- **Mobile** — halt phased releases. For OTA, restore the previous verified
  update for the affected platform, channel and runtime. For installed native
  builds, prepare a corrected build. Halting rollout cannot downgrade devices.
- **Database** — preserve v2, v3 and publish receipts while any installed
  client depends on them. Use a reviewed forward migration for corrections.
  Never delete a photo after an uncertain publish without checking references.
  Recheck the affected API and the prior client before resuming.

## Release checklist

1. Develop on a working branch with `npm run start:dev`.
2. Confirm the required variables above exist in the target EAS environment.
3. Run `npm run verify` and test against development Supabase. For the review
   and admin changes, follow the [refactor rollout](#review-and-admin-refactor-rollout)
   before any auto-deploying push or client distribution.
4. Create and test a preview build directly from the working branch when needed.
5. Merge the tested branch into `main` (no CI runs; step 3 is the check).
6. Stage the reviewed Supabase production allowlist in an isolated workdir;
   dry-run it, apply it, and verify the live app remains compatible.
7. Run `npm run start:prod` and test the same dev client against production.
8. Bump `version` in `app.config.ts` (and `package.json`) when the release has
   native changes.
9. From `main`, run `npm run release:testflight` for a native production build,
   or publish an OTA update for a compatible JS-only fix.
10. Verify the TestFlight build or OTA update, then tag the release.
11. If the release drops support for older builds, raise the minimum supported
    version once the store has it, before deploying the breaking backend change
    (see [Minimum supported version](#minimum-supported-version)).

## App privacy answers

Tini Time Club collects account, profile, review, comment, photo, favorite
place, notification, nearby-discovery, and first-party app-usage data to
operate the app and measure product usage. Anonymous app usage is represented
by a random installation UUID rather than contact details or a device
fingerprint. Public profiles and their published reviews may also be shown to
signed-out visitors unless the member disables visitor visibility. If App
Store Connect marks any collected data type as being used to track users, the
iOS app must include App Tracking Transparency and must request permission
before that tracking use.

The ATT prompt is configured through `expo-tracking-transparency` in
`app.config.ts` and requested once from the root layout. If App Review rejects
a build under Guideline 5.1.2(i), confirm App Privacy is current, submit a new
iOS build, and note that the tracking permission prompt appears at app launch.
