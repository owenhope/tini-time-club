import { decode } from "base64-arraybuffer";
import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import { v4 as uuidv4 } from "uuid";
import type { ProfileContextValue } from "@/context/profile-context";
import type { Profile } from "@/types/types";
import { AvatarConflictError, isWriteRejected } from "@/utils/writeRejection";
import { reportError } from "@/utils/log";
import { supabase } from "@/utils/supabase";

async function removeUnusedAvatar(path: string) {
  try {
    const { error } = await supabase.storage.from("avatars").remove([path]);
    if (error) throw error;
  } catch (error) {
    // Cleanup must never turn a committed profile update into a failed save.
    reportError("Could not remove unused avatar", error);
  }
}

export async function saveAvatar({
  profile,
  uri,
  updateProfile,
  username,
}: {
  profile: Pick<Profile, "id" | "avatar_url">;
  uri: string;
  updateProfile: ProfileContextValue["updateProfile"];
  username?: string;
}) {
  const image = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 512 } }],
    { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
  );
  const path = `${profile.id}/avatar_${uuidv4()}.jpg`;
  const bytes = decode(await new File(image.uri).base64());
  const { error } = await supabase.storage.from("avatars").upload(path, bytes, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (error) throw error;

  const result = await updateProfile({
    avatar_url: path,
    ...(username === undefined ? {} : { username }),
  });
  if (result.error) {
    // A timeout or session change can happen after commit. Keep both files
    // unless the database explicitly rejected this unique upload's write.
    if (
      isWriteRejected(result.error) ||
      result.error instanceof AvatarConflictError
    ) {
      await removeUnusedAvatar(path);
    }
    throw result.error;
  }
  if (result.data?.id !== profile.id || result.data.avatar_url !== path) {
    throw new Error("Could not confirm the saved photo.");
  }
  const old = profile.avatar_url;
  if (old && old !== path && old.startsWith(`${profile.id}/`)) {
    await removeUnusedAvatar(old);
  }
}
