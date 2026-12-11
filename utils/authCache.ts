import type { Profile } from "@/types/types";
import { AvatarConflictError } from "@/utils/writeRejection";
import { normalizeProfile } from "@/utils/normalizeProfile";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase, supabaseProjectRef } from "./supabase";
import { reportError } from "./log";

interface CachedProfile {
  profile: any;
  timestamp: number;
  expiresAt: number;
  version: number;
}

const PROFILE_CACHE_KEY = `profile_cache_${supabaseProjectRef}`;
const PROFILE_CACHE_VERSION = 4;

/**
 * Profile cache. Sessions and users are NOT cached here — supabase-js is the
 * single source of session truth (persisted encrypted via LargeSecureStore in
 * ./supabase.ts, with its own auto-refresh).
 */
class AuthCache {
  private static instance: AuthCache;
  private profileCache: CachedProfile | null = null;
  private pendingRequests = new Map<string, Promise<any>>();
  private cacheGeneration = 0;
  private profileOwnerId: string | null = null;
  private startupRead: Promise<void> | null = null;
  private storageWork: Promise<void> = Promise.resolve();

  private queueStorage(operation: () => Promise<void>): Promise<void> {
    const work = this.storageWork.then(operation);
    this.storageWork = work.catch(() => {});
    return work;
  }

  private readonly PROFILE_CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours

  private constructor() {}

  static getInstance(): AuthCache {
    if (!AuthCache.instance) {
      AuthCache.instance = new AuthCache();
    }
    return AuthCache.instance;
  }

