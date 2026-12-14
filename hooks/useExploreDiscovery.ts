import AnalyticService from "@/services/analyticsService";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getDiscoverProfilesPage,
  type DiscoveredProfile,
  type DiscoveryCursor,
} from "@/services/discoveryService";
import type { ExploreLocationState } from "@/components/explore/useExploreLocation";
import { reportError } from "@/utils/log";

const DISCOVERY_PAGE_SIZE = 25;

interface UseExploreDiscoveryOptions {
  enabled: boolean;
  query: string;
  location: ExploreLocationState;
  requestLocation: () => Promise<void>;
}

export function useExploreDiscovery({
  enabled,
  query,
  location,
  requestLocation,
}: UseExploreDiscoveryOptions) {
  const [profiles, setProfiles] = useState<DiscoveredProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [loadingMoreProfiles, setLoadingMoreProfiles] = useState(false);
  const [hasMoreProfiles, setHasMoreProfiles] = useState(true);
  const [profileCursor, setProfileCursor] = useState<DiscoveryCursor | null>(
    null
  );
  const inFlight = useRef<AbortController | null>(null);
  const profileRequestId = useRef(0);

  useEffect(() => {
    if (!enabled) return;

    if (location.status === "idle") {
      void requestLocation();
    }
  }, [enabled, location.status, requestLocation]);

  const fetchProfiles = useCallback(
    async (searchQuery: string, cursor: DiscoveryCursor | null = null) => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      const append = cursor !== null;
      const requestId = ++profileRequestId.current;
      if (!append) setLoadingProfiles(true);
      else setLoadingMoreProfiles(true);
      try {
        const page = await getDiscoverProfilesPage({
          query: searchQuery,
          signal: controller.signal,
          cursor,
          limit: DISCOVERY_PAGE_SIZE,
        });
        if (requestId !== profileRequestId.current) return;
        if (!append && searchQuery.trim())
          void AnalyticService.capture("directory_search");
        setProfiles((current) =>
          append ? [...current, ...page.items] : page.items
        );
        setProfileCursor(page.nextCursor);
        setHasMoreProfiles(page.hasMore);
      } catch (error) {
        if (requestId !== profileRequestId.current) return;
        reportError("Error fetching profiles:", error);
        if (!append) setProfiles([]);
        setHasMoreProfiles(false);
      } finally {
        if (requestId === profileRequestId.current) {
          inFlight.current = null;
          if (!append) setLoadingProfiles(false);
          else setLoadingMoreProfiles(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!enabled) return;

    // A reset abandons any in-flight page: bump the request id so it can't
    // land in the new list, and clear its loading flag ourselves, since its
    // own finally only does that while it is still the current request.
    profileRequestId.current += 1;
    setLoadingMoreProfiles(false);
    setProfiles([]);
    setProfileCursor(null);
    setHasMoreProfiles(true);

    // Debounce: without this every keystroke fires its own discovery request.
    const handle = setTimeout(() => void fetchProfiles(query), query ? 300 : 0);

    return () => {
      clearTimeout(handle);
      profileRequestId.current += 1;
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [enabled, fetchProfiles, query]);

  const handleEndReached = useCallback(() => {
    // Hidden lists remain mounted on Map, including in visitor sessions.
    // FlatList can report its end during layout even when discovery is disabled.
    if (!enabled || loadingProfiles || loadingMoreProfiles) return;
    if (hasMoreProfiles) void fetchProfiles(query, profileCursor);
  }, [
    enabled,
    fetchProfiles,
    hasMoreProfiles,
    loadingProfiles,
    loadingMoreProfiles,
    profileCursor,
    query,
  ]);

  return {
    profiles,
    loading: loadingProfiles,
    handleEndReached,
  };
}
