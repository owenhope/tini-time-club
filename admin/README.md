# Tini Time Club — Admin

Operations dashboard for TTC. Next.js (App Router) + Supabase service role.
This is the web surface that grows into business operations (claiming,
offers, featured placement), public share pages, and the in-house analytics
platform — see GROWTH_PLAN.md at the repo root.

## Running

Use Node 24 LTS (the repository also supports Node 22.13+). Ensure the selected
Node version is first on `PATH` before running npm commands.

```bash
npm --prefix admin run dev
```

Opens on http://localhost:3001. Public pages live at `/` and `/r/<review-id>`;
the operator dashboard lives under `/admin` and `/admin/login`. Requires
`admin/.env.local`:

| var                         | what                                         |
| --------------------------- | -------------------------------------------- |
| `SUPABASE_URL`              | project URL (currently the dev project)      |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key — server-only, bypasses RLS |
| `ADMIN_PASSWORD`            | the sign-in password                         |
| `SESSION_SECRET`            | HMAC secret for the session cookie           |

Keys can be fetched with `npx supabase projects api-keys --project-ref <ref>`.
Point at production by swapping `SUPABASE_URL` + service key.

## Tests

Run `npm --prefix admin test` from the repository root. This runs both the
Node test runner for `lib/__tests__/*.test.mjs` and Jest with Next's compiler
for `lib/__tests__/**/*.test.ts`. The root app's Jest command intentionally
excludes admin; run both commands when changing both apps.

The runners can also be invoked separately with `test:node` and `test:unit`.
Type checking and linting remain `npm --prefix admin run typecheck` and
`npm --prefix admin run lint`.

## Website caching and database rollout

Public city guide lists and Golden Glass rankings share a server cache tag.
Admin edits to locations, regions and ranking snapshots expire it. Database-only
publications such as the weekly job rely on 60-second background revalidation.
The first request after that window can see the prior snapshot. Venue and
review pages keep request-scoped reads for privacy checks and signed photos.
The sitemap stays dynamic so moderation changes affect the next request.

Two additive, service-role-only RPCs reduce data transfer and round trips.

- `20261211230000_public_venue_sitemap.sql` returns one row per venue with the
  newest visible review timestamp. Check `/sitemap.xml` after a privacy change.
- `20261211231000_admin_member_summary.sql` reads Members totals and all four
  Passport tiers together. Compare the header and tiers on `/admin/users`
  with and without a search. They should remain global.

Each page retains its prior reads for a missing RPC (PGRST202). Other errors
surface normally. Follow the repository's target and migration checks for
each environment. An app rollback can leave these read-only RPCs in place.

## Auth model (deliberately minimal)

One shared password (`ADMIN_PASSWORD`) exchanged for a 7-day HMAC-signed
httpOnly cookie; `proxy.ts` gates `/admin` and `/admin/*` except
`/admin/login`. Single-operator tool for now — swap for Supabase Auth with an
email allowlist when a second admin exists. The service-role key never leaves
the server (`server-only` imports make client-side use a build error).

## What exists

- **Dashboard** — member/review/location totals, top locations, and newest
  signups (email + join date from `auth.users`).
- **Live** — automatically refreshed anonymous/member audience, seven-day
  traffic, visitor-to-member installations, and the latest privacy-safe app
  actions. Anonymous figures are distinct random installations, not inferred
  people; installation and session IDs never reach the rendered feed.
- **Product analytics** — onboarding and first/second-review funnels from
  authoritative rows; follows, likes, comments, shares, and invites from their
  source tables; plus D7 installation retention, auth-session health, and app
  version adoption from privacy-safe mobile telemetry.
- **Users** — searchable list (rank tier, review count, email, join/last
  sign-in), detail view with the member's reviews, verify/unverify, and
  soft-delete/restore (`profiles.deleted` — same flag the app respects).
- **Public review links** — `/r/<review-id>` renders a public, photo-forward
  review page and attempts the native app deep link.
- **Share analytics** — review share events are written through
  `log_review_share(...)` into `review_share_events`; the analytics page shows
  share volume, channel split, and top sharers.

## Deploying

Built with Vercel in mind: set the four env vars, root directory `admin/`.
Do not deploy pointed at prod until the auth story is upgraded past a shared
password, or at minimum the deployment is IP-restricted / behind Vercel
authentication.

## Member emails

`/admin/emails` supports one member, selected members (up to 500), or all
eligible members. Apply `20260915180000_admin_email_campaigns.sql` and
`20260915190000_admin_email_audience_exclusions.sql` to the admin's backend first. Drafts freeze the message, sender, unsubscribe origin,
and deduplicated recipient list. Accounts must be active with confirmed email;
opt-outs are checked when drafting and again before delivery.

