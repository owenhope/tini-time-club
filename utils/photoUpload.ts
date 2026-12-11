import { File } from "expo-file-system";
import {
  ImageManipulator,
  SaveFormat,
  type ImageRef,
} from "expo-image-manipulator";
import { Platform } from "react-native";

const limits = {
  avatars: { edge: 512, mib: 1 },
  review_images: { edge: 1080, mib: 3 },
} as const;
type Bucket = keyof typeof limits;

export class PhotoUploadError extends Error {}

const tooLarge = (bucket: Bucket) =>
  new PhotoUploadError(
    `This photo is still too large after compression. Choose a smaller photo (up to ${limits[bucket].mib} MiB).`
  );

export function photoStorageError(bucket: Bucket, error: unknown): unknown {
  if (!error || typeof error !== "object") return error;
  const { status, statusCode, code, message } = error as Record<
    string,
    unknown
  >;
  if (
    Number(statusCode ?? status) === 413 ||
    code === "EntityTooLarge" ||
    /exceeded the maximum allowed size|payload too large/i.test(String(message))
  )
    return tooLarge(bucket);
  if (
    Number(statusCode ?? status) === 415 ||
    code === "InvalidMimeType" ||
    /mime type.*not supported/i.test(String(message))
  ) {
    return new PhotoUploadError("Choose a JPEG or PNG photo and try again.");
  }
  return error;
}

async function readEncodedPhoto(uri: string, maxBytes: number) {
  if (Platform.OS !== "web") {
    const file = new File(uri);
    if (file.size > maxBytes) return null;
    return file.arrayBuffer();
  }
  try {
    const response = await fetch(uri);
    if (!response.ok) throw new Error("Photo unavailable");
    return await response.arrayBuffer();
  } finally {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
  }
}

// Bound decoding even when camera or picker dimensions are missing.
// Both quality attempts use the same decoded source.
export async function preparePhotoUpload(
  bucket: Bucket,
  uri: string
): Promise<ArrayBuffer> {
  const { edge, mib } = limits[bucket];
  const maxBytes = mib * 1024 * 1024;
  try {
    const context = ImageManipulator.manipulate(uri, {
      maxWidth: edge,
      maxHeight: edge,
    });
    let image: ImageRef | undefined;
    try {
      image = await context.renderAsync();
      for (const compress of [0.7, 0.5]) {
        const output = await image.saveAsync({
          format: SaveFormat.JPEG,
          compress,
        });
        const bytes = await readEncodedPhoto(output.uri, maxBytes);
        if (!bytes) continue;
        if (!bytes.byteLength) throw new Error("Empty photo");
        if (bytes.byteLength <= maxBytes) return bytes;
      }
    } finally {
      image?.release();
      context.release();
    }
  } catch {
    throw new PhotoUploadError(
      "We couldn't read this photo. Choose another photo and try again."
    );
  }
  throw tooLarge(bucket);
}
