import AsyncStorage from "@react-native-async-storage/async-storage";
import { hydrateReviewImage } from "@/utils/hydrateReviewImage";
const mockCreateSignedUrls = jest.fn();
const mockCreateSignedUrl = jest.fn();

jest.mock("@react-native-async-storage/async-storage", () => ({
  getAllKeys: jest.fn().mockResolvedValue([]),
  multiGet: jest.fn(),
  multiRemove: jest.fn(),
  multiSet: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn(),
}));

jest.mock("@/utils/supabase", () => ({
  supabase: {
    storage: {
      from: () => ({
        createSignedUrls: mockCreateSignedUrls,
        createSignedUrl: mockCreateSignedUrl,
      }),
    },
  },
}));

jest.mock("@/utils/log", () => ({
  reportError: jest.fn(),
}));

import imageCache from "@/utils/imageCache";

describe("review image delivery", () => {
  it.each(["single", "batch"])(
    "retries %s signing after a transient failure",
    async (mode) => {
      const sign =
        mode === "single" ? mockCreateSignedUrl : mockCreateSignedUrls;
      sign
        .mockResolvedValueOnce(
          mode === "single"
            ? {
                data: null,
                error: { message: "Service unavailable", status: 503 },
              }
            : {
                data: [{ path: "retry.jpg", error: "Service unavailable" }],
                error: null,
              }
        )
        .mockResolvedValue({
          data:
            mode === "single"
              ? { signedUrl: "recovered" }
              : [{ path: "retry.jpg", signedUrl: "recovered" }],
          error: null,
        });
      const read = () =>
        mode === "single"
          ? imageCache.getReviewImageUrl("retry.jpg")
          : imageCache.getReviewImageUrls(["retry.jpg"]);
      await read();
      expect(await read()).toEqual(
        mode === "single" ? "recovered" : { "retry.jpg": "recovered" }
      );
    }
  );
  beforeEach(async () => {
    mockCreateSignedUrls.mockReset();
    mockCreateSignedUrl.mockReset();
    await imageCache.clearCache();
  });

  it.each(["single", "batch"])(
    "does not reuse %s signing results after clearing the cache",
    async (mode) => {
      let release!: (value: unknown) => void;
      const sign =
        mode === "single" ? mockCreateSignedUrl : mockCreateSignedUrls;
      const result = (url: string) => ({
        data:
          mode === "single"
            ? { signedUrl: url }
            : [{ path: "photo.jpg", signedUrl: url }],
        error: null,
      });
      sign
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              release = resolve;
            })
        )
        .mockResolvedValue(result("fresh"));
      const read = () =>
        mode === "single"
          ? imageCache.getReviewImageUrl("photo.jpg")
          : imageCache.getReviewImageUrls(["photo.jpg"]);
      const oldRead = read();
      await imageCache.clearCache();
      release(result("stale"));
      await oldRead;
      expect(await read()).toEqual(
        mode === "single" ? "fresh" : { "photo.jpg": "fresh" }
      );
      expect(sign).toHaveBeenCalledTimes(2);
    }
  );

  it.each(["single", "batch"])(
    "shows %s results before storage finishes and still clears queued writes on logout",
    async (mode) => {
      const write = jest.mocked(
        mode === "single" ? AsyncStorage.setItem : AsyncStorage.multiSet
      );
      let finish!: () => void;
      const blocked = new Promise<void>((resolve) => {
        finish = resolve;
      });
      write.mockReturnValueOnce(blocked);
      mockCreateSignedUrl.mockResolvedValue({ data: { signedUrl: "signed" } });
      mockCreateSignedUrls.mockResolvedValue({
        data: [{ path: "one", signedUrl: "signed" }],
      });
      let result: unknown;
      const read = (
        mode === "single"
          ? imageCache.getReviewImageUrl("one")
          : imageCache.getReviewImageUrls(["one"])
      ).then((value) => {
        result = value;
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
      const beforeWrite = result;
      const remove = jest.mocked(AsyncStorage.multiRemove);
      remove.mockClear();
      const clear = imageCache.clearCache();
      await new Promise<void>((resolve) => setImmediate(resolve));
      const removedEarly = remove.mock.calls.length;
      finish();
      await Promise.all([read, clear]);
      expect(beforeWrite).toEqual(
        mode === "single" ? "signed" : { one: "signed" }
      );
      expect(removedEarly).toBe(0);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(imageCache.getCacheStats().memoryEntries).toBe(0);
    }
  );

  it("shares a cold feed batch with Activity and a single read, then reuses all warm paths", async () => {
    const paths = Array.from({ length: 20 }, (_, i) => i + ".jpg");
    mockCreateSignedUrls.mockImplementation(async (requested: string[]) => ({
      data: requested.map((path) => ({ path, signedUrl: "signed:" + path })),
      error: null,
    }));
    for (let pass = 0; pass < 2; pass++) {
      const [feed, activity, detail] = await Promise.all([
        imageCache.getReviewImageUrls(paths),
        imageCache.getReviewImageUrls(paths.slice(0, 8)),
        imageCache.getReviewImageUrl(paths[0]),
      ]);
      expect(Object.keys(feed)).toHaveLength(20);
      expect(Object.keys(activity)).toHaveLength(8);
      expect(detail).toBe("signed:0.jpg");
      expect(mockCreateSignedUrls).toHaveBeenCalledTimes(1);
      expect(mockCreateSignedUrl).not.toHaveBeenCalled();
      expect(imageCache.getCacheStats().pendingRequests).toBe(0);
    }
  });

  it("joins a pending single read and signs only new paths across overlapping batches", async () => {
    mockCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "one" },
      error: null,
    });
    mockCreateSignedUrls.mockImplementation(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: path })),
      error: null,
    }));
    const [, first, second] = await Promise.all([
      imageCache.getReviewImageUrl("a"),
      imageCache.getReviewImageUrls(["a", "b", "b"]),
      imageCache.getReviewImageUrls(["b", "c"]),
    ]);
    expect(first).toEqual({ a: "one", b: "b" });
    expect(second).toEqual({ b: "b", c: "c" });
    expect(mockCreateSignedUrls.mock.calls).toEqual([
      [["b"], 7200],
      [["c"], 7200],
    ]);
  });

  it("discards joined work on logout without clearing the new session's in-flight batch", async () => {
    let finish!: (value: unknown) => void;
    let fresh!: (value: unknown) => void;
    mockCreateSignedUrls
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            fresh = resolve;
          })
      );
    const old = imageCache.getReviewImageUrls(["a"]);
    const joined = imageCache.getReviewImageUrls(["a"]);
    await imageCache.clearCache();
    const current = imageCache.getReviewImageUrls(["a"]);
    finish({ data: [{ path: "a", signedUrl: "old" }], error: null });
    expect(await Promise.all([old, joined])).toEqual([{}, {}]);
    const single = imageCache.getReviewImageUrl("a");
    fresh({ data: [{ path: "a", signedUrl: "new" }], error: null });
    expect(await current).toEqual({ a: "new" });
    expect(await single).toBe("new");
  });

  it("returns the signed object URL without a runtime transform", async () => {
    const path = `direct-delivery-${Date.now()}.jpg`;
    const signedUrl =
      "https://example.supabase.co/storage/v1/object/sign/review_images/direct.jpg?token=test";
    mockCreateSignedUrls.mockResolvedValue({
      data: [{ path, signedUrl }],
      error: null,
    });

    const result = await imageCache.getReviewImageUrls([path]);

    expect(result[path]).toBe(signedUrl);
    expect(result[path]).not.toContain("/render/image/");
    expect(result[path]).not.toContain("width=");
  });
});

it("keeps renewed signed URLs stable within a viewer and storage object", () => {
  const key = (path: string, viewer: string, token: string) =>
    hydrateReviewImage(
      path,
      { [path]: "https://example.test/image?token=" + token },
      viewer
    ).imageCacheKey;
  const cached = key("a.jpg", "one", "first");
  expect(cached).toBeTruthy();
  expect(key("a.jpg", "one", "next")).toEqual(cached);
  expect(key("b.jpg", "one", "next")).not.toEqual(cached);
  expect(key("a.jpg", "two", "next")).not.toEqual(cached);
  expect(hydrateReviewImage("a.jpg", {}, "one").imageCacheKey).toBeUndefined();
});
