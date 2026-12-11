import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/shared/icons";
import { MartiniIcon, RatingPips } from "@/components/shared";
import { makeStyles, useTheme } from "@/theme";
import { formatCityRegion, stripNameFromAddress } from "@/utils/helpers";
import { formatRating } from "@/utils/ratingUtils";
import type { FeedVenueCard } from "@/services/feedVenueCardService";
import { venueCardEyebrow as eyebrowFor } from "@/utils/feedCardLabels";

const reviewsLabel = (count: number) =>
  `${count} ${count === 1 ? "review" : "reviews"}`;

/**
 * A venue between feed reviews, drawn as a small copy of the venue page
 * header (Location.tsx): the purple header ground, the name (in title type,
 * smaller than the page header so it reads as a card), the city in mono, and the OVERALL score with olive pips.
 * Tapping it opens that page, so the card previews where it leads. A label
 * above the name says why the venue is in the feed.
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
  // Only news needs a pill; Golden Glass shows as the gold glass by the name.
  const detail =
    card.kind === "saved_place_news"
      ? `${card.newReviewCount} new ${card.newReviewCount === 1 ? "review" : "reviews"} since you saved it`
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
          color={colors.onHeaderBrand}
          style={styles.muted}
        />
        <Text style={[styles.eyebrow, styles.muted]} numberOfLines={1}>
          {eyebrowFor(card)}
        </Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={colors.onHeaderBrand}
          style={styles.chevron}
          pointerEvents="none"
        />
      </View>

      <View style={styles.titleRow}>
        {venue.isGoldenGlass ? (
          <MartiniIcon size={18} color={colors.awardGold} filled />
        ) : null}
        <Text style={styles.venueName} numberOfLines={2}>
          {venue.name}
        </Text>
      </View>
      {place ? (
        <Text style={[styles.place, styles.muted]} numberOfLines={1}>
          {place}
        </Text>
      ) : null}

      {hasRating ? (
        <View style={styles.stats}>
          <Text style={styles.statEyebrow}>Overall</Text>
          <View style={styles.ratingRow}>
            <Text style={styles.score}>{formatRating(venue.rating)}</Text>
            <View style={styles.pips}>
              <RatingPips
                value={venue.rating ?? undefined}
                size={12}
                accessibilityLabel=""
              />
            </View>
            <Text style={styles.count} numberOfLines={1}>
              {reviewsLabel(venue.totalRatings)}
            </Text>
          </View>
        </View>
      ) : null}

      {detail ? (
        <View style={styles.detailPill}>
          <Text style={styles.detail}>{detail}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles((t) => ({
  card: {
    marginHorizontal: t.spacing.gutter,
    marginBottom: t.spacing.lg,
    paddingHorizontal: t.spacing.gutter,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.lg,
    borderRadius: t.radius.card,
    backgroundColor: t.colors.headerBrand,
    overflow: "hidden" as const,
    ...t.elevation.card,
  },
  pressed: { opacity: 0.85 },
  muted: { opacity: 0.82 },
  eyebrowRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.xs,
    marginBottom: t.spacing.sm,
  },
  eyebrow: {
    ...t.typography.eyebrow,
    color: t.colors.onHeaderBrand,
    flexShrink: 1,
    flexGrow: 1,
  },
  chevron: { opacity: 0.7 },
  titleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
  },
  venueName: {
    ...t.typography.title,
    color: t.colors.onHeaderBrand,
    flexShrink: 1,
  },
  place: {
    ...t.typography.mono,
    color: t.colors.onHeaderBrand,
    marginTop: t.spacing.xs,
  },
  stats: {
    gap: t.spacing.xs,
    marginTop: t.spacing.md,
  },
  statEyebrow: {
    ...t.typography.eyebrow,
    color: t.colors.onHeaderBrand,
  },
  ratingRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
  },
  score: {
    ...t.typography.title,
    color: t.colors.onHeaderBrand,
    fontVariant: ["tabular-nums"] as const,
  },
  pips: {
    paddingHorizontal: t.spacing.sm,
    paddingVertical: 4,
    borderRadius: t.radius.input,
    backgroundColor: "rgba(250,249,246,0.10)",
  },
  count: {
    ...t.typography.mono,
    color: t.colors.onHeaderBrand,
    opacity: 0.82,
    flexShrink: 1,
  },
  detailPill: {
    alignSelf: "flex-start" as const,
    marginTop: t.spacing.md,
    paddingHorizontal: t.spacing.sm,
    paddingVertical: t.spacing.xs,
    borderRadius: t.radius.pill,
    backgroundColor: "rgba(250,249,246,0.12)",
  },
  detail: { ...t.typography.label, color: t.colors.onHeaderBrand },
}));
