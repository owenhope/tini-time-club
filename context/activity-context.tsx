import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import { useProfile } from "@/context/profile-context";
import {
  fetchUnseenActivityCount,
  markActivityRead,
  subscribeToActivityChanges,
} from "@/services/activityService";
import { reportError } from "@/utils/log";
import { clearActivityCache } from "@/utils/activityCache";
import { setActivityBadgeCount } from "@/utils/activityBadge";
import { supabase } from "@/utils/supabase";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";

export interface ActivityContextValue {
  unseenCount: number;
  refreshUnseenCount: () => Promise<void>;
  clearUnseenIndicator: () => void;
  markPushOpened: (notificationId: string) => Promise<void>;
}

function isExpiredJwtError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "PGRST301"
  );
}

const ActivityContext = createContext<ActivityContextValue | undefined>(
  undefined
);

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useProfile();
  const [unseenCount, setUnseenCount] = useState(0);
  const profileId = profile?.id ?? null;
  const previousProfileIdRef = useRef<string | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const pendingCount = useRef<{ owner: string; promise: Promise<void> } | null>(
    null
  );
  const refreshUnseenCount = useCallback(() => {
    if (!profileId) {
      setUnseenCount(0);
      return Promise.resolve();
    }
    if (pendingCount.current?.owner === profileId)
      return pendingCount.current.promise;

    const promise = fetchUnseenActivityCount()
      .then(async (nextCount) => {
        if (
          pendingCount.current?.promise !== promise ||
          previousProfileIdRef.current !== profileId
        )
          return;
        setUnseenCount(nextCount);
        await setActivityBadgeCount(nextCount);
      })
      .catch((error) => {
        if (appStateRef.current === "active" && !isExpiredJwtError(error)) {
          reportError("Failed to refresh Activity badge:", error);
        }
      })
      .finally(() => {
        if (pendingCount.current?.promise === promise)
          pendingCount.current = null;
      });
    pendingCount.current = { owner: profileId, promise };
    return promise;
  }, [profileId]);

  // A mutation or realtime event needs a read newer than the pending one.
  const invalidateCount = useCallback(() => {
    pendingCount.current = null;
    return refreshUnseenCount();
  }, [refreshUnseenCount]);

  const markPushOpened = useCallback(
    async (notificationId: string) => {
      try {
        await markActivityRead([notificationId]);
        if (profileId && previousProfileIdRef.current === profileId)
          await invalidateCount();
      } catch (error) {
        reportError("Failed to mark push Activity as read:", error);
      }
    },
    [profileId, invalidateCount]
  );

  const clearUnseenIndicator = useCallback(() => {
    pendingCount.current = null;
    setUnseenCount(0);
    void setActivityBadgeCount(0).catch((error) =>
      reportError("Failed to clear Activity badge:", error)
    );
  }, []);

  useEffect(() => {
    const previousProfileId = previousProfileIdRef.current;
    if (previousProfileId && previousProfileId !== profileId) {
      void clearActivityCache(previousProfileId);
    }
    previousProfileIdRef.current = profileId;
    setUnseenCount(0);
    void setActivityBadgeCount(0).catch((error) =>
      reportError("Failed to reset Activity badge:", error)
    );
    if (!profileId) return;

    void refreshUnseenCount();
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        requestPassportReconciliation();
        void invalidateCount();
      }, 250);
    };
    const unsubscribe = subscribeToActivityChanges(profileId, scheduleRefresh);
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        appStateRef.current = state;
        if (state === "active") {
          requestPassportReconciliation();
          void refreshUnseenCount();
        }
      }
    );

    return () => {
      if (pendingCount.current?.owner === profileId)
        pendingCount.current = null;
      unsubscribe();
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
      appStateSubscription.remove();
    };
  }, [profileId, refreshUnseenCount, invalidateCount]);

  useEffect(() => {
    if (!profileId) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") void clearActivityCache(profileId);
      if (event === "TOKEN_REFRESHED") void invalidateCount();
    });
    return () => subscription.unsubscribe();
  }, [profileId, invalidateCount]);

  return (
    <ActivityContext.Provider
      value={{
        unseenCount,
        refreshUnseenCount,
        clearUnseenIndicator,
        markPushOpened,
      }}
    >
      {children}
    </ActivityContext.Provider>
  );
}

export function useActivity(): ActivityContextValue {
  const context = useContext(ActivityContext);
  if (!context) {
    throw new Error("useActivity must be used within ActivityProvider");
  }
  return context;
}
