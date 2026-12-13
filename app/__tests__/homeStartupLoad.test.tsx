import React from "react";
import { AppState, FlatList, Text, type AppStateStatus } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import Home from "@/app/(tabs)/(home)/home";

const mockPositions = new Map<string, string>();
const mockLatest = jest.fn();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (key: string) => mockPositions.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    mockPositions.set(key, value);
  },
  removeItem: async (key: string) => {
    mockPositions.delete(key);
  },
}));
const mockGetReviews = jest.fn(
  (_options?: Record<string, unknown>) => new Promise(() => undefined)
);
const mockOpenMembership = jest.fn();
const mockPush = jest.fn();
const mockRefreshUnseenCount = jest.fn(async () => undefined);
const mockReportError = jest.fn();
let mockUnseenCount = 0;
let mockProfile: {
  id: string;
  username: string;
  eula_accepted: boolean;
} | null = {
  id: "member-1",
  username: "olive",
  eula_accepted: true,
};
let mockFocused = true;
let mockRefreshToken: string | undefined;
let mockAuthenticated = true;
let mockPageHasMore = false;
let mockReviewUpdateCallback: (() => void) | null = null;
let mockVenueCards: unknown[] = [];
let mockVenueCardsLoader: (() => Promise<unknown[]>) | null = null;
type FeedListItem = { type: string; review?: { id: string } };
const isReviewItem = (item: FeedListItem) => item.type === "review";
const reviewIdOf = (item: FeedListItem) => item.review!.id;

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });

  return { promise, resolve };
};

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    Link: ({ children }: { children: React.ReactNode }) => children,
    useFocusEffect: (callback: () => void | (() => void)) => {
      const focused = mockFocused;
      React.useEffect(
        () => (focused ? callback() : undefined),
        [callback, focused]
      );
    },
    useLocalSearchParams: () => ({ feedRefresh: mockRefreshToken }),
    useRouter: () => ({
      navigate: jest.fn(),
      push: mockPush,
      replace: jest.fn(),
    }),
  };
});

jest.mock("@/context/profile-context", () => ({
  useProfile: () => ({
    profile: mockProfile,
    authenticated: mockAuthenticated,
    updateProfile: jest.fn(),
  }),
}));

jest.mock("@/context/activity-context", () => ({
  useActivity: () => ({
    unseenCount: mockUnseenCount,
    refreshUnseenCount: mockRefreshUnseenCount,
  }),
}));

jest.mock("@/context/membership-context", () => ({
  useMembership: () => ({
    isMember: Boolean(mockProfile),
    requireMembership: jest.fn(() => true),
    openMembership: mockOpenMembership,
  }),
}));

jest.mock("@/services/databaseService", () => ({
  __esModule: true,
  default: {
    getReviews: (options: Record<string, unknown>) => mockGetReviews(options),
  },
}));

jest.mock("@/services/reviewFeedService", () => ({
  getLatestFeedReview: (options: unknown) => mockLatest(options),
  getReviewPage: async (options: Record<string, unknown>) => ({
    reviews: await mockGetReviews(options),
    nextCursor: mockPageHasMore ? { insertedAt: "cursor", id: "cursor" } : null,
    hasMore: mockPageHasMore,
  }),
}));

// Feed composition is tested here; the cards have their own rendering.
jest.mock("@/components/feed/VenueFeedCard", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/feed/FeedPromptCard", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/services/feedVenueCardService", () => ({
  getFeedVenueCards: () =>
    mockVenueCardsLoader
      ? mockVenueCardsLoader()
      : Promise.resolve(mockVenueCards),
  markVenueCardShown: async () => undefined,
  markFeedPromptShown: async () => undefined,
  isFeedPromptCard: (card: { kind: string }) =>
    card.kind === "first_review_prompt" ||
    card.kind === "past_drink_prompt" ||
    card.kind === "invite_prompt",
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn(async () => undefined) },
}));

jest.mock("@/utils/supabase", () => ({
  supabase: {
    from: jest.fn(),
  },
}));

