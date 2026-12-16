import type { Profile } from "@/types/types";
import { TTC_WEB_ORIGIN } from "@/utils/shareUrls";

export function publicProfileUrl(
  profile: Pick<Profile, "username" | "is_public" | "deleted"> | null
) {
  if (
    !profile?.is_public ||
    profile.deleted ||
    !profile.username?.trim() ||
    /^\.{1,2}$|[/?#]/.test(profile.username)
  )
    return null;
  return `${TTC_WEB_ORIGIN.replace(/\/$/, "")}/u/${encodeURIComponent(profile.username)}`;
}
