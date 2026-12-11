import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useContext,
} from "react";
import {
  Keyboard,
  Pressable,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ActivityIndicator,
  Alert,
  Animated,
  ScrollView,
} from "react-native";
import { Ionicons } from "@/components/shared/icons";
import { useForm, useWatch } from "react-hook-form";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useRouter,
  useLocalSearchParams,
  useFocusEffect,
  useSegments,
} from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { useGoBack } from "@/hooks/useAppNavigation";
import AppHeader, { type HeaderAction } from "@/components/nav/AppHeader";
import CameraComponent from "@/components/CameraComponent";
import LocationInput from "@/components/LocationInput";
import TasteInput from "@/components/TasteInput";
import PresentationInput from "@/components/PresentationInput";
import SelectableOptionsInput from "@/components/SelectableOptionsInput";
import ReviewItem from "@/components/ReviewItem";
import CelebrationModal from "@/components/CelebrationModal";
import {
  preparePhotoUpload,
  PhotoUploadError,
  photoStorageError,
} from "@/utils/photoUpload";
import { useProfile } from "@/context/profile-context";
import { useMembership } from "@/context/membership-context";
import { AppText } from "@/components/shared";
import { supabase } from "@/utils/supabase";
import databaseService from "@/services/databaseService";
import AnalyticService from "@/services/analyticsService";
import { makeStyles, useTheme } from "@/theme";
import { reportError } from "@/utils/log";
import { routes } from "@/utils/routes";
import { useNativeTabBarContentInset } from "@/utils/native-tab-bar-insets";
import { collectAchievements, type Achievement } from "@/utils/celebrations";
import { RATING_MIN } from "@/utils/ratingUtils";
import { isReviewStepComplete } from "@/utils/reviewStepValidation";
import {
  INITIAL_REVIEW_COMPOSER_FLOW,
  reviewComposerFlowReducer,
} from "@/utils/reviewComposerFlow";
import {
  getReviewStepNumber,
  REVIEW_QUESTIONS,
  REVIEW_STEP_TOTAL,
} from "@/utils/reviewComposerSteps";
import { publishReviewUpdated } from "@/utils/reviewEvents";
import { completePostReview } from "@/utils/reviewSubmission";
import { requestRatingAfterReview } from "@/services/ratingPrompt";
import { offerNotificationsAfterReview } from "@/services/notificationPrompt";
import {
  publishReview,
  ReviewPublishingError,
} from "@/services/reviewPublishingService";
import {
  submitEditedReview,
  submitNewReview,
  type ReviewComposerLocation,
} from "@/utils/reviewComposerSubmission";
import {
  REVIEW_IMAGE_UPLOAD_OPTIONS,
  type ReviewImageSource,
} from "@/utils/reviewImage";
import MentionInput from "@/components/mentions/MentionInput";
import type { MentionSpan } from "@/types/types";
import { fetchMentionSpans } from "@/services/mentionService";
import { PassportToastContext } from "@/context/passport-toast-context";

interface ReviewFormValues {
  location: ReviewComposerLocation | null;
  spirit: string | number;
  type: string | number;
  taste: number;
  presentation: number;
  comment: string;
}

type Option = { id: number; name: string };

const STEP_FADE_OUT_MS = 150;
const STEP_FADE_IN_MS = 220;

const ReviewPreview = ({
  values,
  spirits,
  types,
  photo,
  profile,
  isSubmitting,
  submissionMessage,
  mentions,
}: {
  values: ReviewFormValues;
  spirits: { id: number; name: string }[];
  types: { id: number; name: string }[];
  photo: string | null;
  profile: any;
  isSubmitting?: boolean;
  submissionMessage?: string;
  mentions: MentionSpan[];
}) => {
  const styles = useStyles();
  const tabBarInset = useNativeTabBarContentInset();
  const { colors } = useTheme();

  const mockReview = useMemo(
    () =>
      ({
        id: "preview",
        user_id: profile?.id || "",
        image_url: photo || "",
        comment: values.comment || "",
        mentions,
        taste: values.taste || RATING_MIN,
        presentation: values.presentation || RATING_MIN,
        inserted_at: new Date().toISOString(),
        profile: {
          id: profile?.id || "",
          username: profile?.username || "You",
          avatar_url: profile?.avatar_url || null,
        },
        spirit: spirits.find((s) => String(s.id) === String(values.spirit)) || {
          name: "Unknown",
        },
        type: types.find((t) => String(t.id) === String(values.type)) || {
          name: "Unknown",
        },
        location: values.location
          ? {
              id: "preview-location",
              name: values.location.name,
              address: values.location.address,
            }
          : {
              id: "preview-location",
              name: "Unknown Location",
              address: "",
            },
      }) as any,
    [mentions, values, spirits, types, photo, profile]
  );

  const mockHandlers = {
    onDelete: () => {},
    onEdit: () => {},
    onShowLikes: () => {},
    onShowComments: () => {},
    onCommentAdded: () => {},
    onCommentDeleted: () => {},
  };

  if (isSubmitting) {
    return (
      <View style={styles.submitLoadingContainer}>
        <ActivityIndicator size="large" color={colors.accent} />
        <AppText
          variant="heading"
          tone="accent"
          style={styles.submitLoadingText}
        >
          {submissionMessage}
        </AppText>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.previewContainer}
      contentContainerStyle={[
        styles.previewScrollContent,
        { paddingBottom: tabBarInset },
      ]}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.previewWrapper}>
        <ReviewItem
          review={mockReview}
          canDelete={false}
          previewMode={true}
          {...mockHandlers}
        />
      </View>
    </ScrollView>
  );
};

