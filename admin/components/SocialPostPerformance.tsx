"use client";

import { useState } from "react";
import Image from "next/image";
import { DataTable, EmptyState } from "@/components/AdminPrimitives";
import type { SocialPostReport } from "@/lib/marketing/socialPosts";

const number = (value: number | null) =>
  value === null ? "—" : value.toLocaleString("en-CA");

export default function SocialPostPerformance({
  report,
}: {
  report: SocialPostReport;
}) {
  const [sort, setSort] = useState<{
    key:
      | "publishedAt"
      | "likes"
      | "comments"
      | "saves"
      | "shares"
      | "reach"
      | "views"
      | "interactions"
      | "engagementRate";
    ascending: boolean;
  }>({ key: "interactions", ascending: false });
  const columns = [
    ["Post", "publishedAt"],
    ["Likes", "likes"],
    ["Comments", "comments"],
    ["Saves", "saves"],
    ["Shares", "shares"],
    ["Reach", "reach"],
    ["Views", "views"],
    ["Interactions", "interactions"],
    ["Engagement rate", "engagementRate"],
  ] as const;
  const sorted = [...report.posts].sort((a, b) => {
    const av =
      sort.key === "publishedAt" ? Date.parse(a.publishedAt) : a[sort.key];
    const bv =
      sort.key === "publishedAt" ? Date.parse(b.publishedAt) : b[sort.key];
    if (av === null) return bv === null ? 0 : 1;
    if (bv === null) return -1;
    return (
      (sort.ascending ? av - bv : bv - av) ||
      b.publishedAt.localeCompare(a.publishedAt)
    );
  });
  if (report.status !== "ready")
    return <EmptyState>{report.message}</EmptyState>;
  if (!report.posts.length)
    return (
      <EmptyState>
        No Instagram posts were published in this date range.
      </EmptyState>
    );
  return (
    <div className="space-y-4">
      {report.limited && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Showing up to 100 matching posts from the latest 500 scanned. Narrow
          the date range for a more focused view.
        </p>
      )}
      <div className="overflow-x-auto">
        <DataTable
          columns={columns.map(([label, key]) => (
            <button
              key={key}
              type="button"
              className="whitespace-nowrap text-left hover:text-violet-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500"
              aria-label={`Sort by ${key === "publishedAt" ? "publication date" : label.toLowerCase()}, ${sort.key === key && !sort.ascending ? "ascending" : "descending"}`}
              onClick={() =>
                setSort({
                  key,
                  ascending: sort.key === key ? !sort.ascending : false,
                })
              }
            >
              {label} {sort.key === key ? (sort.ascending ? "↑" : "↓") : "↕"}
            </button>
          ))}
        >
          {sorted.map((post) => (
            <tr key={post.id} id={`post-${post.id}`}>
              <td className="min-w-72 max-w-md px-4 py-3">
                <div className="flex gap-3">
                  {post.image ? (
                    <Image
                      src={post.image}
                      alt=""
                      width={64}
                      height={64}
                      unoptimized
                      className="h-16 w-16 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs text-stone-500">
                      {post.type}
                    </div>
                  )}
                  <div className="min-w-0">
                    {post.permalink ? (
                      <a
                        href={post.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-2 font-bold text-violet-700 hover:underline"
                      >
                        {post.caption}
                      </a>
                    ) : (
                      <p className="line-clamp-2 font-bold">{post.caption}</p>
                    )}
                    <p className="mt-1 text-xs text-stone-500">
                      {post.type} ·{" "}
                      <time dateTime={post.publishedAt}>
                        {new Date(post.publishedAt).toLocaleDateString(
                          "en-CA",
                          { timeZone: "UTC" }
                        )}
                      </time>
                    </p>
                  </div>
                </div>
              </td>
              {[
                post.likes,
                post.comments,
                post.saves,
                post.shares,
                post.reach,
                post.views,
                post.interactions,
              ].map((value, index) => (
                <td
                  key={index}
                  className="px-4 py-3 font-mono tabular-nums text-stone-700"
                >
                  {number(value)}
                </td>
              ))}
              <td className="px-4 py-3 font-mono tabular-nums text-stone-700">
                {post.engagementRate === null
                  ? "—"
                  : `${post.engagementRate.toFixed(1)}%`}
              </td>
            </tr>
          ))}
        </DataTable>
      </div>
    </div>
  );
}
