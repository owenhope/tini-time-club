import { supabase } from "@/utils/supabase";
import { runExpectedSignOut } from "@/utils/authTelemetry";
import { clearUserCaches } from "@/utils/signOut";
import { unregisterPushNotificationsAsync } from "@/services/pushNotificationService";

export async function isUsernameAvailable(
  candidate: string,
  profileId: string,
  signal?: AbortSignal
) {
  // LIKE treats underscores and percent signs as wildcards, even in usernames.
  const literal = candidate.replace(/[\\%_]/g, "\\$&");
  const request = supabase
    .from("profiles")
    .select("id")
    .ilike("username", literal)
    .eq("deleted", false)
    .neq("id", profileId)
    .limit(1);
  if (signal) request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw error;
  return !data?.length;
}

export async function signOutAfterDecliningTerms() {
  await unregisterPushNotificationsAsync();
  const { error } = await runExpectedSignOut("declined-terms", () =>
    supabase.auth.signOut()
  );
  if (error) throw error;
  await clearUserCaches();
}
