import { sharePhotoResponse } from "@/lib/sharePhoto";
import { fetchPublicReviewPhoto } from "@/lib/publicReview";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ review: string }> }
) {
  const { review } = await params;
  const photo = await fetchPublicReviewPhoto(review);
  return sharePhotoResponse(photo);
}
