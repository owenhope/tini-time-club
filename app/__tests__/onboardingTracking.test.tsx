import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import Onboarding from "../onboarding";
import AnalyticService from "@/services/analyticsService";
import { Button, Input } from "@/components/shared";
import HomeCityPicker from "@/components/profile/HomeCityPicker";
import AppHeader from "@/components/nav/AppHeader";

const mockUpdateProfile = jest.fn(async () => ({
  error: null as Error | null,
}));
const mockAcceptEULA = jest.fn(async () => ({ error: null as Error | null }));
const mockAvailable = jest.fn(async () => true);
const mockDecline = jest.fn(async () => {});
const mockDelete = jest.fn(async () => {});
const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace };
let mockPreview: string | undefined;
let mockLoading = false;
const mockProfile = { id: "member", username: "", eula_accepted: false };
jest.mock("@/utils/username", () => ({ getUsernameError: () => null }));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ previewStep: mockPreview }),
}));
jest.mock("@/context/profile-context", () => ({
  useProfile: () => ({
    profile: mockProfile,
    loading: mockLoading,
    updateProfile: mockUpdateProfile,
    acceptEULA: mockAcceptEULA,
  }),
}));
jest.mock("@/components/shared", () => ({
  AppText: "AppText",
  Avatar: "Avatar",
  AvatarRing: "AvatarRing",
  Button: "Button",
  Input: "Input",
}));
jest.mock("@/components/profile/HomeCityPicker", () => "HomeCityPicker");
jest.mock("@/components/nav/AppHeader", () => "AppHeader");
jest.mock("@/theme", () => ({
  makeStyles: () => () => ({}),
  useTheme: () => ({ colors: {} }),
}));
jest.mock("@/components/shared/icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-image-manipulator", () => ({}));
jest.mock("expo-file-system", () => ({}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock("@/utils/supabase", () => ({
  supabase: { auth: { signOut: async () => ({ error: null }) } },
}));
jest.mock("@/utils/signOut", () => ({ clearUserCaches: async () => {} }));
jest.mock("@/utils/authTelemetry", () => ({
  runExpectedSignOut: (_: string, action: () => Promise<unknown>) => action(),
}));
jest.mock("@/services/visitor-session", () => ({
  consumePendingMembershipReturn: async () => null,
}));
jest.mock("@/services/accountService", () => ({
  deleteCurrentAccount: () => mockDelete(),
}));
jest.mock("@/services/onboardingService", () => ({
  isUsernameAvailable: () => mockAvailable(),
  signOutAfterDecliningTerms: () => mockDecline(),
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn(async () => true) },
}));
jest.mock("@/utils/log", () => ({ reportError: jest.fn() }));
let tree: ReactTestRenderer;
const button = (title: string) =>
  tree.root.findAllByType(Button).find((node) => node.props.title === title)!;
const events = () =>
  jest.mocked(AnalyticService.capture).mock.calls.map((call) => call[0]);
async function readyProfile() {
  await act(async () =>
    tree.root.findByType(Input).props.onChangeText("test_member")
  );
  await act(async () => jest.advanceTimersByTime(450));
}
async function terms() {
  await readyProfile();
  await act(async () => button("Create profile").props.onPress());
  await act(async () =>
    tree.root.findByType(HomeCityPicker).props.onContinue()
  );
}
beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockPreview = undefined;
  mockLoading = false;
  mockUpdateProfile.mockResolvedValue({ error: null });
  mockAcceptEULA.mockResolvedValue({ error: null });
  mockAvailable.mockResolvedValue(true);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await act(async () => {
    tree = create(<Onboarding />);
  });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});
it("tracks stage entry once across rerenders, then profile and terms outcomes", async () => {
  await act(async () => tree.update(<Onboarding />));
  expect(events()).toEqual(["onboarding_profile_opened"]);
  await terms();
  expect(events()).toEqual([
    "onboarding_profile_opened",
    "onboarding_profile_save_started",
    "onboarding_profile_saved",
    "onboarding_terms_opened",
  ]);
  await act(async () => button("I Agree").props.onPress());
  expect(events().slice(-2)).toEqual([
    "onboarding_terms_accept_started",
    "onboarding_completed",
  ]);
  expect(mockAcceptEULA).toHaveBeenCalledTimes(1);
});
it("records a failed profile save without advancing", async () => {
  await readyProfile();
  mockUpdateProfile.mockResolvedValueOnce({ error: new Error("offline") });
  await act(async () => button("Create profile").props.onPress());
  expect(events().slice(-2)).toEqual([
    "onboarding_profile_save_started",
    "onboarding_profile_save_failed",
  ]);
  expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(0);
});
it("records username rejection separately from persistence failure", async () => {
  await readyProfile();
  mockAvailable.mockResolvedValueOnce(false);
  await act(async () => button("Create profile").props.onPress());
  expect(events().slice(-2)).toEqual([
    "onboarding_profile_save_started",
    "onboarding_profile_validation_failed",
  ]);
  expect(mockUpdateProfile).not.toHaveBeenCalled();
});
it("does not record completion when terms acceptance fails", async () => {
  await terms();
  mockAcceptEULA.mockResolvedValueOnce({ error: new Error("offline") });
  await act(async () => button("I Agree").props.onPress());
  expect(events().slice(-2)).toEqual([
    "onboarding_terms_accept_started",
    "onboarding_terms_accept_failed",
  ]);
  expect(events()).not.toContain("onboarding_completed");
});
it("records an explicit quit only after confirmation", async () => {
  await act(async () =>
    tree.root.findByType(AppHeader).props.trailing.onPress()
  );
  expect(events()).not.toContain("onboarding_quit_requested");
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  await act(async () =>
    buttons?.find((button) => button.text === "Quit & delete")?.onPress?.()
  );
  expect(events().slice(-2)).toEqual([
    "onboarding_quit_requested",
    "onboarding_quit_completed",
  ]);
  expect(mockDelete).toHaveBeenCalledTimes(1);
});
it("does not count preview stage navigation", async () => {
  act(() => tree.unmount());
  jest.mocked(AnalyticService.capture).mockClear();
  mockPreview = "1";
  await act(async () => {
    tree = create(<Onboarding />);
  });
  await act(async () => button("Create profile").props.onPress());
  await act(async () =>
    tree.root.findByType(HomeCityPicker).props.onContinue()
  );
  await act(async () => button("I Agree").props.onPress());
  expect(events()).toEqual([]);
});
