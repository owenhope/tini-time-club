"use server";

import { recordAdminUsage } from "@/lib/adminUsage";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GUIDE_TAG } from "@/lib/publishedMartiniGuides";
import { revalidatePath, updateTag } from "next/cache";
import { toAdminDataError } from "@/lib/dataErrors";
import { checkBotId } from "botid/server";
import {
  SESSION_COOKIE,
  createSessionToken,
  timingSafeEqual,
  verifySessionToken,
} from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  buildAdminNotificationRows,
  chunkNotificationRows,
  NOTIFICATION_BATCH_SIZE,
  parseBroadcastId,
} from "@/lib/notificationBroadcast";

/**
 * Server actions are registered app-wide, not per-route, so a POST carrying a
 * known action id against one of the public share pages bypasses the /admin
 * proxy matcher entirely. Every action that touches data re-asserts the
 * operator session itself instead of trusting the route guard.
 */
async function requireAdminSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await verifySessionToken(token))) redirect("/admin/login");
}

export async function login(formData: FormData) {
  // Scripted guessing is stopped before the password is even compared; the
  // delay below only slows a human. Verification errors fail closed.
  const verification = await checkBotId().catch(() => null);
  if (!verification || verification.isBot) {
    redirect("/admin/login?error=1");
  }

  const password = formData.get("password");
  const expected = process.env.ADMIN_PASSWORD;
  if (
    typeof password !== "string" ||
    !expected ||
    !(await timingSafeEqual(password, expected))
  ) {
    // Blunt but effective brute-force damper for a single-operator tool.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    redirect("/admin/login?error=1");
  }

  const { token, expiresAt } = await createSessionToken();
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  redirect("/admin");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}

export async function setVerified(profileId: string, verified: boolean) {
  await requireAdminSession();
  const { error } = await supabaseAdmin()
    .from("profiles")
    .update({ is_verified: verified })
    .eq("id", profileId);
  if (error) throw toAdminDataError(error, "update profile verification");
  await recordAdminUsage("action_member_verified");
  revalidatePath(`/admin/users/${profileId}`);
  revalidatePath("/admin/users");
}

/**
 * Send a notification to one member or everyone. Inserting into
 * `notifications` is the whole delivery mechanism: the push edge function
 * fires off each insert, handles Expo batching/receipts, and the row also
 * appears in the member's in-app notification list.
 */
export async function sendNotification(formData: FormData) {
  await requireAdminSession();
  const body = String(formData.get("body") ?? "").trim();
  const audience = String(formData.get("audience") ?? "");
  const url = String(formData.get("url") ?? "").trim();

  if (!body || body.length > 180) {
    redirect("/admin/notifications?error=body");
  }
  if (url && !url.startsWith("/")) {
    redirect("/admin/notifications?error=url");
  }

  const broadcastId = parseBroadcastId(formData.get("broadcast_id"));
  if (!broadcastId) redirect("/admin/notifications?error=body");

  const admin = supabaseAdmin();
  let sent = 0;

  const insertRows = async (userIds: string[]) => {
    const rows = buildAdminNotificationRows(userIds, {
      body,
      ...(url ? { url } : {}),
      broadcastId,
    });
    for (const batch of chunkNotificationRows(rows)) {
      const { error } = await admin
        .from("notifications")
        .upsert(batch, { onConflict: "event_key", ignoreDuplicates: true });
      if (error) throw toAdminDataError(error, "send notification");
      sent += batch.length;
    }
  };

  if (audience === "all") {
    for (let offset = 0; ; offset += NOTIFICATION_BATCH_SIZE) {
      const { data, error } = await admin
        .from("profiles")
        .select("id")
        .eq("deleted", false)
        .order("id", { ascending: true })
        .range(offset, offset + NOTIFICATION_BATCH_SIZE - 1);
      if (error) throw toAdminDataError(error, "load notification audience");
      const userIds = (data ?? []).map((profile) => profile.id);
      if (userIds.length === 0) break;
      await insertRows(userIds);
      if (userIds.length < NOTIFICATION_BATCH_SIZE) break;
    }
  } else {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        audience
      )
    ) {
      redirect("/admin/notifications?error=audience");
    }
    const { data: member, error } = await admin
      .from("profiles")
      .select("id")
      .eq("id", audience)
      .eq("deleted", false)
      .maybeSingle();
    if (error) throw toAdminDataError(error, "load notification audience");
    if (!member) redirect("/admin/notifications?error=audience");
    await insertRows([member.id]);
  }

  if (sent === 0) redirect("/admin/notifications?error=audience");
  await recordAdminUsage("action_notification_sent");

  revalidatePath("/admin/notifications");
  // The id in the URL remounts the composer, so the next message gets a
  // fresh broadcast id; a failed send keeps the form and its id for retry.
  redirect(`/admin/notifications?sent=${sent}&broadcast=${broadcastId}`);
}

