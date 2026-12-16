import type { HeaderAction } from "@/components/nav/AppHeader";
import { useLinkShareMenu } from "@/hooks/useLinkShareMenu";
import type { Profile } from "@/types/types";
import { publicProfileUrl } from "@/utils/profileShare";
import { shareLink } from "@/utils/shareLink";

export function useProfileShareAction(profile: Profile | null): HeaderAction[] {
  const url = publicProfileUrl(profile);
  const onPress = useLinkShareMenu("profile", (destination) => {
    if (url) void shareLink(url, destination, "Profile");
  });
  return url
    ? [
        {
          icon: "paper-plane-outline",
          accessibilityLabel: "Share profile",
          onPress,
        },
      ]
    : [];
}
