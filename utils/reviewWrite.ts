// Only an explicit transaction rejection proves the upload is unused.
export function isReviewWriteRejected(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^(22...|23...|42501|PT409|P0001)$/.test(error.code)
  );
}