  /**
   * Get the current session from supabase-js (refreshes automatically when
   * expired). Kept for API compatibility with existing callers.
   */
  async getSession(): Promise<any> {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) {
      reportError("Error fetching session:", error);
      return null;
    }
    return session;
  }

  /**
   * Get the current user from the session.
   */
  async getUser(): Promise<any> {
    const session = await this.getSession();
    return session?.user || null;
  }

  /**
   * Get cached profile or fetch from database
   */
  async getProfile(): Promise<any> {
    let generation = this.cacheGeneration;
    const user = await this.getUser();
    if (!user || generation !== this.cacheGeneration) return null;
    // The root starts hydration alongside session restoration. A fast session
    // can otherwise trigger a network request just before the disk read wins.
    if (!this.profileCache && this.startupRead) {
      await this.startupRead;
      if (generation !== this.cacheGeneration) return null;
    }
    const cacheKey = user.id;
    const owner = this.profileOwnerId ?? this.profileCache?.profile?.id;
    if (owner && owner !== user.id) {
      const clearing = this.clearProfileCache();
      generation = this.cacheGeneration;
      this.profileOwnerId = user.id;
      await clearing;
      if (generation !== this.cacheGeneration) return null;
    }
    this.profileOwnerId = user.id;

    if (
      this.profileCache &&
      this.profileCache.profile?.id === user.id &&
      Date.now() < this.profileCache.expiresAt &&
      this.profileCache.version === PROFILE_CACHE_VERSION &&
      Object.prototype.hasOwnProperty.call(
        this.profileCache.profile,
        "is_verified"
      )
    ) {
      return normalizeProfile(this.profileCache.profile);
    }

    // Check if request is already pending
    if (this.pendingRequests.has(cacheKey)) {
      return this.pendingRequests.get(cacheKey);
    }

    const request = this.fetchProfile(user.id, generation);
    this.pendingRequests.set(cacheKey, request);

    try {
      return await request;
    } finally {
      if (this.pendingRequests.get(cacheKey) === request) {
        this.pendingRequests.delete(cacheKey);
      }
    }
  }

  private async fetchProfile(userId: string, generation: number): Promise<any> {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .eq("deleted", false)
        .single();

      if (error) {
        reportError("Error fetching profile:", error);
        // Throw error to be handled by calling code
        throw new Error(`Profile fetch error: ${error.code || error.message}`);
      }

      if (generation !== this.cacheGeneration) return null;
      const profile = normalizeProfile(data);
      // Do not make an incomplete legacy response look cache-complete.
      if (Object.prototype.hasOwnProperty.call(data, "is_verified")) {
        await this.setProfile(profile, generation);
      }
      return generation === this.cacheGeneration ? profile : null;
    } catch (error) {
      reportError("Error fetching profile:", error);
      return null;
    }
  }

  private async setProfile(profile: any, generation: number): Promise<void> {
    if (generation !== this.cacheGeneration) return;
    this.profileCache = {
      profile,
      timestamp: Date.now(),
      expiresAt: Date.now() + this.PROFILE_CACHE_DURATION,
      version: PROFILE_CACHE_VERSION,
    };
    try {
      const serialized = JSON.stringify(this.profileCache);
      await this.queueStorage(async () => {
        if (generation !== this.cacheGeneration) return;
        await AsyncStorage.setItem(PROFILE_CACHE_KEY, serialized);
      });
    } catch (error) {
      reportError("Error persisting profile cache:", error);
    }
  }

  /**
   * Update profile in the database and refresh the cache
   */
  async updateProfile(
    updates: Partial<Profile> & { eula_accepted_at?: string },
    expectedAvatar?: Pick<Profile, "id" | "avatar_url">
  ): Promise<{ data?: any; error?: any }> {
    const generation = this.cacheGeneration;
    try {
      const user = await this.getUser();
      const profileId = user?.id;
      if (!profileId || generation !== this.cacheGeneration) {
        return { error: "No profile to update" };
      }

      if (expectedAvatar && expectedAvatar.id !== profileId) {
        return { error: "Profile session changed" };
      }
      const query = supabase
        .from("profiles")
        .update(updates)
        .eq("id", profileId);
      if (expectedAvatar) {
        if (expectedAvatar.avatar_url == null) query.is("avatar_url", null);
        else query.eq("avatar_url", expectedAvatar.avatar_url);
      }
      // Zero rows on a conditional write can mean a newer photo won.
      // Do not turn that into the missing-account error from single().
      const { data, error, status } = expectedAvatar
        ? await query.select().maybeSingle()
        : await query.select().single();
      if (expectedAvatar && status === 200 && !error && data === null) {
        return { error: new AvatarConflictError() };
      }

      if (error) {
        reportError("Error updating profile:", error);
        return { error };
      }

      if (generation !== this.cacheGeneration)
        return { error: "Profile session changed" };
      const profile = normalizeProfile(data);
      // Do not make an incomplete legacy response look cache-complete.
      if (Object.prototype.hasOwnProperty.call(data, "is_verified")) {
        await this.setProfile(profile, generation);
      }
      if (generation !== this.cacheGeneration)
        return { error: "Profile session changed" };
      requestPassportReconciliation();
      return { data: profile };
    } catch (error) {
      reportError("Error updating profile:", error);
      return { error };
    }
  }

  /**
   * Clear profile cache to force fresh profile data
   */
  async clearProfileCache(): Promise<void> {
    this.cacheGeneration += 1;
    this.startupRead = null;
    this.profileOwnerId = null;
    this.profileCache = null;
    this.pendingRequests.clear();
    try {
      await this.queueStorage(() => AsyncStorage.removeItem(PROFILE_CACHE_KEY));
    } catch (error) {
      reportError("Error clearing profile cache:", error);
    }
  }

  /**
   * Clear all cached data
   */
  async clearCache(): Promise<void> {
    this.pendingRequests.clear();
    await this.clearProfileCache();
  }

  /**
   * Handle app state changes. Sessions are managed by supabase-js; nothing to do.
   */
  async onAppStateChange(_nextAppState: string): Promise<void> {}

  /** Load the cached profile from storage on app start. */
  loadFromStorage(): Promise<void> {
    if (this.startupRead) return this.startupRead;
    const read = this.restoreProfile().finally(() => {
      if (this.startupRead === read) this.startupRead = null;
    });
    this.startupRead = read;
    return read;
  }

  private async restoreProfile(): Promise<void> {
    const generation = this.cacheGeneration;
    try {
      const data = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
      if (
        generation !== this.cacheGeneration ||
        this.profileCache ||
        this.pendingRequests.size
      )
        return;
      if (data) {
        const cached = JSON.parse(data) as CachedProfile;
        if (
          Date.now() < cached.expiresAt &&
          cached.profile &&
          cached.version === PROFILE_CACHE_VERSION &&
          Object.prototype.hasOwnProperty.call(cached.profile, "is_verified")
        ) {
          this.profileCache = cached;
        } else {
          await AsyncStorage.removeItem(PROFILE_CACHE_KEY);
        }
      }
    } catch (error) {
      reportError("Error loading profile cache:", error);
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    hasSession: boolean;
    hasProfile: boolean;
    pendingRequests: number;
  } {
    return {
      hasSession: false, // sessions are no longer cached here
      hasProfile: !!this.profileCache?.profile,
      pendingRequests: this.pendingRequests.size,
    };
  }

  /**
   * Invalidate cache (useful after sign out)
   */
  async invalidateCache(): Promise<void> {
    await this.clearCache();
  }
}

export default AuthCache.getInstance();