Choosing all eligible members loads a complete list of usernames and email
addresses beside the composer. Remove individual recipients with × or use
Restore all. These exclusions apply only to that email and are enforced when
the draft recipient list is saved; they do not unsubscribe the member.

Add these server-only variables to `admin/.env.local` and deployment settings:

- `RESEND_API_KEY`: Resend sending API key.
- `RESEND_FROM_EMAIL`: verified sender, e.g. `hello@tinitimeclub.com`.
- `EMAIL_PUBLIC_URL`: public HTTPS origin serving this app's unsubscribe routes.

Deploy the public `/email/unsubscribe` page and `/api/email/unsubscribe` POST
handler against the same database before setting `EMAIL_PUBLIC_URL`. Leaving
it unset permits composing and reviewing drafts but disables sending. Create
a fresh draft after changing sender settings. Never point development email
links at a production app backed by a different database.

Sending advances in chunks of ten while the page is open. History allows
resuming after a reload. Each recipient has a stable Resend idempotency key;
interrupted attempts wait five minutes before retry. After 23 hours, uncertain
attempts require checking Resend manually rather than risking duplicates.
"Accepted" means Resend accepted the email, not that it reached the inbox.
Resend's dashboard contains delivery and bounce details. This UI does not
override Resend quotas; a rate/quota error pauses the campaign.

Member broadcasts include opt-out links and RFC 8058 one-click unsubscribe.
Use an appropriately subscribed audience for promotional content; account
creation alone is not recorded as marketing consent by this feature.

Validation: `npm --prefix admin test`, `npm --prefix admin run typecheck`,
and `supabase test db supabase/tests/admin_email_campaigns.test.sql`.

## Feature usage

`/admin/analytics/features` ranks app screens and actions separately from admin
pages and operations. Date windows use UTC; filters retain the selected surface,
environment, and sort order when changing the date range. Unique app reach means
signed-in member accounts; installations include visitors and must not be added
to member counts. Admin reach counts signed-in sessions because the shared login
cannot identify individual operators. Events contain allowlisted names only,
without URLs, search text, form contents, or target member/content IDs.

Deployment order:

1. Apply `20261029020000_feature_usage_ranking.sql` to the intended backend,
   following the environment verification and dry-run rules in `RELEASE.md`.
2. Deploy the updated `app-events` Edge Function to that same backend.
3. Deploy the admin and publish the compatible app update.

Admin events use `ADMIN_ANALYTICS_ENVIRONMENT` when set, otherwise `VERCEL_ENV`,
and default to `development` locally. Valid values are `production`, `preview`,
and `development`. Set the override on non-Vercel hosts. The ranking defaults to
production even when browsing a development backend; select Development to see
local testing. App events retain their app build environment.

Screen coverage begins with this release; older app versions and pre-deployment
admin visits cannot be backfilled. Existing allowlisted app actions retain their
history. Legacy Index/share tables are excluded from this ranking because they
lack environment labels. Automatic Activity loads and Passport awards are not
screen visits. Share attempts are not confirmed deliveries. Admin actions record
successful server operations, not browser button clicks; email processing counts
batches and notification submission does not imply push delivery. Tracking is
best effort; failures must not interrupt app or admin operations.

The new tables and aggregate RPC are service-role-only. The admin ingestion route
checks the signed session and same-origin POST, only accepts page events, and uses
UUID event IDs for duplicate delivery protection. Server action tracking hashes
the session cookie and never stores the credential itself.

## App store reviews

The admin page at `/admin/store-reviews` reads written reviews directly from the stores. Configure these server environment variables in the admin hosting environment or in `admin/.env.local` for local use.

- App Store Connect team API key with access to customer reviews for app 6741620393: `APP_STORE_ISSUER_ID`, `APP_STORE_KEY_ID`, and `APP_STORE_PRIVATE_KEY` (the .p8 contents).
- Google Play service account with the Android Publisher API enabled and review access to `com.ohope.tinitimeclub` in Play Console: `GOOGLE_PLAY_CLIENT_EMAIL` and `GOOGLE_PLAY_PRIVATE_KEY` (client_email and private_key from the service account credentials).

Private keys accept PEM newlines or escaped newline characters. Google Play's reviews API covers the last seven days of activity. The dashboard does not archive reviews.

### Marketing reports

Marketing lives at `/admin/marketing/web`, `/admin/marketing/app-store`, and
`/admin/marketing/social`. The old `/admin/store-reviews` URL redirects to App
Store and preserves both review pagination cursors. Review averages describe
only the displayed written reviews, not all-time store ratings.

Web and Social read directly from their source APIs; Metricool is not a reporting
dependency. Provider adapters return the shared `MarketingReport` shape, keeping
page rendering independent of the provider. Missing configuration, failed reads,
and unavailable metrics never become zeroes. These are request-time reports, not
a historical warehouse. Each report states its own reporting window.

