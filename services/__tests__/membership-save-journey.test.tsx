import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import MembershipScreen from "../../app/membership";
import { pendingVenueSave } from "@/services/venueSaveJourney";
import { consumePendingMembershipReturn } from "@/services/visitor-session";
const mockStorage = new Map<string, string>();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockJourney = {
  journeyId: "ac100000-0000-4000-8000-000000000001",
  venueId: "42",
  journeySource: "shared_venue",
};
let mockWriteFails = false;
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockStorage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    if (mockWriteFails && key.includes("membership-return"))
      throw new Error("storage unavailable");
    mockStorage.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mockStorage.delete(key);
  },
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => ({
    intent: "save-venue",
    returnTo: "/home",
    ...mockJourney,
  }),
}));
jest.mock("@/theme", () => ({ makeStyles: () => () => ({}) }));
jest.mock("@/components/shared", () => ({ AppText: "Text", Button: "Button" }));
jest.mock("@/components/nav/AppHeader", () => "AppHeader");
jest.mock("@/utils/log", () => ({ reportError: jest.fn() }));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn() },
}));
let renderer: ReactTestRenderer;
beforeEach(() => {
  mockStorage.clear();
  mockWriteFails = false;
  jest.clearAllMocks();
});
afterEach(() => {
  act(() => renderer?.unmount());
  jest.restoreAllMocks();
});
async function openGate() {
  await act(async () => {
    renderer = create(<MembershipScreen />);
  });
}
async function join() {
  await act(async () => {
    renderer.root.findByProps({ title: "Join the Club" }).props.onPress();
  });
}
it("keeps the original save after the routing handoff consumes its destination", async () => {
  await openGate();
  await join();
  expect(mockReplace).toHaveBeenCalledWith("/auth");
  expect(await consumePendingMembershipReturn()).toEqual({
    intent: "save-venue",
    returnTo: "/places/42",
  });
  expect(await pendingVenueSave()).toEqual(mockJourney);
});
it("does not schedule a save if the gate is dismissed", async () => {
  await openGate();
  await act(async () =>
    renderer.root.findByType("AppHeader" as never).props.onGrabberPress()
  );
  expect(await pendingVenueSave()).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
});
it("cleans a partial persistence failure and keeps the user at the gate", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockWriteFails = true;
  await openGate();
  await join();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(await pendingVenueSave()).toBeNull();
  expect(alert).toHaveBeenCalled();
});
