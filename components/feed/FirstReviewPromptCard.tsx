import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { makeStyles, useTheme } from "@/theme";

/**
 * Shown when no venue within 100 km of the member has a review: the most
 * useful thing to say in an empty area is that their review would be first.
 */
export default function FirstReviewPromptCard({
  onPress,
}: {
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Nothing reviewed near you yet. Review the first Martini near you."
      accessibilityHint="Opens the review composer"
    >
      <View style={styles.eyebrowRow}>
        <Ionicons name="sparkles" size={13} color={colors.accent} />
        <Text style={styles.eyebrow}>NOTHING NEARBY YET</Text>
      </View>
      <Text style={styles.title}>Review the first Martini near you</Text>
      <Text style={styles.body}>
        No one has reviewed a Martini within 100 km of you. Yours puts this area
        on the map.
      </Text>
      <View style={styles.action}>
        <Text style={styles.actionLabel}>Write a review</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.accent} />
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
  action: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.xs,
    marginTop: t.spacing.sm,
  },
  actionLabel: { ...t.typography.label, color: t.colors.accent },
}));
