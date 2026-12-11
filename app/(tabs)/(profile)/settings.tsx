import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Linking,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@/components/shared/icons";
import { supabase } from "@/utils/supabase";
import AnalyticService from "@/services/analyticsService";
import { unregisterPushNotificationsAsync } from "@/services/pushNotificationService";
import { makeStyles, type ThemePreference, useTheme } from "@/theme";
import { reportError } from "@/utils/log";
import { clearUserCaches } from "@/utils/signOut";
import { markExplicitSignOutNavigation } from "@/utils/signOutNavigation";
import { runExpectedSignOut } from "@/utils/authTelemetry";
import { routes } from "@/utils/routes";
import { useProfile } from "@/context/profile-context";
import { shareInviteViaSheet } from "@/utils/inviteShare";
import SegmentedControl from "@/components/shared/SegmentedControl";
import { LEGAL_URLS } from "@/utils/legalUrls";
import { openSupport, SUPPORT_EMAIL } from "@/utils/support";
import { appVersionLabel } from "@/utils/appVersionLabel";

const APPEARANCE_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const Settings = () => {
  const router = useRouter();
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, beginSignOut } = useProfile();

  const handleLogout = async () => {
    try {
      AnalyticService.capture("logout", {});

      // Clear the member immediately. Supabase emits SIGNED_OUT after the
      // sign-out request completes, but the tabs can render during that
      // request. Keeping the old profile for that frame makes the feed show
      // member-only actions (including “Post a review”) on the welcome route.
      beginSignOut?.();

      // Leave the member shell before its tabs re-render for a visitor.
      // Waiting for SIGNED_OUT to navigate let the visitor feed flash (and
      // background screens react to the cleared profile) while the sign-out
      // request was still in flight. The mark tells the root auth listener
      // this transition already happened, so it stays the only one.
      markExplicitSignOutNavigation();
      router.replace(routes.welcome());

      await unregisterPushNotificationsAsync();

      // Every cache that holds this member's data, not just the auth one.
      await clearUserCaches();

      // Sign out from Supabase
      const { error } = await runExpectedSignOut("settings-sign-out", () =>
        supabase.auth.signOut()
      );

      if (error) {
        reportError("Error signing out:", error);
      }
    } catch (error) {
      reportError("Error signing out:", error);
      // Still try to navigate to login
      router.replace(routes.welcome());
    }
  };

  const handleSupportFeedback = () => {
    openSupport().catch((error) => {
      reportError("Error opening support:", error);
      Alert.alert(
        "Support",
        `Email us at ${SUPPORT_EMAIL} and we'll get back to you.`
      );
    });
  };

  const menuItems = [
    {
      id: "edit-profile",
      title: "Edit Profile",
      icon: "person-outline",
      onPress: () => router.push(routes.editProfile()),
    },
    {
      id: "notifications",
      title: "Notifications",
      icon: "notifications-outline",
      onPress: () => router.push(routes.notifications()),
    },
    {
      id: "instagram",
      title: "TiniTimeClub Instagram",
      icon: "logo-instagram",
      onPress: () => {
        Linking.openURL("https://www.instagram.com/tinitimeclub/").catch(
          (error) => {
            reportError("Error opening Instagram:", error);
            Alert.alert(
              "Couldn't open Instagram",
              "Find us on Instagram at @tinitimeclub."
            );
          }
        );
      },
    },
    {
      id: "invite",
      title: "Invite a Friend",
      icon: "paper-plane-outline",
      onPress: () => void shareInviteViaSheet(profile),
    },
    {
      id: "terms",
      title: "Terms of Service",
      icon: "document-text-outline",
      onPress: () => void Linking.openURL(LEGAL_URLS.terms),
    },
    {
      id: "privacy",
      title: "Privacy Policy",
      icon: "shield-checkmark-outline",
      onPress: () => void Linking.openURL(LEGAL_URLS.privacy),
    },
    {
      id: "support",
      title: "Support & Feedback",
      icon: "mail-outline",
      onPress: handleSupportFeedback,
    },
    {
      id: "delete",
      title: "Delete Account",
      icon: "trash-outline",
      onPress: () => router.push(routes.deleteAccount()),
    },
    {
      id: "logout",
      title: "Logout",
      icon: "log-out-outline",
      onPress: handleLogout,
    },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Appearance</Text>
          <SegmentedControl
            value={preference}
            options={APPEARANCE_OPTIONS}
            onChange={setPreference}
            accessibilityLabel="Appearance"
          />
        </View>

        {menuItems.map((item, index) => (
          <TouchableOpacity
            key={item.id}
            style={[
              styles.menuItem,
              index === menuItems.length - 1 && styles.lastMenuItem,
            ]}
            onPress={item.onPress}
          >
            <View style={styles.menuItemContent}>
              <View style={styles.menuItemLeft}>
                <Ionicons
                  name={item.icon as any}
                  size={24}
                  color={item.id === "delete" ? colors.danger : colors.postText}
                />
                <Text
                  style={[
                    styles.menuItemText,
                    item.id === "delete" && styles.deleteText,
                  ]}
                >
                  {item.title}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={colors.textMuted}
              />
            </View>
          </TouchableOpacity>
        ))}

        <Text style={styles.version} selectable>
          {appVersionLabel()}
        </Text>
      </View>
    </SafeAreaView>
  );
};

const useStyles = makeStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  content: {
    flex: 1,
  },
  section: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.xl,
    paddingBottom: t.spacing.lg,
  },
  sectionLabel: {
    ...t.typography.label,
    color: t.colors.textMuted,
    textTransform: "uppercase" as const,
    marginBottom: t.spacing.md,
  },
  menuItem: {
    backgroundColor: t.colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: t.colors.divider,
  },
  lastMenuItem: {
    borderBottomWidth: 0,
  },
  menuItemContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.lg,
  },
  menuItemLeft: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  menuItemText: {
    ...t.typography.bodyStrong,
    color: t.colors.postText,
    marginLeft: t.spacing.lg,
  },
  // Selectable so members can paste it into a support email.
  version: {
    ...t.typography.caption,
    color: t.colors.textMuted,
    textAlign: "center" as const,
    paddingVertical: t.spacing.xl,
  },
  deleteText: {
    color: t.colors.danger,
  },
}));

export default Settings;