jest.mock("@/utils/reviewEvents", () => ({
  subscribeToReviewUpdates: (callback: () => void) => {
    mockReviewUpdateCallback = callback;
    return () => undefined;
  },
}));
jest.mock("@/utils/scrollUtils", () => ({ setGlobalScrollToTop: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/utils/screenshotMode", () => ({
  isScreenshotSeed: () => false,
}));
jest.mock("@/utils/tiniTime", () => ({
  getTiniTimeGreeting: () => ({ headline: "Hello", subline: "Again" }),
}));
jest.mock("@/utils/async", () => ({
  withTimeout: (promise: Promise<unknown>) => promise,
}));
jest.mock("@/utils/log", () => ({
  log: jest.fn(),
  reportError: (...args: unknown[]) => mockReportError(...args),
  warn: jest.fn(),
}));

jest.mock("expo-image", () => ({
  Image: { prefetch: jest.fn(async () => undefined) },
}));
jest.mock("@/components/shared/icons", () => ({
  Ionicons: () => null,
}));
jest.mock("bad-words", () => ({
  Filter: class {
    isProfane() {
      return false;
    }
  },
}));
jest.mock("@/components/ReviewItem", () => {
  const React = jest.requireActual<typeof import("react")>("react");

  return function MockReviewItem({ review }: { review: { id: string } }) {
    return React.createElement("ReviewItemMock", { reviewId: review.id });
  };
});
jest.mock("@/components/LikeSlider", () => () => null);
jest.mock("@/components/CommentsSlider", () => () => null);
jest.mock("@/components/nav/AppHeader", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return function MockAppHeader(props: object) {
    return React.createElement("AppHeader", props);
  };
});
jest.mock("@/components/shared", () => ({
  AppText: () => null,
  Button: () => null,
  Input: () => null,
}));
jest.mock("@/components/passport/passport-stamp", () => ({
  PassportStamp: () => null,
}));

jest.mock("@/theme", () => {
  const theme = {
    colors: {
      accent: "#336654",
      background: "#ffffff",
      border: "#eeeeee",
      danger: "#ff0000",
      onAccent: "#ffffff",
      onInk: "#ffffff",
      surface: "#ffffff",
      text: "#000000",
      textMuted: "#666666",
    },
    elevation: { card: {} },
    radius: { card: 12, pill: 999, sheet: 20 },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  };
  return {
    fonts: {
      bold: "Figtree-Bold",
      regular: "Figtree-Regular",
      semibold: "Figtree-Semibold",
    },
    makeStyles: () => () => new Proxy({}, { get: () => ({}) }),
    useTheme: () => theme,
  };
});

