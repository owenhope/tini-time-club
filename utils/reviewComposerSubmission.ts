import { isWriteRejected } from "@/utils/writeRejection";
import type { MentionSpan } from "@/types/types";
import type { ReviewUpdates } from "@/services/databaseService";
import type {
  PublishedReview,
  ReviewPublishDraft,
  ReviewPublishingStage,
} from "@/services/reviewPublishingService";

export interface ReviewComposerLocation {
  name: string;
  address: string;
  coordinates?: { latitude: number; longitude: number };
  place_id?: string;
  id?: string;
}

export interface ReviewComposerCreateDependencies {
  publishReview: (
    draft: ReviewPublishDraft,
    dependencies: {
      uploadImage: () => Promise<string | null>;
      removeImage: (imagePath: string) => Promise<void>;
      onStage?: (stage: ReviewPublishingStage) => void;
      onCleanupError?: (error: unknown) => void;
    }
  ) => Promise<PublishedReview>;
  uploadImage: () => Promise<string | null>;
  removeImage: (imagePath: string) => Promise<void>;
  onStage?: (stage: ReviewPublishingStage) => void;
  onCleanupError?: (error: unknown) => void;
}

export interface ReviewComposerCreateInput {
  location: ReviewComposerLocation;
  spiritId: string | number;
  typeId: string | number;
  taste: number;
  presentation: number;
  comment: string;
  mentions: MentionSpan[];
}

export const submitNewReview = (
  input: ReviewComposerCreateInput,
  dependencies: ReviewComposerCreateDependencies
): Promise<PublishedReview> =>
  dependencies.publishReview(
    {
      location: {
        id:
          input.location.id && !input.location.coordinates
            ? input.location.id
            : null,
        name: input.location.name,
        address: input.location.address,
        placeId: input.location.place_id,
        latitude: input.location.coordinates?.latitude,
        longitude: input.location.coordinates?.longitude,
      },
      spiritId: input.spiritId,
      typeId: input.typeId,
      taste: input.taste,
      presentation: input.presentation,
      comment: input.comment,
      mentions: input.mentions,
    },
    {
      uploadImage: dependencies.uploadImage,
      removeImage: dependencies.removeImage,
      onStage: dependencies.onStage,
      onCleanupError: dependencies.onCleanupError,
    }
  );

export interface ReviewComposerEditDependencies {
  uploadImage: () => Promise<string | null>;
  removeImage: (imagePath: string) => Promise<void>;
  resolveLocationId: () => Promise<string | number | null>;
  updateReview: (
    reviewId: string,
    updates: ReviewUpdates,
    userId: string,
    mentions: MentionSpan[] | null,
    expectedImagePath: string
  ) => Promise<unknown>;
}

export interface ReviewComposerEditInput {
  reviewId: string;
  userId: string;
  originalImagePath: string;
  photoChanged: boolean;
  spirit: string | number;
  type: string | number;
  taste: number;
  presentation: number;
  comment: string;
  mentions: MentionSpan[] | null;
}

export class ReviewPhotoConflictError extends Error {
  constructor(cause: unknown) {
    super(
      "The photo changed since you opened this review. Reopen it to edit the latest version.",
      { cause }
    );
  }
}

export interface ReviewComposerEditResult {
  locationId: string | number | null;
}

/**
 * Updates the review and compensates for a replacement image if the database
 * write fails. The caller owns UI state and analytics; this module owns the
 * ordered write/cleanup sequence.
 */
export async function submitEditedReview(
  input: ReviewComposerEditInput,
  dependencies: ReviewComposerEditDependencies
): Promise<ReviewComposerEditResult> {
  let uploadedImagePath: string | null = null;
  let writeStarted = false;
  let locationId: string | number | null;

  try {
    if (input.photoChanged) {
      uploadedImagePath = await dependencies.uploadImage();
      if (!uploadedImagePath) {
        throw new Error("Replacement image upload failed.");
      }
    }

    locationId = await dependencies.resolveLocationId();
    writeStarted = true;
    await dependencies.updateReview(
      input.reviewId,
      {
        image_url: uploadedImagePath || input.originalImagePath,
        location: locationId,
        spirit: input.spirit,
        type: input.type,
        taste: input.taste,
        presentation: input.presentation,
        comment: input.comment,
      },
      input.userId,
      input.mentions,
      input.originalImagePath
    );
  } catch (error) {
    if (uploadedImagePath && (!writeStarted || isWriteRejected(error))) {
      await dependencies.removeImage(uploadedImagePath);
    }
    if (
      writeStarted &&
      typeof error === "object" &&
      error &&
      "code" in error &&
      error.code === "PT409"
    )
      throw new ReviewPhotoConflictError(error);
    throw error;
  }

  // Once committed, failures removing the old image cannot undo the edit.
  if (uploadedImagePath && uploadedImagePath !== input.originalImagePath)
    await dependencies
      .removeImage(input.originalImagePath)
      .catch(() => undefined);
  return { locationId };
}
