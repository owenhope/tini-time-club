import React, { useEffect } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@/components/shared/icons";
import { useRouter } from "expo-router";
import { v4 as uuidv4 } from "uuid";
import { AppText, Button } from "@/components/shared";
import { makeStyles, useTheme } from "@/theme";
import { useNativeTabBarContentInset } from "@/utils/native-tab-bar-insets";
import { routes } from "@/utils/routes";
import type { VenueJourney } from "@/services/venueSaveJourney";
import AnalyticService from "@/services/analyticsService";

export default function FavoriteSaveConfirmation({
  journey,
  onDismiss,
}: {
  journey: VenueJourney;
  onDismiss: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const bottom = useNativeTabBarContentInset();
  useEffect(() => {
    void AnalyticService.capture("favorite_save_confirmation_shown", journey);
  }, [journey]);
  return (
    <View
      style={[styles.banner, { bottom: bottom + 12 }]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.heading}>
        <Ionicons name="heart" size={20} color={colors.favorite} />
        <AppText variant="bodyStrong" style={styles.title}>
          Saved to Favorites
        </AppText>
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss save confirmation"
          style={styles.dismiss}
        >
          <Ionicons name="close" size={20} color={colors.text} />
        </Pressable>
      </View>
      <Button
        title="View Favorites"
        size="small"
        onPress={() => {
          void AnalyticService.capture("favorites_shortcut_opened", journey);
          router.navigate(routes.favorites(uuidv4()));
          onDismiss();
        }}
      />
    </View>
  );
}
const useStyles = makeStyles((t) => ({
  banner: {
    position: "absolute" as const,
    left: t.spacing.gutter,
    right: t.spacing.gutter,
    padding: t.spacing.md,
    gap: t.spacing.sm,
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    ...t.elevation.card,
  },
  heading: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
  },
  title: { flex: 1 },
  dismiss: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
