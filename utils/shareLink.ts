import { Alert } from "react-native";
import { warn } from "@/utils/log";
import {
  copyShareText,
  instagramAppUrl,
  messageShareUrl,
  openShareUrl,
  whatsappShareUrl,
  type ShareDestination,
} from "@/utils/shareDestinations";

export async function shareLink(
  url: string,
  destination: ShareDestination,
  subject: "Location" | "Profile"
) {
  if (destination === "copy_link") {
    try {
      await copyShareText(url);
      Alert.alert("Link copied", `${subject} link copied to clipboard.`);
      return "copied";
    } catch (error) {
      warn(`${subject} link copy failed:`, error);
      Alert.alert("Copy failed", "The link could not be copied.");
      return "failed";
    }
  }

  if (destination === "message" || destination === "whatsapp") {
    const whatsapp = destination === "whatsapp";
    const opened = await openShareUrl(
      whatsapp ? whatsappShareUrl(url) : messageShareUrl(url),
      whatsapp ? "WhatsApp unavailable" : "Messages unavailable",
      whatsapp
        ? "WhatsApp does not appear to be installed on this device."
        : "Messages could not be opened on this device.",
      `${subject} share failed:`
    );
    return opened ? "opened" : "unavailable";
  }

  let copied = false;
  try {
    await copyShareText(url);
    copied = true;
  } catch (error) {
    warn("Instagram clipboard handoff failed:", error);
  }
  const opened = await openShareUrl(
    instagramAppUrl,
    "Instagram unavailable",
    "Instagram does not appear to be installed on this device.",
    "Instagram share failed:"
  );
  return opened ? (copied ? "opened_with_clipboard" : "opened") : "unavailable";
}