export async function setDeleted(profileId: string, deleted: boolean) {
  await requireAdminSession();
  const { error } = await supabaseAdmin()
    .from("profiles")
    .update({
      deleted,
      deleted_at: deleted ? new Date().toISOString() : null,
    })
    .eq("id", profileId);
  if (error) throw toAdminDataError(error, "update profile deletion");
  await recordAdminUsage("action_member_deleted");
  revalidatePath(`/admin/users/${profileId}`);
  revalidatePath("/admin/users");
}

export async function setReviewActive(reviewId: string, active: boolean) {
  await requireAdminSession();
  if (!/^\d+$/.test(reviewId)) throw new Error("Invalid review id");

  const { data, error } = await supabaseAdmin()
    .from("reviews")
    .update({ state: active ? 1 : 3 })
    .eq("id", reviewId)
    .select("user_id")
    .maybeSingle();
  if (error) throw toAdminDataError(error, "update review status");
  if (!data) throw new Error("Review not found");
  await recordAdminUsage("action_review_status");

  revalidatePath(`/admin/reviews/${reviewId}`);
  revalidatePath("/admin/reviews");
  revalidatePath(`/admin/users/${data.user_id}`);
  revalidatePath("/admin/users");
  revalidatePath("/admin");
  revalidatePath("/admin/analytics");
  revalidatePath("/admin/places");
}

const REPORT_STATUSES = ["reviewed", "dismissed"] as const;

export async function setReportStatus(
  reportId: string,
  status: (typeof REPORT_STATUSES)[number]
) {
  await requireAdminSession();
  if (!REPORT_STATUSES.includes(status))
    throw new Error("Invalid report status");

  const { error } = await supabaseAdmin()
    .from("reports")
    .update({ status })
    .eq("id", reportId);
  if (error) throw toAdminDataError(error, "update report status");
  await recordAdminUsage("action_report_status");

  revalidatePath("/admin/reports");
}

export async function deleteReportedContentAndResolve(reportId: string) {
  await requireAdminSession();
  const admin = supabaseAdmin();
  const { data: report, error: reportError } = await admin
    .from("reports")
    .select("content_type,review_id,comment_id")
    .eq("id", reportId)
    .maybeSingle();
  if (reportError) throw toAdminDataError(reportError, "load report content");
  if (!report) throw new Error("Report not found");

  const contentType =
    report.content_type ?? (report.comment_id ? "comment" : "review");
  if (contentType === "comment" && report.comment_id) {
    const { error: resolveRelatedError } = await admin
      .from("reports")
      .update({ status: "resolved" })
      .eq("comment_id", report.comment_id);
    if (resolveRelatedError)
      throw toAdminDataError(
        resolveRelatedError,
        "resolve related comment reports"
      );

    const { error } = await admin
      .from("comments")
      .delete()
      .eq("id", report.comment_id);
    if (error) throw toAdminDataError(error, "delete reported comment");
  } else if (contentType === "review" && report.review_id) {
    const { error: resolveRelatedError } = await admin
      .from("reports")
      .update({ status: "resolved" })
      .eq("review_id", report.review_id);
    if (resolveRelatedError)
      throw toAdminDataError(
        resolveRelatedError,
        "resolve related review reports"
      );

    const { error } = await admin
      .from("reviews")
      .update({ state: 3 })
      .eq("id", report.review_id);
    if (error) throw toAdminDataError(error, "deactivate reported review");
  }

  const { error: resolveError } = await admin
    .from("reports")
    .update({ status: "resolved" })
    .eq("id", reportId);
  if (resolveError) throw toAdminDataError(resolveError, "resolve report");
  await recordAdminUsage("action_report_resolved");

  revalidatePath("/admin/reports");
  revalidatePath("/admin/reviews");
  revalidatePath("/admin/users");
  revalidatePath("/admin/places");
  revalidatePath("/admin/analytics");
  revalidatePath("/admin");
}

