import "server-only";
import sharp from "sharp";

export async function sharePhotoResponse(photo: Blob) {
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
