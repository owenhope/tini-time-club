import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  Animated,
  AppState,
  Platform,
  View,
  Text,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "@/utils/supabase";
import { useProfile } from "@/context/profile-context";
import ReviewItem from "@/components/ReviewItem";
import { Review } from "@/types/types";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import LikeSlider from "@/components/LikeSlider";
import CommentsSlider from "@/components/CommentsSlider";
import { setGlobalScrollToTop } from "@/utils/scrollUtils";
import {
  newerThan,
  rememberClubHead,
  openClubFeed,
  type HomePage,
} from "@/services/feedPosition";
import {
  getLatestFeedReview,
  getReviewPage,
  type ReviewCursor,
} from "@/services/reviewFeedService";
import {
  addReviewComment,
  deleteReviewComment,
  setReviewLike,
} from "@/utils/reviewCommentUpdates";
import { Ionicons } from "@/components/shared/icons";
import { AppText, Button } from "@/components/shared";
import {
  PassportStamp,
  type PassportStampShape,
} from "@/components/passport/passport-stamp";
import { makeStyles, useTheme } from "@/theme";
import { log, warn } from "@/utils/log";
import { routes } from "@/utils/routes";
import VenueFeedCard from "@/components/feed/VenueFeedCard";
import FeedPromptCard from "@/components/feed/FeedPromptCard";
import { shareInviteViaSheet } from "@/utils/inviteShare";
import {
  getFeedVenueCards,
  isFeedPromptCard,
  markFeedPromptShown,
  type FeedPromptCard as FeedPromptCardData,
  markVenueCardShown,
  type FeedCard,
  type FeedVenueCard,
} from "@/services/feedVenueCardService";
import AnalyticService from "@/services/analyticsService";
import {
  interleaveFeedCards,
  type FeedItem,
} from "@/utils/interleaveFeedCards";
import { v4 as uuidv4 } from "uuid";
import { subscribeToReviewUpdates } from "@/utils/reviewEvents";
import { getTiniTimeGreeting } from "@/utils/tiniTime";
import { withTimeout } from "@/utils/async";
import AppHeader, { type HeaderAction } from "@/components/nav/AppHeader";
import { useCollapsibleHeader } from "@/hooks/useCollapsibleHeader";
import { isScreenshotSeed } from "@/utils/screenshotMode";
import { useActivity } from "@/context/activity-context";
import { useMembership } from "@/context/membership-context";
import { useNativeTabBarContentInset } from "@/utils/native-tab-bar-insets";

// Constants for optimization
const PAGE_SIZE = 20; // Increased from 10 to 20 for smoother scrolling
const MAX_CACHED_ITEMS = 100; // Increased from 50 to 100 to accommodate larger page size
const END_REACHED_THRESHOLD = 0.3;
const REFRESH_THRESHOLD = 100; // ms
// Check for new posts only while the feed is visible.
const FEED_CHECK_INTERVAL = 2 * 60 * 1000; // 2 minutes
// How far past the top a pull has to travel to count as pull-to-refresh —
// roughly where UIRefreshControl's own trigger sits.
const PULL_REFRESH_DISTANCE = 90;
// The refresh indicator stays up at least this long, so a fast response
// still reads as "the club went and looked" rather than a flicker.
const MIN_REFRESH_SPINNER_MS = 650;
const FEED_LOAD_ERROR_MESSAGE = "We couldn't load the club right now.";
type FeedSource = "club" | "people";
// A card counts as shown only once half of it is on screen: FlatList mounts
// items ahead of the viewport, and a pre-rendered card must not be logged or
// kept out of the feed for a week.
const VENUE_CARD_VIEWABILITY = { itemVisiblePercentThreshold: 50 };
const PROMPT_EVENTS = {
  first_review_prompt: {
    shown: "feed_review_prompt_shown",
    opened: "feed_review_prompt_opened",
  },
  past_drink_prompt: {
    shown: "feed_past_drink_prompt_shown",
    opened: "feed_past_drink_prompt_opened",
  },
  invite_prompt: {
    shown: "feed_invite_prompt_shown",
    opened: "feed_invite_prompt_opened",
  },
} as const;

// Example first stamps shown in the empty-feed welcome — the same visual
// language as the onboarding Passport step, so the first-run story carries
// from sign-up into the feed.
const WELCOME_STAMPS: { shape: PassportStampShape; label: string }[] = [
  { shape: "locations", label: "Location" },
  { shape: "martinis", label: "Martini" },
  { shape: "regulars", label: "Regular" },
];
// A refresh is newest-first, so keep the head. Appended pages are never
// trimmed: dropping the head mid-scroll shifted the list under the reader and
// skipped a page's worth of reviews. FlatList virtualization bounds rendering.
const limitRefreshedReviews = (items: Review[]) =>
  items.length > MAX_CACHED_ITEMS ? items.slice(0, MAX_CACHED_ITEMS) : items;

