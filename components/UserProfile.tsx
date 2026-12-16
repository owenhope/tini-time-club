import { useProfileShareAction } from "@/hooks/useProfileShareAction";
import ProfileEmptyState from "@/components/profile/profile-empty-state";
import { normalizeProfile } from "@/utils/normalizeProfile";
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  Platform,
  ActionSheetIOS,
} from "react-native";
import { Ionicons, MaterialIcons } from "@/components/shared/icons";
import { PassportEntry } from "@/components/passport/passport-entry";
import { supabase } from "@/utils/supabase";
import { requestRatingAfterEngagement } from "@/services/ratingPrompt";
import { useProfile } from "@/context/profile-context";
import { Profile } from "@/types/types";
import AvatarViewer from "@/components/profile/AvatarViewer";
import ProfileBody from "@/components/profile/ProfileBody";
import ProfileHeader from "@/components/ProfileHeader";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import AnalyticService from "@/services/analyticsService";
import { useGoBack } from "@/hooks/useAppNavigation";
import AppHeader, { type HeaderAction } from "@/components/nav/AppHeader";
import { useCollapsibleHeader } from "@/hooks/useCollapsibleHeader";
import databaseService from "@/services/databaseService";
import { makeStyles, useTheme } from "@/theme";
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
import { useMembership } from "@/context/membership-context";

