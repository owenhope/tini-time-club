import type { Metadata } from "next";
import AppStoreLink from "@/components/AppStoreLink";
import GooglePlayLink from "@/components/GooglePlayLink";
import JsonLd from "@/components/JsonLd";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";
import { VANCOUVER_GUIDE_CAMPAIGN } from "@/lib/appStoreLink.mjs";
import { createBreadcrumbList, siteShareImage } from "@/lib/seo";
import { venues } from "./venues";

const title = "Best Martinis in Vancouver: Where to Go & What to Order";
const description = "Where to order a classic, dirty, or inventive Martini in Vancouver, with neighbourhoods, house styles, and links to the bars’ menus.";
const canonical = "https://tinitimeclub.com/guides/best-martinis-vancouver";

export const metadata: Metadata = {
  title: `${title} | Tini Time Club`,
  description,
  alternates: { canonical },
  openGraph: {
    siteName: "Tini Time Club",
    type: "article",
    url: canonical,
    title,
    description,
    images: [siteShareImage],
  },
};

const breadcrumb = {
  "@context": "https://schema.org",
  ...createBreadcrumbList([
    { name: "Tini Time Club", url: "https://tinitimeclub.com/" },
    { name: "Best Martinis in Vancouver", url: canonical },
  ]),
};

const storeButton =
  "inline-flex min-h-12 items-center justify-center rounded-md border border-emerald-950 px-4 py-2 text-center font-bold transition hover:bg-chartreuse focus-visible:outline-2 focus-visible:outline-offset-4";

export default function VancouverMartiniGuidePage() {
  return (
    <div className="min-h-screen bg-paper text-emerald-950">
      <PublicHeader
        tone="cream"
        storeCampaign={VANCOUVER_GUIDE_CAMPAIGN}
        storePlacement="vancouver_guide_header"
      />
      <main>
        <JsonLd data={breadcrumb} />
        <section className="bg-emerald-950 px-5 py-14 text-white sm:px-6 sm:py-20">
          <div className="mx-auto max-w-5xl">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-chartreuse">
              The Vancouver guide
            </p>
            <h1 className="mt-4 max-w-3xl text-5xl font-black leading-none tracking-tight sm:text-7xl">
              Best Martinis in Vancouver
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-white/85">
              Start with your order, then pick the bar. Here&apos;s where to look
              for a classic gin Martini, a pickle-brine Dirty, or something
              a little less expected.
            </p>
            <p className="mt-5 text-sm text-white/75">
              Online menus checked <time dateTime="2026-11-30">November 30, 2026</time>.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-14">
          <nav aria-label="Quick picks" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-emerald-950/15 pb-6 text-sm">
            <strong>Short on time?</strong>
            <a className="underline underline-offset-4" href="#pourhouse">Classic: Pourhouse</a>
            <a className="underline underline-offset-4" href="#june-on-cambie">Dirty: June</a>
            <a className="underline underline-offset-4" href="#published-on-main">Savoury: Published on Main</a>
          </nav>
          <section aria-labelledby="where-to-go" className="mt-8">
            <h2 id="where-to-go" className="text-3xl font-black tracking-tight sm:text-4xl">
              Where to go and what to order
            </h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {venues.map((venue) => (
                <li
                  key={venue.id}
                  id={venue.id}
                  className="flex scroll-mt-6 flex-col rounded-lg border border-emerald-950/15 bg-white/55 p-5 sm:p-6"
                >
                  <p className="font-mono text-xs font-bold uppercase tracking-wide text-violet-700">
                    {venue.label}
                  </p>
                  <h3 className="mt-2 text-2xl font-black tracking-tight">{venue.name}</h3>
                  <p className="mt-2 font-bold">{venue.order}</p>
                  <p className="mt-2 mb-4 leading-7 text-emerald-950/80">{venue.description}</p>
                  <a
                    className="mt-auto self-start text-sm font-bold underline underline-offset-4"
                    href={venue.menu}
                  >
                    See the menu<span className="sr-only"> at {venue.name}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="take-it-with-you" className="mt-10 rounded-lg bg-violet-50 p-6 sm:p-8">
            <h2 id="take-it-with-you" className="text-3xl font-black tracking-tight">Take the next spot with you</h2>
            <p className="mt-3 max-w-2xl leading-7">
              See the club&apos;s photos and reviews on the map, save a bar for
              later, or log the Martini you tried. Browse without an account.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <AppStoreLink
                placement="vancouver_guide_body"
                campaign={VANCOUVER_GUIDE_CAMPAIGN}
                className={storeButton}
              >
                Download for iPhone
              </AppStoreLink>
              <GooglePlayLink
                placement="vancouver_guide_body"
                campaign={VANCOUVER_GUIDE_CAMPAIGN}
                className={storeButton}
              >
                Download for Android
              </GooglePlayLink>
            </div>
          </section>

          <section aria-labelledby="method" className="mt-9 max-w-2xl">
            <h2 id="method" className="text-xl font-black">How we picked these spots</h2>
            <p className="mt-2 leading-7 text-emerald-950/80">
              These are editorial suggestions based on published menus, not a
              tasting ranking or a Golden Glass leaderboard. Availability can
              change, so check the venue&apos;s current menu before heading out.
            </p>
            <p className="mt-3 text-sm">For adults of legal drinking age. Please drink responsibly.</p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
