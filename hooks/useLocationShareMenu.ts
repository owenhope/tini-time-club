import { useLinkShareMenu } from "@/hooks/useLinkShareMenu";
import {
  shareLocationLink,
  type ShareableLocation,
} from "@/utils/locationShare";

export const useLocationShareMenu = (location: ShareableLocation | null) =>
  useLinkShareMenu("location", (destination) => {
    if (location) void shareLocationLink(location, destination);
  });
