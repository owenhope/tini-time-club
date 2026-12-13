import {
  preparePhotoUpload,
  PhotoUploadError,
  photoStorageError,
} from "@/utils/photoUpload";
import { REVIEW_IMAGE_UPLOAD_OPTIONS } from "@/utils/reviewImage";
import { supabase } from "@/utils/supabase";
import { reportError } from "@/utils/log";

export const uploadReviewImage = async (
  userId: string,
  photo: string | null
) => {
  try {
    if (!photo) {
      reportError("No photo to upload");
      return null;
    }

    const fileData = await preparePhotoUpload("review_images", photo);
    const randomFileName = `${Math.random().toString(36).substring(2, 15)}.jpg`;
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

export const removeReviewImage = async (imagePath: string) => {
  const { error } = await supabase.storage
    .from("review_images")
    .remove([imagePath]);
  if (error) reportError("Error removing review image:", error);
};

/** One picker selection, even when the camera overwrites the same local URI. */
export class ReviewPhotoSelection {
  private pending?: { member: string; path: string };

  constructor(
    private readonly uri: string,
    private readonly upload = uploadReviewImage,
    private readonly remove = removeReviewImage
  ) {}

  attempt(member: string) {
    // A later rejection cannot rule out a commit on an earlier attempt.
    let freshPath: string | null = null;
    return {
      uploadImage: async () => {
        if (this.pending?.member === member) return this.pending.path;
        freshPath = await this.upload(member, this.uri);
        if (freshPath) this.pending = { member, path: freshPath };
        return freshPath;
      },
      removeImage: async (path: string) => {
        if (path !== freshPath) return;
        if (this.pending?.path === path) this.pending = undefined;
        await this.remove(path);
      },
    };
  }
}
