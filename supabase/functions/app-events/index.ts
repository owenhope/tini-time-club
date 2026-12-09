/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />

import { parseVenueJourney } from "../_shared/venueJourney.ts";
import { createClient } from "@supabase/supabase-js";
import { createRateLimiter } from "../_shared/rateLimit.ts";

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_EVENTS = new Set([
  "favorite_save_confirmation_shown",
  "favorites_shortcut_opened",
  "favorites_own_opened",
  "favorites_other_opened",
  "favorites_venue_opened",

  "golden_glass_loaded",
  "golden_glass_empty",
  "golden_glass_load_failed",
  "golden_glass_venue_selected",
  "feed_venue_card_shown",
  "feed_venue_card_opened",
  "feed_review_prompt_shown",
  "feed_review_prompt_opened",
  "feed_past_drink_prompt_shown",
  "feed_past_drink_prompt_opened",
  "feed_invite_prompt_shown",
  "feed_invite_prompt_opened",
  "venue_viewed",
  "venue_save_requested",
  "venue_save_resumed",
  "favorite_save_started",
  "favorite_save_failed",
  "screen_home",
  "screen_discover",
  "screen_profile",
  "screen_passport",
  "screen_settings",
  "screen_favorite_location",
  "screen_edit_profile",
  "screen_notifications",
  "screen_martini_index",
  "screen_activity",
  "screen_review",
  "screen_review_share_preview",
  "screen_golden_glass_info",
  "screen_location_verification_info",
  "screen_passport_info",
  "screen_location_claim",
  "screen_place_info",
  "screen_delete_account",
  "screen_terms",
  "screen_venue",
  "screen_member",
  "screen_review_detail",
  "screen_followers",
  "screen_following",
  "discover_map_open",
  "discover_golden_glass_open",
  "discover_members_open",
  "map_search_selected",
  "directory_search",
  "index_filter",
  "index_generate",

  "favorite_saved",
  "favorite_removed",
  "profile_favorites_open",
  "profile_regulars_open",
  "login",
  "create_account",
  "shared_app",
  "share_review",
  "share_location",
  "new_review",
  "edit_review",
  "like_review",
  "like_comment",
  "view_location",
  "comment_on_review",
  "follow_user",
  "view_profile",
  "change_avatar",
  "report",
  "delete_review",
  "logout",
  "activity_open",
  "activity_notification_open",
  "activity_follow_back",
  "activity_page_load",
  "activity_load_error",
  "visitor_preview_started",
  "membership_gate_opened",
  "membership_gate_dismissed",
  "membership_auth_started",
  "auth_signed_in",
  "onboarding_profile_opened",
  "onboarding_profile_save_started",
  "onboarding_profile_saved",
  "onboarding_profile_save_failed",
  "onboarding_profile_validation_failed",
  "home_city_onboarding_save_started",
  "home_city_onboarding_save_failed",
  "onboarding_terms_opened",
  "onboarding_terms_accept_started",
  "onboarding_terms_accept_failed",
  "onboarding_terms_decline_requested",
  "onboarding_terms_declined",
  "onboarding_terms_decline_failed",
  "onboarding_quit_requested",
  "onboarding_quit_completed",
  "onboarding_quit_failed",
  "onboarding_completed",
  "home_city_onboarding_opened",
  "home_city_profile_opened",
  "home_city_permission_granted",
  "home_city_permission_denied",
  "home_city_detected",
  "home_city_selected",
  "home_city_onboarding_saved",
  "home_city_profile_saved",
  "home_city_removed",
  "home_city_skipped",
  "auth_unexpected_sign_out",
  "auth_session_missing_at_launch",
  "mention_suggestions_opened",
  "mention_selected",
  "mention_submitted",
]);
const isRateLimited = createRateLimiter({ limit: 120, windowMs: 60_000 });

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "content-type": "application/json" },
  });

const boundedText = (value: unknown, maxLength: number) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;

const bearerToken = (request: Request) => {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  return authorization.slice("Bearer ".length).trim() || null;
};

const getAdminClient = () => {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Product analytics is not configured");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  if (isRateLimited(request)) {
    return jsonResponse({ error: "Too many requests" }, 429);
  }

  const token = bearerToken(request);
  if (!token) return jsonResponse({ error: "Missing project credential" }, 401);

  try {
    const body = await request.json();
    const id = boundedText(body?.id, 36);
    const installationId = boundedText(body?.installationId, 36);
    const sessionId = boundedText(body?.sessionId, 36);
    let eventName = boundedText(body?.event, 64);
    if (
      !id ||
      !installationId ||
      !sessionId ||
      !eventName ||
      !UUID_PATTERN.test(id) ||
      !UUID_PATTERN.test(installationId) ||
      !UUID_PATTERN.test(sessionId) ||
      !ALLOWED_EVENTS.has(eventName)
    ) {
      return jsonResponse({ error: "Invalid analytics event" }, 400);
    }

    const journey = parseVenueJourney(body?.journey);
    if (body?.journey != null && !journey)
      return jsonResponse({ error: "Invalid venue journey" }, 400);
    const admin = getAdminClient();
    const { data: authData } = await admin.auth.getUser(token);
    let authSessionId: string | null = null;
    if (eventName === "auth_signed_in") {
      // Decode only after getUser has verified the token. Never trust a body
      // user ID, session ID, profile completeness, or editable user metadata.
      if (!authData.user)
        return jsonResponse({ error: "Authentication required" }, 401);
      try {
        const payload = token
          .split(".")[1]
          .replace(/-/g, "+")
          .replace(/_/g, "/");
        const claims = JSON.parse(
          atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))
        );
        authSessionId = claims.session_id;
      } catch {
        return jsonResponse({ error: "Invalid auth session" }, 401);
      }
      if (
        typeof authSessionId !== "string" ||
        !UUID_PATTERN.test(authSessionId)
      ) {
        return jsonResponse({ error: "Invalid auth session" }, 401);
      }
      const { data: classification, error: classificationError } =
        await admin.rpc("classify_app_auth_session", {
          p_user_id: authData.user.id,
          p_session_id: authSessionId,
        });
      if (classificationError) throw classificationError;
      if (
        !["auth_signup", "auth_login", "auth_unclassified"].includes(
          classification
        )
      ) {
        return jsonResponse({ error: "Invalid auth session" }, 401);
      }
      eventName = classification;
    }
    const requestedPlatform = boundedText(body?.platform, 16);
    const platform = ["ios", "android", "web"].includes(requestedPlatform ?? "")
      ? requestedPlatform!
      : "unknown";
    const { error } = await admin.from("app_analytics_events").insert({
      id,
      installation_id: installationId,
      session_id: sessionId,
      user_id: authData.user?.id ?? null,
      event_name: eventName,
      ...(journey
        ? {
            journey_id: journey.journeyId,
            venue_id: journey.venueId,
            journey_source: journey.journeySource,
          }
        : {}),
      ...(authSessionId ? { auth_session_id: authSessionId } : {}),
      platform,
      app_version: boundedText(body?.appVersion, 32),
      app_environment: boundedText(body?.appEnvironment, 32),
    });

    if (error && error.code !== "23505") throw error;
    return jsonResponse({ ok: true });
  } catch (error) {
    console.error("Product analytics event failed", error);
    return jsonResponse({ error: "Unable to record analytics event" }, 500);
  }
});
