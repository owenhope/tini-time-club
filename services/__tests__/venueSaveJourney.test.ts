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
  claimVenueSave,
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
  expect(await claimVenueSave("43")).toBeNull();
  expect(await pendingVenueSave()).toEqual(journey);
  const claims = await Promise.all([
    claimVenueSave("42"),
    claimVenueSave("42"),
  ]);
  expect(claims.filter(Boolean)).toEqual([journey]);
  expect(await pendingVenueSave()).toBeNull();
});
it("expires abandoned saves and clears them on signout", async () => {
  const now = jest.spyOn(Date, "now").mockReturnValue(10000000);
  await rememberVenueSave(journey);
  now.mockReturnValue(10000000 + 31 * 60000);
  expect(await claimVenueSave("42")).toBeNull();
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
  expect(await claimVenueSave("42")).toEqual(golden);
});
