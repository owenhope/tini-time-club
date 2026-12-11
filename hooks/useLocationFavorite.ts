import { useCallback, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect } from "expo-router";
import { useProfile } from "@/context/profile-context";
import { useMembership } from "@/context/membership-context";
import {
  getLocationFavorite,
  setLocationFavorite,
} from "@/services/locationFavoritesService";
import {
  knownFavorite,
  rememberFavorite,
} from "@/services/favoritePlacesCache";
import { requestRatingAfterEngagement } from "@/services/ratingPrompt";

import { v4 as uuidv4 } from "uuid";
import {
  resumeVenueSave,
  parseVenueJourney,
  type VenueJourney,
} from "@/services/venueSaveJourney";
import AnalyticService from "@/services/analyticsService";

export function useLocationFavorite(
  locationId: string | number | undefined,
  enabled = true,
  source: VenueJourney["journeySource"] = "venue",
  incomingJourneyId?: string
) {
  const { profile } = useProfile();
  const memberId = profile?.id;
  const readyToResume = Boolean(profile?.username && profile?.eula_accepted);
  const { requireMembership } = useMembership();
  const id = locationId == null ? "" : String(locationId);
  const journey = useMemo<VenueJourney>(
    () =>
      parseVenueJourney({
        journeyId: incomingJourneyId,
        venueId: id,
        journeySource: source,
      }) ?? { journeyId: uuidv4(), venueId: id, journeySource: source },
    [id, source, incomingJourneyId]
  );
  const recoveredJourney = useRef<{
    memberId: string;
    journey: VenueJourney;
  } | null>(null);
  const [confirmation, setConfirmation] = useState<{
    key: string;
    journey: VenueJourney;
    requestRating: boolean;
  } | null>(null);
  const dismissConfirmation = useCallback(() => {
    if (confirmation?.requestRating) void requestRatingAfterEngagement();
    setConfirmation(null);
  }, [confirmation]);
  const epoch = useRef(0);
  const pending = useRef(false);
  const [state, setState] = useState<{
    key: string;
    saved: boolean | null;
    busy: boolean;
  }>({ key: "", saved: null, busy: false });
  const key = `${memberId ?? ""}:${id}`;
  const valid = /^[1-9]\d*$/.test(id);

  const refresh = useCallback(async () => {
    if (!memberId || !valid || !enabled) return;
    const request = ++epoch.current;
    pending.current = true;
    // Show what the session already knows while the server confirms it, so a
    // liked place doesn't open looking unliked. Only an unknown answer waits.
    const known = knownFavorite(memberId, id);
    setState({ key, saved: known, busy: known == null });
    try {
      const resumed = readyToResume
        ? await resumeVenueSave(id, async (intent) => {
            if (request !== epoch.current) return false;
            recoveredJourney.current = { memberId, journey: intent };
            void AnalyticService.capture("venue_save_resumed", intent);
            try {
              return await setLocationFavorite(id, true, intent);
            } catch (error) {
              if (request === epoch.current)
                Alert.alert(
                  "Couldn’t save this place",
                  "You’re signed in. Tap Retry to save again."
                );
              throw error;
            }
          })
        : null;
      if (request !== epoch.current) return;
      const saved = resumed ? true : await getLocationFavorite(id);
      if (request !== epoch.current) return;
      if (resumed)
        setConfirmation({ key, journey: resumed, requestRating: false });
      rememberFavorite(memberId, id, saved);
      if (request === epoch.current) setState({ key, saved, busy: false });
    } catch {
      if (request === epoch.current)
        setState({ key, saved: null, busy: false });
    } finally {
      if (request === epoch.current) pending.current = false;
    }
  }, [memberId, valid, enabled, key, id, readyToResume]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        setConfirmation(null);
        epoch.current++;
        pending.current = false;
      };
    }, [refresh])
  );

  const saved =
    state.key === key
      ? state.saved
      : memberId && valid && enabled
        ? knownFavorite(memberId, id)
        : null;
  const busy = state.key === key && state.busy;
  const toggle = useCallback(async () => {
    if (!memberId) {
      void AnalyticService.capture("venue_save_requested", journey);
      requireMembership("save-venue", journey);
      return;
    }
    if (!valid || !enabled || pending.current) return;
    if (saved == null) {
      await refresh();
      return;
    }
    const request = epoch.current;
    pending.current = true;
    setState({ key, saved, busy: true });
    try {
      const confirmed = await setLocationFavorite(
        id,
        !saved,
        recoveredJourney.current?.memberId === memberId &&
          recoveredJourney.current.journey.venueId === id
          ? recoveredJourney.current.journey
          : journey
      );
      rememberFavorite(memberId, id, confirmed);
      if (request === epoch.current)
        setState({ key, saved: confirmed, busy: false });
      if (request === epoch.current) {
        if (confirmed && !saved)
          setConfirmation({
            key,
            requestRating: true,
            journey:
              recoveredJourney.current?.memberId === memberId &&
              recoveredJourney.current.journey.venueId === id
                ? recoveredJourney.current.journey
                : journey,
          });
        else if (!confirmed) setConfirmation(null);
      }
    } catch {
      if (request === epoch.current) {
        setState({ key, saved, busy: false });
        Alert.alert("Couldn't update Favorites", "Please try again.");
      }
    } finally {
      if (request === epoch.current) pending.current = false;
    }
  }, [
    memberId,
    requireMembership,
    valid,
    enabled,
    saved,
    refresh,
    key,
    id,
    journey,
  ]);
  return {
    confirmation: confirmation?.key === key ? confirmation.journey : null,
    dismissConfirmation,
    journey,
    saved,
    busy,
    toggle,
    available: valid,
    needsRetry: Boolean(memberId) && saved == null && !busy,
  };
}
