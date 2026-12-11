import { REVIEW_IMAGE_UPLOAD_OPTIONS } from "@/utils/reviewImage";
import {
  preparePhotoUpload,
  photoStorageError,
  PhotoUploadError,
} from "@/utils/photoUpload";

const mockManipulate = jest.fn();
const mockRender = jest.fn();
const mockSave = jest.fn();
const mockReleaseContext = jest.fn();
const mockReleaseImage = jest.fn();
const mockRead = jest.fn();
const mockSize = jest.fn();
jest.mock("expo-image-manipulator", () => ({
  ImageManipulator: {
    manipulate: (...args: unknown[]) => mockManipulate(...args),
  },
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("expo-file-system", () => ({
  File: class {
    size = mockSize();
    arrayBuffer = mockRead;
  },
}));

beforeEach(() => {
  jest.resetAllMocks();
  mockManipulate.mockReturnValue({
    renderAsync: mockRender,
    release: mockReleaseContext,
  });
  mockRender.mockResolvedValue({
    saveAsync: mockSave,
    release: mockReleaseImage,
  });
  mockSave.mockResolvedValue({ uri: "file:///photo.jpg" });
  mockSize.mockReturnValue(50);
  mockRead.mockResolvedValue(new ArrayBuffer(50));
});

it("keeps immutable signed review uploads", () => {
  expect(REVIEW_IMAGE_UPLOAD_OPTIONS).toEqual({
    cacheControl: "31536000",
    contentType: "image/jpeg",
    upsert: false,
  });
});

const buckets = [
  ["avatars", 512, 1048576],
  ["review_images", 1080, 3145728],
] as const;
it.each(buckets)(
  "bounds both axes when %s dimensions are missing and accepts the exact limit",
  async (bucket, edge, bytes) => {
    mockSize.mockReturnValue(bytes);
    mockRead.mockResolvedValue(new ArrayBuffer(bytes));
    expect(
      (await preparePhotoUpload(bucket, "file:///source")).byteLength
    ).toBe(bytes);
    expect(mockManipulate).toHaveBeenCalledWith("file:///source", {
      maxWidth: edge,
      maxHeight: edge,
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith({ format: "jpeg", compress: 0.7 });
    expect(mockReleaseImage).toHaveBeenCalledTimes(1);
    expect(mockReleaseContext).toHaveBeenCalledTimes(1);
  }
);

it.each(buckets)(
  "retries an oversized %s JPEG once from the same decoded image",
  async (bucket, _edge, bytes) => {
    mockSize.mockReturnValueOnce(bytes + 1);
    await expect(preparePhotoUpload(bucket, "source")).resolves.toHaveProperty(
      "byteLength",
      50
    );
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenNthCalledWith(2, {
      format: "jpeg",
      compress: 0.5,
    });
    expect(mockRender).toHaveBeenCalledTimes(1);
  }
);

it.each(buckets)(
  "rejects %s bytes over the limit even when file metadata underreports",
  async (bucket, _edge, bytes) => {
    mockRead.mockResolvedValue(new ArrayBuffer(bytes + 1));
    await expect(preparePhotoUpload(bucket, "source")).rejects.toThrow(
      "smaller photo"
    );
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(mockReleaseImage).toHaveBeenCalledTimes(1);
    expect(mockReleaseContext).toHaveBeenCalledTimes(1);
  }
);

it("does not upload empty files", async () => {
  mockRead.mockResolvedValue(new ArrayBuffer(0));
  await expect(preparePhotoUpload("avatars", "source")).rejects.toThrow(
    "read this photo"
  );
});

it("releases the context on a decoding error", async () => {
  mockRender.mockRejectedValue(new Error("decode failed"));
  await expect(preparePhotoUpload("avatars", "source")).rejects.toBeInstanceOf(
    PhotoUploadError
  );
  expect(mockReleaseContext).toHaveBeenCalledTimes(1);
  expect(mockRead).not.toHaveBeenCalled();
});

it("translates storage limits without hiding unrelated failures", () => {
  expect(photoStorageError("avatars", { statusCode: "413" })).toMatchObject({
    message: expect.stringContaining("1 MiB"),
  });
  expect(
    photoStorageError("review_images", { code: "EntityTooLarge" })
  ).toMatchObject({ message: expect.stringContaining("3 MiB") });
  expect(
    photoStorageError("review_images", {
      message: "mime type image/webp is not supported",
    })
  ).toMatchObject({ message: expect.stringContaining("JPEG or PNG") });
  const offline = new Error("offline");
  expect(photoStorageError("avatars", offline)).toBe(offline);
});
