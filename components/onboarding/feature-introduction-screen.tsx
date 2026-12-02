import { ScrollView, View } from "react-native";
import { AppText } from "@/components/shared";
import { PassportStamp } from "@/components/passport/passport-stamp";
import { RankTierList } from "@/components/passport/rank-tier-list";
import type { PassportStampShape } from "@/services/passportService";
import RegularsExplanation from "@/components/regulars-explanation";
import { GoldenGlassIntroduction } from "./golden-glass-introduction";
import { makeStyles } from "@/theme";
// Six example stamps at their first milestones for the Passport introduction.
const PREVIEW_STAMPS: {
  shape: PassportStampShape;
  label: string;
  milestone: number;
  points: number;
}[] = [
  { shape: "locations", label: "Location", milestone: 1, points: 10 },
  { shape: "martinis", label: "Martini", milestone: 1, points: 10 },
  { shape: "combination", label: "Vodka Twist", milestone: 1, points: 10 },
  { shape: "type_reviews", label: "Classics", milestone: 10, points: 10 },
  { shape: "regulars", label: "Regular", milestone: 1, points: 10 },
  { shape: "comments", label: "Comment", milestone: 1, points: 10 },
];

export type FeatureIntroduction =
  "passport" | "rankings" | "regulars" | "golden-glass";
export default function FeatureIntroductionScreen({
  feature,
}: {
  feature: FeatureIntroduction;
}) {
  const styles = useStyles();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {feature === "passport" || feature === "rankings" ? (
        <>
          <View style={styles.educationIntro}>
            <AppText variant="heading">Stamps build your Passport.</AppText>
            <AppText variant="body" tone="secondary">
              Complete your profile, save favorite places, and share reviews to
              earn stamps. Each earned stamp adds its listed Passport points.
            </AppText>
          </View>
          <View style={styles.educationSection}>
            <AppText variant="eyebrow" tone="secondary">
              Collect stamps
            </AppText>
            <View style={styles.stampRow}>
              {PREVIEW_STAMPS.map((stamp) => (
                <View key={stamp.shape} style={styles.stampCell}>
                  <PassportStamp
                    shape={stamp.shape}
                    milestone={stamp.milestone}
                    pointAward={stamp.points}
                    earned
                    label={stamp.label}
                    accessibilityLabel={`Example stamp: ${stamp.milestone} ${stamp.label.toLowerCase()}, ${stamp.points} points`}
                  />
                </View>
              ))}
            </View>
          </View>
          <View style={styles.educationIntro}>
            <AppText variant="heading">Your points set your rank.</AppText>
            <AppText variant="body" tone="secondary">
              As your Passport point total grows, you rank up and unlock a new
              animated ring around your member avatar.
            </AppText>
          </View>
          <View style={styles.educationSection}>
            <AppText variant="eyebrow" tone="secondary">
              Rings to unlock
            </AppText>
            <RankTierList />
          </View>
        </>
      ) : feature === "regulars" ? (
        <View style={styles.educationIntro}>
          <AppText variant="heading">Regulars at a venue</AppText>
          <RegularsExplanation />
          <AppText tone="secondary">
            Your first Regular spot also earns a Passport stamp. Earned stamps
            stay in your Passport when venue standings change.
          </AppText>
        </View>
      ) : (
        <GoldenGlassIntroduction />
      )}
    </ScrollView>
  );
}
const useStyles = makeStyles((t) => ({
  screen: { flex: 1, backgroundColor: t.colors.background },
  content: {
    padding: t.spacing.gutter,
    paddingBottom: t.spacing.xxxl,
    gap: t.spacing.xxl,
  },
  educationIntro: {
    gap: t.spacing.sm,
  },
  educationSection: {
    gap: t.spacing.md,
  },
  stampRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    justifyContent: "space-between" as const,
    rowGap: t.spacing.lg,
    paddingTop: t.spacing.sm,
  },
  stampCell: {
    width: "33.333%" as const,
    alignItems: "center" as const,
  },
}));
