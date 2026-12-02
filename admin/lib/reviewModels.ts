import type { ReviewEngagement } from "./reviewTypes";

export const buildReviewEngagementFromCounts = (
  reviewIds: string[],
  value: unknown
): Map<string, ReviewEngagement> => {
  const rows =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const number = (input: unknown) => {
    const parsed = Number(input);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return new Map(
    reviewIds.map((id) => {
      const row = rows[id];
      const counts =
        row && typeof row === "object" && !Array.isArray(row)
          ? (row as Record<string, unknown>)
          : {};
      return [
        id,
        {
          likes: number(counts.likes),
          comments: number(counts.comments),
          shares: number(counts.shares),
        },
      ] as const;
    })
  );
};
