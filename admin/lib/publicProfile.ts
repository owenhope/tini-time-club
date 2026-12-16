import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const fetchPublicProfile = cache(async (username: string) => {
  const { data, error } = await supabaseAdmin()
    .from("profiles")
    .select("id,username,avatar_url,review_count")
    .eq("username", username)
    .eq("is_public", true)
    .eq("deleted", false)
    .maybeSingle();
  if (error) throw error;
  if (!data?.username) notFound();

  // Uploaded avatars use member IDs. The app's screenshot fixtures use usernames.
  const path: string | null = data.avatar_url;
  const memberUpload =
    path?.startsWith(`${data.id}/`) &&
    /^[^/]+\/[\w.-]+$/.test(path) &&
    !path.includes("..");
  const fixture =
    /^\w+$/.test(data.username) &&
    path === `screenshot_seed/avatars/${data.username}.jpg`;
  const avatarPath = memberUpload || fixture ? path : null;
  return {
    username: String(data.username),
    avatarPath,
    reviewCount: Number(data.review_count ?? 0),
  };
});

export async function fetchPublicAvatar(username: string) {
  const { avatarPath } = await fetchPublicProfile(username);
  if (!avatarPath) notFound();
  const { data } = await supabaseAdmin()
    .storage.from("avatars")
    .download(avatarPath);
  if (!data) notFound();
  return data;
}
