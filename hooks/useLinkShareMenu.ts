import { useShareMenuSheet } from "@/components/share/shareMenuContext";
import {
  getShareDestinationActions,
  type ShareDestination,
} from "@/utils/shareDestinations";
import { useMembership } from "@/context/membership-context";

export function useLinkShareMenu(
  subject: "location" | "profile",
  share: (destination: ShareDestination) => void
) {
  const showShareMenu = useShareMenuSheet();
  const { requireMembership } = useMembership();
  return () => {
    if (
      !requireMembership(
        subject === "location" ? "share-location" : "share-profile"
      )
    )
      return;
    showShareMenu({
      title: `Share ${subject}`,
      actions: getShareDestinationActions().map((action) => ({
        label: action.label,
        destination: action.destination,
        icon:
          action.destination === "instagram_story" ||
          action.destination === "instagram_post"
            ? "logo-instagram"
            : action.destination === "whatsapp"
              ? "logo-whatsapp"
              : action.destination === "message"
                ? "chatbubble-ellipses-outline"
                : "link-outline",
        onPress: () => share(action.destination),
      })),
    });
  };
}
