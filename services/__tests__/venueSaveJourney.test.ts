const mockStorage = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockStorage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockStorage.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mockStorage.delete(key);
  },
}));
import {
  rememberVenueSave,
  pendingVenueSave,
  resumeVenueSave,
  clearVenueSave,
  parseVenueJourney,
} from "../venueSaveJourney";
const journey = {
  journeyId: "ac100000-0000-4000-8000-000000000001",
  venueId: "42",
  journeySource: "shared_venue" as const,
};
beforeEach(() => mockStorage.clear());
afterEach(() => jest.restoreAllMocks());
it("persists only a valid save and claims only the matching venue once", async () => {
  await rememberVenueSave(journey);
  expect(await resumeVenueSave("43", async () => true)).toBeNull();
  expect(await pendingVenueSave()).toEqual(journey);
  const claims = await Promise.all([
    resumeVenueSave("42", async () => true),
    resumeVenueSave("42", async () => true),
  ]);
  expect(claims.filter(Boolean)).toEqual([journey]);
  expect(await pendingVenueSave()).toBeNull();
});
it("expires abandoned saves and clears them on signout", async () => {
  const now = jest.spyOn(Date, "now").mockReturnValue(10000000);
  await rememberVenueSave(journey);
  now.mockReturnValue(10000000 + 31 * 60000);
  expect(await resumeVenueSave("42", async () => true)).toBeNull();
  await rememberVenueSave(journey);
  await clearVenueSave();
  expect(await pendingVenueSave()).toBeNull();
});
it("rejects malformed context and strips arbitrary private properties", () => {
  expect(
    parseVenueJourney({ ...journey, email: "private", path: "/private" })
  ).toEqual(journey);
  for (const value of [
    { ...journey, venueId: "-1" },
    { ...journey, venueId: "9007199254740992" },
    { ...journey, journeyId: "bad" },
    { ...journey, journeySource: "private" },
  ])
    expect(parseVenueJourney(value)).toBeNull();
});

it("retains Golden Glass attribution through persisted signup recovery", async () => {
  const golden = { ...journey, journeySource: "golden_glass" as const };
  await rememberVenueSave(golden);
  expect(await resumeVenueSave("42", async () => true)).toEqual(golden);
});

it("retains interrupted and failed saves and protects a newer intent", async () => {
  await rememberVenueSave(journey);
  await resumeVenueSave("42", async () => false);
  await expect(
    resumeVenueSave("42", async () => {
      throw new Error("offline");
    })
  ).rejects.toThrow("offline");
  expect(await pendingVenueSave()).toEqual(journey);
  const newer = {
    ...journey,
    journeyId: "ac100000-0000-4000-8000-000000000002",
  };
  await resumeVenueSave("42", async () => {
    await rememberVenueSave(newer);
    return true;
  });
  expect(await pendingVenueSave()).toEqual(newer);
});
