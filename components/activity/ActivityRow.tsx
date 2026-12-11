import React, { memo, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  Text,
  View,
} from "react-native";
import { Ionicons, MaterialIcons } from "@/components/shared/icons";
import { Image as ExpoImage } from "expo-image";
import type { ActivityDisplayRow } from "@/types/activity";
import MemberAvatar from "@/components/shared/MemberAvatar";
import FollowButton from "@/components/shared/FollowButton";
import VerifiedName from "@/components/shared/VerifiedName";
import { formatRelativeDate } from "@/utils/helpers";
import { makeStyles, useTheme } from "@/theme";
import PassportIcon from "@/components/shared/passport-icon";
import { fadeIn } from "@/utils/imageTransitions";

interface ActivityRowProps {
  row: ActivityDisplayRow;
  onPress: () => void;
  onActorPress: () => void;
  onReviewPress: () => void;
  onFollowBack: () => Promise<void>;
  mutationsDisabled?: boolean;
}

const ActivityRow: React.FC<ActivityRowProps> = ({
  row,
  onPress,
  onActorPress,
  onReviewPress,
  onFollowBack,
  mutationsDisabled = false,
}) => {
  const styles = useStyles();
  const { colors } = useTheme();
  const [followLoading, setFollowLoading] = useState(false);
  const actor = "actor" in row ? row.actor : null;
  const isPassportAchievement =
    row.kind === "admin_message" &&
    row.data.category === "passport_achievement";
  const isVerificationActivity =
    row.kind === "admin_message" &&
    (row.data.claimStatus === "approved" || row.data.status === "verified");

  const handleActorPress = (event: GestureResponderEvent) => {
    event.stopPropagation();
    onActorPress();
  };

  const handleReviewPress = (event: GestureResponderEvent) => {
    event.stopPropagation();
    onReviewPress();
  };

  const runFollowBack = async () => {
    if (
      mutationsDisabled ||
      row.kind !== "user_followed" ||
      row.isFollowing ||
      followLoading
    )
      return;
    setFollowLoading(true);
    try {
      await onFollowBack();
    } finally {
      setFollowLoading(false);
    }
  };

  const renderCopy = () => {
    if (row.kind === "admin_message") {
      return (
        <Text
          style={isPassportAchievement ? styles.stampBody : styles.body}
          numberOfLines={2}
        >
          {row.body}
        </Text>
      );
    }
    const action =
      row.kind === "user_followed"
        ? "started following you"
        : row.kind === "review_liked"
          ? row.summary.slice(row.summary.indexOf(" ") + 1)
          : row.kind === "comment_liked"
            ? "liked your comment"
            : row.kind === "mentioned_in_review"
              ? "mentioned you in a review"
              : row.kind === "mentioned_in_comment"
                ? "mentioned you in a comment"
                : row.kind === "comment_replied"
                  ? "replied to your comment"
                  : "commented on your review";
    return (
      <View style={styles.copyBlock}>
        <View style={styles.metaLine}>
          <Pressable
            onPress={handleActorPress}
            accessibilityRole="link"
            accessibilityLabel={`Open ${actor?.username ?? "member"}'s profile`}
            hitSlop={6}
            style={({ pressed }) => [
              styles.actorName,
              pressed && styles.pressed,
            ]}
          >
            <VerifiedName
              name={actor?.username ?? "Someone"}
              isVerified={actor?.is_verified}
              badgeSize={13}
              textStyle={styles.actorNameText}
            />
          </Pressable>
          <Text style={styles.action} numberOfLines={1}>
            {action}
          </Text>
        </View>
        {"preview" in row && row.preview ? (
          <Text style={styles.preview} numberOfLines={1}>
            {row.preview}
          </Text>
        ) : null}
      </View>
    );
  };

  const review = "review" in row ? row.review : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${row.kind.replaceAll("_", " ")} activity`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.leading}>
        {isPassportAchievement ? (
          <View style={styles.passportIcon}>
            <PassportIcon size={21} color={colors.accent} />
          </View>
        ) : isVerificationActivity ? (
          <View style={styles.passportIcon}>
            <MaterialIcons name="verified" size={21} color={colors.accent} />
          </View>
        ) : row.kind === "admin_message" ? (
          <View style={styles.adminIcon}>
            <Ionicons name="heart" size={19} color={colors.onAccent} />
          </View>
        ) : actor ? (
          <Pressable
            onPress={handleActorPress}
            accessibilityRole="link"
            accessibilityLabel={`Open ${actor.username}'s profile`}
            hitSlop={6}
          >
            <MemberAvatar member={actor} size={32} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.content}>
        {renderCopy()}
        <Text style={styles.time}>{formatRelativeDate(row.createdAt)}</Text>
      </View>
      {row.kind === "user_followed" ? (
        <FollowButton
          following={row.isFollowing}
          loading={followLoading}
          disabled={mutationsDisabled}
          compact
          onPress={() => void runFollowBack()}
        />
      ) : review?.imageUrl ? (
        <Pressable
          onPress={handleReviewPress}
          accessibilityRole="link"
          accessibilityLabel="Open review"
          hitSlop={6}
        >
          <ExpoImage
            source={{ uri: review.imageUrl, cacheKey: review.imageCacheKey }}
            cachePolicy="memory-disk"
            recyclingKey={review.imageCacheKey ?? review.imageUrl}
            style={styles.thumbnail}
            contentFit="cover"
            transition={fadeIn(120)}
          />
        </Pressable>
      ) : row.kind === "admin_message" ? null : (
        <Pressable
          onPress={handleReviewPress}
          accessibilityRole="link"
          accessibilityLabel="Open review"
          hitSlop={6}
        >
          <View style={styles.thumbnailFallback}>
            <Ionicons name="wine-outline" size={20} color={colors.accent} />
          </View>
        </Pressable>
      )}
    </Pressable>
  );
};

const useStyles = makeStyles((t) => ({
  row: {
    minHeight: 64,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
    paddingHorizontal: t.spacing.gutter,
    paddingVertical: t.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.divider,
    backgroundColor: t.colors.surface,
  },
  pressed: {
    opacity: 0.68,
  },
  leading: {
    width: 44,
    height: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  adminIcon: {
    width: 34,
    height: 34,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  passportIcon: {
    width: 34,
    height: 34,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  copyBlock: {
    minWidth: 0,
    gap: 1,
  },
  metaLine: {
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  action: {
    ...t.typography.body,
    color: t.colors.postText,
    flexShrink: 1,
  },
  body: {
    ...t.typography.body,
    color: t.colors.postText,
  },
  // Stamp rows are all name-and-points, so the whole line carries the same
  // strong weight usernames get.
  stampBody: {
    ...t.typography.bodyStrong,
    color: t.colors.postText,
  },
  actorName: {
    flexShrink: 1,
  },
  actorNameText: {
    ...t.typography.bodyStrong,
    color: t.colors.usernameText,
  },
  preview: {
    ...t.typography.caption,
    color: t.colors.postText,
  },
  time: {
    ...t.typography.caption,
    color: t.colors.textMuted,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: t.radius.input,
    backgroundColor: t.colors.imagePlaceholder,
  },
  thumbnailFallback: {
    width: 44,
    height: 44,
    borderRadius: t.radius.input,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.imagePlaceholder,
  },
}));

export default memo(ActivityRow);