const UserProfile = () => {
  const styles = useStyles();
  const { isDark, colors } = useTheme();
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  // Visitors can't query follows, so the public profile response carries the
  // counts; the data hook seeds them when this profile becomes current.
  const [publicFollowCounts, setPublicFollowCounts] = useState<{
    followers: number;
    following: number;
  } | null>(null);
  const [doesFollow, setDoesFollow] = useState<boolean>(false);
  const [followPending, setFollowPending] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isBlocked, setIsBlocked] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ProfileContentTab>("reviews");
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  const selectedProfileRequestRef = useRef(0);

  const { profile } = useProfile(); // logged-in user data
  const { requireMembership } = useMembership();
  const router = useRouter();
  const goBack = useGoBack();
  // One value for both halves of the crossfade: header C fades out on it as
  // the identity block scrolls away, header B fades in on the same number.
  const {
    isCollapsed,
    progress,
    onScroll: handleScroll,
  } = useCollapsibleHeader();
  const params = useLocalSearchParams();
  const usernameParam = params.username as string | undefined;
  const profileIdParam =
    typeof params.profileId === "string" && params.profileId.length > 0
      ? params.profileId
      : undefined;

  // For this screen, we always show the other user's profile.
  const displayProfile = selectedProfile;
  const shareActions = useProfileShareAction(isBlocked ? null : displayProfile);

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
    setFollowersCount,
    setFollowingCount,
    loadFollowCounts,
  } = useProfileScreenData({
    profileId: displayProfile?.id,
    viewerId: profile?.id,
    favoriteLocationId: displayProfile?.favorite_location_id,
    knownFollowCounts: profile ? null : publicFollowCounts,
    // Don't exclude blocked users when viewing their profile.
    reviewOptions: { excludeBlocked: false },
  });

  // Check follow status for the selected user
  useEffect(() => {
    let active = true;
    const checkFollowStatus = async () => {
      if (displayProfile && profile) {
        const { data, error } = await supabase
          .from("followers")
          .select("*")
          .eq("follower_id", profile.id)
          .eq("following_id", displayProfile.id)
          .maybeSingle();
        if (error) {
          reportError("Error checking follow status:", error);
        } else if (active) {
          setDoesFollow(!!data);
        }
      }
    };
    void checkFollowStatus();
    return () => {
      active = false;
    };
  }, [displayProfile, profile]);

  // Check block status for the selected user
  useEffect(() => {
    let active = true;
    const checkBlockStatus = async () => {
      if (displayProfile && profile) {
        const { data, error } = await supabase
          .from("blocks")
          .select("*")
          .eq("blocker_id", profile.id)
          .eq("blocked_id", displayProfile.id)
          .maybeSingle();
        if (error) {
          reportError("Error checking block status:", error);
        } else if (active) {
          setIsBlocked(!!data);
        }
      }
    };
    void checkBlockStatus();
    return () => {
      active = false;
    };
  }, [displayProfile, profile]);

  const toggleFollow = async () => {
    // followPending guards against double-taps, which would otherwise send two
    // writes and adjust the local count twice.
    if (!profile) {
      requireMembership("follow");
      return;
    }
    if (!displayProfile || followPending) return;

    const wasFollowing = doesFollow;
    setFollowPending(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Optimistic: the button reflects the new state immediately.
    setDoesFollow(!wasFollowing);
    setFollowersCount((prev) => Math.max(0, prev + (wasFollowing ? -1 : 1)));

    const { error } = wasFollowing
      ? await supabase
          .from("followers")
          .delete()
          .eq("follower_id", profile.id)
          .eq("following_id", displayProfile.id)
      : await supabase
          .from("followers")
          .upsert([
            { follower_id: profile.id, following_id: displayProfile.id },
          ]);

    if (error) {
      reportError(
        wasFollowing ? "Error unfollowing user:" : "Error following user:",
        error
      );
      setDoesFollow(wasFollowing);
      setFollowersCount((prev) => Math.max(0, prev + (wasFollowing ? 1 : -1)));
      Alert.alert(
        "Error",
        `Unable to ${wasFollowing ? "unfollow" : "follow"} user. Please try again.`
      );
    } else {
      databaseService.clearFollowCaches(profile.id);
      // Reconcile both aggregates with the database after the optimistic
      // update. This also corrects the count if another relationship changed
      // while this profile was open.
      await loadFollowCounts();

      if (!wasFollowing) {
        void requestRatingAfterEngagement();
        AnalyticService.capture("follow_user", {
          targetUserId: displayProfile.id,
          targetUsername: displayProfile.username,
        });
      }
    }

    setFollowPending(false);
  };

  // Fetch follower and following counts from the database
  useEffect(() => {
    if (displayProfile && profile) {
      loadFollowCounts();
    }
  }, [displayProfile, loadFollowCounts, profile]);

  /**
   * Block lives behind the overflow menu rather than beside Follow: it is rare
   * and semi-destructive, and giving it equal billing invited mis-taps.
   */
  const showProfileMenu = () => {
    if (!profile) {
      requireMembership("report");
      return;
    }
    const blockLabel = isBlocked ? "Unblock" : "Block";
    const act = () => (isBlocked ? handleUnblockUser() : handleBlockUser());

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [blockLabel, "Cancel"],
          destructiveButtonIndex: isBlocked ? undefined : 0,
          cancelButtonIndex: 1,
          userInterfaceStyle: isDark ? "dark" : "light",
        },
        (index) => {
          if (index === 0) act();
        }
      );
      return;
    }

    Alert.alert(displayProfile?.username ?? "Profile", undefined, [
      {
        text: blockLabel,
        style: isBlocked ? "default" : "destructive",
        onPress: act,
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const fetchSelectedProfile = React.useCallback(
    async (username: string, profileId?: string) => {
      const requestId = ++selectedProfileRequestRef.current;
      setProfileError(null);
      try {
        if (!profile) {
          const result =
            await databaseService.getPublicProfileByUsername(username);
          if (requestId !== selectedProfileRequestRef.current) return;
          setPublicFollowCounts({
            followers: result.followersCount,
            following: result.followingCount,
          });
          setSelectedProfile(normalizeProfile(result.profile));
          setFollowersCount(result.followersCount);
          setFollowingCount(result.followingCount);
          return;
        }

        let { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("username", username)
          .eq("deleted", false)
          .single();
        // A member can rename while another screen still shows the old
        // handle. The id the tap came from still identifies them.
        if (error?.code === "PGRST116" && profileId) {
          ({ data, error } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", profileId)
            .eq("deleted", false)
            .single());
        }
        if (error) {
          reportError("Error fetching selected profile:", error);
          // Without this the screen stays blank forever with no way back.
          if (requestId === selectedProfileRequestRef.current) {
            setProfileError(
              error.code === "PGRST116"
                ? "This profile isn't available."
                : "We couldn't load this profile."
            );
          }
        } else {
          if (requestId !== selectedProfileRequestRef.current) return;
          setSelectedProfile(normalizeProfile(data));
          // Track view profile event (only if not viewing own profile)
          if (profile && data.id !== profile.id) {
            AnalyticService.capture("view_profile", {
              targetUserId: data.id,
              targetUsername: data.username,
            });
          }
        }
      } catch (err) {
        reportError("Unexpected error fetching profile:", err);
        if (requestId === selectedProfileRequestRef.current) {
          setProfileError("We couldn't load this profile.");
        }
      }
    },
    [profile, setFollowersCount, setFollowingCount]
  );

  // Fetch the selected profile when usernameParam is provided.
  useEffect(() => {
    if (usernameParam) {
      // The route parameter owns the selected external profile snapshot.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void fetchSelectedProfile(usernameParam, profileIdParam);
    }
    return () => {
      selectedProfileRequestRef.current += 1;
    };
  }, [fetchSelectedProfile, profileIdParam, usernameParam]);

  const handleBlockUser = async () => {
    if (!profile || !displayProfile) return;

    Alert.alert(
      "Block User",
      `Are you sure you want to block ${displayProfile.username}? You won't see their content and they won't be able to see yours.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              // Through the service, not straight to the table: it clears the
              // blocked-list cache and signals the home feed to refetch.
              await databaseService.blockUser(profile.id, displayProfile.id);

              // Also unfollow if currently following
              if (doesFollow) {
                const { error: unfollowError } = await supabase
                  .from("followers")
                  .delete()
                  .eq("follower_id", profile.id)
                  .eq("following_id", displayProfile.id);
                if (unfollowError) {
                  reportError("Error unfollowing blocked user:", unfollowError);
                } else {
                  databaseService.clearFollowCaches(profile.id);
                  setDoesFollow(false);
                  setFollowersCount((prev) => Math.max(0, prev - 1));
                  await loadFollowCounts();
                }
              }

              setIsBlocked(true);
            } catch (err) {
              reportError("Error blocking user:", err);
              Alert.alert("Error", "Unable to block user. Please try again.");
            }
          },
        },
      ]
    );
  };

  const handleUnblockUser = async () => {
    if (!profile || !displayProfile) return;

    Alert.alert(
      "Unblock User",
      `Are you sure you want to unblock ${displayProfile.username}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          onPress: async () => {
            try {
              await databaseService.unblockUser(profile.id, displayProfile.id);
              setIsBlocked(false);
            } catch (err) {
              reportError("Error unblocking user:", err);
              Alert.alert("Error", "Unable to unblock user. Please try again.");
            }
          },
        },
      ]
    );
  };

  const renderEmpty = () => {
    if (loadingReviews) {
      return null; // Don't show empty state while loading
    }
    if (userReviews.length === 0) {
      return (
        <ProfileEmptyState
          icon={
            <Ionicons name="wine-outline" size={28} color={colors.accent} />
          }
        >
          {"Nothing poured here yet."}
        </ProfileEmptyState>
      );
    }
    return null;
  };

  useEffect(() => {
    if (displayProfile && displayProfile.id) {
      loadUserReviews();
      loadRegularPlaces();
    }
  }, [displayProfile, loadUserReviews, loadRegularPlaces]);

  useEffect(
    () =>
      subscribeToReviewUpdates(() => {
        void loadUserReviews(true);
        void loadRegularPlaces();
      }),
    [loadRegularPlaces, loadUserReviews]
  );

  if (profileError) {
    return (
      <View style={[styles.container, styles.errorState]}>
        <Text style={styles.errorTitle}>{profileError}</Text>
        <TouchableOpacity
          style={styles.errorButton}
          onPress={() => {
            if (usernameParam)
              fetchSelectedProfile(String(usernameParam), profileIdParam);
          }}
        >
          <Text style={styles.errorButtonText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={goBack}>
          <Text style={styles.errorLink}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const hasFavoriteTags =
    parseFavoriteIds(displayProfile?.favorite_spirits).length > 0 ||
    parseFavoriteIds(displayProfile?.favorite_types).length > 0;

  const favoriteTags = hasFavoriteTags ? (
    <FavoriteTags profile={displayProfile} spirits={spirits} types={types} />
  ) : null;

  const favoriteChips = favoriteLocation ? (
    <View style={styles.favoritesSection}>
      <FavoriteLocationLink location={favoriteLocation} />
    </View>
  ) : null;

  // Header scrolls with the grid rather than sitting fixed above it.
  const menuActions: HeaderAction[] = [
    ...shareActions,
    {
      icon: "ellipsis-horizontal" as const,
      onPress: showProfileMenu,
      accessibilityLabel: `More options for ${displayProfile?.username}`,
    },
  ];
  const isViewingOwnProfile = profile
    ? String(profile.id) === String(displayProfile?.id)
    : false;
  const followHeaderAction: HeaderAction = {
    label: doesFollow ? "Following" : "Follow",
    icon: doesFollow ? "checkmark" : undefined,
    disabled: followPending,
    onPress: toggleFollow,
    accessibilityLabel: doesFollow
      ? `Unfollow ${displayProfile?.username}`
      : `Follow ${displayProfile?.username}`,
  };
  const headerActions = isViewingOwnProfile
    ? menuActions
    : profile
      ? [followHeaderAction, ...menuActions]
      : [followHeaderAction, ...shareActions];

  const header = (
    <>
      <ProfileHeader
        profile={displayProfile}
        variant="media"
        onBack={goBack}
        actions={headerActions}
        progress={progress}
        collapsed={isCollapsed}
        reviewsCount={displayProfile?.review_count ?? userReviews.length}
        followersCount={followersCount}
        followingCount={followingCount}
        isOwnProfile={isViewingOwnProfile}
        rankAction={
          // Passports are member-only; visitors get the join prompt elsewhere.
          displayProfile && profile ? (
            <PassportEntry
              profileId={isViewingOwnProfile ? undefined : displayProfile.id}
              username={displayProfile.username}
            />
          ) : undefined
        }
        onAvatarPress={
          isViewingOwnProfile ? undefined : () => setAvatarViewerOpen(true)
        }
        onFollowersPress={() =>
          displayProfile?.username &&
          requireMembership("social-list") &&
          router.push(routes.followers(displayProfile.username))
        }
        onFollowingPress={() =>
          displayProfile?.username &&
          requireMembership("social-list") &&
          router.push(routes.following(displayProfile.username))
        }
        tags={favoriteTags}
        below={
          <ProfileContentTabs activeTab={activeTab} onChange={setActiveTab} />
        }
      >
        {favoriteChips}
      </ProfileHeader>
    </>
  );

  return (
    <View style={styles.container}>
      <AppHeader
        variant="compact"
        title={displayProfile?.username ?? ""}
        titleAccessory={
          displayProfile?.is_verified ? (
            <MaterialIcons
              name="verified"
              size={16}
              color={colors.onHeaderBrand}
              accessibilityLabel="Verified member"
            />
          ) : undefined
        }
        preserveCase
        onBack={goBack}
        actions={headerActions}
        ground="brand"
        progress={progress}
        collapsed={isCollapsed}
        overlay
        statusBar="light"
      />
      <ProfileBody
        favoritesProfileId={displayProfile?.id}
        activeTab={activeTab}
        header={header}
        onScroll={handleScroll}
        reviews={userReviews}
        setReviews={setUserReviews}
        loadingReviews={loadingReviews}
        refreshingReviews={refreshingReviews}
        onRefreshReviews={() => {
          if (displayProfile?.id) loadUserReviews(true);
        }}
        onLoadMoreReviews={loadMoreUserReviews}
        emptyReviews={renderEmpty()}
        regularPlaces={regularPlaces}
        loadingRegulars={loadingRegulars}
        onRefreshRegulars={() => displayProfile?.id && loadRegularPlaces()}
        emptyRegulars={
          <ProfileEmptyState
            icon={
              <Ionicons name="ribbon-outline" size={28} color={colors.accent} />
            }
          >
            {"No stool with their name on it — yet."}
          </ProfileEmptyState>
        }
        onEdit={(review) =>
          profile && String(profile.id) === String(review.user_id)
            ? router.push(routes.editReview(review.id))
            : undefined
        }
      />
      <AvatarViewer
        visible={avatarViewerOpen}
        member={displayProfile}
        onClose={() => setAvatarViewerOpen(false)}
      />
    </View>
  );
};

const useStyles = makeStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  errorState: {
    justifyContent: "center" as const,
    alignItems: "center" as const,
    padding: t.spacing.xl,
    gap: t.spacing.lg,
  },
  errorTitle: {
    ...t.typography.body,
    color: t.colors.textSecondary,
    textAlign: "center" as const,
  },
  errorButton: {
    backgroundColor: t.colors.accent,
    paddingVertical: t.spacing.md,
    paddingHorizontal: 28,
    borderRadius: t.radius.pill,
  },
  errorButtonText: {
    ...t.typography.bodyStrong,
    color: t.colors.onAccent,
  },
  errorLink: {
    ...t.typography.caption,
    color: t.colors.textSecondary,
  },
  // The header owns the screen gutter now, so its children sit flush.
  favoritesSection: {
    gap: t.spacing.sm,
  },
}));

export default UserProfile;
