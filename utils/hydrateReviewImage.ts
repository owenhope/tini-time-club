// The storage object changes on photo replacement, while its access token
// rotates every two hours. Only a successful signing can reuse private pixels.
export function hydrateReviewImage(
  path: string,
  urls: Record<string, string>,
  viewerId: string
) {
  const signedUrl = urls[path];
  return signedUrl
    ? { image_url: signedUrl, imageCacheKey: `review-v1:${viewerId}:${path}` }
    : { image_url: path };
}
