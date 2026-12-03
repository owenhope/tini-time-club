import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import JsonLd from "@/components/JsonLd";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";
import { createBreadcrumbList, siteShareImage } from "@/lib/seo";
import {
  cityGuidePath,
  listPublishedMartiniGuides,
} from "@/lib/publishedMartiniGuides";

const title = "Martini Guides";
const description =
  "Find your next Martini with Tini Time Club’s city guides, with Golden Glass rankings based on member reviews.";
const canonical = "https://tinitimeclub.com/guides";

export const metadata: Metadata = {
  title: `${title} | Tini Time Club`,
  description,
  alternates: { canonical },
  openGraph: {
    siteName: "Tini Time Club",
    type: "website",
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
    { name: title, url: canonical },
  ]),
};

export default async function GuidesPage() {
  await connection();
  const guides = await listPublishedMartiniGuides();
  return (
    <div className="min-h-screen bg-paper text-emerald-950">
      <PublicHeader tone="cream" />
      <main>
        <JsonLd data={breadcrumb} />
        <section className="bg-emerald-950 px-5 py-14 text-white sm:px-6 sm:py-20">
          <div className="mx-auto max-w-5xl">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-chartreuse">
              Tini Time Club
            </p>
            <h1 className="mt-4 text-5xl font-black leading-none tracking-tight sm:text-7xl">
              {title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-white/85">
              Find a spot worth saving. Our city guides start with reviews from
              members who actually ordered the Martini.
            </p>
          </div>
        </section>
        <section
          aria-labelledby="city-guides"
          className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-14"
        >
          <h2
            id="city-guides"
            className="text-3xl font-black tracking-tight sm:text-4xl"
          >
            City guides
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {guides.map((guide) => (
              <li
                key={cityGuidePath(guide.slug)}
                className="rounded-lg border border-emerald-950/15 bg-white/55 p-5 sm:p-6"
              >
                <p className="font-mono text-xs font-bold uppercase tracking-wide text-violet-700">
                  {guide.city_name} · Golden Glass
                </p>
                <h3 className="mt-2 text-2xl font-black tracking-tight">
                  <Link
                    href={cityGuidePath(guide.slug)}
                    className="underline underline-offset-4"
                  >
                    Best Martinis in {guide.city_name}
                  </Link>
                </h3>
                <p className="mt-3 leading-7 text-emerald-950/80">
                  See the member-ranked bars, reviewer counts, and directions.
                </p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
