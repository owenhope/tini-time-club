import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { Panel } from "@/components/AdminPrimitives";
import AnalyticsPageHeader from "@/components/AnalyticsPageHeader";
import MarketingNavigation from "@/components/MarketingNavigation";
import StoreAcquisition from "@/components/StoreAcquisition";
import { appleReviews, playReviews } from "@/lib/storeReviews";
import { fetchAppleStore, fetchPlayStore } from "@/lib/marketing/store";
import { parseRange } from "@/lib/range";

export type StoreSearchParams = {
  days?: string;
  from?: string;
  to?: string;
  apple?: string;
  play?: string;
};
export default async function StoreAnalyticsPage({
  platform,
  params,
}: {
  platform: "apple" | "play";
  params: StoreSearchParams;
}) {
  const apple = platform === "apple";
  const slug = apple ? "app-store" : "play-store";
  const title = apple ? "App Store" : "Google Play";
  const range = parseRange(params);
  const cursor = apple ? params.apple : params.play;
  const [report, feed] = await Promise.all([
    apple ? fetchAppleStore(range) : fetchPlayStore(range),
    apple ? appleReviews(cursor) : playReviews(cursor),
  ]);
  const older = new URLSearchParams(range.query);
  if ("next" in feed && feed.next) older.set(platform, feed.next);
  return (
    <AdminShell active={apple ? "marketing-app-store" : "marketing-play-store"}>
      <AnalyticsPageHeader
        eyebrow="Marketing"
        title={`${title} analytics`}
        description={`Acquisition trends and written reviews from ${title}.`}
        range={range}
        path={`/admin/marketing/${slug}`}
      />
      <MarketingNavigation
        active={slug}
        query={range.query}
        context="Store report dates · Recent data may be incomplete"
        source={{
          href: apple
            ? "https://appstoreconnect.apple.com/"
            : "https://play.google.com/console/",
          label: apple ? "App Store Connect" : "Google Play Console",
        }}
      />
      <div className="space-y-8 px-8 pb-32 pt-6">
        <StoreAcquisition platform={platform} report={report} />
        <Panel title={`${title} reviews`}>
          <p className="px-4 pt-3 text-sm text-stone-500">
            {apple
              ? "Written reviews across all territories, newest first."
              : "Written reviews created or updated in the past seven days."}{" "}
            Reviews use their own pagination and are not filtered by the
            acquisition dates. Individual ratings are not the overall store
            rating.
          </p>
          {"message" in feed || !feed.reviews.length ? (
            <p className="p-4 text-sm">
              {"message" in feed
                ? feed.message
                : "No written reviews in this feed."}
            </p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {feed.reviews.map((review) => (
                <li key={review.id} className="space-y-1 p-4 text-sm">
                  <p className="font-bold">
                    {review.rating}/5 · {review.author || "Anonymous"}
                  </p>
                  <time
                    className="text-xs text-stone-500"
                    dateTime={review.date}
                  >
                    {new Date(review.date).toLocaleDateString("en-CA", {
                      timeZone: "UTC",
                    })}
                  </time>
                  {review.title && (
                    <h3 className="font-bold">{review.title}</h3>
                  )}
                  <p className="whitespace-pre-wrap break-words">
                    {review.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {"next" in feed && feed.next && (
            <Link
              className="block p-4 text-sm font-bold text-violet-700"
              href={`/admin/marketing/${slug}?${older}`}
            >
              Older {title} reviews →
            </Link>
          )}
        </Panel>
      </div>
    </AdminShell>
  );
}
