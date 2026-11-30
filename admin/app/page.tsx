import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import AppStoreLink from "@/components/AppStoreLink";
import GooglePlayLink from "@/components/GooglePlayLink";
import { ANDROID_AVAILABLE } from "@/lib/appStoreLink.mjs";
import {
  IndexGlyph,
  MartiniGlyph,
  PassportGlyph,
  VerifiedGlyph,
} from "@/components/BrandGlyphs";
import JsonLd from "@/components/JsonLd";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";
import {
  createBreadcrumbList,
  siteAuthor,
  siteDescription,
  siteTagline,
} from "@/lib/seo";

export const metadata: Metadata = {
  alternates: {
    canonical: "https://tinitimeclub.com/",
  },
};

const homeJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Tini Time Club",
  url: "https://tinitimeclub.com/",
  description: siteDescription,
  datePublished: "2026-08-11",
  dateModified: "2026-11-23",
  author: siteAuthor,
  publisher: siteAuthor,
  about: {
    "@type": "SoftwareApplication",
    name: "Tini Time Club",
    applicationCategory: "LifestyleApplication",
    operatingSystem: ANDROID_AVAILABLE ? "iOS, Android" : "iOS",
  },
};

const homeBreadcrumbJsonLd = {
  "@context": "https://schema.org",
  ...createBreadcrumbList([
    { name: "Tini Time Club", url: "https://tinitimeclub.com/" },
  ]),
};

const features = [
  {
    title: "Find your next Martini",
    body: "Explore bars, restaurants, and hotel lounges on the map. See where the club is drinking, whether you’re close to home or discovering a new city.",
    eyebrow: "01 · Explore",
  },
  {
    title: "Check the Reviews",
    body: "Browse photos, tasting notes, and ratings for taste and presentation. Get a feel for the Martini before you choose where to order one.",
    eyebrow: "02 · Compare",
  },
  {
    title: "Save the good ones",
    body: "Keep your favorite locations close and follow people whose taste you trust. Turn their recommendations into your next night out.",
    eyebrow: "03 · Plan",
  },
  {
    title: "Let the club know",
    body: "Add a photo, rate your Martini, and share what made it memorable. Your review could help someone else find their new favorite spot.",
    eyebrow: "04 · Share",
  },
];

// Mirrors utils/ranking.ts in the app: the bar's liquor-shelf ladder, with
// the same thresholds and medal colors members see on their avatar rings.
const rankTiers = [
  { name: "Well", points: "0", color: "#B4783A" },
  { name: "Call", points: "50", color: "#9BA6B2" },
  { name: "Premium", points: "500", color: "#D4AF37" },
  { name: "Top Shelf", points: "1,000", color: "#8E7CE8" },
];

const indexTopics = [
  "Shaken or stirred?",
  "Dry, wet, or 50/50?",
  "Dirty, extra-dirty, filthy?",
  "Twist or olive?",
];

const downloadButtonClassName =
  "inline-flex min-h-16 w-full items-center justify-center rounded-[8px] border border-emerald-950 px-6 py-4 text-center text-base font-black text-emerald-950 transition hover:bg-emerald-950 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-950";

