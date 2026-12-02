import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import FavoriteSaveConfirmation from "../FavoriteSaveConfirmation";
const mockNavigate = jest.fn();
const mockCapture = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ navigate: mockNavigate }),
}));
jest.mock("@/theme", () => ({
  makeStyles: () => () => ({}),
  useTheme: () => ({ colors: {} }),
}));
jest.mock("@/components/shared", () => ({ AppText: "Text", Button: "Button" }));
jest.mock("@/utils/native-tab-bar-insets", () => ({
  useNativeTabBarContentInset: () => 0,
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: (...args: unknown[]) => mockCapture(...args) },
}));
const journey = {
  journeyId: "ac100000-0000-4000-8000-000000000001",
  venueId: "42",
  journeySource: "venue" as const,
};
it("opens own Favorites with a fresh navigation request and tracks the original save", () => {
  let renderer!: ReactTestRenderer;
  const dismiss = jest.fn();
  act(() => {
    renderer = create(
      <FavoriteSaveConfirmation journey={journey} onDismiss={dismiss} />
    );
  });
  expect(mockCapture).toHaveBeenCalledWith(
    "favorite_save_confirmation_shown",
    journey
  );
  act(() =>
    renderer.root.findByProps({ title: "View Favorites" }).props.onPress()
  );
  expect(mockNavigate).toHaveBeenCalledWith({
    pathname: "/profile",
    params: { tab: "favorites", favoritesOpenId: expect.any(String) },
  });
  expect(mockCapture).toHaveBeenCalledWith(
    "favorites_shortcut_opened",
    journey
  );
  expect(dismiss).toHaveBeenCalledTimes(1);
  act(() => renderer.unmount());
});
