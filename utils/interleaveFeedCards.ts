/**
 * Places venue cards between feed reviews: the first after the 2nd review,
 * then one after every 3 more. Positions depend only on review indexes, so
 * appending a page never moves cards the reader has already scrolled past.
 */
export const FIRST_CARD_AFTER = 2;
export const CARD_SPACING = 3;
export const EMPTY_FEED_CARD_LIMIT = 3;

export type FeedItem<R, C> =
  | { type: "review"; key: string; review: R }
  | { type: "venue"; key: string; card: C };

export function interleaveFeedCards<
  R extends { id: string },
  C extends { kind: string; venueId: string },
>(reviews: R[], cards: C[], hasMoreReviews: boolean): FeedItem<R, C>[] {
  const venueItem = (card: C): FeedItem<R, C> => ({
    type: "venue",
    key: `venue-card:${card.kind}:${card.venueId}`,
    card,
  });

  if (reviews.length === 0) {
    return cards.slice(0, EMPTY_FEED_CARD_LIMIT).map(venueItem);
  }

  const items: FeedItem<R, C>[] = [];
  let next = 0;
  reviews.forEach((review, index) => {
    items.push({ type: "review", key: `review:${review.id}`, review });
    const position = index + 1;
    const isSlot =
      position >= FIRST_CARD_AFTER &&
      (position - FIRST_CARD_AFTER) % CARD_SPACING === 0;
    if (isSlot && next < cards.length) items.push(venueItem(cards[next++]));
  });

  // A short, complete feed still gets one card at its end.
  if (
    !hasMoreReviews &&
    reviews.length < FIRST_CARD_AFTER &&
    next < cards.length
  ) {
    items.push(venueItem(cards[next]));
  }
  return items;
}
