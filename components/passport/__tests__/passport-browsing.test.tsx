import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import PassportScreen from "../passport-screen";
import { SegmentedControl } from "@/components/shared";
import { PassportStamp } from "../passport-stamp";
import type { PassportStampRecord } from "@/services/passportService";

let mockParams: { stampKey?: string; profileId?: string } = {};
const mockRouter = { push: jest.fn() };
const base: PassportStampRecord = {
  id: "one",
  key: "one",
  section: "Venues",
  metric: "locations",
  threshold: 1,
  points: 10,
  title: "Places",
  label: "Place",
  unit: "venues",
  hint: "Review places.",
  artworkKey: "",
  progress: 1,
  earned: true,
  awardedAt: null,
  subjectA: null,
  subjectB: null,
};
const mockPassport = {
  points: 10,
  stamps: [
    base,
    { ...base, id: "five", key: "five", threshold: 5, earned: false },
  ],
};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));
jest.mock("@/hooks/usePassport", () => ({
  usePassport: () => ({
    passport: mockPassport,
    loading: false,
    error: null,
    refresh: jest.fn(),
  }),
}));
jest.mock("@/theme", () => ({
  makeStyles: () => () => ({}),
  useTheme: () => ({ colors: {} }),
}));
jest.mock("@/components/shared", () => ({
  AppText: "AppText",
  PassportIcon: "PassportIcon",
  SegmentedControl: "SegmentedControl",
}));
jest.mock("@/components/passport/passport-stamp", () => ({
  PassportStamp: "PassportStamp",
}));
jest.mock("@/components/shared/icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("@/utils/native-tab-bar-insets", () => ({
  useNativeTabBarContentInset: () => 0,
}));
let tree: ReactTestRenderer;
beforeEach(() => {
  mockParams = {};
});
afterEach(() => act(() => tree.unmount()));
it("starts with earned stamps and switches to the next unearned milestone", async () => {
  await act(async () => {
    tree = create(<PassportScreen />);
  });
  expect(
    tree.root.findAllByType(PassportStamp).map((node) => node.props.earned)
  ).toEqual([true]);
  await act(async () =>
    tree.root.findByType(SegmentedControl).props.onChange("next")
  );
  expect(
    tree.root.findAllByType(PassportStamp).map((node) => node.props.milestone)
  ).toEqual([5]);
});
it("reveals a locked stamp from a new deep link, even after selecting Earned", async () => {
  await act(async () => {
    tree = create(<PassportScreen />);
  });
  mockParams = { stampKey: "five" };
  await act(async () => tree.update(<PassportScreen />));
  expect(tree.root.findByType(SegmentedControl).props.value).toBe("all");
  expect(
    tree.root.findAllByType(PassportStamp).map((node) => node.props.milestone)
  ).toContain(5);
  await act(async () =>
    tree.root.findByType(SegmentedControl).props.onChange("earned")
  );
  expect(
    tree.root.findAllByType(PassportStamp).map((node) => node.props.earned)
  ).toEqual([true]);
});
