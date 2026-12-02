import { selectPassportStamps } from "../passport-browse";
import type { PassportStampRecord } from "@/services/passportService";

const stamp = (
  key: string,
  overrides: Partial<PassportStampRecord> = {}
): PassportStampRecord => ({
  id: key,
  key,
  section: "Venues",
  metric: "locations",
  threshold: 1,
  points: 10,
  title: "Places",
  label: key,
  unit: "venues",
  hint: "Review places.",
  artworkKey: "",
  progress: 0,
  earned: false,
  awardedAt: null,
  subjectA: null,
  subjectB: null,
  ...overrides,
});
it("separates earned stamps without inferring awards from current progress", () => {
  const earned = stamp("earned", { earned: true, progress: 0 });
  const pending = stamp("pending", { progress: 100 });
  expect(selectPassportStamps([earned, pending], "earned")).toEqual([earned]);
  expect(selectPassportStamps([earned, pending], "all")).toEqual([
    earned,
    pending,
  ]);
});
it("shows only the lowest unearned threshold per family, regardless of input order", () => {
  const done = stamp("one", { earned: true });
  const later = stamp("ten", { threshold: 10 });
  const next = stamp("five", { threshold: 5 });
  const rows = [later, done, next];
  expect(selectPassportStamps(rows, "next")).toEqual([next]);
  expect(rows).toEqual([later, done, next]);
});
it("keeps one-off profile goals and distinct drink combinations independent", () => {
  const rows = [
    stamp("bio", { metric: "bio", title: "First steps" }),
    stamp("city", { metric: "home_city", title: "First steps" }),
    stamp("gin-dry", { metric: "combination", subjectA: 1, subjectB: 1 }),
    stamp("gin-dirty", { metric: "combination", subjectA: 1, subjectB: 2 }),
    stamp("vodka-dry", { metric: "combination", subjectA: 2, subjectB: 1 }),
  ];
  expect(selectPassportStamps(rows, "next")).toEqual(rows);
});
it("has no next milestones after every stamp is earned", () => {
  expect(
    selectPassportStamps([stamp("one", { earned: true })], "next")
  ).toEqual([]);
});
