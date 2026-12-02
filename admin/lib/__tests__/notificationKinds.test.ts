import { formatNotificationSentValue } from "../notificationKinds";

describe("notification analytics kinds", () => {
  it("describes reminder delivery without implying a server send count", () => {
    expect(formatNotificationSentValue("tini_time_reminder", 0)).toBe(
      "On-device"
    );
    expect(formatNotificationSentValue("review_liked", 4)).toBe(4);
  });
});