export async function updateLocation(locationId: string, formData: FormData) {
  await requireAdminSession();
  if (!/^\d+$/.test(locationId)) throw new Error("Invalid location id");

  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const placeId = String(formData.get("place_id") ?? "").trim();
  const neighborhood = String(formData.get("neighborhood") ?? "").trim();
  const eligible = String(formData.get("golden_glass_eligible") ?? "") === "on";
  const ineligibilityReason = String(
    formData.get("golden_glass_ineligibility_reason") ?? ""
  ).trim();
  const path = `/admin/places/${locationId}`;

  if (!name || name.length > 160) redirect(`${path}?error=name`);
  if (address.length > 300) redirect(`${path}?error=address`);
  if (placeId.length > 255) redirect(`${path}?error=placeId`);
  if (neighborhood.length > 120) redirect(`${path}?error=neighborhood`);
  if (!eligible && !ineligibilityReason) redirect(`${path}?error=eligibility`);
  if (ineligibilityReason.length > 500) redirect(`${path}?error=eligibility`);

  const { error } = await supabaseAdmin()
    .from("locations")
    .update({
      name,
      address: address || null,
      place_id: placeId || null,
      neighborhood: neighborhood || null,
      golden_glass_eligible: eligible,
      golden_glass_ineligibility_reason: eligible ? null : ineligibilityReason,
    })
    .eq("id", locationId);
  if (error?.code === "23505") redirect(`${path}?error=placeId`);
  if (error) throw toAdminDataError(error, "update location");
  updateTag(GUIDE_TAG);
  await recordAdminUsage("action_place_updated");

  revalidatePath(path);
  revalidatePath("/admin/places");
  revalidatePath("/admin");
  revalidatePath("/admin/analytics");
  redirect(`${path}?updated=1`);
}

const claimsPath = "/admin/claims";

export async function approveLocationClaim(claimId: string) {
  await requireAdminSession();
  const { data, error } = await supabaseAdmin().rpc("approve_location_claim", {
    p_claim_id: claimId,
  });
  if (error) throw toAdminDataError(error, "approve location claim");
  await recordAdminUsage("action_claim_approved");
  revalidatePath(claimsPath);
  revalidatePath(`/admin/claims/${claimId}`);
  revalidatePath("/admin/places");
  const locationId = (data as { locationId?: number } | null)?.locationId;
  if (locationId != null) revalidatePath(`/admin/places/${locationId}`);
  redirect(`${claimsPath}/${claimId}?updated=approved`);
}

export async function verifyLocationDirect(
  locationId: string,
  formData: FormData
) {
  await requireAdminSession();
  const reason = String(formData.get("reason") ?? "").trim();
  const path = `/admin/places/${locationId}`;
  if (!reason || reason.length > 1000) {
    redirect(`${path}?error=verificationReason`);
  }
  const { error } = await supabaseAdmin().rpc("admin_verify_location", {
    p_location_id: Number(locationId),
    p_reason: reason,
  });
  if (error) throw toAdminDataError(error, "verify location directly");
  await recordAdminUsage("action_place_verified");
  revalidatePath(claimsPath);
  revalidatePath(path);
  revalidatePath("/admin/places");
  revalidatePath("/admin");
  redirect(`${path}?updated=verified`);
}

