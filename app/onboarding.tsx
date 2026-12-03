import "react-native-get-random-values";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { File } from "expo-file-system";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { decode } from "base64-arraybuffer";
import { getUsernameError } from "@/utils/username";
import { v4 as uuidv4 } from "uuid";
import {
  AppText,
  Avatar,
  AvatarRing,
  Button,
  Input,
} from "@/components/shared";
import AppHeader from "@/components/nav/AppHeader";
import { useProfile } from "@/context/profile-context";
import { deleteCurrentAccount } from "@/services/accountService";
import AnalyticService from "@/services/analyticsService";
import {
  isUsernameAvailable,
  signOutAfterDecliningTerms,
} from "@/services/onboardingService";
import { clearUserCaches } from "@/utils/signOut";
import { runExpectedSignOut } from "@/utils/authTelemetry";
import { supabase } from "@/utils/supabase";
import { routes } from "@/utils/routes";
import { consumePendingMembershipReturn } from "@/services/visitor-session";
import { makeStyles, useTheme } from "@/theme";
import { reportError } from "@/utils/log";

import HomeCityPicker from "@/components/profile/HomeCityPicker";

import {
  readOnboardingStep,
  saveOnboardingStep,
  clearOnboardingStep,
  type OnboardingStep,
} from "@/services/onboardingProgress";

type UsernameStatus =
  "idle" | "checking" | "available" | "unavailable" | "error";

