import type { PassportStampRecord } from "@/services/passportService";

export type PassportView = "earned" | "next" | "all";

/** A milestone ladder is scoped to its metric and subjects, not its display title. */
export function selectPassportStamps(
  stamps: readonly PassportStampRecord[],
  view: PassportView
): PassportStampRecord[] {
  if (view === "all") return [...stamps];
  if (view === "earned") return stamps.filter((stamp) => stamp.earned);

  const nextByFamily = new Map<string, PassportStampRecord>();
  for (const stamp of stamps) {
    if (stamp.earned) continue;
    const family = JSON.stringify([
      stamp.metric,
      stamp.subjectA,
      stamp.subjectB,
    ]);
    const current = nextByFamily.get(family);
    if (!current || stamp.threshold < current.threshold) {
      nextByFamily.set(family, stamp);
    }
  }
  const nextIds = new Set([...nextByFamily.values()].map((stamp) => stamp.id));
  return stamps.filter((stamp) => nextIds.has(stamp.id));
}
