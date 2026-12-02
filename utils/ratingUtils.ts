/**
 * Utility functions for calculating and formatting location ratings
 */

export const RATING_MIN = 1;
const RATING_MAX = 5;
export const RATING_STEP = 0.5;

/** Ratings are selectable from 1.0–5.0 in half-point increments. */
export const isSelectableRating = (rating: number): boolean =>
  Number.isFinite(rating) &&
  rating >= RATING_MIN &&
  rating <= RATING_MAX &&
  Number.isInteger(rating / RATING_STEP);

/**
 * Calculate the overall rating from taste and presentation averages
 * @param tasteAvg - Average taste rating
 * @param presentationAvg - Average presentation rating
 * @returns Overall rating (average of taste and presentation)
 */
export const calculateOverallRating = (
  tasteAvg?: number,
  presentationAvg?: number
): number | null => {
  if (tasteAvg === undefined || presentationAvg === undefined) {
    return null;
  }

  return (tasteAvg + presentationAvg) / 2;
};

/**
 * Format a rating number to display string
 * @param rating - Rating number
 * @param decimalPlaces - Number of decimal places (default: 1)
 * @returns Formatted rating string or "N/A" if rating is null/undefined
 */
export const formatRating = (
  rating?: number | null,
  decimalPlaces: number = 1
): string => {
  if (rating === null || rating === undefined) {
    return "N/A";
  }

  return rating.toFixed(decimalPlaces);
};
