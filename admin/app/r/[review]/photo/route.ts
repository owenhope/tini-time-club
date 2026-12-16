import sharp from "sharp";
import { fetchPublicReviewPhoto } from "@/lib/publicReview";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ review: string }> }
) {
  const { review } = await params;
  const photo = await fetchPublicReviewPhoto(review);
  const jpeg = await sharp(await photo.arrayBuffer())
    .autoOrient()
    .resize(800, 800, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(jpeg.length),
      "Cache-Control": "private, no-store",
    },
  });
}