export default function Onboarding() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ previewStep?: string }>();
  const previewStep = __DEV__ ? Number(params.previewStep) : 0;
  const isDevelopmentPreview =
    __DEV__ &&
    Number.isInteger(previewStep) &&
    previewStep >= 1 &&
    previewStep <= 3;
  const { profile, loading, updateProfile, acceptEULA } = useProfile();
  const [initializedProfileId, setInitializedProfileId] = useState<
    string | null
  >(null);
  const activeProfileId = useRef(profile?.id);
  useLayoutEffect(() => {
    activeProfileId.current = profile?.id;
    return () => {
      activeProfileId.current = undefined;
    };
  }, [profile?.id]);
  const [step, setStep] = useState<OnboardingStep>(() =>
    isDevelopmentPreview ? (previewStep as OnboardingStep) : 1
  );
  const [username, setUsername] = useState("");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>("idle");
  const [saving, setSaving] = useState(false);
  const decliningTerms = useRef(false);
  const [hasReadTerms, setHasReadTerms] = useState(false);
  const termsViewportHeight = useRef(0);
  const termsContentHeight = useRef(0);

  useEffect(() => {
    if (isDevelopmentPreview || !profile || initializedProfileId === profile.id)
      return;
    let active = true;
    const currentProfile = profile;
    void (async () => {
      let savedStep: OnboardingStep | null = null;
      try {
        savedStep = await readOnboardingStep(currentProfile.id);
      } catch (error) {
        reportError("Error restoring onboarding progress:", error);
      }
      if (!active) return;
      setUsername(currentProfile.username ?? "");
      setAvatarUri(null);
      setHasReadTerms(false);
      setSaving(false);
      // Server state prevents a stale local marker from bypassing profile setup.
      setStep(
        !currentProfile.username
          ? 1
          : (savedStep ?? (currentProfile.home_city ? 3 : 2))
      );
      setInitializedProfileId(currentProfile.id);
    })();
    return () => {
      active = false;
    };
  }, [isDevelopmentPreview, profile, initializedProfileId]);

  const goToStep = useCallback(
    async (next: OnboardingStep) => {
      if (isDevelopmentPreview) {
        setStep(next);
        return;
      }
      if (!profile) return;
      const userId = profile.id;
      try {
        await saveOnboardingStep(userId, next);
      } catch (error) {
        // A device storage failure must not prevent signup.
        reportError("Error saving onboarding progress:", error);
      }
      if (activeProfileId.current === userId) setStep(next);
    },
    [isDevelopmentPreview, profile]
  );

  const clearProgress = useCallback(async () => {
    if (!profile || isDevelopmentPreview) return;
    await clearOnboardingStep(profile.id).catch((error) =>
      reportError("Error clearing onboarding progress:", error)
    );
  }, [profile, isDevelopmentPreview]);

  useEffect(() => {
    if (!isDevelopmentPreview && profile?.username && profile.eula_accepted) {
      router.replace(routes.home());
    }
  }, [isDevelopmentPreview, profile?.eula_accepted, profile?.username, router]);

  const trackedStage = useRef<string | null>(null);
  useEffect(() => {
    if (
      isDevelopmentPreview ||
      loading ||
      !profile ||
      initializedProfileId !== profile.id ||
      (profile.username && profile.eula_accepted)
    )
      return;
    const stageKey = `${profile.id}:${step}`;
    if (trackedStage.current === stageKey) return;
    trackedStage.current = stageKey;
    // City entry is owned by HomeCityPicker, shared with profile editing.
    if (step === 1) void AnalyticService.capture("onboarding_profile_opened");
    if (step === 3) void AnalyticService.capture("onboarding_terms_opened");
  }, [isDevelopmentPreview, loading, profile, step, initializedProfileId]);

  const checkUsernameAvailability = useCallback(
    async (candidate: string) => {
      if (!profile) return false;
      return isUsernameAvailable(candidate, profile.id);
    },
    [profile]
  );

  useEffect(() => {
    const candidate = username.trim();
    if (isDevelopmentPreview || !profile || getUsernameError(candidate)) return;

    let active = true;
    const timeout = setTimeout(() => {
      setUsernameStatus("checking");
      void checkUsernameAvailability(candidate)
        .then((available) => {
          if (!active) return;
          if (available) {
            setUsernameError(null);
            setUsernameStatus("available");
          } else {
            setUsernameError("That username is already taken");
            setUsernameStatus("unavailable");
          }
        })
        .catch((error) => {
          if (!active) return;
          reportError("Error checking onboarding username:", error);
          setUsernameError("Couldn't verify that username. Please try again.");
          setUsernameStatus("error");
        });
    }, 450);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [checkUsernameAvailability, isDevelopmentPreview, profile, username]);

  const usernameIsAvailable = useCallback(async () => {
    const candidate = username.trim();
    const validationError = getUsernameError(candidate);
    if (validationError) {
      setUsernameError(validationError);
      setUsernameStatus("idle");
      return false;
    }

    setUsernameStatus("checking");
    try {
      const available = await checkUsernameAvailability(candidate);
      if (available) {
        setUsernameError(null);
        setUsernameStatus("available");
      } else {
        setUsernameError("That username is already taken");
        setUsernameStatus("unavailable");
      }
      return available;
    } catch (error) {
      setUsernameError("Couldn't verify that username. Please try again.");
      setUsernameStatus("error");
      throw error;
    }
  }, [checkUsernameAvailability, username]);

  const pickAvatar = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (!result.canceled) setAvatarUri(result.assets[0].uri);
    } catch (error) {
      reportError("Error choosing onboarding avatar:", error);
      Alert.alert("Photo unavailable", "Please try choosing your photo again.");
    }
  }, []);

  const uploadAvatar = useCallback(async () => {
    if (!avatarUri || !profile) return null;

    const manipResult = await ImageManipulator.manipulateAsync(
      avatarUri,
      [{ resize: { width: 512 } }],
      { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
    );
    const filePath = `${profile.id}/avatar_${uuidv4()}.jpg`;
    const base64 = await new File(manipResult.uri).base64();
    const { error } = await supabase.storage
      .from("avatars")
      .upload(filePath, decode(base64), { contentType: "image/jpeg" });

    if (error) throw error;
    return filePath;
  }, [avatarUri, profile]);

  const saveProfile = useCallback(async () => {
    if (isDevelopmentPreview) {
      setStep(2);
      return;
    }
    if (!profile || saving || usernameStatus !== "available") return;

    void AnalyticService.capture("onboarding_profile_save_started");
    let uploadedAvatarPath: string | null = null;
    setSaving(true);
    try {
      if (!(await usernameIsAvailable())) {
        void AnalyticService.capture("onboarding_profile_validation_failed");
        return;
      }

      uploadedAvatarPath = await uploadAvatar();
      const result = await updateProfile({
        username: username.trim(),
        ...(uploadedAvatarPath
          ? { avatar_url: uploadedAvatarPath }
          : undefined),
      });
      if (result.error) throw result.error;
      void AnalyticService.capture("onboarding_profile_saved");

      if (
        uploadedAvatarPath &&
        profile.avatar_url &&
        profile.avatar_url !== uploadedAvatarPath
      ) {
        const { error: removeError } = await supabase.storage
          .from("avatars")
          .remove([profile.avatar_url]);
        if (removeError) {
          reportError(
            "Error removing previous onboarding avatar:",
            removeError
          );
        }
      }

      if (profile.eula_accepted) {
        const pending = await consumePendingMembershipReturn().catch(
          () => null
        );
        router.replace((pending?.returnTo ?? routes.home()) as never);
      } else {
        await goToStep(2);
      }
    } catch (error) {
      void AnalyticService.capture("onboarding_profile_save_failed");
      if (uploadedAvatarPath) {
        const { error: cleanupError } = await supabase.storage
          .from("avatars")
          .remove([uploadedAvatarPath]);
        if (cleanupError) {
          reportError("Error cleaning up onboarding avatar:", cleanupError);
        }
      }
      reportError("Error saving onboarding profile:", error);
      Alert.alert(
        "Profile unavailable",
        "Please try saving your profile again."
      );
    } finally {
      setSaving(false);
    }
  }, [
    isDevelopmentPreview,
    profile,
    router,
    saving,
    uploadAvatar,
    updateProfile,
    username,
    usernameIsAvailable,
    usernameStatus,
    goToStep,
  ]);

  const acceptTerms = useCallback(async () => {
    if (isDevelopmentPreview) {
      router.replace(routes.welcome());
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      void AnalyticService.capture("onboarding_terms_accept_started");
      const result = await acceptEULA();
      if (result.error) throw result.error;
      void AnalyticService.capture("onboarding_completed");
      await clearProgress();
      const pending = await consumePendingMembershipReturn().catch(() => null);
      router.replace((pending?.returnTo ?? routes.home()) as never);
    } catch (error) {
      void AnalyticService.capture("onboarding_terms_accept_failed");
      reportError("Error accepting onboarding EULA:", error);
      Alert.alert("Terms unavailable", "Please try accepting the terms again.");
    } finally {
      setSaving(false);
    }
  }, [acceptEULA, isDevelopmentPreview, router, saving, clearProgress]);

  const declineTerms = useCallback(async () => {
    if (saving || decliningTerms.current) return;
    decliningTerms.current = true;
    setSaving(true);
    try {
      void AnalyticService.capture("onboarding_terms_decline_requested");
      await signOutAfterDecliningTerms();
      void AnalyticService.capture("onboarding_terms_declined");
      router.replace(routes.welcome());
    } catch (error) {
      void AnalyticService.capture("onboarding_terms_decline_failed");
      reportError("Error leaving sign-up:", error);
      Alert.alert(
        "Couldn't leave sign-up",
        "Please check your connection and try again."
      );
    } finally {
      decliningTerms.current = false;
      setSaving(false);
    }
  }, [router, saving]);

  // The header's X: abandoning sign-up deletes the half-made account (same
  // edge function as Settings → Delete Account, including Apple token
  // revocation) so the email or Apple/Google identity is free to sign up
  // fresh later. Signing out alone would strand the identity.
  const quitSignup = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      void AnalyticService.capture("onboarding_quit_requested");
      await deleteCurrentAccount();
      await clearProgress();
      await clearUserCaches();
      const { error: signOutError } = await runExpectedSignOut(
        "quit-signup",
        () => supabase.auth.signOut({ scope: "local" })
      );
      void AnalyticService.capture("onboarding_quit_completed");
      if (signOutError) {
        reportError("Error signing out after quitting sign-up:", signOutError);
      }
      router.replace(routes.welcome());
    } catch (error) {
      void AnalyticService.capture("onboarding_quit_failed");
      reportError("Error quitting sign-up:", error);
      Alert.alert(
        "Couldn't quit sign-up",
        "Please check your connection and try again."
      );
    } finally {
      setSaving(false);
    }
  }, [router, saving, clearProgress]);

  const confirmQuitSignup = useCallback(() => {
    if (isDevelopmentPreview) {
      router.replace(routes.welcome());
      return;
    }
    if (saving) return;
    Alert.alert(
      "Quit sign-up?",
      "This deletes your unfinished account and releases your email or Apple/Google ID, so you can join again anytime.",
      [
        { text: "Keep going", style: "cancel" },
        {
          text: "Quit & delete",
          style: "destructive",
          onPress: () => void quitSignup(),
        },
      ]
    );
  }, [isDevelopmentPreview, quitSignup, router, saving]);

  const confirmDeclineTerms = useCallback(() => {
    if (saving) return;
    Alert.alert(
      "Agreement required",
      "You cannot join Tini Time Club unless you agree to the Terms & Guidelines.",
      [
        { text: "Review terms", style: "cancel" },
        {
          text: "Leave sign-up",
          style: "destructive",
          onPress: () => {
            if (isDevelopmentPreview) {
              router.replace(routes.welcome());
            } else {
              void declineTerms();
            }
          },
        },
      ]
    );
  }, [declineTerms, isDevelopmentPreview, router, saving]);

  const markTermsReadIfContentFits = useCallback(() => {
    if (
      termsViewportHeight.current > 0 &&
      termsContentHeight.current > 0 &&
      termsContentHeight.current <= termsViewportHeight.current
    ) {
      setHasReadTerms(true);
    }
  }, []);

  const handleTermsLayout = useCallback(
    (event: LayoutChangeEvent) => {
      termsViewportHeight.current = event.nativeEvent.layout.height;
      markTermsReadIfContentFits();
    },
    [markTermsReadIfContentFits]
  );

  const handleTermsContentSizeChange = useCallback(
    (_width: number, height: number) => {
      termsContentHeight.current = height;
      markTermsReadIfContentFits();
    },
    [markTermsReadIfContentFits]
  );

  const handleTermsScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } =
        event.nativeEvent;
      if (
        layoutMeasurement.height + contentOffset.y >=
        contentSize.height - 20
      ) {
        setHasReadTerms(true);
      }
    },
    []
  );

  // A same-account profile refresh must not unmount HomeCityPicker: its
  // mount starts location detection and owns the unsaved city selection.
  // Account changes clear profile in the provider, so they still show loading.
  if (
    !isDevelopmentPreview &&
    (!profile || initializedProfileId !== profile.id)
  ) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const trimmedUsername = username.trim();
  const localUsernameError = trimmedUsername
    ? getUsernameError(trimmedUsername)
    : null;
  const displayedUsernameError = localUsernameError ?? usernameError;
  const usernameReady = !localUsernameError && usernameStatus === "available";

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {step === 1 ? (
          <View style={styles.profileFlow}>
            <AppHeader
              variant="large"
              title="Welcome to the Club"
              trailing={{
                icon: "close",
                onPress: confirmQuitSignup,
                accessibilityLabel: "Quit sign-up",
                disabled: saving,
              }}
            />
            <View style={styles.profileContent}>
              <ScrollView
                contentContainerStyle={styles.questionContent}
                keyboardShouldPersistTaps="handled"
                contentInsetAdjustmentBehavior="automatic"
              >
                <View style={styles.profileSetup}>
                  <AppText variant="bodyStrong">Profile photo</AppText>
                  <Pressable
                    onPress={pickAvatar}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityLabel="Choose profile photo"
                  >
                    <AvatarRing passportPoints={0} size={120}>
                      {avatarUri ? (
                        <Image
                          source={{ uri: avatarUri }}
                          style={styles.avatarPreview}
                          contentFit="cover"
                        />
                      ) : (
                        <Avatar
                          avatarPath={
                            isDevelopmentPreview ? null : profile?.avatar_url
                          }
                          username={username.trim()}
                          fallbackText="TT"
                          size={120}
                        />
                      )}
                    </AvatarRing>
                    <View style={styles.avatarBadge}>
                      <Ionicons
                        name="camera"
                        size={16}
                        color={colors.onAccent}
                      />
                    </View>
                  </Pressable>
                  <AppText tone="secondary">
                    Tap to add your profile picture (optional)
                  </AppText>
                  <View style={styles.usernameSection}>
                    <Input
                      label="Username"
                      value={username}
                      onChangeText={(value) => {
                        setUsername(value);
                        setUsernameError(null);
                        setUsernameStatus("idle");
                      }}
                      placeholder="e.g. martini_mike"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="next"
                      onSubmitEditing={saveProfile}
                      maxLength={20}
                      error={displayedUsernameError ?? undefined}
                      supportingText={
                        usernameStatus === "checking"
                          ? "Checking availability..."
                          : usernameStatus === "available"
                            ? "Username available"
                            : undefined
                      }
                      supportingTone={
                        usernameStatus === "available" ? "success" : "secondary"
                      }
                      supportingIcon={
                        usernameStatus === "available"
                          ? "checkmark-circle"
                          : undefined
                      }
                      reserveErrorSpace
                      size="medium"
                      style={styles.profileInput}
                      containerStyle={styles.usernameInputContainer}
                    />
                  </View>
                </View>
              </ScrollView>
            </View>

            <View
              style={[
                styles.footer,
                {
                  paddingBottom: Math.max(insets.bottom, 10) + 6,
                  minHeight: 70 + Math.max(insets.bottom, 10),
                },
              ]}
            >
              <View style={styles.navigation}>
                <Button
                  title={
                    !isDevelopmentPreview && profile?.eula_accepted
                      ? "Finish"
                      : "Create profile"
                  }
                  onPress={saveProfile}
                  icon="chevron-forward"
                  iconPosition="right"
                  size="medium"
                  fullWidth
                  loading={saving}
                  disabled={saving || (!isDevelopmentPreview && !usernameReady)}
                />
              </View>
            </View>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={styles.profileFlow}>
            <AppHeader
              variant="large"
              title="Home city"
              trailing={{
                icon: "close",
                onPress: confirmQuitSignup,
                accessibilityLabel: "Quit sign-up",
                disabled: saving,
              }}
            />
            <HomeCityPicker
              origin="onboarding"
              autoDetect
              preview={isDevelopmentPreview}
              onBusyChange={setSaving}
              onContinue={() => void goToStep(3)}
              renderLayout={({
                content,
                busy,
                canSave,
                canSkip,
                onSave,
                onSkip,
              }) => (
                <>
                  <ScrollView
                    style={styles.profileContent}
                    contentContainerStyle={styles.educationContent}
                    keyboardShouldPersistTaps="handled"
                    contentInsetAdjustmentBehavior="automatic"
                  >
                    {content}
                  </ScrollView>
                  <View
                    style={[
                      styles.footer,
                      {
                        paddingBottom: Math.max(insets.bottom, 10) + 6,
                        minHeight: 70 + Math.max(insets.bottom, 10),
                      },
                    ]}
                  >
                    <View style={styles.navigation}>
                      <Pressable
                        onPress={() => void goToStep(1)}
                        disabled={busy}
                        style={({ pressed }) => [
                          styles.backButton,
                          pressed && styles.backButtonPressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Back to profile setup"
                        accessibilityState={{ disabled: busy }}
                        hitSlop={8}
                      >
                        <Ionicons
                          name="chevron-back"
                          size={22}
                          color={colors.text}
                        />
                      </Pressable>
                      <Button
                        title="Skip"
                        variant="ghost"
                        size="medium"
                        disabled={!canSkip}
                        onPress={onSkip}
                      />
                      <Button
                        title="Continue"
                        icon="chevron-forward"
                        iconPosition="right"
                        size="medium"
                        disabled={!canSave}
                        loading={busy}
                        onPress={onSave}
                      />
                    </View>
                  </View>
                </>
              )}
            />
          </View>
        ) : null}

        {step === 3 ? (
          <View style={styles.profileFlow}>
            <AppHeader
              variant="large"
              title="Terms & Guidelines"
              trailing={{
                icon: "close",
                onPress: confirmQuitSignup,
                accessibilityLabel: "Quit sign-up",
                disabled: saving,
              }}
            />

            <ScrollView
              style={styles.termsScroll}
              contentContainerStyle={styles.termsContent}
              onScroll={handleTermsScroll}
              onLayout={handleTermsLayout}
              onContentSizeChange={handleTermsContentSizeChange}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator
              contentInsetAdjustmentBehavior="automatic"
            >
              <AppText variant="heading">Welcome to Tini Time Club</AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                By using Tini Time Club, you agree to these terms and our
                community guidelines. Please read them carefully.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                1. User-Generated Content
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                Tini Time Club allows users to share reviews, photos, and
                comments about cocktails and venues. You are responsible for all
                content you post.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                2. Content License
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                You retain ownership of your reviews, photos, comments, and
                other content. By submitting content to Tini Time Club, you
                grant Tini Time Club a worldwide, non-exclusive, royalty-free,
                transferable, and sublicensable license to host, store, use,
                reproduce, modify, adapt, publish, display, distribute, and
                create derivative works from that content in any media for
                providing app functionality, operating, maintaining, improving,
                promoting, and marketing Tini Time Club, without compensation to
                you. You represent that you have all rights needed to grant this
                license.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                3. Zero Tolerance Policy
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                We have a ZERO TOLERANCE policy for: harassment, bullying, or
                threatening behavior; hate speech, discrimination, or offensive
                language; inappropriate, explicit, or adult content; spam, fake
                reviews, or misleading information; copyright infringement or
                stolen content; and any content that violates local laws.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                4. Content Moderation
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                We actively monitor and moderate all user-generated content.
                Violations will result in immediate content removal and may lead
                to account suspension or termination.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                5. Reporting System
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                If you see inappropriate content or behavior, please report it
                immediately using our in-app reporting feature. We take all
                reports seriously and investigate promptly.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                6. Account Responsibility
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                You are responsible for maintaining the security of your account
                and for all activities that occur under your account. Do not
                share your account credentials with others.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                7. Privacy & Data
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                We respect your privacy and handle your data according to our
                Privacy Policy. By using the app, you consent to our data
                practices as described in our Privacy Policy.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                8. Age Requirements
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                You must be at least 21 years old to use Tini Time Club. We do
                not knowingly collect information from users under 21.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                9. Prohibited Activities
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                You may not create fake accounts or impersonate others; post
                reviews for venues you haven&apos;t visited; use the app for
                commercial purposes without permission; attempt to hack,
                disrupt, or damage the app; or violate any applicable laws or
                regulations.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                10. Enforcement
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                We reserve the right to remove content, suspend accounts, or
                take other appropriate action against users who violate these
                terms. Decisions are final and at our sole discretion.
              </AppText>

              <AppText variant="bodyStrong" style={styles.termsSectionTitle}>
                11. Changes to Terms
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsText}
              >
                We may update these terms from time to time. Continued use of
                the app after changes constitutes acceptance of the new terms.
              </AppText>

              <AppText
                variant="caption"
                tone="secondary"
                style={styles.termsAcknowledgement}
              >
                By accepting these terms, you acknowledge that you have read,
                understood, and agree to be bound by them.
              </AppText>
            </ScrollView>

            <View
              style={[
                styles.footer,
                {
                  paddingBottom: Math.max(insets.bottom, 10) + 6,
                  minHeight: 70 + Math.max(insets.bottom, 10),
                },
              ]}
            >
              <View style={styles.termsNavigation}>
                <Pressable
                  onPress={() => void goToStep(2)}
                  disabled={saving}
                  style={({ pressed }) => [
                    styles.backButton,
                    pressed && styles.backButtonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Back to Home City"
                  accessibilityState={{ disabled: saving }}
                  hitSlop={8}
                >
                  <Ionicons name="chevron-back" size={22} color={colors.text} />
                </Pressable>
                <Button
                  title="Decline"
                  onPress={confirmDeclineTerms}
                  variant="ghost"
                  size="medium"
                  disabled={saving}
                />
                <Button
                  title="I Agree"
                  onPress={acceptTerms}
                  size="medium"
                  loading={saving}
                  disabled={!hasReadTerms || saving}
                />
              </View>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  loading: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.background,
  },
  profileFlow: {
    flex: 1,
  },
  profileContent: {
    flex: 1,
    overflow: "hidden" as const,
  },
  questionContent: {
    flexGrow: 1,
    paddingBottom: t.spacing.xl,
    gap: t.spacing.xl,
  },
  educationContent: {
    flexGrow: 1,
    paddingHorizontal: t.spacing.xl - 4,
    paddingTop: t.spacing.xl,
    paddingBottom: t.spacing.xl,
    gap: t.spacing.xxl,
  },
  termsScroll: {
    flex: 1,
  },
  termsContent: {
    paddingHorizontal: t.spacing.xl - 4,
    paddingTop: t.spacing.xl,
    paddingBottom: t.spacing.xxl,
  },
  termsSectionTitle: {
    marginTop: t.spacing.lg,
    marginBottom: t.spacing.sm,
  },
  termsText: {},
  termsAcknowledgement: {
    fontStyle: "italic" as const,
    textAlign: "center" as const,
    marginTop: t.spacing.xl,
  },
  termsNavigation: {
    flexDirection: "row" as const,
    justifyContent: "flex-end" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
  },
  rankAvatar: {
    width: 52,
    height: 52,
    borderRadius: t.radius.pill,
  },
  profileSetup: {
    flexDirection: "column" as const,
    alignItems: "flex-start" as const,
    gap: t.spacing.lg,
    paddingHorizontal: t.spacing.gutter,
    paddingTop: t.spacing.xl,
  },
  usernameSection: { alignSelf: "stretch" as const, minWidth: 0 },
  avatarPreview: {
    width: 120,
    height: 120,
    borderRadius: t.radius.pill,
  },
  avatarBadge: {
    position: "absolute" as const,
    right: 0,
    bottom: 0,
    width: 36,
    height: 36,
    borderRadius: t.radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.accent,
    borderWidth: 3,
    borderColor: t.colors.background,
  },
  profileInput: {
    borderRadius: t.radius.input,
    backgroundColor: t.colors.background,
  },
  usernameInputContainer: {
    marginBottom: 0,
  },
  footer: {
    paddingHorizontal: t.spacing.xl - 4,
    paddingTop: t.spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
    justifyContent: "center" as const,
  },
  navigation: {
    flexDirection: "row" as const,
    justifyContent: "flex-end" as const,
    alignItems: "center" as const,
  },
  backButton: {
    width: 44,
    height: 44,
    marginRight: "auto" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: t.radius.pill,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  backButtonPressed: { opacity: 0.6 },
}));