export async function rejectLocationClaim(claimId: string, formData: FormData) {
  await requireAdminSession();
  const reason = String(formData.get("rejection_reason") ?? "").trim();
  const notes = String(formData.get("admin_notes") ?? "").trim();
  if (!reason || reason.length > 1000)
    redirect(`${claimsPath}/${claimId}?error=reason`);
  const { error } = await supabaseAdmin().rpc("reject_location_claim", {
    p_claim_id: claimId,
    p_rejection_reason: reason,
    p_admin_notes: notes || null,
  });
  if (error) throw toAdminDataError(error, "reject location claim");
  await recordAdminUsage("action_claim_rejected");
  revalidatePath(claimsPath);
  revalidatePath(`/admin/claims/${claimId}`);
  const { data: claim } = await supabaseAdmin()
    .from("location_claims")
    .select("location_id")
    .eq("id", claimId)
    .maybeSingle();
  if (claim?.location_id != null)
    revalidatePath(`/admin/places/${claim.location_id}`);
  redirect(`${claimsPath}/${claimId}?updated=rejected`);
}

export async function revokeLocationVerification(
  locationId: string,
  formData: FormData
) {
  await requireAdminSession();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) redirect(`/admin/claims?error=reason`);
  const { error } = await supabaseAdmin().rpc("revoke_location_verification", {
    p_location_id: Number(locationId),
    p_reason: reason,
  });
  if (error) throw toAdminDataError(error, "revoke location verification");
  await recordAdminUsage("action_verification_revoked");
  revalidatePath(claimsPath);
  revalidatePath(`/admin/places/${locationId}`);
  redirect(`${claimsPath}?updated=revoked`);
}

export async function restoreLocationVerification(
  locationId: string,
  formData: FormData
) {
  await requireAdminSession();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) redirect(`/admin/claims?error=reason`);
  const { error } = await supabaseAdmin().rpc("restore_location_verification", {
    p_location_id: Number(locationId),
    p_reason: reason,
  });
  if (error) throw toAdminDataError(error, "restore location verification");
  await recordAdminUsage("action_verification_restored");
  revalidatePath(claimsPath);
  revalidatePath(`/admin/places/${locationId}`);
  redirect(`${claimsPath}?updated=restored`);
}

export async function addLocationManager(
  locationId: string,
  formData: FormData
) {
  await requireAdminSession();
  const query = String(formData.get("profile_query") ?? "").trim();
  const path = `/admin/claims/${String(formData.get("claim_id") ?? "")}`;
  const { data, error } = await supabaseAdmin().rpc(
    "find_location_manager_profile",
    {
      p_query: query,
    }
  );
  if (error) throw toAdminDataError(error, "find manager profile");
  const matches = Array.isArray(data) ? data : [];
  if (matches.length !== 1 || typeof matches[0]?.id !== "string") {
    redirect(`${path}?error=manager`);
  }
  const result = await supabaseAdmin().rpc("add_location_manager", {
    p_location_id: Number(locationId),
    p_profile_id: matches[0].id,
  });
  if (result.error)
    throw toAdminDataError(result.error, "add location manager");
  await recordAdminUsage("action_manager_added");
  revalidatePath(path);
  redirect(`${path}?updated=manager-added`);
}

export async function removeLocationManager(
  managerId: string,
  formData: FormData
) {
  await requireAdminSession();
  const claimId = String(formData.get("claim_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const { error } = await supabaseAdmin().rpc("remove_location_manager", {
    p_manager_id: managerId,
    p_reason: reason || null,
  });
  if (error) throw toAdminDataError(error, "remove location manager");
  await recordAdminUsage("action_manager_removed");
  revalidatePath(`/admin/claims/${claimId}`);
  redirect(`/admin/claims/${claimId}?updated=manager-removed`);
}

