import type { Href } from "expo-router";
import type { ExploreView } from "@/components/explore/exploreView";

/**
 * Typed route builders for every screen the app navigates to.
 *
 * Each builder returns exactly the shape its call sites pass to the router
 * today — a plain path string, a path with a query string, or the
 * `{ pathname, params }` object form — so swapping them in changes no
 * behavior. `satisfies Href` keeps every builder checked against the
 * generated expo-router typed routes while preserving the narrow literal
 * return types (useful e.g. for comparing a route against `usePathname()`).
 */

/** Params accepted by the review screen to pre-fill a location. */
export type ReviewLocationParams = {
  locationName: string;
  locationAddress: string;
  locationLat?: string;
  locationLon?: string;
};

/**
 * Opens the composer on the photo library, for a Martini already had. The
 * Review tab stays mounted, so each request carries a fresh token.
 */
export type ReviewStartParams = {
  start: "library";
  startToken: string;
};

/** Params that reopen an existing review in the composer. */
export type EditReviewParams = {
  editReviewId: string;
};

/** Params for the favorite-location picker screen. */
export type FavoriteLocationParams = {
  hasFavoriteLocation: "0" | "1";
  saveImmediately?: "1";
};

/** Params shown on the place-info screen. */
export type PlaceInfoParams = {
  locationId: string | number;
  name: string;
  address: string;
  lat: string;
  lon: string;
  isGoldenGlass?: "0" | "1";
  isLocationVerified?: "0" | "1";
};

/** Params that tell the feed to force-refresh after a new post. */
export type HomeParams = {
  feedRefresh?: string;
};

export type PassportParams = {
  stampKey?: string;
  /** View another member's Passport instead of your own. */
  profileId?: string;
  username?: string;
};

export type DiscoverParams = {
  view?: ExploreView;
  lat?: string;
  lon?: string;
  locationId?: string | number;
  /** "city" zooms the map out to a whole city instead of one venue. */
  scope?: "city";
  screenshotSeed?: string;
};

export type ReviewShareFormat = "story" | "post";

export type MembershipParams = {
  journeyId?: string;
  venueId?: string;
  journeySource?: string;
  intent: string;
  returnTo?: string;
};

export const routes = {
  /** Welcome / sign-in landing screen. */
  welcome: () => "/welcome" as const satisfies Href,

  /** Main feed tab. */
  home: (params?: HomeParams) =>
    (params
      ? ({ pathname: "/home", params } as const)
      : ("/home" as const)) satisfies Href,

  /** Auth (email sign-in/sign-up) screen. */
  auth: () => "/auth" as const satisfies Href,

  /** Magic-link fallback behind the landing screen's "Use Email Instead". */
  authEmail: () => "/auth/email" as const satisfies Href,

  /** One-time new-member setup and EULA flow. */
  onboarding: () => "/onboarding" as const satisfies Href,

  /** Contextual visitor-to-member prompt. */
  membership: (params: MembershipParams) =>
    ({ pathname: "/membership", params }) as unknown as Href,

  /** Password reset screen (recovery deep links land here). */

  /** Explore tab, optionally selecting or focusing one of its three views. */
  discover: (params?: DiscoverParams) =>
    (params
      ? ({ pathname: "/discover", params } as const)
      : ("/discover" as const)) satisfies Href,

  /** Martini Index and its instant Pick One tool. */
  martiniIndex: () => "/martini-index" as const satisfies Href,

  /** Explanation of Golden Glass qualification and ranking. */
  goldenGlassInfo: () => "/golden-glass-info" as const satisfies Href,

  /** Own profile tab. */
  profile: () => "/profile" as const satisfies Href,
  favorites: (openId: string) =>
    ({
      pathname: "/profile",
      params: { tab: "favorites", favoritesOpenId: openId },
    }) as const satisfies Href,

  /** The signed-in member's Martini Passport. */
  passport: (params?: PassportParams) =>
    (params
      ? ({ pathname: "/passport", params } as const)
      : ("/passport" as const)) satisfies Href,

  /** Explanation of how Passport stamps are earned. */
  passportStampsInfo: () => "/passport-stamps-info" as const satisfies Href,
  /** Explanation of how a member becomes a Regular at a place. */
  regularsInfo: () => "/regulars-info" as const satisfies Href,
  /** Explanation of Passport points, ranks, and avatar rings. */
  passportInfo: () => "/passport-info" as const satisfies Href,

  /** Settings screen inside the profile stack. */
  settings: () => "/settings" as const satisfies Href,

  /** Notification preferences screen inside the profile stack. */
  notifications: () => "/notifications" as const satisfies Href,

  /** Social Activity center inside the shared tab stack. */
  activity: () => "/activity" as const satisfies Href,

  /** Terms of service screen. */
  terms: () => "/terms" as const satisfies Href,

  /** Account deletion screen. */
  deleteAccount: () => "/delete-account" as const satisfies Href,

  /** Edit-profile form. */
  homeCity: () => "/home-city" as const satisfies Href,
  editProfile: () => "/edit-profile" as const satisfies Href,

  /** Shared review deep link, also used by public web links. */
  sharedReview: (reviewId: string | number) =>
    `/r/${reviewId}` as const satisfies Href,

  /** Favorite-location picker. */
  favoriteLocation: (params: FavoriteLocationParams) =>
    ({ pathname: "/favorite-location", params }) as const satisfies Href,

  /**
   * Review tab — optionally pre-filled with a location (name/address and,
   * when known, coordinates).
   */
  review: (
    params?: ReviewLocationParams | EditReviewParams | ReviewStartParams
  ) =>
    (params
      ? ({ pathname: "/review", params } as const)
      : ("/review" as const)) satisfies Href,

  /** Reopen an owned review in the full composer. */
  editReview: (reviewId: string | number) =>
    ({
      pathname: "/review",
      params: { editReviewId: String(reviewId) },
    }) as const satisfies Href,

  /** Compose a social image from any review with a usable photo. */
  reviewSharePreview: (reviewId: string | number) =>
    ({
      pathname: "/review-share-preview",
      params: { reviewId: String(reviewId) },
    }) as const satisfies Href,

  /**
   * A place's profile. Extra `name`/`address` params let the screen render
   * a header before the location record loads.
   */
  place: (
    placeId: string | number,
    params?: {
      name?: string;
      address?: string;
      source?:
        "golden_glass" | "favorites_own" | "favorites_other" | "feed_card";
      journeyId?: string;
    }
  ) =>
    (params
      ? ({
          pathname: "/places/[place]",
          params: { place: placeId, ...params },
        } as const)
      : (`/places/${placeId}` as const)) satisfies Href,

  /** Place details/info sheet. */
  placeInfo: (params: PlaceInfoParams) =>
    ({ pathname: "/place-info", params }) as const satisfies Href,

  /**
   * Another user's profile. Usernames can change while a screen still shows
   * the old one, so pass the profile id when the caller has it: the profile
   * screen falls back to it when the username no longer resolves.
   */
  user: (username: string, profileId?: string | null) =>
    (profileId
      ? `/users/${username}?profileId=${encodeURIComponent(profileId)}`
      : `/users/${username}`) as Href,

  /** A user's followers list. */
  followers: (username: string) =>
    `/users/${username}/followers` as const satisfies Href,

  /** A user's following list. */
  following: (username: string) =>
    `/users/${username}/following` as const satisfies Href,
};
