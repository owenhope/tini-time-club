export interface NotificationKindStats {
  kind: string;
  sent: number;
  opened: number;
  /** null when sends aren't tracked server-side (local reminders). */
  openRate: number | null;
}

export interface NotificationAnalytics {
  totalSent: number;
  totalOpened: number;
  /** % of opens followed by a review from that member within 24h. */
  openToReviewRate: number | null;
  byKind: NotificationKindStats[];
}

const asNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const resolveNotificationAnalytics = (
  value: unknown
): NotificationAnalytics => {
  const row = value && typeof value === "object" ? value : {};
  const source = row as {
    totalSent?: unknown;
    totalOpened?: unknown;
    openToReviewRate?: unknown;
    byKind?: unknown;
  };
  const openToReviewRate =
    source.openToReviewRate == null
      ? null
      : asNumber(source.openToReviewRate, NaN);

  return {
    totalSent: asNumber(source.totalSent),
    totalOpened: asNumber(source.totalOpened),
    openToReviewRate: Number.isFinite(openToReviewRate)
      ? openToReviewRate
      : null,
    byKind: Array.isArray(source.byKind)
      ? source.byKind.map((entry) => {
          const kind =
            entry && typeof entry === "object"
              ? (entry as {
                  kind?: unknown;
                  sent?: unknown;
                  opened?: unknown;
                  openRate?: unknown;
                })
              : {};
          const sent = asNumber(kind.sent);
          const opened = asNumber(kind.opened);
          const openRate =
            kind.openRate == null ? null : asNumber(kind.openRate, NaN);
          return {
            kind: typeof kind.kind === "string" ? kind.kind : "unknown",
            sent,
            opened,
            openRate: Number.isFinite(openRate)
              ? openRate
              : sent > 0
                ? opened / sent
                : null,
          };
        })
      : [],
  };
};
