import {
  pendingVenueSave,
  parseVenueJourney,
} from "@/services/venueSaveJourney";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { v4 as uuidv4 } from "uuid";
import { getInstallationId } from "@/services/installationIdentity";
import { logMetaAppEvent } from "@/services/metaAppEventsService";
import { log, warn } from "@/utils/log";
import { supabase } from "@/utils/supabase";
/**
 * Analytics facade.
 *
 * Product events cross one privacy-safe seam: callers name an allowlisted
 * event, while this module owns installation/session metadata, transport, and
 * failure isolation. Only validated venue-journey context is forwarded. Other properties are
 * deliberately neither logged nor sent to the analytics backend.
 */

export type AnalyticEventType =
  | "favorite_save_confirmation_shown"
  | "favorites_shortcut_opened"
  | "favorites_own_opened"
  | "favorites_other_opened"
  | "favorites_venue_opened"
  | "golden_glass_loaded"
  | "golden_glass_empty"
  | "golden_glass_load_failed"
  | "golden_glass_venue_selected"
  | "feed_venue_card_shown"
  | "feed_venue_card_opened"
  | "feed_review_prompt_shown"
  | "feed_review_prompt_opened"
  | "feed_past_drink_prompt_shown"
  | "feed_past_drink_prompt_opened"
  | "feed_invite_prompt_shown"
  | "feed_invite_prompt_opened"
  | "venue_viewed"
  | "venue_save_requested"
  | "venue_save_resumed"
  | "favorite_save_started"
  | "favorite_save_failed"
  | "screen_home"
  | "screen_discover"
  | "screen_profile"
  | "screen_passport"
  | "screen_settings"
  | "screen_favorite_location"
  | "screen_edit_profile"
  | "screen_notifications"
  | "screen_martini_index"
  | "screen_activity"
  | "screen_review"
  | "screen_review_share_preview"
  | "screen_golden_glass_info"
  | "screen_passport_info"
  | "screen_place_info"
  | "screen_delete_account"
  | "screen_terms"
  | "screen_venue"
  | "screen_member"
  | "screen_review_detail"
  | "screen_followers"
  | "screen_following"
  | "discover_map_open"
  | "discover_golden_glass_open"
  | "discover_members_open"
  | "map_search_selected"
  | "directory_search"
  | "index_filter"
  | "index_generate"
  | "favorite_saved"
  | "favorite_removed"
  | "profile_favorites_open"
  | "profile_regulars_open"
  | "login"
  | "create_account"
  | "shared_app"
  | "share_review"
  | "share_location"
  | "new_review"
  | "edit_review"
  | "like_review"
  | "like_comment"
  | "view_location"
  | "comment_on_review"
  | "follow_user"
  | "view_profile"
  | "change_avatar"
  | "report"
  | "delete_review"
  | "logout"
  | "activity_open"
  | "activity_notification_open"
  | "activity_follow_back"
  | "activity_page_load"
  | "activity_load_error"
  | "visitor_preview_started"
  | "membership_gate_opened"
  | "membership_gate_dismissed"
  | "membership_auth_started"
  | "auth_signed_in"
  | "onboarding_profile_opened"
  | "onboarding_profile_save_started"
  | "onboarding_profile_saved"
  | "onboarding_profile_save_failed"
  | "onboarding_profile_validation_failed"
  | "home_city_onboarding_save_started"
  | "home_city_onboarding_save_failed"
  | "onboarding_terms_opened"
  | "onboarding_terms_accept_started"
  | "onboarding_terms_accept_failed"
  | "onboarding_terms_decline_requested"
  | "onboarding_terms_declined"
  | "onboarding_terms_decline_failed"
  | "onboarding_quit_requested"
  | "onboarding_quit_completed"
  | "onboarding_quit_failed"
  | "onboarding_completed"
  | "home_city_onboarding_opened"
  | "home_city_profile_opened"
  | "home_city_permission_granted"
  | "home_city_permission_denied"
  | "home_city_detected"
  | "home_city_selected"
  | "home_city_onboarding_saved"
  | "home_city_profile_saved"
  | "home_city_removed"
  | "home_city_skipped"
  | "auth_unexpected_sign_out"
  | "auth_session_missing_at_launch"
  | "mention_suggestions_opened"
  | "mention_selected"
  | "mention_submitted";

const SESSION_ID = uuidv4();

const capture = async (
  event: AnalyticEventType,
  _properties?: Record<string, unknown>,
  accessToken?: string
): Promise<boolean> => {
  log(`[Analytics] ${event}`);
  try {
    try {
      logMetaAppEvent(event);
    } catch {
      warn("[Analytics] Meta delivery failed:", event);
    }
    const journey =
      parseVenueJourney(_properties) ??
      (event === "auth_signed_in" ||
      event.includes("onboarding") ||
      event.startsWith("home_city_")
        ? await pendingVenueSave().catch(() => null)
        : null);
    const { error } = await supabase.functions.invoke("app-events", {
      ...(accessToken
        ? { headers: { Authorization: `Bearer ${accessToken}` } }
        : {}),
      body: {
        id: uuidv4(),
        installationId: await getInstallationId(),
        sessionId: SESSION_ID,
        event,
        ...(journey ? { journey } : {}),
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? null,
        appEnvironment:
          Constants.expoConfig?.extra?.environment ?? "production",
      },
    });
    if (error) throw error;
    return true;
  } catch (error) {
    warn("[Analytics] Event delivery failed:", event, error);
    return false;
  }
};

const AnalyticService = {
  capture,
};

export default AnalyticService;
