import "server-only";
import { toAdminDataError } from "@/lib/dataErrors";
import {
  platformsByUser,
  summarizeDeviceUsage,
  summarizePlatformMix,
  type DailyUsageRow,
  type PresenceRow,
  type UserPlatform,
} from "@/lib/platformMix.mjs";
import type { DateRange } from "@/lib/range";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type { UserPlatform } from "@/lib/platformMix.mjs";

const db = supabaseAdmin;

const PRESENCE_COLUMNS =
  "installation_id,audience,user_id,platform,app_version,last_seen_at";
const PAGE_SIZE = 1000;

/** Presence rows seen since `since`, paged past PostgREST's row cap. */
const fetchPresenceSince = async (since: Date): Promise<PresenceRow[]> => {
  const rows: PresenceRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db()
      .from("app_usage_presence")
      .select("installation_id,audience,user_id,platform,last_seen_at")
      .gte("last_seen_at", since.toISOString())
      .order("installation_id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw toAdminDataError(error, "load app platforms");
    rows.push(...((data ?? []) as PresenceRow[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
};

export type PlatformMix = ReturnType<typeof summarizePlatformMix>;

/** Members and anonymous installations per platform, seen within `windowMs`. */
export const fetchPlatformMix = async (
  windowMs: number
): Promise<PlatformMix> => {
  const since = new Date(Date.now() - windowMs);
  return summarizePlatformMix(await fetchPresenceSince(since), since);
};

/** Both Live panels use the same heartbeat snapshot and cutoff clock. */
export async function fetchLivePlatformMix() {
  const now = Date.now();
  const week = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const rows = await fetchPresenceSince(week);
  return {
    platformsNow: summarizePlatformMix(rows, new Date(now - 15 * 60 * 1000)),
    platformsWeek: summarizePlatformMix(rows, week),
  };
}

/** Platforms each of these members has opened the app on. */
export const fetchUserPlatforms = async (
  userIds: string[]
): Promise<Map<string, UserPlatform[]>> => {
  if (userIds.length === 0) return new Map();
  const { data, error } = await db()
    .from("app_usage_presence")
    .select(PRESENCE_COLUMNS)
    .eq("audience", "member")
    .in("user_id", userIds);
  if (error) throw toAdminDataError(error, "load member platforms");
  return platformsByUser((data ?? []) as PresenceRow[]);
};

export type DeviceUsage = ReturnType<typeof summarizeDeviceUsage>;

/** Platform and app-version breakdown for every day in `range`. */
export const fetchDeviceUsage = async (
  range: DateRange
): Promise<DeviceUsage> => {
  const rows: DailyUsageRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db()
      .from("app_usage_daily")
      .select(
        "installation_id,audience,user_id,platform,app_version,usage_date"
      )
      .gte("usage_date", range.since.toISOString().slice(0, 10))
      .lte("usage_date", range.until.toISOString().slice(0, 10))
      .order("usage_date")
      .order("installation_id")
      .order("audience")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw toAdminDataError(error, "load device usage");
    rows.push(...((data ?? []) as DailyUsageRow[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return summarizeDeviceUsage(rows);
};
