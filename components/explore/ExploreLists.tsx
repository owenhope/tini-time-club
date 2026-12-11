import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@/components/shared/icons";
import { MemberAvatar, VerifiedName } from "@/components/shared";
import { makeStyles, useTheme } from "@/theme";
import { useOpenProfile } from "@/hooks/useAppNavigation";
import type { ExploreListView } from "@/components/explore/exploreView";
import type { ExploreLocationState } from "@/components/explore/useExploreLocation";
import { useExploreDiscovery } from "@/hooks/useExploreDiscovery";
import type { DiscoveredProfile } from "@/services/discoveryService";
import {
  ExploreSearchArea,
  ExploreSearchField,
} from "@/components/explore/ExploreSearchField";
import { useNativeTabBarContentInset } from "@/utils/native-tab-bar-insets";
import GoldenGlassList from "@/components/explore/GoldenGlassList";

/**
 * Distinguishes "still loading" from "genuinely nothing here" — both used to
 * render as an identical blank area.
 */
const ListState = ({
  loading,
  message,
}: {
  loading: boolean;
  message: string;
}) => {
  const styles = useStyles();
  const { colors } = useTheme();

  return (
    <View style={styles.listState}>
      {loading ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <Text style={styles.listStateText}>{message}</Text>
      )}
    </View>
  );
};

interface ExploreListsProps {
  enabled: boolean;
  query: string;
  activeView: ExploreListView;
  onQueryChange: (query: string) => void;
  location: ExploreLocationState;
  requestLocation: () => Promise<void>;
  regionId: number | null;
  regionName: string | null;
}

const DISCOVER_PROFILE_AVATAR_SIZE = 40;

export default function ExploreLists(props: ExploreListsProps) {
  if (props.activeView === "golden-glass") {
    return (
      <GoldenGlassList
        enabled={props.enabled}
        regionId={props.regionId}
        regionName={props.regionName}
      />
    );
  }
  return <ExploreMembersList {...props} />;
}

function ExploreMembersList({
  enabled,
  query,
  onQueryChange,
  location,
  requestLocation,
}: ExploreListsProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const openProfile = useOpenProfile();
  // The native tab bar floats over content, so the lists pad their own tails.
  const tabBarInset = useNativeTabBarContentInset();
  const { profiles, loading, handleEndReached } = useExploreDiscovery({
    enabled,
    query,
    location,
    requestLocation,
  });

  const renderProfile = ({ item }: { item: DiscoveredProfile }) => {
    const reviewCount = Number(item.review_count) || 0;

    return (
      <TouchableOpacity
        style={styles.resultCard}
        onPress={() => openProfile(item.username, item.id)}
        activeOpacity={0.7}
      >
        <View style={styles.cardContent}>
          <View style={styles.avatarContainer}>
            <MemberAvatar member={item} size={DISCOVER_PROFILE_AVATAR_SIZE} />
          </View>
          <View style={styles.textContainer}>
            <VerifiedName
              name={item.username || "Unknown User"}
              isVerified={item.is_verified}
              textStyle={[styles.resultTitle, styles.memberResultTitle]}
            />
            {/* Counts are data: mono, one line, correctly plural. */}
            <Text style={styles.profileStats} numberOfLines={1}>
              {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <ExploreSearchArea>
        <ExploreSearchField
          value={query}
          onChangeText={onQueryChange}
          placeholder="Search members"
        />
      </ExploreSearchArea>

      {/* Tab Content */}
      <View style={styles.contentContainer}>
        <FlatList
          data={profiles}
          renderItem={renderProfile}
          keyExtractor={(item) => `profile-${item.id}`}
          showsVerticalScrollIndicator={false}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.5}
          contentContainerStyle={[
            styles.listContainer,
            { paddingBottom: tabBarInset },
          ]}
          ListEmptyComponent={
            <ListState
              loading={loading}
              message={
                query
                  ? `Nobody here by that name. Try another.`
                  : "The club's quiet. Go find a member."
              }
            />
          }
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: t.spacing.gutter,
    backgroundColor: t.colors.background,
  },
  listState: {
    paddingTop: t.spacing.xxxl,
    paddingHorizontal: t.spacing.xxl,
    alignItems: "center" as const,
  },
  listStateText: {
    ...t.typography.body,
    color: t.colors.textSecondary,
    textAlign: "center" as const,
  },
  listContainer: {
    paddingVertical: t.spacing.lg,
  },
  resultCard: {
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.card,
    marginBottom: t.spacing.md,
    ...t.elevation.card,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  cardContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    padding: t.spacing.lg,
  },
  avatarContainer: {
    marginRight: t.spacing.md,
  },
  textContainer: {
    flex: 1,
  },
  resultTitle: {
    ...t.typography.heading,
    color: t.colors.text,
    flexShrink: 1,
  },
  memberResultTitle: {
    color: t.colors.usernameText,
  },
  profileStats: {
    ...t.typography.mono,
    color: t.colors.textMuted,
  },
}));
