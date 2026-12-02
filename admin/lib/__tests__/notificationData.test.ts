import { resolveNotificationAnalytics } from "../notificationModels";

describe("admin notification analytics", () => {
  it("normalizes the bounded analytics RPC response", () => {
    expect(
      resolveNotificationAnalytics({
        totalSent: "4",
        totalOpened: 3,
        openToReviewRate: "0.5",
        byKind: [
          { kind: "review_liked", sent: "4", opened: "3", openRate: "0.75" },
        ],
      })
    ).toEqual({
      totalSent: 4,
      totalOpened: 3,
      openToReviewRate: 0.5,
      byKind: [{ kind: "review_liked", sent: 4, opened: 3, openRate: 0.75 }],
    });
  });
});
