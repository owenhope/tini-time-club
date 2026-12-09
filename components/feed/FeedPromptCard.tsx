import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { makeStyles, useTheme } from "@/theme";

export type FeedPromptKind = "first_review_prompt" | "past_drink_prompt";

const COPY: Record<
  FeedPromptKind,
  {
    icon: keyof typeof Ionicons.glyphMap;
    eyebrow: string;
    title: string;
    body: string;
    action: string;
    hint: string;
  }
> = {
  // No venue within 100 km has a review: the useful thing to say in an
  // empty area is that the member's review would be first.
  first_review_prompt: {
    icon: "sparkles",
    eyebrow: "NOTHING NEARBY YET",
    title: "Review the first Martini near you",
    body: "No one has reviewed a Martini within 100 km of you. Yours puts this area on the map.",
    action: "Write a review",
    hint: "Opens the review composer",
  },
  // A member who hasn't posted lately very likely has photos of Martinis
  // they've already had; posting one is the easiest review to write.
  past_drink_prompt: {
    icon: "images-outline",
    eyebrow: "HAD A GOOD ONE LATELY?",
    title: "Post a Martini from your camera roll",
    body: "Add one you've already had. It counts toward your Passport and helps the club find good spots.",
    action: "Add from photos",
    hint: "Opens your photo library to start a review",
  },
};

/** A call to action between feed reviews, styled like the venue cards' quiet sibling. */
export default function FeedPromptCard({
  kind,
  onPress,
}: {
  kind: FeedPromptKind;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const copy = COPY[kind];
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${copy.title}. ${copy.body}`}
      accessibilityHint={copy.hint}
    >
      <View style={styles.eyebrowRow}>
        <Ionicons name={copy.icon} size={13} color={colors.accent} />
        <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
      </View>
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.body}>{copy.body}</Text>
      <View style={styles.action}>
        <Text style={styles.actionLabel}>{copy.action}</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.onHighlight} />
      </View>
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
  title: { ...t.typography.title, color: t.colors.text },
  body: { ...t.typography.body, color: t.colors.textSecondary },
  // Chartreuse is the app's CTA fill: a pill with dark-green ink, never text.
  action: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    alignSelf: "flex-start" as const,
    gap: t.spacing.xs,
    marginTop: t.spacing.md,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.sm,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.highlight,
  },
  actionLabel: { ...t.typography.label, color: t.colors.onHighlight },
}));
