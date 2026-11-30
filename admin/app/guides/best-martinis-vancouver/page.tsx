import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import AppStoreLink from "@/components/AppStoreLink";
import GooglePlayLink from "@/components/GooglePlayLink";
import JsonLd from "@/components/JsonLd";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";
import { VANCOUVER_GUIDE_CAMPAIGN } from "@/lib/appStoreLink.mjs";
import { createBreadcrumbList, siteShareImage } from "@/lib/seo";
import { formatRating } from "@/lib/format";
import { fetchVancouverGoldenGlass } from "@/lib/publicGoldenGlass";

const title = "Best Martinis in Vancouver: Golden Glass Rankings";
const description = "See Vancouver’s Golden Glass Martini rankings, based on Tini Time Club member reviews. Compare member scores and reviewer counts, find each bar’s address, and get directions.";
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
    { name: "Martini Guides", url: "https://tinitimeclub.com/guides" },
    { name: "Best Martinis in Vancouver", url: canonical },
  ]),
};

const storeButton =
  "inline-flex min-h-12 items-center justify-center rounded-md border border-emerald-950 px-4 py-2 text-center font-bold transition hover:bg-chartreuse focus-visible:outline-2 focus-visible:outline-offset-4";

function directionsUrl(name: string, address: string) {
  const query = new URLSearchParams({
    api: "1",
    destination: `${name}, ${address}`,
  });
  return `https://www.google.com/maps/dir/?${query}`;
}

const snapshotDate = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "long",
  timeZone: "America/Vancouver",
});

export default async function VancouverMartiniGuidePage() {
  await connection();
  const venues = await fetchVancouverGoldenGlass().catch(() => {
    console.error("Could not load the Vancouver Golden Glass guide.");
    return null;
  });
  const refreshedAt = venues?.[0]?.refreshedAt;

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
              <Link href="/guides" className="underline underline-offset-4">
                Martini Guides
              </Link>
              {" / Vancouver"}
            </p>
            <h1 className="mt-4 max-w-3xl text-5xl font-black leading-none tracking-tight sm:text-7xl">
              Best Martinis in Vancouver
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-white/85">
              The Vancouver region&apos;s Golden Glass rankings, based on
              taste and presentation scores from Tini Time Club members.
            </p>
            {refreshedAt ? (
              <p className="mt-5 text-sm text-white/75">
                Rankings updated{" "}
                <time dateTime={refreshedAt}>
                  {snapshotDate.format(new Date(refreshedAt))}
                </time>
              </p>
            ) : null}
          </div>
        </section>

        <div className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-14">
          <section aria-labelledby="rankings">
            <h2 id="rankings" className="text-3xl font-black tracking-tight sm:text-4xl">
              Vancouver Golden Glass rankings
            </h2>
            {venues === null ? (
              <p className="mt-4">Rankings are temporarily unavailable. Check back soon.</p>
            ) : venues.length === 0 ? (
              <p className="mt-4">No Vancouver venues currently qualify for Golden Glass.</p>
            ) : (
              <ol className="mt-6 grid list-none gap-4 sm:grid-cols-2">
                {venues.map((venue) => (
                  <li
                    key={venue.id}
                    className="flex flex-col rounded-lg border border-emerald-950/15 bg-white/55 p-5 sm:p-6"
                  >
                    <p className="font-mono text-xs font-bold uppercase tracking-wide text-violet-700">
                      #{venue.rank}{venue.neighbourhood ? ` · ${venue.neighbourhood}` : ""}
                    </p>
                    <h3 className="mt-2 text-2xl font-black tracking-tight">{venue.name}</h3>
                    <p className="mt-2 mb-4 text-emerald-950/80">
                      <strong>{formatRating(venue.score)}/5</strong>
                      {" · "}{venue.reviewers} distinct reviewers
                    </p>
                    {venue.address ? (
                      <p className="mb-4 text-sm leading-6 text-emerald-950/80">{venue.address}</p>
                    ) : null}
                    <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold">
                      <Link className="underline underline-offset-4" href={`/p/${venue.id}`}>
                        View club reviews<span className="sr-only"> for {venue.name}</span>
                      </Link>
                      {venue.address ? (
                        <a className="underline underline-offset-4" href={directionsUrl(venue.name, venue.address)}>
                          Get directions<span className="sr-only"> to {venue.name}</span>
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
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
            <h2 id="method" className="text-xl font-black">How Golden Glass ranks venues</h2>
            <p className="mt-2 leading-7 text-emerald-950/80">
              A venue needs ratings from at least three different members to
              qualify. Each member contributes one average per venue. The
              displayed score is the member average; Golden Glass also accounts
              for the number of reviewers when determining rank.
            </p>
            <p className="mt-3 text-sm">For adults of legal drinking age. Please drink responsibly.</p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