describe("Feed startup loading", () => {
  let renderer: ReactTestRenderer | undefined;

  let change: ((state: AppStateStatus) => void) | undefined;
  beforeEach(() => {
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_event, cb) => {
        change = cb;
        return {
          remove: () => {
            change = undefined;
          },
        };
      });

    mockFocused = true;
    mockRefreshToken = undefined;
    mockPageHasMore = false;
    mockVenueCards = [];
    mockVenueCardsLoader = null;
    mockPositions.clear();
    mockLatest.mockReset().mockResolvedValue(null);
    mockGetReviews.mockReset();
    mockGetReviews.mockImplementation(() => new Promise(() => undefined));
    mockOpenMembership.mockClear();
    mockRefreshUnseenCount.mockClear();
    mockReportError.mockClear();
    mockUnseenCount = 0;
    mockProfile = {
      id: "member-1",
      username: "olive",
      eula_accepted: true,
    };
    mockAuthenticated = true;
    mockReviewUpdateCallback = null;
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    jest.restoreAllMocks();
  });

  it("starts only one first-page request when the Feed mounts focused", async () => {
    await act(async () => {
      renderer = create(<Home />);
    });

    expect(mockGetReviews).toHaveBeenCalledTimes(1);
  });

  const refocus = async () => {
    mockFocused = false;
    await act(async () => {
      renderer!.update(<Home />);
    });
    mockFocused = true;
    await act(async () => {
      renderer!.update(<Home />);
    });
  };

  const old = { id: "10", user_id: "one", inserted_at: "2026-01-01T00:00:00Z" };
  const recent = { ...old, id: "11", inserted_at: "2026-01-02T00:00:00Z" };
  const visible = () =>
    renderer!.root
      .findByType(FlatList)
      .props.data.filter(isReviewItem)
      .map(reviewIdOf);
  const pill = () =>
    renderer!.root.findAllByProps({ accessibilityLabel: "New posts" });

  it("restores the last visible head on cold launch until the pill is tapped", async () => {
    mockGetReviews
      .mockResolvedValueOnce([old])
      .mockResolvedValue([recent, old]);
    await act(async () => {
      renderer = create(<Home />);
    });
    expect(pill()).toHaveLength(0);
    act(() => renderer!.unmount());
    await act(async () => {
      renderer = create(<Home />);
    });
    expect(visible()).toEqual(["10"]);
    expect(pill().length).toBeGreaterThan(0);
    await act(async () => {
      pill()[0].props.onPress();
    });
    expect(visible()).toEqual(["11", "10"]);
    expect(pill()).toHaveLength(0);
    expect(mockGetReviews).toHaveBeenCalledTimes(3);
  });

  it("checks on foreground without moving the list and clears the pill on pull", async () => {
    mockGetReviews
      .mockResolvedValueOnce([old])
      .mockResolvedValue([recent, old]);
    mockLatest.mockResolvedValueOnce(old).mockResolvedValueOnce(recent);
    await act(async () => {
      renderer = create(<Home />);
    });
    const resume = () =>
      act(async () => {
        change?.("background");
        change?.("active");
      });
    await resume();
    expect(pill()).toHaveLength(0);
    await resume();
    expect(visible()).toEqual(["10"]);
    expect(pill().length).toBeGreaterThan(0);
    await act(async () => {
      renderer!.root
        .findByType(FlatList)
        .props.onScroll({ nativeEvent: { contentOffset: { y: -150 } } });
    });
    expect(visible()).toEqual(["11", "10"]);
    expect(pill()).toHaveLength(0);
    expect(mockGetReviews).toHaveBeenCalledTimes(2);
  });

  it("restores the old top post even when a whole page arrived while away", async () => {
    mockPageHasMore = true;
    mockGetReviews
      .mockResolvedValueOnce([old])
      .mockResolvedValueOnce([recent])
      .mockResolvedValueOnce([old]);
    await act(async () => {
      renderer = create(<Home />);
    });
    act(() => renderer!.unmount());
    await act(async () => {
      renderer = create(<Home />);
    });
    expect(mockGetReviews).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursor: { id: "11", insertedAt: old.inserted_at },
      })
    );
    expect(visible()).toEqual(["10"]);
    expect(pill().length).toBeGreaterThan(0);
  });

  it("does not reuse a different viewer's bookmark", async () => {
    mockGetReviews
      .mockResolvedValueOnce([old])
      .mockResolvedValueOnce([recent, old]);
    await act(async () => {
      renderer = create(<Home />);
    });
    mockProfile = { ...mockProfile!, id: "member-2" };
    await act(async () => {
      renderer!.update(<Home />);
    });
    expect(visible()).toEqual(["11", "10"]);
    expect(pill()).toHaveLength(0);
  });

  it("ignores a Club check that resolves after the switch to People", async () => {
    const pending = deferred<typeof recent>();
    mockLatest.mockReturnValueOnce(pending.promise);
    mockGetReviews.mockResolvedValue([old]);
    await act(async () => {
      renderer = create(<Home />);
    });
    await act(async () => {
      change?.("background");
      change?.("active");
    });
    expect(mockLatest).toHaveBeenCalledTimes(1);
    await act(async () => {
      renderer!.root
        .findByProps({
          accessibilityLabel:
            "Showing From the Club. Tap to switch feed source.",
        })
        .props.onPress();
    });
    await act(async () => {
      pending.resolve(recent);
      await pending.promise;
    });
    expect(pill()).toHaveLength(0);
  });

  it("shares the pending first page across quick tab switches", async () => {
    await act(async () => {
      renderer = create(<Home />);
    });
    await refocus();
    expect(mockGetReviews).toHaveBeenCalledTimes(1);
  });

  it("does not double-load a post redirect on first focus", async () => {
    mockRefreshToken = "just-posted";
    mockGetReviews.mockResolvedValue([]);
    await act(async () => {
      renderer = create(<Home />);
    });
    expect(mockGetReviews).toHaveBeenCalledTimes(1);
  });

  it("reuses a successful empty page until stale and retries after expiry", async () => {
    mockGetReviews.mockResolvedValue([]);
    await act(async () => {
      renderer = create(<Home />);
    });
    await refocus();
    expect(mockGetReviews).toHaveBeenCalledTimes(1);
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 121000);
    try {
      await refocus();
      expect(mockGetReviews).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("starts an empty viewer-scoped feed when a different member arrives", async () => {
    mockGetReviews.mockResolvedValueOnce([{ id: "old", user_id: "other" }]);
    await act(async () => {
      renderer = create(<Home />);
    });
    mockProfile = { id: "member-2", username: "new", eula_accepted: true };
    await act(async () => {
      renderer!.update(<Home />);
    });
    expect(mockGetReviews).toHaveBeenLastCalledWith(
      expect.objectContaining({ viewerId: "member-2", cursor: null })
    );
    expect(renderer!.root.findAllByType(FlatList)).toHaveLength(0);
  });

  it("coalesces two end notifications and checks for new posts without dropping pages after paging", async () => {
    mockPageHasMore = true;
    mockGetReviews
      .mockResolvedValue([{ id: "first", user_id: "one" }])
      .mockResolvedValueOnce([{ id: "first", user_id: "one" }])
      .mockResolvedValueOnce([{ id: "next", user_id: "two" }]);
    await act(async () => {
      renderer = create(<Home />);
    });
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 121000);
    try {
      const load = renderer!.root.findByType(FlatList).props.onEndReached;
      await act(async () => {
        load();
        load();
      });
      expect(mockGetReviews).toHaveBeenCalledTimes(2);
      await refocus();
      expect(mockGetReviews).toHaveBeenCalledTimes(2);
      expect(mockLatest).toHaveBeenCalledWith({
        viewerId: "member-1",
        followedOnly: false,
      });
      expect(
        renderer!.root
          .findByType(FlatList)
          .props.data.filter(isReviewItem)
          .map(reviewIdOf)
      ).toEqual(["first", "next"]);
    } finally {
      clock.mockRestore();
    }
  });

  it("contains a visitor feed outage without a raw error overlay or pagination loop", async () => {
    mockProfile = null;
    mockGetReviews.mockRejectedValue(
      new Error("Edge Function returned a non-2xx status code")
    );

    await act(async () => {
      renderer = create(<Home />);
    });

    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockGetReviews).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer!.root.findByType(FlatList).props.onEndReached();
      await Promise.resolve();
    });

    expect(mockGetReviews).toHaveBeenCalledTimes(1);
    const copy = renderer!.root
      .findAllByType(Text)
      .map((node) => node.props.children)
      .flat(Infinity)
      .join(" ");
    expect(copy).toContain("We couldn't load the club right now.");
    expect(copy).not.toContain("Edge Function returned");
    expect(copy).not.toContain("sharing your own experiences");
  }, 15_000);

  it("uses a browse-oriented empty state when the public club has no reviews", async () => {
    mockProfile = null;
    mockGetReviews.mockResolvedValue([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    const copy = renderer!.root
      .findAllByType(Text)
      .map((node) => node.props.children)
      .flat(Infinity)
      .join(" ");
    expect(copy).toContain("Nothing from the club yet");
    expect(copy).not.toContain("sharing your own experiences");
    expect(copy).not.toContain("Share Your Review");
  });

  it("does not show member review actions when auth is signed out", async () => {
    mockProfile = {
      id: "stale-member",
      username: "olive",
      eula_accepted: true,
    };
    mockAuthenticated = false;
    mockGetReviews.mockResolvedValue([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    const copy = renderer!.root
      .findAllByType(Text)
      .map((node) => node.props.children)
      .flat(Infinity)
      .join(" ");
    expect(copy).not.toContain("Share Your Review");
    expect(copy).not.toContain("Try A Martini");
  });

  it("shows a Join action for visitors and opens sign in", async () => {
    mockProfile = null;
    mockGetReviews.mockResolvedValue([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    // The feed renders two headers now — the green greeting block and the
    // wordmark bar — carrying the same trailing action.
    const headers = renderer!.root.findAllByType(
      "AppHeader" as React.ElementType
    );
    expect(headers).toHaveLength(2);
    const action = headers[0].props.actions[0];

    expect(action.label).toBe("Join");
    expect(action.icon).toBeUndefined();
    expect(action.accessibilityLabel).toBe("Join the club");

    act(() => action.onPress());
    expect(mockPush).toHaveBeenCalledWith("/auth");
  });

  it("shows the Activity center action to signed-in members", async () => {
    mockGetReviews.mockResolvedValue([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    // The feed renders two headers now — the green greeting block and the
    // wordmark bar — carrying the same trailing action.
    const headers = renderer!.root.findAllByType(
      "AppHeader" as React.ElementType
    );
    expect(headers).toHaveLength(2);
    const action = headers[0].props.actions[0];

    expect(action.icon).toBe("heart-outline");
    expect(action.accessibilityLabel).toBe("Activity");
  });

  it("shows the unread Activity count inside the header badge", async () => {
    mockUnseenCount = 3;
    mockGetReviews.mockResolvedValue([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    // The feed renders two headers now — the green greeting block and the
    // wordmark bar — carrying the same trailing action.
    const headers = renderer!.root.findAllByType(
      "AppHeader" as React.ElementType
    );
    expect(headers).toHaveLength(2);
    const action = headers[0].props.actions[0];

    expect(action.badgeCount).toBe(3);
    expect(action.showNotificationDot).toBeUndefined();
    expect(action.accessibilityLabel).toBe("Activity, 3 unread notifications");
  });

  it("keeps the selected people feed when an older club refresh resolves last", async () => {
    const clubRefresh = deferred<{ id: string; user_id: string }[]>();
    const peopleRefresh = deferred<{ id: string; user_id: string }[]>();

    let clubRequestCount = 0;
    mockGetReviews.mockImplementation((options?: Record<string, unknown>) => {
      if (options?.followedOnly) return peopleRefresh.promise;
      clubRequestCount += 1;
      return clubRequestCount === 1
        ? Promise.resolve([{ id: "initial-club", user_id: "club-member" }])
        : clubRefresh.promise;
    });

    await act(async () => {
      renderer = create(<Home />);
    });

    expect(mockReviewUpdateCallback).not.toBeNull();

    await act(async () => {
      mockReviewUpdateCallback?.();
    });

    const feedToggle = renderer!.root.findByProps({
      accessibilityLabel: "Showing From the Club. Tap to switch feed source.",
    });

    await act(async () => {
      feedToggle.props.onPress();
      await Promise.resolve();
    });

    expect(
      mockGetReviews.mock.calls.filter(([options]) => options?.followedOnly)
    ).toHaveLength(1);
    expect(mockRefreshUnseenCount).toHaveBeenCalledTimes(1);
    expect(mockGetReviews).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursor: null,
        followedOnly: true,
        limit: 20,
        viewerId: "member-1",
      })
    );

    await act(async () => {
      peopleRefresh.resolve([
        { id: "people-review", user_id: "followed-member" },
      ]);
      await peopleRefresh.promise;
    });

    expect(
      renderer!.root
        .findByType(FlatList)
        .props.data.filter(isReviewItem)
        .map(reviewIdOf)
    ).toEqual(["people-review"]);

    await act(async () => {
      clubRefresh.resolve([{ id: "stale-club", user_id: "club-member" }]);
      await clubRefresh.promise;
    });

    expect(
      renderer!.root
        .findByType(FlatList)
        .props.data.filter(isReviewItem)
        .map(reviewIdOf)
    ).toEqual(["people-review"]);
  });

  it("never drops loaded reviews from the top as more pages load", async () => {
    mockPageHasMore = true;
    const page = (n: number) =>
      Array.from({ length: 20 }, (_, index) => ({
        id: `review-${n * 20 + index}`,
        user_id: "club-member",
      }));
    for (let n = 0; n < 6; n += 1)
      mockGetReviews.mockResolvedValueOnce(page(n));

    await act(async () => {
      renderer = create(<Home />);
    });
    // Pagination is throttled between loads, so step the clock past it.
    let now = Date.now();
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    for (let n = 1; n < 6; n += 1) {
      now += 60_000;
      await act(async () => {
        renderer!.root.findByType(FlatList).props.onEndReached();
      });
    }
    clock.mockRestore();

    const ids = renderer!.root
      .findByType(FlatList)
      .props.data.filter(isReviewItem)
      .map(reviewIdOf);
    expect(mockGetReviews).toHaveBeenCalledTimes(6);
    expect(ids).toHaveLength(120);
    expect(ids[0]).toBe("review-0");
    expect(ids[119]).toBe("review-119");
  });

  it("mixes a venue card into the Club feed after the second review", async () => {
    mockVenueCards = [
      {
        kind: "top_near_you",
        venueId: "50",
        venue: {
          id: "50",
          name: "Prophecy",
          address: null,
          rating: 4.8,
          totalRatings: 3,
          isGoldenGlass: true,
          goldenGlassRank: 1,
        },
        newReviewCount: 0,
      },
    ];
    mockGetReviews.mockResolvedValueOnce(
      Array.from({ length: 5 }, (_, index) => ({
        id: `review-${index}`,
        user_id: "club-member",
      }))
    );

    await act(async () => {
      renderer = create(<Home />);
    });

    const keys = renderer!.root
      .findByType(FlatList)
      .props.data.map((item: { key: string }) => item.key);
    expect(keys).toEqual([
      "review:review-0",
      "review:review-1",
      "venue-card:top_near_you:50",
      "review:review-2",
      "review:review-3",
      "review:review-4",
    ]);
  });

  it("keeps venue cards that arrive after the next page started loading", async () => {
    mockPageHasMore = true;
    let resolveCards: (cards: unknown[]) => void = () => {};
    mockVenueCardsLoader = () =>
      new Promise((resolve) => {
        resolveCards = resolve;
      });
    const page = (n: number) =>
      Array.from({ length: 20 }, (_, index) => ({
        id: `review-${n * 20 + index}`,
        user_id: "club-member",
      }));
    mockGetReviews
      .mockResolvedValueOnce(page(0))
      .mockResolvedValueOnce(page(1));

    await act(async () => {
      renderer = create(<Home />);
    });
    let now = Date.now() + 60_000;
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    await act(async () => {
      renderer!.root.findByType(FlatList).props.onEndReached();
    });
    await act(async () => {
      resolveCards([
        {
          kind: "top_near_you",
          venueId: "50",
          venue: {
            id: "50",
            name: "Prophecy",
            address: null,
            rating: 4.8,
            totalRatings: 3,
            isGoldenGlass: true,
            goldenGlassRank: 1,
          },
          newReviewCount: 0,
          area: null,
        },
      ]);
    });
    clock.mockRestore();
    now = 0;

    const keys = renderer!.root
      .findByType(FlatList)
      .props.data.map((item: { key: string }) => item.key);
    expect(mockGetReviews).toHaveBeenCalledTimes(2);
    expect(keys).toContain("venue-card:top_near_you:50");
  });

  it("shows the first-review prompt when cards report an empty area", async () => {
    mockVenueCards = [{ kind: "first_review_prompt", venueId: "first-review" }];
    mockGetReviews.mockResolvedValueOnce([]);

    await act(async () => {
      renderer = create(<Home />);
    });

    const keys = renderer!.root
      .findByType(FlatList)
      .props.data.map((item: { key: string }) => item.key);
    expect(keys).toEqual(["venue-card:first_review_prompt:first-review"]);
  });

  it("keeps the newest reviews when a refresh exceeds the cache limit", async () => {
    const reviews = Array.from({ length: 120 }, (_, index) => ({
      id: `review-${index}`,
      user_id: "club-member",
    }));
    mockGetReviews.mockResolvedValueOnce(reviews);

    await act(async () => {
      renderer = create(<Home />);
    });

    const cachedReviewIds = renderer!.root
      .findByType(FlatList)
      .props.data.filter(isReviewItem)
      .map(reviewIdOf);

    expect(cachedReviewIds).toHaveLength(100);
    expect(cachedReviewIds[0]).toBe("review-0");
    expect(cachedReviewIds[99]).toBe("review-99");
    expect(cachedReviewIds).not.toContain("review-100");
  });
});