function ReviewComposer() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoDimensions, setPhotoDimensions] = useState<Pick<
    ReviewImageSource,
    "width" | "height"
  > | null>(null);
  const photoAspectRatio =
    photoDimensions?.width && photoDimensions?.height
      ? photoDimensions.width / photoDimensions.height
      : null;
  const [photoPreviewBounds, setPhotoPreviewBounds] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const photoPreviewFrameSize =
    photoAspectRatio && photoPreviewBounds
      ? photoAspectRatio >= photoPreviewBounds.width / photoPreviewBounds.height
        ? { width: "100%" as const, aspectRatio: photoAspectRatio }
        : { height: "100%" as const, aspectRatio: photoAspectRatio }
      : null;
  const [selectedLocation, setSelectedLocation] =
    useState<ReviewComposerLocation | null>(null);

  const [types, setTypes] = useState<Option[]>([]);
  const [spirits, setSpirits] = useState<Option[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [originalImagePath, setOriginalImagePath] = useState<string | null>(
    null
  );
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [celebrationPassportPoints, setCelebrationPassportPoints] = useState<
    number | null
  >(null);
  // Includes the review just posted; read once the member is back on the feed.
  const pendingUpload = useRef<{
    member: string;
    photo: string;
    path: string;
  } | null>(null);
  const submitting = useRef(false);
  const postedReviewCountRef = useRef(0);
  const [captionMentions, setCaptionMentions] = useState<MentionSpan[]>([]);
  /** True when the edit flow could not load the review's stored mentions. */
  const captionMentionsUnavailableRef = useRef(false);
  const [opacity] = useState(() => new Animated.Value(1));
  const router = useRouter();
  const segments = useSegments();
  // The composer runs both as the Review tab and as the full-screen modal
  // opened from a place or an edit.
  const openedAsTab = segments[0] === "(tabs)";
  const goBack = useGoBack();
  const params = useLocalSearchParams();
  const { profile, refreshProfile } = useProfile();
  const fridayReminderEnabled =
    profile?.weekly_push_notifications_enabled ?? true;
  const { showPassportStamps } = useContext(PassportToastContext);
  const libraryRequest =
    params.start === "library" && typeof params.startToken === "string"
      ? params.startToken
      : undefined;
  const rawEditReviewId = params.editReviewId;
  const editReviewId = Array.isArray(rawEditReviewId)
    ? rawEditReviewId[0]
    : rawEditReviewId;
  const isEditMode = Boolean(editReviewId);
  const locationNameParam = params.locationName;
  const locationAddressParam = params.locationAddress;
  const locationLatParam = params.locationLat;
  const locationLonParam = params.locationLon;
  const locationPlaceIdParam = params.locationPlaceId;
  const [flow, dispatchFlow] = useReducer(
    reviewComposerFlowReducer,
    INITIAL_REVIEW_COMPOSER_FLOW
  );

  const { control, formState, handleSubmit, reset, trigger, setValue } =
    useForm<ReviewFormValues>({
      mode: "onChange",
      shouldUnregister: false,
      defaultValues: {
        location: null,
        spirit: "",
        type: "",
        taste: RATING_MIN,
        presentation: RATING_MIN,
        comment: "",
      },
      resolver: undefined,
    });
  const insets = useSafeAreaInsets();
  const watchedValues = useWatch({ control }) as ReviewFormValues;
  const isReviewing = flow.screen === "questions";
  const isPhotoPreviewing = flow.screen === "photoPreview";
  const isChangingPhoto = flow.screen === "changePhoto";
  const isTransitioning = flow.isTransitioning;

  const getTypes = useCallback(async () => {
    try {
      const data = await databaseService.getTypes({ forceRefresh: true });
      setTypes(data);
      setOptionsError(null);
    } catch (error) {
      reportError("Error getting types:", error);
      setTypes([]);
      setOptionsError("We couldn't load Martini types.");
    }
  }, []);

  const getSpirits = useCallback(async () => {
    try {
      const data = await databaseService.getSpirits({ forceRefresh: true });
      setSpirits(data);
      setOptionsError(null);
    } catch (error) {
      reportError("Error getting spirits:", error);
      setSpirits([]);
      setOptionsError("We couldn't load spirits.");
    }
  }, []);

  useEffect(() => {
    // These route-entry loads populate options owned by the external database.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    getTypes();
    getSpirits();
  }, [getTypes, getSpirits]);

  useEffect(() => {
    if (!editReviewId || !profile?.id) return;

    let active = true;

    databaseService
      .getEditableReview(editReviewId, profile.id)
      .then(async (review) => {
        let mentions: MentionSpan[] = [];
        let mentionsUnavailable = false;
        try {
          const rows = await fetchMentionSpans({ reviewIds: [review.id] });
          mentions = rows
            .filter((row) => row.sourceKind === "review")
            .map(({ profileId, username, start, length }) => ({
              profileId,
              username,
              start,
              length,
            }));
        } catch (error) {
          // Saving with an empty list would strip the review's mentions, so
          // remember that the stored spans are unknown rather than absent.
          mentionsUnavailable = true;
          reportError("Could not load review mentions for editing", error);
        }
        if (!active) return;

        reset({
          location: review.location_details
            ? {
                id: String(review.location_details.id),
                name: review.location_details.name,
                address: review.location_details.address || "",
                place_id: review.location_details.place_id || undefined,
              }
            : null,
          spirit: review.spirit,
          type: review.type,
          taste: Number(review.taste),
          presentation: Number(review.presentation),
          comment: review.comment || "",
        });
        setCaptionMentions(mentions);
        captionMentionsUnavailableRef.current = mentionsUnavailable;
        setPhoto(review.display_image_url);
        setPhotoDimensions(null);
        setOriginalImagePath(review.image_url);
        setPhotoChanged(false);
        dispatchFlow({ type: "startReview" });
      })
      .catch((error) => {
        reportError("Error loading review for editing:", error);
        Alert.alert(
          "Review unavailable",
          "This review could not be loaded for editing.",
          [{ text: "OK", onPress: goBack }]
        );
      });
    return () => {
      active = false;
    };
  }, [editReviewId, goBack, profile?.id, reset]);

  useEffect(() => {
    if (!isEditMode && locationNameParam && locationAddressParam) {
      setValue("location", {
        name: locationNameParam as string,
        address: locationAddressParam as string,
        coordinates:
          locationLatParam && locationLonParam
            ? {
                latitude: parseFloat(locationLatParam as string),
                longitude: parseFloat(locationLonParam as string),
              }
            : undefined,
        place_id: locationPlaceIdParam as string | undefined,
      });
    }
  }, [
    locationNameParam,
    locationAddressParam,
    locationLatParam,
    locationLonParam,
    locationPlaceIdParam,
    isEditMode,
    setValue,
  ]);

  const animatedStyle = { opacity };

  const discardReview = () => {
    pendingUpload.current = null;
    dispatchFlow({ type: "reset" });
    setPhoto(null);
    setPhotoDimensions(null);
    setIsSubmitting(false);
    setSubmissionMessage("");
    setPhotoChanged(false);
    setOriginalImagePath(null);
    setCaptionMentions([]);
    captionMentionsUnavailableRef.current = false;
    reset();
    if (isEditMode) {
      goBack();
    }
  };

  const confirmDiscardReview = () => {
    Alert.alert(
      isEditMode ? "Cancel editing?" : "Quit review?",
      isEditMode
        ? "Your changes will not be saved."
        : "Your photo and review details will be lost.",
      [
        { text: "Keep editing", style: "cancel" },
        {
          text: isEditMode ? "Discard changes" : "Quit",
          style: "destructive",
          onPress: discardReview,
        },
      ]
    );
  };

  const transitionToStep = (next: number) => {
    if (flow.isTransitioning) return;
    dispatchFlow({ type: "beginStepTransition" });

    Animated.timing(opacity, {
      toValue: 0,
      duration: STEP_FADE_OUT_MS,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) {
        dispatchFlow({ type: "cancelStepTransition" });
        return;
      }

      dispatchFlow({ type: "completeStepTransition", questionIndex: next });
      requestAnimationFrame(() => {
        Animated.timing(opacity, {
          toValue: 1,
          duration: STEP_FADE_IN_MS,
          useNativeDriver: false,
        }).start(() => undefined);
      });
    });
  };

  const nextStep = async () => {
    if (flow.isTransitioning) return;

    if (REVIEW_QUESTIONS[flow.questionIndex].key === "comment") {
      // The caption is required before the preview; form rules don't cover
      // whitespace-only input, so check the trimmed value directly.
      if (!watchedValues.comment?.trim()) return;
    }
    if (REVIEW_QUESTIONS[flow.questionIndex].key) {
      const isValid = await trigger(
        REVIEW_QUESTIONS[flow.questionIndex].key as any
      );
      if (!isValid) return;
    }

    if (flow.questionIndex < REVIEW_QUESTIONS.length - 1) {
      transitionToStep(flow.questionIndex + 1);
    }
  };

  const prevStep = () => {
    if (flow.questionIndex > 0 && !flow.isTransitioning)
      transitionToStep(flow.questionIndex - 1);
  };

  const renderCurrentQuestion = () => {
    switch (REVIEW_QUESTIONS[flow.questionIndex].key) {
      case "location":
        return (
          <LocationInput
            control={control}
            onLocationSelected={(location) => {
              if (!location) {
                setSelectedLocation(null);
                return;
              }
              setSelectedLocation({
                ...location,
                address: location.address ?? "",
              });
              setValue(
                "location",
                {
                  ...location,
                  address: location.address ?? "",
                },
                {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: true,
                }
              );
            }}
          />
        );
      case "spirit":
        return (
          <SelectableOptionsInput
            control={control}
            name="spirit"
            options={spirits}
          />
        );
      case "type":
        return (
          <ScrollView
            style={styles.typeStepScroller}
            contentContainerStyle={styles.typeStepContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <SelectableOptionsInput
              control={control}
              name="type"
              options={types}
            />
          </ScrollView>
        );
      case "presentation":
        return <PresentationInput control={control} />;
      case "taste":
        return <TasteInput control={control} />;
      case "comment":
        return (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.captionInputContainer}>
              <MentionInput
                inputStyle={styles.captionInput}
                multiline
                autoFocus
                placeholder="Add a caption..."
                placeholderTextColor={colors.textMuted}
                onChange={(caption, mentions) => {
                  setValue("comment", caption, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                  setCaptionMentions(mentions);
                }}
                value={watchedValues.comment || ""}
                mentions={captionMentions}
                maxLength={500}
                accessibilityLabel="Review caption"
              />
              <AppText
                variant="label"
                tone="secondary"
                style={styles.characterCount}
              >
                {(watchedValues.comment || "").length}/500
              </AppText>
            </View>
          </ScrollView>
        );
      default:
        return null;
    }
  };

  const uploadImage = async (userId: string) => {
    try {
      if (!photo) {
        reportError("No photo to upload");
        return null;
      }

      const fileData = await preparePhotoUpload("review_images", photo);
      const randomFileName = `${Math.random()
        .toString(36)
        .substring(2, 15)}.jpg`;
      const filePath = `${userId}/${randomFileName}`;

      const { data, error } = await supabase.storage
        .from("review_images")
        .upload(filePath, fileData, REVIEW_IMAGE_UPLOAD_OPTIONS);

      if (error) throw photoStorageError("review_images", error);

      return data.path;
    } catch (error) {
      if (error instanceof PhotoUploadError) throw error;
      reportError("Exception while uploading image:", error);
      return null;
    }
  };

  const retryLoadOptions = async () => {
    setOptionsError(null);
    await Promise.all([getTypes(), getSpirits()]);
  };

  // The feed reloads newest-first on this token, so the new post lands on top.
  const goToFeedAfterPost = () => {
    const href = routes.home({ feedRefresh: String(Date.now()) });
    if (openedAsTab) {
      // dismissTo dispatches POP_TO, which the native tab router ignores, so
      // from the Review tab it left members on a fresh camera. NAVIGATE
      // switches to the Feed tab; clear the composer for the next visit.
      router.navigate(href);
      if (!isEditMode) discardReview();
      return;
    }
    router.dismissTo(href);
  };

  const resolveLocationId = async (userId: string) => {
    if (watchedValues.location?.id && !watchedValues.location.coordinates) {
      return watchedValues.location.id;
    }

    return databaseService.createOrGetLocation(
      watchedValues.location &&
        typeof watchedValues.location === "object" &&
        "name" in watchedValues.location &&
        "address" in watchedValues.location &&
        "coordinates" in watchedValues.location
        ? {
            name: (watchedValues.location as any).name,
            address: (watchedValues.location as any).address,
            place_id: (watchedValues.location as any).place_id,
            location: `POINT(${
              (watchedValues.location as any).coordinates.longitude
            } ${(watchedValues.location as any).coordinates.latitude})`,
          }
        : null,
      userId
    );
  };

  const removeReviewImage = async (imagePath: string) => {
    const { error } = await supabase.storage
      .from("review_images")
      .remove([imagePath]);
    if (error) reportError("Error removing review image:", error);
  };

  const handleUpdateReview = async () => {
    if (!profile || !editReviewId || !originalImagePath) return;

    try {
      setIsSubmitting(true);
      setSubmitError(null);

      const { locationId } = await submitEditedReview(
        {
          reviewId: editReviewId,
          userId: profile.id,
          originalImagePath,
          photoChanged,
          spirit: watchedValues.spirit,
          type: watchedValues.type,
          taste: watchedValues.taste,
          presentation: watchedValues.presentation,
          comment: watchedValues.comment || "",
          // Unknown stored spans plus no composed ones: leave the server's
          // mentions untouched instead of replacing them with nothing.
          mentions:
            captionMentionsUnavailableRef.current &&
            captionMentions.length === 0
              ? null
              : captionMentions,
        },
        {
          uploadImage: () => {
            setSubmissionMessage("Uploading new image...");
            return uploadImage(profile.id);
          },
          removeImage: removeReviewImage,
          resolveLocationId: () => {
            setSubmissionMessage("Saving changes...");
            return resolveLocationId(profile.id);
          },
          updateReview: databaseService.updateReview.bind(databaseService),
        }
      );

      AnalyticService.capture("edit_review", {
        reviewId: editReviewId,
        locationId,
        locationName: watchedValues.location?.name ?? null,
        photoChanged,
      });
      publishReviewUpdated(String(editReviewId));
      goBack();
    } catch (error) {
      if (error instanceof PhotoUploadError) {
        setSubmitError(error.message);
        setIsSubmitting(false);
        return;
      }
      reportError("Error updating review:", error);
      setSubmitError(
        typeof error === "object" &&
          error &&
          "code" in error &&
          error.code === "PT409"
          ? "The photo changed since you opened this review. Reopen it to edit the latest version."
          : "We couldn't save your changes. Please try again."
      );
      setIsSubmitting(false);
    }
  };

  const handleUploadAndCreateReview = async () => {
    if (!profile) return;

    const selectedLocation = watchedValues.location;
    if (!selectedLocation) return;

    let submission;

    try {
      setIsSubmitting(true);
      setSubmitError(null);
      submission = await submitNewReview(
        {
          location: selectedLocation,
          spiritId: watchedValues.spirit,
          typeId: watchedValues.type,
          taste: watchedValues.taste,
          presentation: watchedValues.presentation,
          comment: watchedValues.comment || "",
          mentions: captionMentions,
        },
        {
          publishReview,
          uploadImage: async () => {
            const pending = pendingUpload.current;
            if (pending?.member === profile.id && pending.photo === photo)
              return pending.path;
            const path = await uploadImage(profile.id);
            if (path && photo)
              pendingUpload.current = { member: profile.id, photo, path };
            return path;
          },
          removeImage: async (path) => {
            if (pendingUpload.current?.path === path)
              pendingUpload.current = null;
            await removeReviewImage(path);
          },
          onStage: (stage) => {
            if (stage === "upload") setSubmissionMessage("Uploading image...");
            if (stage === "database")
              setSubmissionMessage("Publishing review...");
          },
          onCleanupError: (error) =>
            reportError("Error cleaning up review image:", error),
        }
      );
    } catch (error) {
      if (error instanceof PhotoUploadError) {
        setSubmitError(error.message);
        setIsSubmitting(false);
        return;
      }
      // Upload-stage failures were already reported (with their real cause)
      // inside uploadImage; re-reporting the cause-less wrapper here doubled
      // every one of them in telemetry.
      if (!(
        error instanceof ReviewPublishingError && error.stage === "upload"
      )) {
        reportError("Error submitting review:", error);
      }
      setSubmitError(
        error instanceof ReviewPublishingError && error.stage === "upload"
          ? "We couldn't upload your photo. Please try again."
          : error instanceof ReviewPublishingError && error.stage === "database"
            ? "We couldn't save your review. Please try again."
            : "Something went wrong. Please try again."
      );
      setIsSubmitting(false);
      return;
    }

    pendingUpload.current = null;
    setSubmissionMessage("Review created successfully!");
    postedReviewCountRef.current = (profile.review_count ?? 0) + 1;
    await databaseService.clearReviewCaches();
    publishReviewUpdated(submission.reviewId);

    try {
      AnalyticService.capture("new_review", {
        reviewId: submission.reviewId,
        locationId: submission.locationId,
        locationName: submission.locationName,
      });

      const earnedAchievements = collectAchievements({
        rankUp: submission.rankUp,
        wasRegular: false,
        isRegular: submission.becameRegular,
        locationId: Number(submission.locationId),
        locationName: submission.locationName,
      });
      showPassportStamps(submission.passportStamps, profile.id);

      completePostReview({
        hasAchievements: earnedAchievements.length > 0,
        showCelebration: () => {
          setCelebrationPassportPoints(submission.passportPoints);
          setAchievements(earnedAchievements);
        },
        navigateToFeed: () => {
          goToFeedAfterPost();
          void promptAfterPosting();
        },
        refreshProfile,
      });
    } catch (error) {
      reportError("Review created but post-submit processing failed:", error);
      goToFeedAfterPost();
    }
  };

  // One system prompt per post: the notifications offer comes first while
  // notifications are still unanswered, and the store rating prompt waits
  // for a later review rather than stacking on top of it.
  const promptAfterPosting = async () => {
    const offeredNotifications = await offerNotificationsAfterReview({
      fridayReminderEnabled,
    });
    if (!offeredNotifications) {
      void requestRatingAfterReview(postedReviewCountRef.current);
    }
  };

  const finishCelebration = () => {
    setAchievements([]);
    setCelebrationPassportPoints(null);
    requestAnimationFrame(() => {
      goToFeedAfterPost();
      void refreshProfile();
      void promptAfterPosting();
    });
  };

  const currentQuestionTitle = REVIEW_QUESTIONS[flow.questionIndex].title;
  const currentQuestionKey = REVIEW_QUESTIONS[flow.questionIndex].key;
  const currentStepIncomplete = !isReviewStepComplete(
    currentQuestionKey,
    {
      ...watchedValues,
      location: watchedValues.location || selectedLocation,
    },
    {
      taste: isEditMode || Boolean(formState.touchedFields.taste),
      presentation: isEditMode || Boolean(formState.touchedFields.presentation),
    }
  );
  const submitReview = () => {
    const commentValue = watchedValues.comment?.trim();
    if (!isEditMode && (!commentValue || commentValue.length === 0)) return;
    if (submitting.current || isSubmitting) return;
    submitting.current = true;
    void handleSubmit(
      isEditMode ? handleUpdateReview : handleUploadAndCreateReview
    )().finally(() => {
      submitting.current = false;
    });
  };
  const reviewHeaderActions: HeaderAction[] = [
    ...(isEditMode
      ? ([
          {
            icon: "camera-outline",
            onPress: () => {
              dispatchFlow({ type: "startChangingPhoto" });
            },
            accessibilityLabel: "Change review photo",
          },
        ] satisfies HeaderAction[])
      : []),
    ...(flow.questionIndex < REVIEW_QUESTIONS.length - 1
      ? [
          {
            icon: "chevron-forward",
            onPress: nextStep,
            accessibilityLabel: "Next step",
            disabled: isTransitioning || currentStepIncomplete,
          } satisfies HeaderAction,
        ]
      : [
          {
            icon: "close-outline",
            onPress: confirmDiscardReview,
            accessibilityLabel: isEditMode
              ? "Cancel editing review"
              : "Quit review",
          } satisfies HeaderAction,
          {
            label: isEditMode ? "Save" : "Post",
            onPress: submitReview,
            accessibilityLabel: isEditMode ? "Save review" : "Post review",
            disabled:
              !isEditMode &&
              (!watchedValues.comment ||
                watchedValues.comment.trim().length === 0),
          } satisfies HeaderAction,
        ]),
  ];

  const returnToPhotoPreview = () => {
    dispatchFlow({ type: "showPhotoPreview" });
  };

  const continueFromPhotoPreview = () => {
    dispatchFlow({ type: "continueFromPhotoPreview" });
  };

  const returnToCamera = () => {
    setPhoto(null);
    setPhotoDimensions(null);
    dispatchFlow({ type: "returnToCamera" });
  };

  return (
    <>
      <TouchableWithoutFeedback
        onPress={Keyboard.dismiss}
        disabled={isReviewing && currentQuestionTitle === "Preview"}
      >
        {isEditMode && !isReviewing && !isChangingPhoto ? (
          <View style={styles.editLoadingContainer}>
            <ActivityIndicator size="large" color={colors.accent} />
            <AppText variant="bodyStrong" tone="secondary">
              Loading review...
            </AppText>
          </View>
        ) : !isReviewing && !isPhotoPreviewing ? (
          <CameraComponent
            openLibraryRequest={isChangingPhoto ? undefined : libraryRequest}
            title={isChangingPhoto ? "Change Photo" : "Capture"}
            closeAccessibilityLabel={
              isChangingPhoto ? "Keep current review photo" : "Discard review"
            }
            closeIcon="close-outline"
            onClose={
              isChangingPhoto
                ? () => {
                    dispatchFlow({ type: "cancelChangingPhoto" });
                  }
                : goBack
            }
            headerBelow={
              !isChangingPhoto ? (
                <View style={styles.stepHeaderMeta}>
                  <AppText
                    variant="eyebrow"
                    tone="onImage"
                    style={styles.subtitle}
                  >
                    Step 1 of {REVIEW_STEP_TOTAL}
                  </AppText>
                  <View style={styles.progressBar}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${(1 / REVIEW_STEP_TOTAL) * 100}%` },
                      ]}
                    />
                  </View>
                </View>
              ) : undefined
            }
            onCapture={(captured) => {
              setPhoto(captured.uri);
              setPhotoDimensions({
                width: captured.width,
                height: captured.height,
              });
              setPhotoChanged(isEditMode);
              dispatchFlow({ type: "showPhotoPreview" });
              setIsSubmitting(false);
              setSubmissionMessage("");
            }}
          />
        ) : isPhotoPreviewing ? (
          <View style={styles.photoPreviewScreen}>
            <AppHeader
              variant="large"
              title="Preview"
              onBack={returnToCamera}
              below={
                <View style={styles.stepHeaderMeta}>
                  <AppText
                    variant="eyebrow"
                    tone="onImage"
                    style={styles.subtitle}
                  >
                    Step 2 of {REVIEW_STEP_TOTAL}
                  </AppText>
                  <View style={styles.progressBar}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${(2 / REVIEW_STEP_TOTAL) * 100}%` },
                      ]}
                    />
                  </View>
                </View>
              }
              actions={[
                {
                  icon: "chevron-forward",
                  onPress: continueFromPhotoPreview,
                  accessibilityLabel: "Continue with photo",
                },
              ]}
            />
            <View
              style={styles.photoPreviewContent}
              onLayout={({ nativeEvent: { layout } }) => {
                if (
                  layout.width !== photoPreviewBounds?.width ||
                  layout.height !== photoPreviewBounds?.height
                ) {
                  setPhotoPreviewBounds({
                    width: layout.width,
                    height: layout.height,
                  });
                }
              }}
            >
              {photo ? (
                <View
                  style={[
                    styles.photoPreviewFrame,
                    photoPreviewFrameSize ?? styles.photoPreviewFrameFallback,
                  ]}
                >
                  <ExpoImage
                    source={{ uri: photo }}
                    style={styles.photoPreviewImage}
                    contentFit="contain"
                    onLoad={({ source }) => {
                      if (
                        !photoDimensions &&
                        source.width > 0 &&
                        source.height > 0
                      ) {
                        setPhotoDimensions({
                          width: source.width,
                          height: source.height,
                        });
                      }
                    }}
                  />
                </View>
              ) : null}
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
                <View style={styles.navLeft} />
                <Pressable
                  onPress={confirmDiscardReview}
                  style={styles.footerClose}
                  accessibilityLabel={
                    isEditMode ? "Cancel editing review" : "Quit review"
                  }
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="close-outline"
                    size={22}
                    color={colors.text}
                  />
                </Pressable>
                <View style={styles.navRight} />
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.container}>
            {!isSubmitting && (
              <AppHeader
                variant="large"
                title={currentQuestionTitle}
                actions={reviewHeaderActions}
                leading={
                  currentQuestionTitle === "Preview"
                    ? {
                        icon: "chevron-back",
                        onPress: prevStep,
                        accessibilityLabel: "Back",
                        disabled: isTransitioning,
                      }
                    : undefined
                }
                onBack={
                  currentQuestionTitle === "Preview"
                    ? undefined
                    : flow.questionIndex > 0
                      ? prevStep
                      : returnToPhotoPreview
                }
                below={
                  currentQuestionTitle === "Preview" ? (
                    <View style={styles.stepHeaderMeta}>
                      <AppText
                        variant="eyebrow"
                        tone="onImage"
                        style={styles.subtitle}
                      >
                        Step {getReviewStepNumber(flow.questionIndex)} of{" "}
                        {REVIEW_STEP_TOTAL}
                      </AppText>
                      <View style={styles.progressBar}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${(getReviewStepNumber(flow.questionIndex) / REVIEW_STEP_TOTAL) * 100}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ) : (
                    <View style={styles.stepHeaderMeta}>
                      <AppText
                        variant="eyebrow"
                        tone="onImage"
                        style={styles.subtitle}
                      >
                        Step {getReviewStepNumber(flow.questionIndex)} of{" "}
                        {REVIEW_STEP_TOTAL}
                      </AppText>
                      <View style={styles.progressBar}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${(getReviewStepNumber(flow.questionIndex) / REVIEW_STEP_TOTAL) * 100}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  )
                }
              />
            )}

            <Animated.View
              style={[
                styles.content,
                currentQuestionTitle === "Preview" && styles.previewContent,
                currentQuestionTitle === "Where was this served?" &&
                  styles.locationContent,
                animatedStyle,
              ]}
            >
              {(optionsError || submitError) && (
                <View style={styles.inlineError}>
                  <AppText
                    variant="caption"
                    tone="danger"
                    style={styles.inlineErrorText}
                  >
                    {submitError || optionsError}
                  </AppText>
                  <TouchableOpacity
                    onPress={
                      submitError
                        ? () => setSubmitError(null)
                        : retryLoadOptions
                    }
                  >
                    <AppText
                      variant="caption"
                      tone="danger"
                      style={styles.inlineErrorAction}
                    >
                      {submitError ? "Dismiss" : "Retry"}
                    </AppText>
                  </TouchableOpacity>
                </View>
              )}

              {currentQuestionTitle === "Preview" ? (
                <ReviewPreview
                  values={watchedValues}
                  spirits={spirits}
                  types={types}
                  photo={photo}
                  profile={profile}
                  isSubmitting={isSubmitting}
                  submissionMessage={submissionMessage}
                  mentions={captionMentions}
                />
              ) : (
                renderCurrentQuestion()
              )}
            </Animated.View>

            {!isSubmitting && currentQuestionTitle !== "Preview" && (
              <View
                style={[
                  styles.footer,
                  {
                    paddingBottom: Math.max(insets.bottom, 10) + 6,
                    minHeight: 70 + Math.max(insets.bottom, 10),
                  },
                ]}
              >
                <Animated.View style={styles.navigation}>
                  <View style={styles.navLeft} />
                  <Pressable
                    onPress={confirmDiscardReview}
                    style={styles.footerClose}
                    accessibilityLabel={
                      isEditMode ? "Cancel editing review" : "Quit review"
                    }
                    accessibilityRole="button"
                    disabled={isTransitioning}
                  >
                    <Ionicons
                      name="close-outline"
                      size={22}
                      color={colors.text}
                    />
                  </Pressable>

                  <View style={styles.navRight}>
                    <View />
                  </View>
                </Animated.View>
              </View>
            )}
          </View>
        )}
      </TouchableWithoutFeedback>
      {achievements.length > 0 && (
        <CelebrationModal
          achievements={achievements}
          member={
            profile
              ? { ...profile, passport_points: celebrationPassportPoints }
              : null
          }
          onClose={finishCelebration}
        />
      )}
    </>
  );
}

