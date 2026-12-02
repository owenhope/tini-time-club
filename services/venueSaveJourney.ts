import * as SecureStore from "expo-secure-store";
import {
  parseVenueJourney,
  type VenueJourney,
} from "@/supabase/functions/_shared/venueJourney";
export {
  parseVenueJourney,
  type VenueJourney,
} from "@/supabase/functions/_shared/venueJourney";
const KEY = "ttc.pending-venue-save.v1";
const TTL = 30 * 60 * 1000;
let claimQueue: Promise<unknown> = Promise.resolve();

export async function rememberVenueSave(journey: VenueJourney): Promise<void> {
  const validated = parseVenueJourney(journey);
  if (!validated) throw new Error("Invalid venue save");
  await SecureStore.setItemAsync(
    KEY,
    JSON.stringify({ ...validated, savedAt: Date.now() })
  );
}
export async function pendingVenueSave(): Promise<VenueJourney | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (
      typeof value.savedAt !== "number" ||
      value.savedAt > Date.now() ||
      Date.now() - value.savedAt > TTL
    )
      return null;
    return parseVenueJourney(value);
  } catch {
    return null;
  }
}
export async function clearVenueSave(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
/** Claim before writing: remounts cannot repeat a successful save or undo a later removal.
 * Failed writes use the ordinary, visible retry control rather than replaying in the background. */
export function claimVenueSave(venueId: string): Promise<VenueJourney | null> {
  const result = claimQueue.then(async () => {
    const journey = await pendingVenueSave();
    if (!journey || journey.venueId !== venueId) return null;
    await clearVenueSave();
    return journey;
  });
  claimQueue = result.catch(() => null);
  return result;
}
