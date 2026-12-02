import { buildReviewEngagementFromCounts } from "../reviewModels";

describe("admin review engagement", () => {
  it("normalizes database-side engagement counts for requested reviews", () => {
    const engagement = buildReviewEngagementFromCounts(["101", "102"], {
      "101": { likes: "2", comments: 1, shares: 3 },
    });

    expect([...engagement.entries()]).toEqual([
      ["101", { likes: 2, comments: 1, shares: 3 }],
      ["102", { likes: 0, comments: 0, shares: 0 }],
    ]);
  });
});
