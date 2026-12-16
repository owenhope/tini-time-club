import type { Metadata } from "next";
import PublicShareHeader from "@/components/PublicShareHeader";
import ShareStoreLinks from "@/components/ShareStoreLinks";
import { fetchPublicProfile } from "@/lib/publicProfile";
import { siteAuthor } from "@/lib/seo";
import { ANDROID_PACKAGE } from "@/lib/appStoreLink.mjs";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };

async function profileCard({ params }: Props) {
  const { username } = await params;
  const profile = await fetchPublicProfile(username);
  const path = `/u/${encodeURIComponent(profile.username)}`;
  const url = `https://tinitimeclub.com${path}`;
  return {
    username: profile.username,
    reviewCount: profile.reviewCount,
    url,
    appUrl: `tini-time-club://${path}`,
    image: profile.avatarPath
      ? { url: `${url}/photo`, alt: `@${profile.username}’s profile picture` }
      : { url: siteAuthor.logo.url, alt: "Tini Time Club" },
  };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { username, image, url, appUrl } = await profileCard(props);
  const title = `@${username} on Tini Time Club`;
  const description = `See @${username}’s Martini reviews on Tini Time Club.`;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: false, follow: false },
    openGraph: {
      type: "profile",
      username,
      siteName: "Tini Time Club",
      title,
      description,
      url,
      images: [image],
    },
    twitter: { card: "summary", title, description, images: [image.url] },
    other: {
      "al:ios:url": appUrl,
      "al:ios:app_name": "Tini Time Club",
      "al:android:url": appUrl,
      "al:android:package": ANDROID_PACKAGE,
      "al:android:app_name": "Tini Time Club",
      "al:web:url": url,
    },
  };
}

export default async function PublicProfilePage(props: Props) {
  const { username, image, appUrl, reviewCount } = await profileCard(props);
  return (
    <main className="min-h-screen bg-[#FAF9F6] text-[#1C3A2E]">
      <div className="mx-auto max-w-[430px] sm:px-4 sm:py-5">
        <PublicShareHeader appUrl={appUrl} actionLabel="Open in app" />
        <div className="px-5 pt-3 sm:px-0">
          <section className="rounded-3xl bg-[#6B53A8] px-5 py-10 text-center text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={new URL(image.url).pathname}
              alt={image.alt}
              width={144}
              height={144}
              className="mx-auto size-36 rounded-full bg-white object-cover ring-4 ring-[#B6A3E2]"
            />
            <h1 className="mt-5 text-3xl font-black break-all">@{username}</h1>
            <p className="mt-1 text-sm font-semibold">
              {reviewCount} Martini {reviewCount === 1 ? "review" : "reviews"}
            </p>
            <a
              className="mt-6 inline-block rounded-full bg-white px-5 py-3 text-sm font-black text-[#1C3A2E]"
              href={appUrl}
            >
              View profile in app
            </a>
          </section>
          <ShareStoreLinks placement="profile_share" />
        </div>
      </div>
    </main>
  );
}
