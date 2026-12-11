export const REVIEW_IMAGE_UPLOAD_OPTIONS = {
  cacheControl: "31536000",
  contentType: "image/jpeg",
  upsert: false,
} as const;

export interface ReviewImageSource {
  uri: string;
  width?: number;
  height?: number;
}
