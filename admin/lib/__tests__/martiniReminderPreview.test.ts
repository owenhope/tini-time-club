import { reminderCalendarPreview } from "@/lib/martiniReminders";

test("includes December 4 at 11:19am Vancouver time on a UTC server", () => {
  const reminders = reminderCalendarPreview(
    new Date("2026-12-04T19:19:00Z"),
    3,
    16
  );
  expect(reminders[0].date.getDate()).toBe(4);
  expect(reminders[0].message.title).toBe("Happy Hanukkah 🕎");
});

test("keeps today's message after the local cutoff", () => {
  const reminders = reminderCalendarPreview(
    new Date("2026-12-05T07:59:00Z"),
    3,
    16
  );
  expect(reminders[0].date.getDate()).toBe(4);
});

test("advances after Vancouver midnight", () => {
  const reminders = reminderCalendarPreview(
    new Date("2026-12-05T08:00:00Z"),
    3,
    16
  );
  expect(reminders[0].date.getDate()).toBe(11);
});

test("includes a holiday that is not a Friday", () => {
  const reminders = reminderCalendarPreview(
    new Date("2026-12-26T20:00:00Z"),
    3,
    16
  );
  expect(reminders[0].date.getDate()).toBe(26);
  expect(reminders[0].kind).toBe("holiday");
});