export default function ReviewScreen() {
  const { profile, loading } = useProfile();
  const { openMembership } = useMembership();
  const hasPrompted = React.useRef(false);

  // Focus-gated on purpose: once a member has opened the Review tab this
  // screen stays mounted in the background, so logout nulls `profile` while
  // it is not the screen the user is looking at. Only a visitor actually
  // focused on the Review tab (e.g. via deep link) should be offered
  // membership; the background case would push the sheet on top of the
  // logout navigation.
  useFocusEffect(
    useCallback(() => {
      if (!loading && !profile && !hasPrompted.current) {
        hasPrompted.current = true;
        openMembership("review");
      }
    }, [loading, openMembership, profile])
  );

  if (loading || !profile) return null;
  return <ReviewComposer />;
}

const useStyles = makeStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  editLoadingContainer: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: t.spacing.md,
    backgroundColor: t.colors.background,
  },
  stepHeaderMeta: {
    gap: t.spacing.sm,
  },
  subtitle: {
    color: t.colors.highlight,
  },
  inlineError: {
    backgroundColor: t.colors.dangerSubtle,
    borderRadius: t.radius.input,
    paddingVertical: t.spacing.sm + 2,
    paddingHorizontal: 14,
    marginHorizontal: t.spacing.lg,
    marginBottom: t.spacing.md,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: t.spacing.md,
  },
  inlineErrorText: {
    flexShrink: 1,
  },
  inlineErrorAction: {
    ...t.typography.label,
  },
  progressBar: {
    height: 4,
    backgroundColor: t.colors.ratingTrackOnInk,
    borderRadius: t.radius.pill,
    overflow: "hidden" as const,
  },
  progressFill: {
    height: "100%" as const,
    backgroundColor: t.colors.highlight,
    borderRadius: t.radius.pill,
  },
  content: {
    flex: 1,
    paddingHorizontal: t.spacing.xl - 4,
    paddingTop: t.spacing.xl - 4,
    overflow: "hidden" as const,
    justifyContent: "flex-start" as const,
    alignItems: "stretch" as const,
  },
  previewContent: {
    paddingHorizontal: t.spacing.md,
    paddingTop: t.spacing.sm + 2,
  },
  locationContent: {
    paddingTop: t.spacing.xl - 4,
  },
  typeStepScroller: {
    flex: 1,
  },
  typeStepContent: {
    flexGrow: 1,
    paddingBottom: t.spacing.xxl,
  },
  footer: {
    paddingHorizontal: t.spacing.xl - 4,
    paddingTop: t.spacing.sm + 2,
    justifyContent: "center" as const,
  },
  navigation: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
  },
  navLeft: {
    flex: 1,
    alignItems: "flex-start" as const,
  },
  navRight: {
    flex: 1,
    alignItems: "flex-end" as const,
  },
  footerClose: {
    width: 48,
    height: 48,
    borderRadius: t.radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.surfaceSunken,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  previewContainer: {
    flex: 1,
    width: "100%" as const,
  },
  photoPreviewScreen: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  photoPreviewContent: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    padding: t.spacing.xl,
  },
  photoPreviewFrame: {
    maxWidth: "100%" as const,
    maxHeight: "100%" as const,
    overflow: "hidden" as const,
    borderRadius: t.radius.card,
    borderCurve: "continuous" as const,
  },
  photoPreviewFrameFallback: {
    width: "100%" as const,
    height: "100%" as const,
  },
  photoPreviewImage: {
    width: "100%" as const,
    height: "100%" as const,
    borderRadius: t.radius.card,
    borderCurve: "continuous" as const,
  },
  previewWrapper: {
    width: "100%" as const,
    alignSelf: "center" as const,
  },
  previewScrollContent: {
    flexGrow: 1,
    justifyContent: "center" as const,
    paddingBottom: t.spacing.xl,
  },
  captionInputContainer: {
    backgroundColor: t.colors.background,
    borderRadius: t.radius.input,
    marginTop: t.spacing.md,
  },
  captionInput: {
    ...t.typography.input,
    minHeight: 100,
    paddingHorizontal: t.spacing.md,
    paddingVertical: t.spacing.sm,
    borderRadius: t.radius.input,
    backgroundColor: t.colors.surfaceSunken,
    borderWidth: 1,
    borderColor: t.colors.border,
    color: t.colors.inputText,
    textAlignVertical: "top" as const,
  },
  characterCount: {
    textAlign: "right" as const,
    marginTop: t.spacing.xs,
  },
  submitLoadingContainer: {
    flex: 1,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    paddingHorizontal: 40,
  },
  submitLoadingText: {
    marginTop: t.spacing.xl - 4,
    textAlign: "center" as const,
  },
}));