// Simplified state management - no custom hook to avoid re-render issues

function Home() {
  const { profile, authenticated } = useProfile();
  const viewer = authenticated ? profile : null;
  // A different viewer must never inherit rows, cards, cursors or open sheets.
  return (
    <ViewerFeed
      key={viewer?.id ?? "visitor"}
      profile={viewer}
      authenticated={authenticated}
    />
  );
}

function ViewerFeed({
  profile,
  authenticated,
}: Pick<ReturnType<typeof useProfile>, "profile" | "authenticated">) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // The native tab bar floats over content, so the feed pads its own tail.
  const tabBarInset = useNativeTabBarContentInset();
  const { unseenCount, refreshUnseenCount } = useActivity();
  const { requireMembership } = useMembership();
  const router = useRouter();
  const params = useLocalSearchParams<{
    feedRefresh?: string;
    screenshotSeed?: string;
  }>();
  const isScreenshotFeed = isScreenshotSeed(params.screenshotSeed, "feed");
  const [selectedCommentReview, setSelectedCommentReview] =
    useState<Review | null>(null);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const handledFeedRefreshRef = useRef<string | null>(null);
  const handledScreenshotFeedRef = useRef(false);
  const latestFeedRequestRef = useRef(0);
  const latestCardsRequestRef = useRef(0);
  const requestPending = useRef(false);
  const headCheckedAt = useRef<number | null>(null);
  const lastPageAt = useRef(0);

  // Direct state management to avoid re-render issues
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasNewPosts, setHasNewPosts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [nextCursor, setNextCursor] = useState<ReviewCursor | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedSource, setFeedSource] = useState<FeedSource>("club");
  // Venue cards ride along with the Club feed only, fetched once per refresh.
  const [venueCards, setVenueCards] = useState<FeedCard[]>([]);
  const shownVenueCardsRef = useRef<Set<string>>(new Set());
  // A different line every day of the week — the block is the first thing the
  // club says to you, and saying the same thing seven days running is how a
  // welcome stops being read.
  const greeting = getTiniTimeGreeting();
  // The greeting block is pinned over the list, not list content: a pull
  // past the top leaves it exactly where it is (only the feed rubber-bands
  // beneath it), while scrolling down still slides it away 1:1 with the
  // finger. Its measured height is both the list's top padding and the
  // collapse range, so the slide finishes exactly as the block clears.
  const [headerHeight, setHeaderHeight] = useState(insets.top + 96);
  const {
    isCollapsed,
    progress,
    onScroll: handleHeaderScroll,
  } = useCollapsibleHeader(headerHeight);
  const headerTranslate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -headerHeight],
  });

  const profileId = profile?.id;
  const loadReviews = useCallback(
    // `silent` refreshes the data without the spinners — used by the
    // manual refresh and post redirects when the feed is already visible.
    async (
      refresh = false,
      silent = false,
      sourceOverride: FeedSource = feedSource,
      restorePosition = false
    ) => {
      const source = isScreenshotFeed ? "club" : sourceOverride;

      // FlatList can signal the end twice before loadingMore commits. An
      // explicit refresh can still replace any older request.
      if (
        !refresh &&
        (requestPending.current ||
          !hasMore ||
          Date.now() - lastPageAt.current < REFRESH_THRESHOLD)
      )
        return;
      requestPending.current = true;

      const nextPage = refresh ? 0 : page + 1;

      // Set loading states. `refreshing` is deliberately not set here: it
      // belongs to the pull gesture alone (see onRefresh). Toggling the
      // native RefreshControl programmatically — or leaving it on when a
      // newer request superseded this one — wedged it: the header sat
      // shifted down and pulls stopped triggering entirely.
      if (refresh) {
        // Any in-flight pagination is superseded by a first-page refresh.
        setLoadingMore(false);
        if (!silent && page === 0) setLoading(true);
      } else {
        setLoadingMore(true);
      }

      const requestId = latestFeedRequestRef.current + 1;
      latestFeedRequestRef.current = requestId;
      const isCurrentRequest = () => requestId === latestFeedRequestRef.current;

      setError(null);

      if (refresh) {
        // Cards have their own request counter: loading the next page of
        // reviews must not discard cards still on their way, only a newer
        // refresh (or a switch to People) may.
        const cardsRequestId = latestCardsRequestRef.current + 1;
        latestCardsRequestRef.current = cardsRequestId;
        if (source === "club" && !isScreenshotFeed) {
          // Never blocks or fails the feed: no cards is a fine outcome.
          void getFeedVenueCards({ memberId: profileId }).then((cards) => {
            if (cardsRequestId === latestCardsRequestRef.current)
              setVenueCards(cards);
          });
        } else {
          setVenueCards([]);
        }
      }

      try {
        let screenshotUserId: string | undefined;
        if (isScreenshotFeed) {
          const { data: screenshotProfile, error: screenshotProfileError } =
            await supabase
              .from("profiles")
              .select("id")
              .eq("username", "stellavale")
              .single();

          if (screenshotProfileError) throw screenshotProfileError;
          screenshotUserId = screenshotProfile.id;
        }

        const pageResult: HomePage = await withTimeout(
          restorePosition && !isScreenshotFeed && source === "club"
            ? openClubFeed({ viewerId: profileId, limit: PAGE_SIZE })
            : getReviewPage({
                viewerId: profileId,
                cursor: refresh ? null : nextCursor,
                userId: screenshotUserId,
                followedOnly: source === "people",
                limit: PAGE_SIZE,
                excludeBlocked: true,
              }),
          25_000
        );
        const reviewsDataFromDB = pageResult.reviews;

        if (!reviewsDataFromDB) {
          throw new Error("Failed to fetch reviews");
        }

        // A feed-source switch or newer refresh may have started while this
        // request was in flight. Never let the older response replace it.
        if (!isCurrentRequest()) return;

        log(`[Feed] Loaded ${reviewsDataFromDB.length} reviews`);

        // getReviews returns image_url already hydrated to a signed URL.
        const reviewsWithUrls = reviewsDataFromDB;

        // Update state
        if (refresh) {
          setReviews(limitRefreshedReviews(reviewsWithUrls));
          setHasNewPosts(Boolean(pageResult.newPosts));
          if (source === "club" && !isScreenshotFeed && !pageResult.newPosts)
            void rememberClubHead(profileId, reviewsWithUrls[0]);
        } else {
          setReviews((prev) => [...prev, ...reviewsWithUrls]);
        }

        setPage(nextPage);
        setNextCursor(pageResult.nextCursor);
        setHasMore(pageResult.hasMore);
        lastPageAt.current = Date.now();
        if (refresh) headCheckedAt.current = lastPageAt.current;

        if (refresh) setFirstLoadDone(true);
      } catch (error) {
        if (!isCurrentRequest()) return;

        // A feed dependency being unavailable is a recoverable product state,
        // not a crash. reportError intentionally opens React Native's red
        // developer overlay, which made a routine 404 impossible to dismiss.
        warn("[Feed] Unable to load reviews:", error);
        headCheckedAt.current = null;
        setError(FEED_LOAD_ERROR_MESSAGE);
        // An empty FlatList calls onEndReached while it is measuring itself.
        // Stop pagination until an explicit refresh succeeds, or one failed
        // first page becomes an unbounded request/error loop.
        setHasMore(false);

        if (refresh) setFirstLoadDone(true);
      } finally {
        if (isCurrentRequest()) {
          requestPending.current = false;
          if (refresh) setLoading(false);
          else setLoadingMore(false);
        }
      }
    },
    [profileId, page, nextCursor, hasMore, isScreenshotFeed, feedSource]
  );

  const scrollToTop = useCallback(() => {
    if (flatListRef.current) {
      flatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  }, []);

  useEffect(() => {
    if (!isScreenshotFeed) {
      handledScreenshotFeedRef.current = false;
      return;
    }

    if (!profile?.id || handledScreenshotFeedRef.current) return;
    handledScreenshotFeedRef.current = true;

    const refreshScreenshotFeed = async () => {
      setHasMore(true);
      await loadReviews(true, true);
      requestAnimationFrame(scrollToTop);
    };

    void refreshScreenshotFeed();
  }, [isScreenshotFeed, loadReviews, profile?.id, scrollToTop]);

  const feedRefreshToken = Array.isArray(params.feedRefresh)
    ? params.feedRefresh[0]
    : params.feedRefresh;

  useEffect(() => {
    if (!profile?.id || !feedRefreshToken) return;
    if (handledFeedRefreshRef.current === feedRefreshToken) return;

    handledFeedRefreshRef.current = feedRefreshToken;

    const refreshPostedReview = async () => {
      await loadReviews(true, true);
      requestAnimationFrame(scrollToTop);
    };

    void refreshPostedReview();
  }, [feedRefreshToken, loadReviews, profile?.id, scrollToTop]);

  const focusState = useRef({
    loadReviews,
    head: reviews[0],
    feedSource,
    hasNewPosts,
  });
  useLayoutEffect(() => {
    focusState.current = {
      loadReviews,
      head: reviews[0],
      feedSource,
      hasNewPosts,
    };
  }, [loadReviews, reviews, feedSource, hasNewPosts]);

  useFocusEffect(
    useCallback(() => {
      void refreshUnseenCount();
      let disposed = false;
      let checking = false;
      const check = async (resume = false) => {
        if (disposed || checking || requestPending.current || isScreenshotFeed)
          return;
        const current = focusState.current;
        if (current.hasNewPosts) return;
        if (
          headCheckedAt.current !== null &&
          !resume &&
          Date.now() - headCheckedAt.current < FEED_CHECK_INTERVAL
        )
          return;
        if (!current.head) {
          void current.loadReviews(
            true,
            false,
            current.feedSource,
            latestFeedRequestRef.current === 0
          );
          return;
        }
        const generation = latestFeedRequestRef.current;
        checking = true;
        try {
          const latest = await withTimeout(
            getLatestFeedReview({
              viewerId: profileId,
              followedOnly: current.feedSource === "people",
            }),
            15000
          );
          if (disposed || generation !== latestFeedRequestRef.current) return;
          headCheckedAt.current = Date.now();
          if (latest && newerThan(latest, current.head)) setHasNewPosts(true);
        } catch {
          // A failed background check must leave the visible list usable.
        } finally {
          checking = false;
        }
      };
      void check();
      let backgrounded = AppState.currentState === "background";
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "background") backgrounded = true;
        if (state === "active" && backgrounded) {
          backgrounded = false;
          void check(true);
        }
      });
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void check();
      }, FEED_CHECK_INTERVAL);
      setGlobalScrollToTop(scrollToTop);
      return () => {
        disposed = true;
        clearInterval(timer);
        subscription.remove();
        setGlobalScrollToTop(null);
      };
    }, [refreshUnseenCount, scrollToTop, profileId, isScreenshotFeed])
  );

  // The manual refresh handler owns `refreshing` and always
  // clears its own flag. Routing it through loadReviews let a superseded
  // request strand the native control mid-refresh, which both shifted the
  // header down permanently and stopped pull-to-refresh from ever firing
  // again.
  const refreshingRef = useRef(false);
  const onRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      // The refresh often resolves in under a frame or two of the release;
      // holding the indicator briefly is what makes the pull feel answered.
      await Promise.all([
        loadReviews(true, true),
        new Promise((resolve) => setTimeout(resolve, MIN_REFRESH_SPINNER_MS)),
      ]);
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [loadReviews]);

  // Under the native tab bar (SDK 57 / iOS 26), UIRefreshControl on this list
  // never fires onRefresh — the pull just rubber-bands. The scroll stream
  // still reports the negative offsets of that rubber-band, so the pull is
  // detected here in JS instead, and a floating spinner over the feed gives
  // the feedback the broken native control can't. (Its refreshing prop is no
  // help either: the inset it applies pinned the whole header down the screen
  // and its spinner drew invisibly.)
  const pullArmedRef = useRef(false);
  const handleFeedScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      if (y >= 0) {
        // The finger has to bring the list back to rest before another pull
        // can trigger — one refresh per gesture, exactly like the native
        // control.
        pullArmedRef.current = false;
      } else if (!pullArmedRef.current && y <= -PULL_REFRESH_DISTANCE) {
        pullArmedRef.current = true;
        void onRefresh();
      }
      handleHeaderScroll(event);
    },
    [handleHeaderScroll, onRefresh]
  );

  useEffect(
    () => subscribeToReviewUpdates(() => void loadReviews(true, true)),
    [loadReviews]
  );

  // Optimized end reached handler
  const onEndReached = useCallback(() => {
    if (!loading && !loadingMore && hasMore && !refreshing && !error) {
      loadReviews(false);
    }
  }, [error, hasMore, loadReviews, loading, loadingMore, refreshing]);

  const toggleFeedSource = useCallback(() => {
    if (!requireMembership("people-feed")) return;
    const nextSource: FeedSource = feedSource === "club" ? "people" : "club";
    setHasNewPosts(false);
    setFeedSource(nextSource);
    setReviews([]);
    setPage(0);
    setNextCursor(null);
    setHasMore(true);
    setLoading(true);
    void loadReviews(true, true, nextSource);
    requestAnimationFrame(scrollToTop);
  }, [feedSource, loadReviews, requireMembership, scrollToTop]);

  const navigateToLocations = useCallback(() => {
    router.navigate(routes.discover({ view: "map" }));
  }, [router]);

  const navigateToReview = useCallback(() => {
    if (requireMembership("review")) router.navigate(routes.review());
  }, [requireMembership, router]);

  const navigateToDiscover = useCallback(() => {
    router.navigate(routes.discover({ view: "members" }));
  }, [router]);

  // Memoized empty component
  const renderEmpty = useCallback(() => {
    if (!firstLoadDone || loading || refreshing) return null;

    if (error) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>{error}</Text>
          <Text style={styles.emptyText}>
            Check your connection and try again.
          </Text>
          <Button
            title="TRY AGAIN"
            onPress={() => loadReviews(true)}
            variant="primary"
            size="medium"
          />
        </View>
      );
    }

    if (!profile) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>Nothing from the club yet</Text>
          <Text style={styles.emptyText}>
            Explore the map while we look for the next pour.
          </Text>
          <Button
            title="EXPLORE LOCATIONS"
            onPress={navigateToLocations}
            variant="secondary"
            size="medium"
          />
        </View>
      );
    }

    if (feedSource === "people") {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>
            No reviews from your people yet.
          </Text>
          <Text style={styles.emptyText}>
            Follow members to build a smaller feed around their pours.
          </Text>
          <Button
            title="Find members"
            onPress={navigateToDiscover}
            variant="secondary"
            size="medium"
          />
        </View>
      );
    }

    return (
      <View style={styles.welcomeContainer}>
        <View style={styles.welcomeHero}>
          <AppText variant="eyebrow" tone="accent">
            Your club journey
          </AppText>
          <AppText variant="heading" style={styles.welcomeTitle}>
            Your first pour awaits.
          </AppText>
          <AppText variant="body" tone="secondary" style={styles.welcomeBody}>
            Review your first martini to collect your first Passport stamps —
            every discovery counts.
          </AppText>
        </View>

        <View
          style={styles.welcomeStamps}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {WELCOME_STAMPS.map((stamp) => (
            <View key={stamp.shape} style={styles.welcomeStampCell}>
              <PassportStamp
                shape={stamp.shape}
                milestone={1}
                pointAward={10}
                earned
                label={stamp.label}
              />
            </View>
          ))}
        </View>

        <View style={styles.welcomeActions}>
          {profile && authenticated ? (
            <Button
              title="Review your first Martini"
              onPress={navigateToReview}
              size="large"
              fullWidth
              icon="arrow-forward"
              iconPosition="right"
            />
          ) : null}
          <View style={styles.welcomeSecondaryRow}>
            <View style={styles.welcomeSecondaryButton}>
              <Button
                title="Explore the map"
                onPress={navigateToLocations}
                variant="tonal"
                size="medium"
                fullWidth
              />
            </View>
            <View style={styles.welcomeSecondaryButton}>
              <Button
                title="Find members"
                onPress={navigateToDiscover}
                variant="tonal"
                size="medium"
                fullWidth
              />
            </View>
          </View>
        </View>
      </View>
    );
  }, [
    firstLoadDone,
    loading,
    refreshing,
    error,
    feedSource,
    loadReviews,
    navigateToDiscover,
    navigateToLocations,
    navigateToReview,
    profile,
    authenticated,
    styles,
  ]);

  const newPostsPill =
    hasNewPosts && !refreshing ? (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="New posts"
        accessibilityHint="Tap or pull down to refresh the feed"
        hitSlop={8}
        style={styles.newPosts}
        onPress={() => {
          scrollToTop();
          void onRefresh();
        }}
      >
        <Ionicons name="arrow-up" size={16} color={colors.onAccent} />
        <AppText variant="label" tone="onAccent">
          New posts
        </AppText>
      </TouchableOpacity>
    ) : null;

  const feedHeader = (
    <View style={styles.feedHeader}>
      <TouchableOpacity
        style={styles.feedSourceButton}
        onPress={toggleFeedSource}
        activeOpacity={0.78}
        accessibilityRole="button"
        accessibilityLabel={`Showing ${
          feedSource === "club" ? "From the Club" : "Your people"
        }. Tap to switch feed source.`}
      >
        <View style={styles.feedSourceText}>
          <Text style={styles.feedSourceEyebrow}>Feed</Text>
          <View style={styles.feedSourceTitleRow}>
            <Text style={styles.feedSourceTitle}>
              {feedSource === "club" ? "From the Club" : "Your people"}
            </Text>
            <Ionicons name="repeat" size={14} color={colors.accent} />
          </View>
        </View>
      </TouchableOpacity>
      {!isCollapsed && newPostsPill}
    </View>
  );

  const renderFooter = useCallback(() => {
    if (!loadingMore) return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={styles.footerLoaderText}>Loading more...</Text>
      </View>
    );
  }, [
    loadingMore,
    colors.accent,
    styles.footerLoader,
    styles.footerLoaderText,
  ]);

  // Stable callbacks to prevent re-renders
  const handleShowLikes = useCallback((id: string) => {
    setSelectedReviewId(id);
  }, []);

  const handleShowComments = useCallback((item: Review) => {
    setSelectedCommentReview(item);
  }, []);

  const handleCommentAdded = useCallback(
    (reviewId: string, newComment: any) => {
      setReviews((prev) =>
        prev.map((review) =>
          review.id === reviewId ? addReviewComment(review, newComment) : review
        )
      );
    },
    []
  );

  // Cards scrolled far out of the window unmount; keep confirmed likes here
  // so a remounted card doesn't fall back to the page it was fetched with.
  const handleLikeChanged = useCallback(
    (reviewId: string, hasLiked: boolean, likesCount: number) => {
      setReviews((prev) =>
        prev.map((review) =>
          review.id === reviewId
            ? setReviewLike(review, hasLiked, likesCount)
            : review
        )
      );
    },
    []
  );

  const handleCommentDeleted = useCallback(
    (reviewId: string, commentId: number) => {
      setReviews((prev) =>
        prev.map((review) =>
          review.id === reviewId
            ? deleteReviewComment(review, commentId)
            : review
        )
      );
    },
    []
  );

  // Memoized review item renderer with stable callbacks
  const renderReviewItem = useCallback(
    ({ item }: { item: Review }) => {
      const isOwnReview =
        profile && String(profile.id) === String(item.user_id);
      return (
        <ReviewItem
          review={item}
          canDelete={false}
          onEdit={
            isOwnReview
              ? () => router.push(routes.editReview(item.id))
              : undefined
          }
          onShowLikes={handleShowLikes}
          onShowComments={() => handleShowComments(item)}
          onCommentAdded={handleCommentAdded}
          onCommentDeleted={handleCommentDeleted}
          onLikeChanged={handleLikeChanged}
        />
      );
    },
    [
      profile,
      router,
      handleShowLikes,
      handleShowComments,
      handleCommentAdded,
      handleCommentDeleted,
      handleLikeChanged,
    ]
  );

  const feedItems = useMemo(
    () =>
      interleaveFeedCards(
        reviews,
        feedSource === "club" ? venueCards : [],
        hasMore
      ),
    [reviews, venueCards, feedSource, hasMore]
  );

  const handleVenueCardShown = useCallback((card: FeedCard) => {
    const key = `${card.kind}:${card.venueId}`;
    if (shownVenueCardsRef.current.has(key)) return;
    shownVenueCardsRef.current.add(key);
    if (isFeedPromptCard(card)) {
      void markFeedPromptShown(card.kind);
      void AnalyticService.capture(PROMPT_EVENTS[card.kind].shown);
      return;
    }
    void markVenueCardShown(card.venueId);
    void AnalyticService.capture("feed_venue_card_shown", {
      journeyId: uuidv4(),
      venueId: card.venueId,
      journeySource: "feed_card",
    });
  }, []);

  const handleVenueCardPress = useCallback(
    (card: FeedVenueCard) => {
      const journeyId = uuidv4();
      void AnalyticService.capture("feed_venue_card_opened", {
        journeyId,
        venueId: card.venueId,
        journeySource: "feed_card",
      });
      router.push(
        routes.place(card.venueId, {
          name: card.venue.name,
          ...(card.venue.address ? { address: card.venue.address } : {}),
          source: "feed_card",
          journeyId,
        })
      );
    },
    [router]
  );

  const handlePromptPress = useCallback(
    (card: FeedPromptCardData) => {
      void AnalyticService.capture(PROMPT_EVENTS[card.kind].opened);
      if (card.kind === "first_review_prompt") {
        navigateToReview();
        return;
      }
      if (card.kind === "invite_prompt") {
        void shareInviteViaSheet(profile ?? null).then((shared) => {
          if (!shared) return;
          setVenueCards((cards) =>
            cards.filter((item) => item.kind !== "invite_prompt")
          );
        });
        return;
      }
      if (requireMembership("review"))
        router.navigate(
          routes.review({ start: "library", startToken: String(Date.now()) })
        );
    },
    [navigateToReview, requireMembership, router, profile]
  );

  const renderFeedItem = useCallback(
    ({ item }: { item: FeedItem<Review, FeedCard> }) => {
      if (item.type === "review")
        return renderReviewItem({ item: item.review });
      const card = item.card;
      return isFeedPromptCard(card) ? (
        <FeedPromptCard
          kind={card.kind}
          onPress={() => handlePromptPress(card)}
        />
      ) : (
        <VenueFeedCard card={card} onPress={() => handleVenueCardPress(card)} />
      );
    },
    [renderReviewItem, handleVenueCardPress, handlePromptPress]
  );

  const handleViewableItemsChanged = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: { item: FeedItem<Review, FeedCard> }[];
    }) => {
      for (const { item } of viewableItems) {
        if (item.type === "venue") handleVenueCardShown(item.card);
      }
    },
    [handleVenueCardShown]
  );

  useEffect(() => {
    return () => {
      latestFeedRequestRef.current += 1;
      latestCardsRequestRef.current += 1;
      requestPending.current = false;
    };
  }, []);

  if (!firstLoadDone) {
    // Wear the feed's own chrome while the first page loads. A bare centered
    // spinner read as one more screen in the arrival sequence (auth dismiss →
    // blank loader → feed); with the real header up immediately, the feed
    // only fills in below it.
    return (
      <View style={styles.container}>
        <AppHeader
          variant="large"
          title={greeting.headline}
          meta={greeting.subline}
        />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Loading reviews...</Text>
        </View>
      </View>
    );
  }

  // Expanded: Passport sits immediately left of Activity on the right.
  // Collapsed: Passport crosses to the far left while Activity stays right.
  const passportAction: HeaderAction | undefined = profile
    ? {
        customIcon: "passport",
        onPress: () => router.push(routes.passport()),
        accessibilityLabel: "Open Martini Passport",
      }
    : undefined;
  const headerActions: HeaderAction[] = profile
    ? [
        {
          icon: "heart-outline",
          badgeCount: unseenCount,
          onPress: () => router.push(routes.activity()),
          accessibilityLabel:
            unseenCount > 0
              ? `Activity, ${unseenCount} unread notifications`
              : "Activity",
        },
      ]
    : [
        {
          label: "Join",
          onPress: () => router.push(routes.auth()),
          accessibilityLabel: "Join the club",
        },
      ];
  const expandedHeaderActions = passportAction
    ? [passportAction, ...headerActions]
    : headerActions;

  return (
    <View style={styles.container}>
      {/* Variant B fades in on the same value that scrolls variant A away —
          the wordmark bar the public site header wears, over the feed. It
          speaks for the status bar in both states because it is the header
          that is always mounted at the top. */}
      <AppHeader
        variant="compact"
        compactContent={<Text style={styles.wordmark}>tini time club</Text>}
        compactContentCentered
        transparent={Platform.OS !== "android"}
        ground={Platform.OS === "android" ? "brand" : undefined}
        leading={passportAction}
        actions={headerActions}
        progress={progress}
        collapsed={isCollapsed}
        overlay
        statusBar="light"
      />

      {/* Pinned over the list rather than rendered as list content: a pull
          past the top can no longer drag the greeting down the screen. The
          slide-away collapse survives as a translate driven by the same
          shared progress value the wordmark bar fades in on. */}
      <Animated.View
        style={[
          styles.pinnedHeader,
          { transform: [{ translateY: headerTranslate }] },
        ]}
        pointerEvents={isCollapsed ? "none" : "auto"}
        onLayout={(e) => {
          const measured = Math.round(e.nativeEvent.layout.height);
          if (measured > 0 && measured !== headerHeight) {
            setHeaderHeight(measured);
          }
        }}
      >
        <AppHeader
          variant="large"
          title={greeting.headline}
          meta={greeting.subline}
          actions={expandedHeaderActions}
          statusBar="none"
        />
      </Animated.View>

      <FlatList
        ref={flatListRef}
        data={feedItems}
        renderItem={renderFeedItem}
        keyExtractor={(item) => item.key}
        viewabilityConfig={VENUE_CARD_VIEWABILITY}
        onViewableItemsChanged={handleViewableItemsChanged}
        onScroll={handleFeedScroll}
        scrollEventThrottle={16}
        onEndReached={onEndReached}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        contentContainerStyle={{
          paddingTop: headerHeight,
          paddingBottom: tabBarInset,
        }}
        ListHeaderComponent={feedHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        removeClippedSubviews={process.env.EXPO_OS === "android"}
        maxToRenderPerBatch={5}
        updateCellsBatchingPeriod={16}
        // One review fills a phone screen. Let the next batch mount offscreen
        // cards after the first photo can paint.
        initialNumToRender={1}
        windowSize={7}
      />

      {/* Pull-to-refresh feedback. The native RefreshControl is broken under
          the native tab bar — its spinner never draws and it never fires — so
          the pull is detected from scroll offsets and answered with this chip
          floating under the wordmark bar. */}
      {refreshing ? (
        <View
          style={[styles.refreshChip, { top: headerHeight + 12 }]}
          pointerEvents="none"
        >
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : isCollapsed && newPostsPill ? (
        <View style={[styles.floatingPosts, { top: insets.top + 64 }]}>
          {newPostsPill}
        </View>
      ) : null}

      {selectedReviewId && (
        <LikeSlider
          reviewId={selectedReviewId}
          onClose={() => setSelectedReviewId(null)}
        />
      )}

      {selectedCommentReview && (
        <CommentsSlider
          review={selectedCommentReview}
          onClose={() => setSelectedCommentReview(null)}
          onCommentAdded={(reviewId, newComment) => {
            setReviews((prev) =>
              prev.map((review) =>
                review.id === reviewId
                  ? addReviewComment(review, newComment)
                  : review
              )
            );
          }}
          onCommentDeleted={(reviewId, commentId) => {
            setReviews((prev) =>
              prev.map((review) =>
                review.id === reviewId
                  ? deleteReviewComment(review, commentId)
                  : review
              )
            );
          }}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  container: { flex: 1, backgroundColor: t.colors.background },
  // Above the list (which starts under it via padding), below the wordmark
  // bar's zIndex 10 so the crossfade keeps its stacking order.
  pinnedHeader: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  wordmark: {
    ...t.typography.wordmark,
    color: t.colors.onInk,
  },
  // A small floating plate, Instagram-style: the feed answers a pull with a
  // spinner over the content instead of the (broken) native inset spinner.
  refreshChip: {
    position: "absolute" as const,
    alignSelf: "center" as const,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: t.radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    ...t.elevation.card,
  },
  floatingPosts: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 20,
  },
  newPosts: {
    flexDirection: "row",
    alignItems: "center",
    gap: t.spacing.xs,
    borderRadius: t.radius.pill,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.sm,
    backgroundColor: t.colors.accent,
    ...t.elevation.card,
  },
  feedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: t.spacing.sm,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.md,
    paddingHorizontal: t.spacing.gutter,
  },
  feedSourceButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: t.spacing.xs,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  feedSourceText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  feedSourceEyebrow: {
    ...t.typography.eyebrow,
    color: t.colors.accent,
  },
  feedSourceTitle: {
    ...t.typography.title,
    color: t.colors.text,
  },
  feedSourceTitleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: t.spacing.md,
    backgroundColor: t.colors.background,
  },
  loadingText: {
    ...t.typography.body,
    color: t.colors.textSecondary,
  },
  emptyContainer: {
    alignItems: "center" as const,
    paddingHorizontal: t.spacing.gutter,
    paddingVertical: t.spacing.xxl,
    gap: t.spacing.md,
  },
  emptyTitle: {
    ...t.typography.heading,
    color: t.colors.text,
    textAlign: "center" as const,
  },
  emptyText: {
    ...t.typography.body,
    color: t.colors.textSecondary,
    textAlign: "center" as const,
    maxWidth: 300,
  },
  footerLoader: {
    flexDirection: "row" as const,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    paddingVertical: t.spacing.xl - 4,
    gap: 10,
  },
  footerLoaderText: {
    ...t.typography.caption,
    color: t.colors.accent,
  },
  welcomeContainer: {
    flex: 1,
    backgroundColor: t.colors.background,
    paddingHorizontal: t.spacing.gutter,
    paddingTop: 48,
    paddingBottom: 40,
    gap: t.spacing.xxl,
  },
  welcomeHero: {
    gap: t.spacing.sm,
  },
  welcomeTitle: {
    color: t.colors.text,
  },
  welcomeBody: {
    maxWidth: 480,
  },
  welcomeStamps: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    gap: t.spacing.md,
  },
  welcomeStampCell: {
    flex: 1,
    maxWidth: 112,
    alignItems: "center" as const,
  },
  welcomeActions: {
    gap: t.spacing.md,
  },
  welcomeSecondaryRow: {
    flexDirection: "row" as const,
    gap: t.spacing.md,
  },
  welcomeSecondaryButton: {
    flex: 1,
  },
}));

export default Home;