export async function upsertRegion(formData: FormData) {
  await requireAdminSession();
  const id = String(formData.get("id") ?? "").trim();
  const returnTo = getRegionReturnPath(formData);
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const enabled = String(formData.get("enabled") ?? "") === "on";
  const displayOrder = Number(formData.get("display_order"));
  const numbers = ["center_lat", "center_lon", "catchment_radius_m"].map(
    (key) => Number(formData.get(key))
  );

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
    redirect(`${returnTo}?error=slug`);
  }
  if (!name || name.length > 100 || !Number.isInteger(displayOrder)) {
    redirect(`${returnTo}?error=fields`);
  }
  if (
    numbers.some((value) => !Number.isFinite(value)) ||
    Math.abs(numbers[0]) > 90 ||
    Math.abs(numbers[1]) > 180 ||
    numbers[2] <= 0 ||
    numbers[2] > 500_000
  ) {
    redirect(`${returnTo}?error=coordinates`);
  }

  const values = {
    slug,
    name,
    enabled,
    display_order: displayOrder,
    center_lat: numbers[0],
    center_lon: numbers[1],
    catchment_radius_m: numbers[2],
    updated_at: new Date().toISOString(),
  };
  const query = supabaseAdmin().from("regions");
  let savedId = id && /^\d+$/.test(id) ? id : "";
  const result = savedId
    ? await query.update(values).eq("id", savedId)
    : await query.insert(values).select("id").single();
  if (result.error) {
    if (result.error.code === "23505") redirect(`${returnTo}?error=slug`);
    throw toAdminDataError(result.error, "save region");
  }
  if (!savedId && result.data && "id" in result.data) {
    savedId = String(result.data.id);
  }

  let refreshFailed = false;
  const { error: refreshError } = await supabaseAdmin().rpc(
    "refresh_golden_glass_v1"
  );
  if (refreshError) {
    refreshFailed = true;
    console.error("[admin] Golden Glass refresh after region save failed", {
      message: refreshError.message,
    });
  }

  let eligibilityBlocked = false;
  if (!refreshFailed && enabled && savedId) {
    const { data: inspection, error: inspectionError } =
      await supabaseAdmin().rpc("get_golden_glass_inspection_v1", {
        p_region_id: Number(savedId),
      });
    if (inspectionError) {
      refreshFailed = true;
      console.error(
        "[admin] Golden Glass readiness check after region save failed",
        { message: inspectionError.message }
      );
    } else if ((inspection ?? []).length === 0) {
      const disableResult = await supabaseAdmin()
        .from("regions")
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq("id", savedId);
      if (disableResult.error)
        throw toAdminDataError(disableResult.error, "disable region");
      eligibilityBlocked = true;

      const { error: disabledRefreshError } = await supabaseAdmin().rpc(
        "refresh_golden_glass_v1"
      );
      if (disabledRefreshError) {
        refreshFailed = true;
        console.error(
          "[admin] Golden Glass refresh after readiness block failed",
          { message: disabledRefreshError.message }
        );
      }
    }
  }

  updateTag(GUIDE_TAG);
  await recordAdminUsage("action_region_saved");
  revalidatePath("/admin/places/regions");
  if (savedId) {
    revalidatePath(`/admin/places/golden-glass/regions/${savedId}`);
  }
  revalidatePath("/admin/places/golden-glass");
  const destination = savedId
    ? `/admin/places/golden-glass/regions/${savedId}`
    : returnTo;
  redirect(
    `${destination}?updated=1${refreshFailed ? "&refresh=failed" : ""}${
      eligibilityBlocked ? "&eligibility=blocked" : ""
    }`
  );
}

const getRegionReturnPath = (formData: FormData) => {
  const value = String(formData.get("return_to") ?? "").trim();
  return /^\/admin\/places\/regions(?:\/(?:new|\d+))?$/.test(value)
    ? value
    : "/admin/places/regions";
};

export async function refreshGoldenGlass() {
  await requireAdminSession();
  const { error } = await supabaseAdmin().rpc("refresh_golden_glass_v1");
  if (error) throw toAdminDataError(error, "refresh Golden Glass");
  updateTag(GUIDE_TAG);
  await recordAdminUsage("action_golden_glass_refreshed");
  revalidatePath("/admin/places/golden-glass");
  revalidatePath("/admin/places");
  redirect("/admin/places/golden-glass?refreshed=1");
}

export async function setBusinessInquiryHandled(formData: FormData) {
  await requireAdminSession();
  const inquiryId = String(formData.get("inquiry_id") ?? "").trim();
  const handled = String(formData.get("handled") ?? "") === "1";
  if (!inquiryId) redirect("/admin/inquiries");
  const { error } = await supabaseAdmin().rpc("mark_business_inquiry_handled", {
    p_inquiry_id: inquiryId,
    p_handled: handled,
  });
  if (error) throw toAdminDataError(error, "update business inquiry");
  await recordAdminUsage("action_inquiry_updated");
  revalidatePath("/admin/inquiries");
  redirect("/admin/inquiries?updated=1");
}
