import { saveAvatar } from "@/services/avatarService";
import { AvatarConflictError } from "@/utils/writeRejection";

const mockUpload = jest.fn();
const mockRemove = jest.fn();
jest.mock("@/utils/supabase", () => ({
  supabase: {
    storage: { from: () => ({ upload: mockUpload, remove: mockRemove }) },
  },
}));
jest.mock("@/utils/log", () => ({ reportError: jest.fn() }));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: async () => ({ uri: "file:///avatar.jpg" }),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("expo-file-system", () => ({
  File: class {
    async base64() {
      return "AQ==";
    }
  },
}));
jest.mock("uuid", () => ({ v4: () => "new" }));

const previous = "member/avatar_old.jpg";
const next = "member/avatar_new.jpg";
const profile = { id: "member", avatar_url: previous };
const updateProfile = jest.fn();
const input = { profile, updateProfile, uri: "file:///photo.jpg" };
beforeEach(() => {
  jest.resetAllMocks();
  mockUpload.mockResolvedValue({ error: null });
  mockRemove.mockResolvedValue({ error: null });
  updateProfile.mockResolvedValue({ data: { id: "member", avatar_url: next } });
});

it("saves the onboarding username and photo together before removing the old object", async () => {
  await saveAvatar({ ...input, username: "new_member" });
  expect(mockUpload).toHaveBeenCalledWith(next, expect.anything(), {
    contentType: "image/jpeg",
    upsert: false,
  });
  expect(updateProfile).toHaveBeenCalledWith({
    username: "new_member",
    avatar_url: next,
  });
  expect(mockRemove).toHaveBeenCalledTimes(1);
  expect(mockRemove).toHaveBeenCalledWith([previous]);
  expect(mockRemove.mock.invocationCallOrder[0]).toBeGreaterThan(
    updateProfile.mock.invocationCallOrder[0]
  );
});

it("leaves an existing photo alone when upload fails", async () => {
  mockUpload.mockResolvedValueOnce({ error: new Error("upload failed") });
  await expect(saveAvatar(input)).rejects.toThrow("upload failed");
  expect(updateProfile).not.toHaveBeenCalled();
  expect(mockRemove).not.toHaveBeenCalled();
});

it.each([{ code: "23505" }, new AvatarConflictError()])(
  "cleans up only the rejected upload on %p",
  async (error) => {
    updateProfile.mockResolvedValueOnce({ error });
    await expect(saveAvatar(input)).rejects.toBe(error);
    expect(mockRemove.mock.calls).toEqual([[[next]]]);
  }
);

it.each([
  { error: new Error("timeout") },
  { error: "Profile session changed" },
  {},
  { data: profile },
  { data: { id: "other", avatar_url: next } },
])("keeps both objects on an unconfirmed write %p", async (result) => {
  updateProfile.mockResolvedValueOnce(result);
  await expect(saveAvatar(input)).rejects.toBeDefined();
  expect(mockRemove).not.toHaveBeenCalled();
});

it("keeps both files if the write throws after the server commits", async () => {
  updateProfile.mockRejectedValueOnce(new Error("interrupted"));
  await expect(saveAvatar(input)).rejects.toThrow("interrupted");
  expect(mockRemove).not.toHaveBeenCalled();
});

it("does not undo a saved avatar on a thrown cleanup failure", async () => {
  mockRemove.mockRejectedValueOnce(new Error("offline"));
  await expect(saveAvatar(input)).resolves.toBeUndefined();
  expect(mockRemove.mock.calls).toEqual([[[previous]]]);
});

it("preserves the write error if cleanup also fails", async () => {
  const error = { code: "42501" };
  updateProfile.mockResolvedValueOnce({ error });
  mockRemove.mockResolvedValueOnce({ error: new Error("offline") });
  await expect(saveAvatar(input)).rejects.toBe(error);
  expect(mockRemove).toHaveBeenCalledWith([next]);
});

it.each([null, "other/avatar.jpg", next])(
  "skips cleanup for an unsafe or absent previous path %p",
  async (avatar_url) => {
    await saveAvatar({ ...input, profile: { ...profile, avatar_url } });
    expect(updateProfile).toHaveBeenCalledWith({ avatar_url: next });
    expect(mockRemove).not.toHaveBeenCalled();
  }
);