export default function PublicHomePage() {
  return (
    <main className="min-h-screen bg-paper text-emerald-950">
      <JsonLd data={homeJsonLd} />
      <JsonLd data={homeBreadcrumbJsonLd} />
      <section className="overflow-hidden bg-[#f8f5ef] text-emerald-950">
        <PublicHeader tone="cream" />
        <div className="mx-auto max-w-[1380px] px-4 pb-6 sm:px-5 lg:px-6">
          <div className="relative min-h-[78svh] overflow-hidden rounded-[8px] bg-emerald-950">
            <Image
              src="/nightlife-martini-table.png"
              alt="Martinis on a night out"
              fill
              priority
              sizes="100vw"
              className="object-cover opacity-72"
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(28,58,46,0.92),rgba(28,58,46,0.48)_54%,rgba(28,58,46,0.16))]" />
            <div className="relative z-10 flex min-h-[78svh] items-center px-5 py-16 sm:px-8 lg:px-14">
              <div className="max-w-2xl text-white">
                <p className="inline-flex rounded-[6px] bg-chartreuse px-3 py-2 font-mono text-xs font-black uppercase text-emerald-950 shadow-sm shadow-emerald-950/15">
                  Tini Time Club
                </p>
                <h1 className="mt-5 text-5xl font-black leading-[0.95] sm:text-6xl lg:text-7xl">
                  {siteTagline}
                </h1>
                <p className="mt-6 max-w-xl text-xl leading-8 text-white/86">
                  Discover nearby bars, compare Martini reviews from the club,
                  and save the spots you want to try next.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <AppStoreLink
                    placement="home_hero"
                    className="inline-flex min-h-12 items-center rounded-md bg-chartreuse px-5 py-3 text-sm font-black text-emerald-950 shadow-lg shadow-emerald-950/20 transition hover:bg-chartreuse-dark"
                  >
                    Download for iPhone
                  </AppStoreLink>
                  <GooglePlayLink
                    placement="home_hero"
                    className="inline-flex min-h-12 items-center rounded-md bg-chartreuse px-5 py-3 text-sm font-black text-emerald-950 shadow-lg shadow-emerald-950/20 transition hover:bg-chartreuse-dark"
                    comingSoonClassName="inline-flex min-h-12 items-center rounded-md border border-dashed border-white/40 px-5 py-3 text-sm font-bold text-white/80"
                  >
                    Download for Android
                  </GooglePlayLink>
                  <a
                    href="#club"
                    className="inline-flex min-h-12 items-center rounded-md border border-white/32 px-5 py-3 text-sm font-bold text-white transition hover:border-white/60 hover:bg-white/10"
                  >
                    See how it works
                  </a>
                </div>
              </div>
            </div>

            <div
              className="absolute right-5 top-24 hidden w-72 rounded-[8px] bg-[#f8f5ef] p-4 text-emerald-950 shadow-2xl shadow-emerald-950/30 lg:block"
              aria-hidden
            >
              <div className="flex items-center gap-3">
                <Image
                  src="/tini-time-logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-[8px]"
                />
                <div>
                  <p className="text-sm font-black">The club says</p>
                  <p className="text-xs font-semibold text-emerald-950/58">
                    4:56 PM
                  </p>
                </div>
              </div>
              <p className="mt-4 rounded-[8px] bg-emerald-50 p-3 text-sm font-semibold leading-5">
                Someone just found a five-star dry Martini near you.
              </p>
            </div>

            <div
              className="absolute bottom-8 right-8 hidden max-w-sm rounded-[8px] bg-chartreuse p-4 text-emerald-950 shadow-2xl shadow-emerald-950/25 md:block"
              aria-hidden
            >
              <p className="font-mono text-xs font-bold uppercase">
                Tonight&apos;s note
              </p>
              <p className="mt-2 text-2xl font-black leading-7">
                Crisp. Cold. Worth crossing town for.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        id="club"
        className="bg-paper px-5 py-20 text-emerald-950 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto w-full max-w-6xl">
          <div className="grid gap-7 md:grid-cols-[0.9fr_1.1fr] md:items-end">
            <div>
              <p className="font-mono text-xs font-bold uppercase text-violet-700">
                How it works
              </p>
              <h2 className="mt-3 text-4xl font-black leading-none sm:text-5xl">
                Your next great Martini starts here.
              </h2>
            </div>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2">
            {features.map((feature) => (
              <article
                key={feature.title}
                className="rounded-[8px] border border-emerald-950/10 bg-white p-6 shadow-sm shadow-emerald-950/5"
              >
                <p className="font-mono text-xs font-bold uppercase text-pimento">
                  {feature.eyebrow}
                </p>
                <h3 className="mt-4 text-2xl font-black leading-8 sm:text-3xl">
                  {feature.title}
                </h3>
                <p className="mt-4 max-w-xl text-base leading-7 text-emerald-950/70">
                  {feature.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="golden-glass"
        className="bg-emerald-950 px-5 py-20 text-white sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-[auto_1fr] md:items-start">
          <div
            className="flex h-24 w-24 items-center justify-center rounded-[8px] bg-white/10"
            style={{ color: "#D4AF37" }}
          >
            <MartiniGlyph size={52} />
          </div>
          <div>
            <p
              className="font-mono text-xs font-bold uppercase"
              style={{ color: "#D4AF37" }}
            >
              Golden Glass
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              Each city&apos;s best Martinis, ranked by members.
            </h2>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/72">
              The Golden Glass is the club&apos;s ranking of the best Martini
              spots in each of its regions — Vancouver, Seattle, New York, and
              the rest.
            </p>
            <Link
              href="/guides/best-martinis-vancouver"
              className="mt-6 inline-block font-bold text-chartreuse underline decoration-chartreuse/60 underline-offset-4 hover:decoration-chartreuse"
            >
              Explore the Vancouver Martini guide
            </Link>
          </div>
        </div>
      </section>

      <section
        id="passport"
        className="bg-violet-50 px-5 py-20 text-emerald-950 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-[auto_1fr] md:items-start">
          <div className="flex h-24 w-24 items-center justify-center rounded-[8px] bg-white text-emerald-900 shadow-sm shadow-emerald-950/10">
            <PassportGlyph size={52} />
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase text-violet-700">
              Passport
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              A stamp book of everywhere you&apos;ve been.
            </h2>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-emerald-950/72">
              Every member carries a Passport: a collection of stamps earned by
              doing things in the club. Review your first ten venues, try a new
              spirit-and-style combination, leave your fiftieth comment, become
              a Regular — each milestone stamps the book.
            </p>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-emerald-950/72">
              Every stamp is worth points, and points move you up the shelf.
              Everyone starts in the Well; your rank shows as a ring around your
              avatar, so the club can tell a regular from a rookie at a glance.
            </p>
            <ol className="mt-8 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
              {rankTiers.map((tier) => (
                <li
                  key={tier.name}
                  className="rounded-[8px] border border-emerald-950/10 bg-white p-4 shadow-sm shadow-emerald-950/5"
                >
                  <span
                    className="block h-8 w-8 rounded-full border-[3px] bg-white"
                    style={{ borderColor: tier.color }}
                    aria-hidden
                  />
                  <p className="mt-3 text-lg font-black leading-6">
                    {tier.name}
                  </p>
                  <p className="font-mono text-xs font-bold uppercase text-emerald-950/58">
                    {tier.points} pts
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section
        id="index"
        className="bg-paper px-5 py-20 text-emerald-950 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-[auto_1fr] md:items-start">
          <div className="flex h-24 w-24 items-center justify-center rounded-[8px] bg-emerald-950 text-chartreuse">
            <IndexGlyph size={52} />
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase text-violet-700">
              The Martini Index
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              Know your order. Or let fate hold the shaker.
            </h2>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-emerald-950/72">
              A pocket field guide to the classics — from a bone-dry Gin Martini
              to the Gibson, the Vesper, and the Espresso Martini — with the
              questions a good bartender will ask before they pour. Can&apos;t
              decide? Tap the glass and the club will pick one for you.
            </p>
            <ul className="mt-8 flex max-w-2xl flex-wrap gap-2">
              {indexTopics.map((topic) => (
                <li
                  key={topic}
                  className="rounded-full border border-emerald-950/15 bg-white px-4 py-2 text-sm font-bold"
                >
                  {topic}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section
        id="verified"
        className="bg-white px-5 py-20 text-emerald-950 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-[auto_1fr] md:items-start">
          <div className="flex h-24 w-24 items-center justify-center rounded-[8px] bg-violet-100 text-violet-700">
            <VerifiedGlyph size={52} />
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase text-violet-700">
              Verified Business
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              Run one of these bars? Make it official.
            </h2>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-emerald-950/72">
              Own or manage a place that pours a serious Martini? Send us a note
              and we&apos;ll take it from there.
            </p>
            <a
              href="/business"
              className="mt-8 inline-flex min-h-12 items-center rounded-md bg-emerald-900 px-5 py-3 text-sm font-black text-white transition hover:bg-emerald-800"
            >
              Get in touch
            </a>
          </div>
        </div>
      </section>

      <section className="overflow-hidden bg-emerald-950 px-5 py-20 text-white sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-2 md:items-center">
          <div className="relative mx-auto w-full max-w-md">
            <div className="relative aspect-[4/5] overflow-hidden rounded-[8px] bg-emerald-900 shadow-2xl shadow-emerald-950/45">
              <Image
                src="/nightlife-martini-booth.png"
                alt="Friends comparing Martinis around a cocktail table"
                fill
                sizes="(min-width: 768px) 448px, 100vw"
                className="object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-emerald-950/80 to-transparent" />
            </div>
            <div className="absolute -bottom-5 left-5 right-5 rounded-[8px] bg-[#f8f5ef] p-4 text-emerald-950 shadow-xl shadow-emerald-950/25 sm:left-auto sm:right-[-24px] sm:w-72">
              <p className="font-mono text-xs font-black uppercase text-pimento">
                Saved for later
              </p>
              <p className="mt-2 text-xl font-black leading-6">
                Crisp. Cold. Worth crossing town for.
              </p>
            </div>
          </div>
          <div>
            <p className="font-mono text-xs font-black uppercase text-chartreuse">
              Private enough for notes, social enough for plans
            </p>
            <h2 className="mt-4 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              Feel ready when someone asks where the good Martini is.
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-8 text-white/72">
              Tini Time Club brings together recommendations from people who
              were actually there. Follow their finds, compare notes, and choose
              your next Martini spot.
            </p>
            <a
              href="#download"
              className="mt-8 inline-flex min-h-12 items-center rounded-md border border-white/26 px-5 py-3 text-sm font-black text-white transition hover:border-white/56 hover:bg-white/10"
            >
              Download the app
            </a>
          </div>
        </div>
      </section>

      <section
        id="download"
        className="bg-chartreuse px-5 py-20 text-emerald-950 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid w-full max-w-6xl gap-8 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="font-mono text-xs font-black uppercase">
              {ANDROID_AVAILABLE
                ? "Available on iPhone and Android"
                : "Available on iOS · Android coming soon"}
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-black leading-none sm:text-5xl">
              Where is the best Martini near you?
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-emerald-950/75">
              Quick enough to use at the table, structured enough to remember
              later, and social enough to turn a good pour into a plan.
            </p>
          </div>
          <div className="grid w-full gap-3 md:w-72">
            <AppStoreLink
              placement="home_footer_cta"
              className={downloadButtonClassName}
            >
              Download for iPhone
            </AppStoreLink>
            {ANDROID_AVAILABLE && (
              <GooglePlayLink
                placement="home_footer_cta"
                className={downloadButtonClassName}
              >
                Download for Android
              </GooglePlayLink>
            )}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
