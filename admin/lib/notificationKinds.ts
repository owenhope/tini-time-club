const NOTIFICATION_KIND_LABELS: Record<string, string> = {
  admin_message: "Admin message",
  comment_liked: "Comment like",
  regular_joined: "Became a Regular",
  regular_left: "Lost Regular status",
  review_commented: "Review comment",
  review_created: "New review",
  review_liked: "Review like",
  tini_time_reminder: "Tini Time reminder",
  user_followed: "New follower",
};

export const formatNotificationSentValue = (kind: string, sent: number) =>
  kind === "tini_time_reminder" ? "On-device" : sent;

export const humanizeNotificationKind = (kind: string) =>
  NOTIFICATION_KIND_LABELS[kind] ??
  kind
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
