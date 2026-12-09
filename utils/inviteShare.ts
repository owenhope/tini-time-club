import AnalyticService from "@/services/analyticsService";
import { markFeedPromptActed } from "@/services/feedVenueCardService";
import { Platform, Share } from "react-native";
import type { Profile } from "@/types/types";
import { TTC_WEB_ORIGIN } from "@/utils/shareUrls";
import { warn } from "@/utils/log";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";
import { supabase } from "@/utils/supabase";

type InviteProfile = Pick<Profile, "id" | "username" | "review_count"> | null;

const appUrl = () => TTC_WEB_ORIGIN.replace(/\/$/, "");

/** The club's landing page, tagged with who sent the invite. */
const inviteTargetUrl = (profile: InviteProfile) => {
  if (!profile?.id) return appUrl();
  const url = new URL(appUrl());
  url.searchParams.set("invite", profile.id);
  return url.toString();
};

const inviteText = (profile: InviteProfile) => {
  if (!profile?.username) {
    return "Join me on Tini Time Club.";
  }

  const reviewCount = profile.review_count ?? 0;
  const reviewText =
    reviewCount > 0
      ? ` I've logged ${reviewCount} Martini review${reviewCount === 1 ? "" : "s"}.`
      : "";
  return `Join me on Tini Time Club. I'm @${profile.username}.${reviewText}`;
};

const logInviteShare = async (
  channel: "sheet",
  outcome: "shared" | "dismissed",
  targetUrl: string
) => {
  if (outcome === "shared") void AnalyticService.capture("shared_app");
  try {
    const { error } = await supabase.rpc("log_invite_share", {
      p_channel: channel,
      p_outcome: outcome,
      p_target_url: targetUrl,
    });
    if (error) throw error;
    if (outcome === "shared") requestPassportReconciliation();
  } catch (error) {
    warn("Invite share analytics failed:", error);
  }
};

export const shareInviteViaSheet = async (profile: InviteProfile) => {
  const url = inviteTargetUrl(profile);
  const message = inviteText(profile);
  const content =
    Platform.OS === "ios"
      ? {
          title: "Tini Time Club",
          message,
          url,
        }
      : {
          title: "Tini Time Club",
          message: `${message}\n\n${url}`,
        };

  const result = await Share.share(content);
  const shared = result.action === Share.sharedAction;
  await logInviteShare("sheet", shared ? "shared" : "dismissed", url);
  // Any successful invite (feed card or Settings) rests the feed's invite card.
  if (shared) await markFeedPromptActed("invite_prompt");
  return shared;
};
