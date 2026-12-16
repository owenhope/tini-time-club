import { fetchPublicAvatar } from "@/lib/publicProfile";
import { sharePhotoResponse } from "@/lib/sharePhoto";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  return sharePhotoResponse(await fetchPublicAvatar(username));
}
