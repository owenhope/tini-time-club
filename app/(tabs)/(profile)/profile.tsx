import ProfileEmptyState from "@/components/profile/profile-empty-state";
import "react-native-get-random-values";
import React, { useState, useRef } from "react";
import { View, Text, TouchableOpacity, Alert, ScrollView } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import { supabase } from "@/utils/supabase";
import { decode } from "base64-arraybuffer";
import { useProfile } from "@/context/profile-context";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { MartiniIcon } from "@/components/shared";
import {
  Redirect,
  useRouter,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { v4 as uuidv4 } from "uuid";
import ProfileHeader from "@/components/ProfileHeader";
import { PassportEntry } from "@/components/passport/passport-entry";
import AppHeader from "@/components/nav/AppHeader";
import { useCollapsibleHeader } from "@/hooks/useCollapsibleHeader";
import ProfileBody from "@/components/profile/ProfileBody";
import authCache from "@/utils/authCache";
import databaseService from "@/services/databaseService";
import AnalyticService from "@/services/analyticsService";
import { HIT_SLOP, makeStyles, useTheme } from "@/theme";
import ProfileContentTabs, {
  type ProfileContentTab,
} from "@/components/ProfileContentTabs";
import FavoriteTags, {
  parseFavoriteIds,
} from "@/components/profile/FavoriteTags";
import FavoriteLocationLink from "@/components/profile/FavoriteLocationLink";
import { useProfileScreenData } from "@/hooks/useProfileScreenData";
import { reportError } from "@/utils/log";
import { routes } from "@/utils/routes";
import { subscribeToReviewUpdates } from "@/utils/reviewEvents";
import { RANK_TIERS, getRankTier } from "@/utils/ranking";
import { isScreenshotSeed } from "@/utils/screenshotMode";

interface RankPreviewOption {
  label: string;
  shortLabel: string;
  passportPoints?: number;
  color?: string;
}

const RANK_PREVIEW_OPTIONS: readonly RankPreviewOption[] = [
  { label: "Actual", shortLabel: "Live" },
  ...RANK_TIERS.map((tier) => ({
    label: tier.name,
    shortLabel: tier.key === "topShelf" ? "Top" : tier.name,
    passportPoints: tier.min,
    color: tier.color,
  })),
];

const MemberProfile = () => {
  const styles = useStyles();
  const { colors } = useTheme();
  const { profile, updateProfile, refreshProfile } = useProfile();
  const router = useRouter();
  const params = useLocalSearchParams<{
    screenshotSeed?: string;
    tab?: ProfileContentTab;
    favoritesOpenId?: string;
  }>();
  // One value for both halves of the crossfade: header A fades out on it as
  // the identity block scrolls away, header B fades in on the same number.
  const {
    isCollapsed,
    progress,
    onScroll: handleScroll,
  } = useCollapsibleHeader();
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarLoading, setAvatarLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ProfileContentTab>("reviews");
  const handledFavoritesOpen = useRef<string | null>(null);
  useFocusEffect(
    React.useCallback(() => {
      if (params.tab !== "favorites") return;
      const request = params.favoritesOpenId ?? "favorites";
      if (handledFavoritesOpen.current === request) return;
      handledFavoritesOpen.current = request;
      setActiveTab("favorites");
    }, [params.tab, params.favoritesOpenId])
  );
  const [rankPreviewIndex, setRankPreviewIndex] = useState(0);
  const handledScreenshotProfileRefreshRef = useRef(false);
  // The swatches are a ring-colour checker, not a feature. They stay out of
  // the shipped layout entirely; in a dev build a long-press on the avatar
  // brings them back.
  const [rankPreviewOpen, setRankPreviewOpen] = useState(false);
  const {
    userReviews,
    setUserReviews,
    loadingReviews,
    refreshingReviews,
    loadMoreUserReviews,
    loadUserReviews,
    regularPlaces,
    loadingRegulars,
    loadRegularPlaces,
    favoriteLocation,
    spirits,
    types,
    followersCount,
    followingCount,
    loadFollowCounts,
  } = useProfileScreenData({
    profileId: profile?.id,
    viewerId: profile?.id,
    favoriteLocationId: profile?.favorite_location_id,
    reviewOptions: { limit: 50, offset: 0 },
  });

  // Focus-refresh staleness gate; pull-to-refresh bypasses it via isRefresh.
  const PROFILE_REFRESH_AFTER = 30 * 1000;
  const lastProfileLoadRef = useRef(0);

  useFocusEffect(
    React.useCallback(() => {
      const isScreenshotProfile = isScreenshotSeed(
        params.screenshotSeed,
        "profile"
      );

      if (!isScreenshotProfile) {
        handledScreenshotProfileRefreshRef.current = false;
        return;
      }

      if (params.tab === "reviews" || params.tab === "regulars") {
        setActiveTab(params.tab);
      }

      if (!handledScreenshotProfileRefreshRef.current) {
        handledScreenshotProfileRefreshRef.current = true;
        void refreshProfile();
      }
    }, [params.screenshotSeed, params.tab, refreshProfile])
  );

  React.useEffect(
    () =>
      subscribeToReviewUpdates(() => {
        void loadUserReviews(true);
        void loadRegularPlaces();
      }),
    [loadRegularPlaces, loadUserReviews]
  );

  const pickImage = async () => {
    try {
      // Clear any previous errors
      setAvatarError(null);
      setAvatarLoading(true);

      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1, // raw image quality
      });

      if (!result.canceled) {
        const originalUri = result.assets[0].uri;

        // 👉 Resize and compress
        const manipResult = await ImageManipulator.manipulateAsync(
          originalUri,
          [{ resize: { width: 512 } }],
          { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
        );

        const compressedUri = manipResult.uri;

        const User = await authCache.getUser();
        if (!User) {
          setAvatarError("User not found");
          setAvatarLoading(false);
          return;
        }

        const base64 = await new File(compressedUri).base64();

        const uniqueId = uuidv4();
        const filePath = `${User.id}/avatar_${uniqueId}.jpg`;
        const contentType = "image/jpeg";

        // Upload new avatar
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(filePath, decode(base64), { contentType });

        if (uploadError) {
          reportError("Error uploading avatar:", uploadError);
          setAvatarError(`Upload failed: ${uploadError.message}`);
          setAvatarLoading(false);
          return;
        }

        // Delete old avatar if one exists
        if (profile?.avatar_url && profile.avatar_url !== filePath) {
          await supabase.storage.from("avatars").remove([profile.avatar_url]);
        }

        // Get public URL
        const { data: urlData } = supabase.storage
          .from("avatars")
          .getPublicUrl(filePath);

        if (!urlData?.publicUrl) {
          reportError("Error getting avatar public URL for", filePath);
          setAvatarError("Couldn't finish uploading your photo.");
          setAvatarLoading(false);
          return;
        }

        // Update profile with new avatar path using context
        const updateResult = await updateProfile({ avatar_url: filePath });

        if (updateResult.error) {
          reportError("Error updating profile:", updateResult.error);
          const reason =
            updateResult.error instanceof Error
              ? updateResult.error.message
              : String(updateResult.error);
          setAvatarError(`Profile update failed: ${reason}`);
          setAvatarLoading(false);
          return;
        }

        // Force refresh profile from database
        await refreshProfile();

        // Clear review caches to ensure fresh avatar data in reviews
        await databaseService.clearReviewCaches();

        setAvatarError(null);
        setAvatarLoading(false);

        // Track avatar change event
        AnalyticService.capture("change_avatar", {});
      } else {
        setAvatarLoading(false);
      }
    } catch (err) {
      reportError("Unexpected error uploading avatar:", err);
      setAvatarError("Couldn't upload your photo. Please try again.");
      setAvatarLoading(false);
    }
  };

  const deleteReview = async (id: string) => {
    if (!profile) return;
    try {
      await databaseService.deleteReview(id, profile.id);
    } catch (error) {
      reportError("Error deleting review:", error);
      Alert.alert(
        "Couldn't delete review",
        "Please check your connection and try again."
      );
      return;
    }
    setUserReviews((prev) => prev.filter((r) => r.id !== id));
    AnalyticService.capture("delete_review", { reviewId: id });
    // Keeps the header's review count and rank in step.
    void refreshProfile();
  };

  const confirmDeleteReview = (id: string) => {
    Alert.alert(
      "Confirm Delete",
      "Are you sure you want to delete your review?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteReview(id),
        },
      ]
    );
  };

  const renderEmpty = () => (
    <ProfileEmptyState
      icon={<MartiniIcon size={28} color={colors.accent} />}
      title="Share your first Martini"
    >
      <TouchableOpacity
        style={styles.reviewLink}
        onPress={() => router.navigate(routes.review())}
        hitSlop={HIT_SLOP}
        accessibilityRole="link"
        accessibilityLabel="Write a review"
        accessibilityHint="Opens the new review form"
      >
        <Text style={styles.reviewLinkText}>Write a review</Text>
      </TouchableOpacity>
    </ProfileEmptyState>
  );

  // Follow relationships can change anywhere in the app, so their two cheap
  // count queries refresh on every focus. Reviews and regulars keep the
  // staleness gate because those payloads are substantially heavier.
  useFocusEffect(
    React.useCallback(() => {
      if (!profile) return;

      void loadFollowCounts();

      const isStale =
        Date.now() - lastProfileLoadRef.current > PROFILE_REFRESH_AFTER;
      if (!isStale) return;
      lastProfileLoadRef.current = Date.now();

      void loadUserReviews();
      void loadRegularPlaces();
      // The loaders intentionally excluded from deps: they are stable in
      // behavior and including them would re-run this on every render,
      // defeating the staleness gate.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile])
  );

  const hasFavoriteTags =
    parseFavoriteIds(profile?.favorite_spirits).length > 0 ||
    parseFavoriteIds(profile?.favorite_types).length > 0;

  const favoriteTags = hasFavoriteTags ? (
    <FavoriteTags profile={profile} spirits={spirits} types={types} />
  ) : null;

  // Each missing header field gets its own prompt, sitting where it would show.
  const missingBio = !profile?.bio?.trim();
  const missingCity = !profile?.home_city;

  // Home City lives inside Edit Profile, so the prompt opens it there: Back
  // lands on Edit Profile rather than skipping straight to the profile.
  const openHomeCity = () => {
    router.push(routes.editProfile());
    router.push(routes.homeCity());
  };

  const favoriteChips = (
    <View style={styles.favoritesSection}>
      {!hasFavoriteTags && (
        <TouchableOpacity
          onPress={() => router.push(routes.editProfile())}
          style={styles.ctaContainer}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Add your favorite spirits and types"
        >
          <Text style={styles.ctaText}>Add favorite spirits & types</Text>
        </TouchableOpacity>
      )}
      {favoriteLocation ? (
        <FavoriteLocationLink location={favoriteLocation} />
      ) : (
        <TouchableOpacity
          onPress={() =>
            router.push(
              routes.favoriteLocation({
                hasFavoriteLocation: "0",
                saveImmediately: "1",
              })
            )
          }
          style={styles.ctaContainer}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Add a favorite location"
        >
          <Text style={styles.ctaText}>Add a favorite location</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const rankPreview = RANK_PREVIEW_OPTIONS[rankPreviewIndex];
  const actualRankColor =
    getRankTier(profile?.passport_points)?.color ?? colors.borderStrong;

  const settingsAction = {
    icon: "settings-outline" as const,
    onPress: () => router.navigate(routes.settings()),
    accessibilityLabel: "Profile settings",
  };

  // The header is the list header rather than a sibling, so the whole profile
  // scrolls away and the grid gets the full screen.
  const header = (
    <>
      <ProfileHeader
        profile={profile}
        reviewsCount={profile?.review_count ?? userReviews.length}
        followersCount={followersCount}
        followingCount={followingCount}
        isOwnProfile={true}
        onAvatarPress={pickImage}
        avatarLoading={avatarLoading}
        avatarError={avatarError}
        titleAction={settingsAction}
        rankAction={
          <PassportEntry
            previewPoints={
              __DEV__ && rankPreviewOpen
                ? rankPreview.passportPoints
                : undefined
            }
          />
        }
        below={
          <ProfileContentTabs activeTab={activeTab} onChange={setActiveTab} />
        }
        progress={progress}
        collapsed={isCollapsed}
        onAvatarLongPress={
          __DEV__ ? () => setRankPreviewOpen((open) => !open) : undefined
        }
        rankPreviewPassportPoints={
          __DEV__ && rankPreviewOpen ? rankPreview.passportPoints : undefined
        }
        onFollowersPress={() =>
          profile?.username && router.push(routes.followers(profile.username))
        }
        onFollowingPress={() =>
          profile?.username && router.push(routes.following(profile.username))
        }
        tags={favoriteTags}
        profileAction={
          missingBio ? (
            <TouchableOpacity
              onPress={() => router.push(routes.editProfile())}
              style={styles.bioCta}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Add a short bio on your profile"
            >
              <Text style={styles.bioCtaText}>Add a short bio</Text>
            </TouchableOpacity>
          ) : null
        }
        homeCityAction={
          missingCity ? (
            <TouchableOpacity
              onPress={openHomeCity}
              style={styles.bioCta}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Add your home city"
            >
              <Text style={styles.bioCtaText}>Add your home city</Text>
            </TouchableOpacity>
          ) : null
        }
      >
        {favoriteChips}
      </ProfileHeader>
      {__DEV__ && rankPreviewOpen ? (
        <View style={styles.rankDebug}>
          <View style={styles.rankDebugHeading}>
            <Text style={styles.rankDebugLabel}>Rank preview</Text>
            <Text style={styles.rankDebugValue}>{rankPreview.label}</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rankDebugOptions}
          >
            {RANK_PREVIEW_OPTIONS.map((option, index) => {
              const selected = index === rankPreviewIndex;
              const ringColor =
                option.color ??
                (option.passportPoints == null
                  ? actualRankColor
                  : colors.border);
              return (
                <TouchableOpacity
                  key={option.label}
                  onPress={() => setRankPreviewIndex(index)}
                  style={[
                    styles.rankDebugOption,
                    selected ? styles.rankDebugOptionSelected : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Preview ${option.label} rank`}
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[
                      styles.rankDebugSwatch,
                      { borderColor: ringColor },
                      selected ? styles.rankDebugSwatchSelected : null,
                    ]}
                  />
                  <Text
                    style={[
                      styles.rankDebugOptionLabel,
                      selected ? styles.rankDebugOptionLabelSelected : null,
                    ]}
                    numberOfLines={1}
                  >
                    {option.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.container}>
      <AppHeader
        variant="compact"
        title={profile?.username ?? ""}
        titleAccessory={
          profile?.is_verified ? (
            <MaterialIcons
              name="verified"
              size={16}
              color={colors.onHeaderBrand}
              accessibilityLabel="Verified member"
            />
          ) : undefined
        }
        preserveCase
        trailing={settingsAction}
        ground="brand"
        progress={progress}
        collapsed={isCollapsed}
        overlay
        statusBar="light"
      />
      <ProfileBody
        favoritesProfileId={profile?.id}
        activeTab={activeTab}
        header={header}
        onScroll={handleScroll}
        reviews={userReviews}
        setReviews={setUserReviews}
        loadingReviews={loadingReviews}
        refreshingReviews={refreshingReviews}
        onRefreshReviews={() => profile?.id && loadUserReviews(true)}
        onLoadMoreReviews={loadMoreUserReviews}
        emptyReviews={renderEmpty()}
        regularPlaces={regularPlaces}
        loadingRegulars={loadingRegulars}
        onRefreshRegulars={() => profile?.id && loadRegularPlaces()}
        emptyRegulars={
          <ProfileEmptyState
            icon={
              <Ionicons name="ribbon-outline" size={28} color={colors.accent} />
            }
          >
            {
              "No Regular spots yet. At least two published reviews at a venue qualify you for its top three."
            }
          </ProfileEmptyState>
        }
        canDelete
        onDelete={(review) => confirmDeleteReview(review.id)}
        onEdit={(review) => router.push(routes.editReview(review.id))}
      />
    </View>
  );
};

const useStyles = makeStyles((t) => ({
  container: { flex: 1, backgroundColor: t.colors.background },
  ctaContainer: {
    width: "100%" as const,
    alignItems: "flex-start" as const,
    minHeight: 32,
    justifyContent: "center" as const,
  },
  bioCta: {
    minHeight: 32,
    justifyContent: "center" as const,
  },
  bioCtaText: {
    ...t.typography.bodyStrong,
    color: t.colors.highlight,
  },
  // The header owns the screen gutter now, so its children sit flush.
  favoritesSection: {
    gap: t.spacing.xs,
  },
  rankDebug: {
    paddingVertical: t.spacing.sm,
    gap: t.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  rankDebugHeading: {
    paddingHorizontal: t.spacing.gutter,
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    justifyContent: "space-between" as const,
  },
  rankDebugLabel: {
    ...t.typography.caption,
    color: t.colors.textMuted,
  },
  rankDebugValue: {
    ...t.typography.bodyStrong,
    color: t.colors.text,
  },
  rankDebugOptions: {
    paddingHorizontal: t.spacing.md,
    gap: 4,
  },
  rankDebugOption: {
    width: 64,
    minHeight: 56,
    paddingVertical: 6,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
    borderRadius: t.radius.pill,
  },
  rankDebugOptionSelected: {
    backgroundColor: t.colors.accentSubtle,
  },
  rankDebugSwatch: {
    width: 22,
    height: 22,
    borderRadius: t.radius.pill,
    borderWidth: 3,
  },
  rankDebugSwatchSelected: {
    borderWidth: 4,
  },
  rankDebugOptionLabel: {
    ...t.typography.caption,
    color: t.colors.textSecondary,
  },
  rankDebugOptionLabelSelected: {
    ...t.typography.label,
    color: t.colors.text,
  },
  // Sits inside ProfileHeader's deep-green block.
  ctaText: {
    ...t.typography.bodyStrong,
    color: t.colors.highlight,
  },
  reviewLink: {
    minHeight: 44,
    justifyContent: "center" as const,
    paddingHorizontal: t.spacing.sm,
  },
  reviewLinkText: {
    ...t.typography.bodyStrong,
    color: t.colors.accent,
  },
}));

const Profile = () => {
  const { profile, loading } = useProfile();
  if (loading) return null;
  // Visitors never navigate here — the tab trigger gates them in place, like
  // Review. A signed-out render (deep link, sign-out transition) goes home.
  return profile ? <MemberProfile /> : <Redirect href={routes.home()} />;
};

export default Profile;