Configure these **server-only** environment variables in the admin deployment:

- Web: `GA4_PROPERTY_ID` (numeric property ID, not the G- measurement ID),
  `GA4_CLIENT_EMAIL`, `GA4_PRIVATE_KEY`. Enable the Google Analytics Data API and
  grant that service account Viewer access to the property. Only web-platform
  traffic is requested, using the shared 7/30/90-day and custom date controls.
  Calendar dates are interpreted in the property's timezone; today may be
  incomplete. Headline metrics compare the preceding equal-length period.
  Daily charts cover sessions, page views, and engaged sessions. Acquisition
  shows channels and the top 20 session source/medium pairs.
- Social: `INSTAGRAM_ACCOUNT_ID`, `INSTAGRAM_ACCESS_TOKEN`, and optionally
  `META_GRAPH_API_VERSION` (default `v27.0`). This adapter uses Instagram API with
  Facebook Login: a professional Instagram account linked to a Facebook Page,
  with a token authorized for Instagram insights (`instagram_basic`,
  `instagram_manage_insights`, and the applicable Page permissions). It requests
  reach, views, and total interactions directly from Meta for 28 complete UTC
  days. Refresh expiring tokens through the account's normal secret-management
  process. Other social platforms are not yet integrated.
- App Store and Google Play reviews use the existing credentials documented
  above. Apple download, impression, and conversion reports are not integrated;
  the App Store page labels this explicitly and links to the store consoles.

Do not paste credentials into source files or the browser. API response bodies
and credentials are never included in reporting error messages.

API references: [Google Analytics runReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport)
and [Meta Instagram insights](https://developers.facebook.com/docs/graph-api/reference/shadow-ig-user/insights).

The reminder preview includes today's message throughout the Vancouver calendar
day. It is a calendar preview, not a delivery queue; native reminders still fire
at 4pm in each member's device timezone.

Social post performance uses the shared date picker to select **publication
dates in UTC**, while the account snapshot stays on the last 28 complete days.
Post insights are lifetime organic totals, not engagement events within the
selected date window. Engagement rate is lifetime interactions divided by reach;
zero or unavailable reach leaves the rate unavailable. Paid/boosted counts may
differ from the combined Instagram UI. Posts with failed insights retain their
available public likes/comments and show dashes for unavailable values.

The account snapshot and post report render independently. Successful reports
revalidate after five minutes, keyed by account, API version and UTC period.
Partial post reports can include unavailable metrics until the next refresh.
Post retrieval has a 45-second overall deadline.

The post reader scans at most 500 recent media objects and displays at most 100
matching posts, with a visible truncation notice. It fetches insights with bounded
concurrency and never follows token-bearing pagination URLs; only cursor values
are sent to the fixed Meta host. The chart ranks the top ten available interaction
counts. Meta may delay insights by up to 48 hours.

### Store acquisition analytics

The separate Marketing → App Store and Google Play pages share the 7/30/90-day and custom date controls
with Web and Social. Each store has its own reviews. Acquisition filters do not filter written reviews.

Apple uses `APP_STORE_ANALYTICS_KEY_ID`, `APP_STORE_ANALYTICS_ISSUER_ID`, and
`APP_STORE_ANALYTICS_PRIVATE_KEY`, separately from the review key. An ONGOING
and a ONE_TIME_SNAPSHOT analytics report request must exist for the app.
Initial reports take 1–2 days. Standard downloads and discovery reports are
read as gzip TSV segments; the newest processing-date partition replaces earlier
versions of the same event date. Downloads include first-time and redownloads,
not updates/restores. Icon impressions are non-unique and exclude page views.
The displayed downloads/impressions ratio is **not** Apple's deduplicated
unique-device conversion rate. Missing days stay null, not zero.

Google Play uses the existing `GOOGLE_PLAY_CLIENT_EMAIL` and
`GOOGLE_PLAY_PRIVATE_KEY`, plus `GOOGLE_PLAY_REPORTS_BUCKET` (bucket name only,
`pubsite_prod_rev_…`). Give that service account global **View app information**
access in Play Console. The Storage read-only OAuth scope reads monthly
`stats/installs/*_country.csv` and `stats/store_performance/*_country.csv`
exports. Only one breakdown is used to avoid double counting. CSV decoding
supports UTF-16 BOMs and quoted fields. Device installs, daily listing visitors,
and listing acquisitions/visitors conversion are distinct metrics; these exports
do not provide total store impressions. Google reports can lag 3–7 days.

Reports are cached for 15 minutes. Missing credentials, pending reports, errors,
and reported zeroes are distinct states. Conversion summaries use weighted
ratios, only on dates with both numerator and denominator, never summed daily
percentages. Credentials and signed report URLs stay on the server.
