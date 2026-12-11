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
let storageQueue: Promise<unknown> = Promise.resolve();

function changeIntent(operation: () => Promise<void>) {
  const change = storageQueue.then(operation);
  storageQueue = change.catch(() => undefined);
  return change;
}

export async function rememberVenueSave(journey: VenueJourney): Promise<void> {
  const validated = parseVenueJourney(journey);
  if (!validated) throw new Error("Invalid venue save");
  await changeIntent(() =>
    SecureStore.setItemAsync(
      KEY,
      JSON.stringify({ ...validated, savedAt: Date.now() })
    )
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
  await changeIntent(() => SecureStore.deleteItemAsync(KEY));
}
/** Serialize resumptions, but never hold the storage queue during a network
 * write. A late response must not clear a newer intent. */
export function resumeVenueSave(
  venueId: string,
  save: (journey: VenueJourney) => Promise<boolean>
): Promise<VenueJourney | null> {
  const result = claimQueue.then(async () => {
    await storageQueue;
    const journey = await pendingVenueSave();
    if (!journey || journey.venueId !== venueId || !(await save(journey)))
      return null;
    await changeIntent(async () => {
      if ((await pendingVenueSave())?.journeyId === journey.journeyId)
        await SecureStore.deleteItemAsync(KEY);
    });
    return journey;
  });
  claimQueue = result.catch(() => null);
  return result;
}
