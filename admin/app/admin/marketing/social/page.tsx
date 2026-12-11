import { Suspense } from "react";
import MarketingReport from "@/components/MarketingReport";
import SocialPostPerformance from "@/components/SocialPostPerformance";
import AnalyticsPageHeader from "@/components/AnalyticsPageHeader";
import MetricTile from "@/components/MetricTile";
import { fetchSocialMarketing } from "@/lib/marketing/social";
import { fetchSocialPosts } from "@/lib/marketing/socialPosts";
import AdminShell from "@/components/AdminShell";
import MarketingNavigation from "@/components/MarketingNavigation";
import FeatureSection from "@/components/FeatureSection";
import { parseRange } from "@/lib/range";

export const maxDuration = 60;

export default async function MarketingPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; from?: string; to?: string }>;
}) {
  const range = parseRange(await searchParams);
  const posts = fetchSocialPosts(range);
  return (
    <AdminShell active="marketing-social">
      <AnalyticsPageHeader
        eyebrow="Marketing"
        title="Social analytics"
        description="Compare Instagram posts and their lifetime engagement, directly from Meta."
        path="/admin/marketing/social"
        range={range}
      />
      <MarketingNavigation
        active="social"
        query={range.query}
        context="Post publication dates · UTC"
        source={{
          href: "https://business.facebook.com/",
          label: "Meta Business Suite",
        }}
      />
      <div className="space-y-8 px-8 pb-32 pt-6">
        <div className="grid gap-6">
          <div className="min-w-0 rounded-lg border border-stone-200 bg-white p-5">
            <Suspense fallback={<p>Loading post performance…</p>}>
              <PostSummary result={posts} />
            </Suspense>
          </div>
          <div className="min-w-0 rounded-lg border border-stone-200 bg-white p-5">
            <FeatureSection id="account" title="Account snapshot">
              <Suspense fallback={<p>Loading account…</p>}>
                <AccountSnapshot />
              </Suspense>
            </FeatureSection>
          </div>
        </div>
        <FeatureSection id="posts" title="Posts">
          <Suspense fallback={<p>Loading posts…</p>}>
            <PostTable result={posts} />
          </Suspense>
        </FeatureSection>
      </div>
    </AdminShell>
  );
}

type PostResult = { result: ReturnType<typeof fetchSocialPosts> };

async function AccountSnapshot() {
  return <MarketingReport report={await fetchSocialMarketing()} />;
}

async function PostTable({ result }: PostResult) {
  return <SocialPostPerformance report={await result} />;
}

async function PostSummary({ result }: PostResult) {
  const posts = await result;
  const interactions = posts.posts.filter((post) => post.interactions !== null);
  const views = posts.posts.filter((post) => post.views !== null);
  return (
    <FeatureSection id="post-summary" title="Post performance">
      {posts.status === "ready" && (
        <div className="grid grid-cols-12 gap-4">
          <MetricTile
            label="Posts displayed"
            value={posts.posts.length}
            className="col-span-12 md:col-span-4"
          />
          <MetricTile
            label="Known interactions"
            value={
              interactions.length
                ? interactions.reduce(
                    (sum, post) => sum + (post.interactions ?? 0),
                    0
                  )
                : "—"
            }
            className="col-span-12 md:col-span-4"
          />
          <MetricTile
            label="Known views"
            value={
              views.length
                ? views.reduce((sum, post) => sum + (post.views ?? 0), 0)
                : "—"
            }
            className="col-span-12 md:col-span-4"
          />
        </div>
      )}
      {posts.status !== "ready" && (
        <p className="text-sm text-stone-500">{posts.message}</p>
      )}
    </FeatureSection>
  );
}
