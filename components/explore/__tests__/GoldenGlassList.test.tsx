import React from "react";
import { FlatList, Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import GoldenGlassList from "@/components/explore/GoldenGlassList";

const mockGetGoldenGlassRecipients = jest.fn();
const mockPush = jest.fn();
let mockIsMember = true;
const mockCapture = jest.fn();
jest.mock("@/context/membership-context", () => ({
  useMembership: () => ({ isMember: mockIsMember }),
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: (...args: unknown[]) => mockCapture(...args) },
}));

jest.mock("@/services/goldenGlassService", () => ({
  getGoldenGlassRecipients: (...args: unknown[]) =>
    mockGetGoldenGlassRecipients(...args),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@/utils/native-tab-bar-insets", () => ({
  useNativeTabBarContentInset: () => 0,
}));

jest.mock("@/components/shared", () => ({
  MemberAvatar: () => null,
  MartiniIcon: () => null,
  RatingPips: () => null,
}));

jest.mock("@/theme", () => ({
  useTheme: () => ({
    colors: {
      awardGold: "gold",
      textMuted: "textMuted",
    },
  }),
  makeStyles: (factory: (theme: object) => object) => () =>
    factory({
      colors: {
        accent: "accent",
        awardGold: "gold",
        background: "background",
        surface: "surface",
        surfaceSunken: "surfaceSunken",
        text: "text",
        textMuted: "textMuted",
        textSecondary: "textSecondary",
      },
      elevation: { card: {} },
      isDark: false,
      radius: { card: 12, pill: 999, sm: 8 },
      spacing: {
        gutter: 16,
        lg: 20,
        md: 12,
        sm: 8,
        xs: 4,
        xxxl: 48,
      },
      typography: {
        body: {},
        caption: {},
        display: {},
        eyebrow: {},
        mono: {},
        title: {},
      },
    }),
}));

describe("GoldenGlassList", () => {
  let renderer: ReactTestRenderer | undefined;

  beforeEach(() => {
    mockGetGoldenGlassRecipients.mockReset();
    mockPush.mockReset();
    mockIsMember = true;
    mockCapture.mockClear();
  });

  afterEach(() => {
    act(() => renderer?.unmount());
  });

  it("scrolls the Golden Glass intro with its locations", async () => {
    mockGetGoldenGlassRecipients.mockResolvedValue([
      {
        regionId: 1,
        locationId: 7,
        venueName: "The Olive Room",
        address: "123 Main Street",
        neighborhood: null,
        rawOverall: 4.8,
        distinctReviewers: 4,
        latestReviewAt: "2026-08-25T12:00:00.000Z",
        refreshedAt: "2026-08-25T12:00:00.000Z",
        regulars: [],
        isGoldenGlass: true,
      },
    ]);

    await act(async () => {
      renderer = create(
        <GoldenGlassList enabled regionId={1} regionName="Vancouver" />
      );
      await Promise.resolve();
    });

    const list = renderer!.root.findByType(FlatList);
    const header = list.props.ListHeaderComponent as React.ReactElement;
    let headerRenderer!: ReactTestRenderer;
    act(() => {
      headerRenderer = create(header);
    });

    expect(
      headerRenderer.root.findAllByType(Text).map((node) => node.props.children)
    ).toEqual(
      expect.arrayContaining([
        "Golden Glass",
        "Places the club is raising a glass to right now.",
      ])
    );

    act(() => headerRenderer.unmount());
  });

  it("keeps the intro in the list while locations are loading", async () => {
    mockGetGoldenGlassRecipients.mockReturnValue(new Promise(() => undefined));

    await act(async () => {
      renderer = create(
        <GoldenGlassList enabled regionId={1} regionName="Vancouver" />
      );
      await Promise.resolve();
    });

    const list = renderer!.root.findByType(FlatList);
    expect(list.props.ListHeaderComponent).toBeTruthy();
    expect(list.props.data).toEqual([]);
  });

  it("explains how locations qualify and rank", async () => {
    mockGetGoldenGlassRecipients.mockResolvedValue([]);

    await act(async () => {
      renderer = create(
        <GoldenGlassList enabled regionId={1} regionName="Vancouver" />
      );
      await Promise.resolve();
    });

    const list = renderer!.root.findByType(FlatList);
    let headerRenderer!: ReactTestRenderer;
    act(() => {
      headerRenderer = create(list.props.ListHeaderComponent);
    });
    act(() => {
      headerRenderer.root
        .findByProps({ accessibilityLabel: "How Golden Glass works" })
        .props.onPress();
    });

    expect(mockPush).toHaveBeenCalledWith("/golden-glass-info");

    act(() => headerRenderer.unmount());
  });
  it("uses the public loader, hides cached Regulars and carries the selected journey", async () => {
    mockIsMember = false;
    const row = { locationId: 42, regulars: [{ profile_id: "private" }] };
    mockGetGoldenGlassRecipients.mockResolvedValue([row]);
    await act(async () => {
      renderer = create(
        <GoldenGlassList enabled regionId={1} regionName="Vancouver" />
      );
    });
    expect(mockGetGoldenGlassRecipients).toHaveBeenCalledWith(1, {
      visitor: true,
    });
    const list = renderer!.root.findByType(FlatList);
    const card = list.props.renderItem({ item: row });
    expect(card.props.item.regulars).toEqual([]);
    act(() => card.props.onPress());
    const params = mockPush.mock.calls[0][0].params;
    expect(params).toEqual(
      expect.objectContaining({
        place: 42,
        source: "golden_glass",
        journeyId: expect.any(String),
      })
    );
    expect(mockCapture).toHaveBeenCalledWith("golden_glass_venue_selected", {
      journeyId: params.journeyId,
      venueId: "42",
      journeySource: "golden_glass",
    });
    expect(mockCapture).toHaveBeenCalledWith("golden_glass_loaded");
  });
  it("distinguishes a failed request from an empty region and allows retry", async () => {
    mockGetGoldenGlassRecipients
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([]);
    await act(async () => {
      renderer = create(
        <GoldenGlassList enabled regionId={1} regionName="Vancouver" />
      );
    });
    expect(mockCapture).toHaveBeenCalledWith("golden_glass_load_failed");
    const list = renderer!.root.findByType(FlatList);
    let empty!: ReactTestRenderer;
    await act(async () => {
      empty = create(list.props.ListEmptyComponent);
    });
    await act(async () =>
      empty.root
        .findByProps({ accessibilityLabel: "Retry Golden Glass" })
        .props.onPress()
    );
    expect(mockCapture).toHaveBeenCalledWith("golden_glass_empty");
    act(() => empty.unmount());
  });
});
