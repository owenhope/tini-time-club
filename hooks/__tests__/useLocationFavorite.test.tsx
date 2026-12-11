import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import { useLocationFavorite } from "../useLocationFavorite";
import {
  clearFavoritePlacesCache,
  rememberFavorite,
} from "@/services/favoritePlacesCache";

const mockRequestRating = jest.fn();
jest.mock("@/services/ratingPrompt", () => ({
  requestRatingAfterEngagement: () => mockRequestRating(),
}));
const mockRead = jest.fn();
const mockSave = jest.fn();
const mockGate = jest.fn();
const mockClaim = jest.fn();
const mockCapture = jest.fn();
let mockComplete = true;
jest.mock("@/services/venueSaveJourney", () => ({
  resumeVenueSave: async (
    id: string,
    save: (intent: typeof journey) => Promise<boolean>
  ) => {
    const intent = await mockClaim(id);
    return intent && (await save(intent)) ? intent : null;
  },
  parseVenueJourney: jest.requireActual(
    "../../supabase/functions/_shared/venueJourney"
  ).parseVenueJourney,
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: (...args: unknown[]) => mockCapture(...args) },
}));
let mockMember: string | undefined = "member";
jest.mock("@/services/locationFavoritesService", () => ({
  getLocationFavorite: (...args: unknown[]) => mockRead(...args),
  setLocationFavorite: (...args: unknown[]) => mockSave(...args),
}));
jest.mock("@/context/profile-context", () => ({
  useProfile: () => ({
    profile: mockMember
      ? {
          id: mockMember,
          username: mockComplete ? "member" : "",
          eula_accepted: mockComplete,
        }
      : null,
  }),
}));
jest.mock("@/context/membership-context", () => ({
  useMembership: () => ({ requireMembership: mockGate }),
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual<typeof import("react")>("react");
    React.useEffect(callback, [callback]);
  },
}));
let latest: ReturnType<typeof useLocationFavorite>;
let renderer: ReactTestRenderer;
function Harness({ id }: { id: number }) {
  const value = useLocationFavorite(id);
  React.useEffect(() => {
    latest = value;
  }, [value]);
  return null;
}
beforeEach(() => {
  clearFavoritePlacesCache();
  mockMember = "member";
  mockComplete = true;
  mockClaim.mockReset().mockResolvedValue(null);
  mockCapture.mockClear();
  mockRead.mockReset().mockResolvedValue(false);
  mockSave.mockReset().mockResolvedValue(true);
  mockGate.mockClear();
  mockRequestRating.mockClear();
});
afterEach(() => {
  act(() => renderer?.unmount());
  jest.restoreAllMocks();
});

it("serializes rapid taps and waits for a confirmed save", async () => {
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  let finish!: (saved: boolean) => void;
  mockSave.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      })
  );
  act(() => {
    void latest.toggle();
    void latest.toggle();
  });
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(latest.saved).toBe(false);
  await act(async () => finish(true));
  expect(latest.saved).toBe(true);
  expect(latest.confirmation?.venueId).toBe("1");
  expect(mockRequestRating).not.toHaveBeenCalled();
  act(() => latest.dismissConfirmation());
  expect(mockRequestRating).toHaveBeenCalledTimes(1);
});

it("keeps the confirmed state on a failed unstar", async () => {
  mockRead.mockResolvedValue(true);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  mockSave.mockRejectedValue(new Error("offline"));
  await act(async () => latest.toggle());
  expect(latest.saved).toBe(true);
  expect(alert).toHaveBeenCalled();
  expect(mockRequestRating).not.toHaveBeenCalled();
});

it("does not apply an old location's response to a new location", async () => {
  let finish!: (saved: boolean) => void;
  mockRead.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      })
  );
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  await act(async () => renderer.update(<Harness id={2} />));
  await act(async () => finish(true));
  expect(latest.saved).toBe(false);
});

it("gates visitors without calling a member RPC", async () => {
  mockMember = undefined;
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  await act(async () => latest.toggle());
  expect(mockGate).toHaveBeenCalledWith(
    "save-venue",
    expect.objectContaining({ venueId: "1" })
  );
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockSave).not.toHaveBeenCalled();
});

it("opens with a liked place already known, then confirms with the server", async () => {
  rememberFavorite("member", 1, true);
  let answer!: (saved: boolean) => void;
  mockRead.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        answer = resolve;
      })
  );

  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  // Still waiting on the server, but already liked and not dimmed.
  expect(latest.saved).toBe(true);
  expect(latest.busy).toBe(false);

  await act(async () => answer(true));
  expect(mockRead).toHaveBeenCalledWith("1");
  expect(latest.saved).toBe(true);
});

const journey = {
  journeyId: "ac100000-0000-4000-8000-000000000001",
  venueId: "1",
  journeySource: "shared_venue",
};
it("resumes the original save explicitly after onboarding, even if already saved", async () => {
  mockClaim.mockResolvedValueOnce(journey);
  mockRead.mockResolvedValue(true);
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  expect(mockSave).toHaveBeenCalledWith("1", true, journey);
  expect(latest.saved).toBe(true);
  expect(mockCapture).toHaveBeenCalledWith("venue_save_resumed", journey);
  expect(latest.confirmation).toEqual(journey);
});
it("does not claim or save until onboarding is complete", async () => {
  mockComplete = false;
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  expect(mockClaim).not.toHaveBeenCalled();
  expect(mockSave).not.toHaveBeenCalled();
});
it("shows a retry path after a failed resumed save", async () => {
  mockClaim.mockResolvedValueOnce(journey);
  mockSave.mockRejectedValueOnce(new Error("offline"));
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  expect(latest.saved).toBeNull();
  expect(latest.needsRetry).toBe(true);
  expect(latest.confirmation).toBeNull();
  expect(alert).toHaveBeenCalled();
  mockClaim.mockResolvedValueOnce(journey);
  await act(async () => latest.toggle()); // retry the retained save
  expect(mockSave).toHaveBeenLastCalledWith("1", true, journey);
  expect(latest.saved).toBe(true);
});

it("does not announce an existing favorite and dismisses confirmation without removing the save", async () => {
  mockRead.mockResolvedValue(true);
  await act(async () => {
    renderer = create(<Harness id={1} />);
  });
  expect(latest.confirmation).toBeNull();
  await act(async () => latest.toggle());
  expect(latest.confirmation).toBeNull();
  mockSave.mockResolvedValue(true);
  // Use a fresh unsaved venue to show a confirmed save.
  mockRead.mockResolvedValue(false);
  await act(async () => renderer.update(<Harness id={2} />));
  await act(async () => latest.toggle());
  expect(latest.confirmation?.venueId).toBe("2");
  act(() => latest.dismissConfirmation());
  expect(latest.confirmation).toBeNull();
  expect(latest.saved).toBe(true);
});
