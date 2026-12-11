import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { AppText } from "@/components/shared";
import { Ionicons } from "@/components/shared/icons";
import ProfilePlaceList from "@/components/profile/profile-place-list";
import ProfileEmptyState from "@/components/profile/profile-empty-state";
import {
  getProfileFavorites,
  type FavoritePlace,
  type FavoritesCursor,
} from "@/services/locationFavoritesService";
import { useProfile } from "@/context/profile-context";
import { makeStyles, useTheme } from "@/theme";

import { v4 as uuidv4 } from "uuid";
import { routes } from "@/utils/routes";
import AnalyticService from "@/services/analyticsService";

export default function ProfileFavorites({
  profileId,
  header,
  onScroll,
}: {
  profileId?: string;
  header: React.ReactElement;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) {
  const styles = useStyles();
  const router = useRouter();
  const viewerId = useProfile().profile?.id;
  const key = `${viewerId}:${profileId}`;
  const { colors } = useTheme();
  const request = useRef(0);
  const pending = useRef(false);
  const [result, setResult] = useState<{
    key: string;
    items: FavoritePlace[];
    cursor: FavoritesCursor | null;
  }>({ key: "", items: [], cursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const current = result.key === key;

  const load = useCallback(
    async (cursor: FavoritesCursor | null = null) => {
      const more = cursor != null;
      if (!profileId || !viewerId) {
        setLoading(false);
        return;
      }
      if (more && pending.current) return;
      const token = more ? request.current : ++request.current;
      pending.current = true;
      setLoading(true);
      setError(null);
      try {
        const page = await getProfileFavorites(profileId, cursor);
        if (token !== request.current) return;
        setResult((previous) => ({
          key,
          cursor: page.cursor,
          items:
            more && previous.key === key
              ? [
                  ...previous.items,
                  ...page.items.filter(
                    (item) =>
                      !previous.items.some(
                        (old) => old.location_id === item.location_id
                      )
                  ),
                ]
              : page.items,
        }));
      } catch {
        if (token === request.current) {
          if (!more) setResult({ key, items: [], cursor: null });
          setError("Couldn't load favorites. Tap to retry.");
        }
      } finally {
        if (token === request.current) {
          pending.current = false;
          setLoading(false);
        }
      }
    },
    [profileId, viewerId, key]
  );

  useFocusEffect(
    useCallback(() => {
      if (viewerId && profileId)
        void AnalyticService.capture(
          viewerId === profileId
            ? "favorites_own_opened"
            : "favorites_other_opened"
        );
      void load();
      return () => {
        request.current++;
        pending.current = false;
      };
    }, [load, viewerId, profileId])
  );

  return (
    <ProfilePlaceList
      data={current && viewerId ? result.items : []}
      onPlacePress={(place) => {
        const journeyId = uuidv4();
        const source =
          viewerId === profileId ? "favorites_own" : "favorites_other";
        void AnalyticService.capture("favorites_venue_opened", {
          journeyId,
          venueId: String(place.location_id),
          journeySource: source,
        });
        router.push(routes.place(place.location_id, { source, journeyId }));
      }}
      ListHeaderComponent={header}
      ListEmptyComponent={
        !loading && !error ? (
          <ProfileEmptyState
            icon={
              <Ionicons
                name="heart-outline"
                size={28}
                color={colors.favorite}
              />
            }
          >
            {viewerId === profileId
              ? "Like a location to save it here. Your favorites are visible to other members."
              : "No favorite places yet."}
          </ProfileEmptyState>
        ) : undefined
      }
      ListFooterComponent={
        error ? (
          <Pressable
            style={styles.message}
            onPress={() => void load(current ? result.cursor : null)}
            accessibilityRole="button"
          >
            <AppText>{error}</AppText>
          </Pressable>
        ) : loading ? (
          <ActivityIndicator />
        ) : undefined
      }
      refreshing={loading && (!current || result.items.length === 0)}
      onRefresh={() => void load()}
      onEndReached={() => {
        if (!error && current && result.cursor) void load(result.cursor);
      }}
      onEndReachedThreshold={0.4}
      onScroll={onScroll}
    />
  );
}

const useStyles = makeStyles((t) => ({
  message: { padding: t.spacing.gutter },
}));
