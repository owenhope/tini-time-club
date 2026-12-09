import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MartiniIcon, RatingPips } from "@/components/shared";
import { makeStyles, useTheme } from "@/theme";
import { formatCityRegion, stripNameFromAddress } from "@/utils/helpers";
import { formatRating } from "@/utils/ratingUtils";
import type { FeedVenueCard } from "@/services/feedVenueCardService";

const eyebrowFor = (card: FeedVenueCard) =>
  card.kind === "saved_place_news"
    ? "NEW AT A PLACE YOU SAVED"
    : "TOP NEAR YOU";

const reviewsLabel = (count: number) =>
  `${count} ${count === 1 ? "review" : "reviews"}`;

/**
 * A venue between feed reviews. Deliberately unlike a review card: no
 * author or photo, the venue name first, and a clear label saying why it is
 * here. Tapping opens the venue, where saving works as everywhere else.
 */
export default function VenueFeedCard({
  card,
  onPress,
}: {
  card: FeedVenueCard;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { venue } = card;
  const place = venue.address
    ? formatCityRegion(stripNameFromAddress(venue.name, venue.address))
    : null;
  const hasRating = venue.rating != null && venue.totalRatings > 0;
  const detail =
    card.kind === "saved_place_news"
      ? `${card.newReviewCount} new ${card.newReviewCount === 1 ? "review" : "reviews"} since you saved it`
      : venue.goldenGlassRank != null
        ? `#${venue.goldenGlassRank} Golden Glass`
        : null;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${eyebrowFor(card).toLowerCase()}: ${venue.name}${
        hasRating
          ? `, rated ${formatRating(venue.rating)} from ${reviewsLabel(venue.totalRatings)}`
          : ""
      }${detail ? `, ${detail}` : ""}`}
      accessibilityHint="Opens the location page"
    >
      <View style={styles.eyebrowRow}>
        <Ionicons
          name={card.kind === "saved_place_news" ? "bookmark" : "location"}
          size={13}
          color={colors.accent}
        />
        <Text style={styles.eyebrow}>{eyebrowFor(card)}</Text>
      </View>
      <View style={styles.titleRow}>
        {venue.isGoldenGlass ? (
          <MartiniIcon size={20} color={colors.awardGold} filled />
        ) : null}
        <Text style={styles.venueName} numberOfLines={2}>
          {venue.name}
        </Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={colors.textMuted}
          pointerEvents="none"
        />
      </View>
      {place ? (
        <Text style={styles.place} numberOfLines={1}>
          {place}
        </Text>
      ) : null}
      {hasRating ? (
        <View style={styles.ratingRow}>
          <Text style={styles.score}>{formatRating(venue.rating)}</Text>
          <View style={styles.pips}>
            <RatingPips
              value={venue.rating ?? undefined}
              size={14}
              accessibilityLabel=""
            />
          </View>
          <Text style={styles.count} numberOfLines={1}>
            {reviewsLabel(venue.totalRatings)}
          </Text>
        </View>
      ) : null}
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((t) => ({
  card: {
    marginHorizontal: t.spacing.gutter,
    marginBottom: t.spacing.lg,
    padding: t.spacing.lg,
    gap: t.spacing.xs,
    borderRadius: t.radius.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surfaceSunken,
  },
  pressed: { opacity: 0.75 },
  eyebrowRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.xs,
  },
  eyebrow: { ...t.typography.eyebrow, color: t.colors.accent },
  titleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.xs,
  },
  venueName: {
    ...t.typography.title,
    color: t.colors.text,
    flexShrink: 1,
    flexGrow: 1,
  },
  place: { ...t.typography.caption, color: t.colors.textSecondary },
  ratingRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
    marginTop: t.spacing.xs,
  },
  score: {
    ...t.typography.title,
    color: t.isDark ? t.colors.textSecondary : t.colors.secondary,
    fontVariant: ["tabular-nums"] as const,
  },
  pips: { flexShrink: 0 },
  count: { ...t.typography.mono, color: t.colors.textMuted },
  detail: { ...t.typography.label, color: t.colors.textSecondary },
}));
