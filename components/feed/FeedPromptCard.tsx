import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/shared/icons";
import { makeStyles, useTheme } from "@/theme";

export type FeedPromptKind =
  "first_review_prompt" | "past_drink_prompt" | "invite_prompt";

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
  // Drawn as a compact chartreuse card (see below): headline and one line.
  past_drink_prompt: {
    icon: "images-outline",
    eyebrow: "",
    title: "Had a great Martini lately?",
    body: "You can post a Tini Time Review from the past",
    action: "",
    hint: "Opens your photo library to start a review",
  },
  // Same compact card, for members who are posting: bring a friend along.
  invite_prompt: {
    icon: "person-add-outline",
    eyebrow: "",
    title: "Know someone who loves a Martini?",
    body: "Invite a friend to Tini Time Club",
    action: "",
    hint: "Opens the share sheet with your invite link",
  },
};

/**
 * Chartreuse text for the member prompts. The theme only allows chartreuse
 * as text on dark grounds (it fails contrast on light ones), so light mode
 * uses the accent instead.
 */
const promptInk = (t: {
  isDark: boolean;
  colors: { highlight: string; accent: string };
}) => (t.isDark ? t.colors.highlight : t.colors.accent);

/** A call to action between feed reviews: the venue cards' quieter sibling. */
export default function FeedPromptCard({
  kind,
  onPress,
}: {
  kind: FeedPromptKind;
  onPress: () => void;
}) {
  const styles = useStyles();
  const theme = useTheme();
  const { colors } = theme;
  const copy = COPY[kind];

  // The occasional member prompts (post a past Martini, invite a friend) are
  // a compact chartreuse card: a headline and one line, the whole card
  // tappable.
  if (kind === "past_drink_prompt" || kind === "invite_prompt") {
    return (
      <Pressable
        style={({ pressed }) => [styles.compactCard, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${copy.title} ${copy.body}`}
        accessibilityHint={copy.hint}
      >
        <View style={styles.compactText}>
          <Text style={styles.compactTitle}>{copy.title}</Text>
          <Text style={styles.compactBody}>{copy.body}</Text>
        </View>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={promptInk(theme)}
          pointerEvents="none"
        />
      </Pressable>
    );
  }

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
  // A quiet surface card; the chartreuse headline carries the call to action.
  compactCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.md,
    marginHorizontal: t.spacing.gutter,
    marginBottom: t.spacing.lg,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.md,
    borderRadius: t.radius.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  compactText: { flex: 1, gap: 2 },
  compactTitle: { ...t.typography.heading, color: promptInk(t) },
  compactBody: { ...t.typography.caption, color: t.colors.textSecondary },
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
