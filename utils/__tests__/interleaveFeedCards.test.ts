import { interleaveFeedCards } from "@/utils/interleaveFeedCards";

const reviews = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `r${index + 1}` }));
const cards = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    kind: "top_near_you",
    venueId: String(index + 1),
  }));
const shape = (items: ReturnType<typeof interleaveFeedCards>) =>
  items.map((item) => (item.type === "review" ? "R" : "V")).join("");

describe("interleaveFeedCards", () => {
  it("puts the first card after the third review, then every six", () => {
    expect(shape(interleaveFeedCards(reviews(16), cards(5), true))).toBe(
      "RRRVRRRRRRVRRRRRRVR"
    );
  });

  it("never starts with a card or puts two in a row", () => {
    const items = shape(interleaveFeedCards(reviews(40), cards(5), true));
    expect(items.startsWith("V")).toBe(false);
    expect(items).not.toContain("VV");
  });

  it("keeps earlier positions when a page is appended", () => {
    const first = interleaveFeedCards(reviews(9), cards(3), true);
    const appended = interleaveFeedCards(reviews(20), cards(3), true);
    expect(appended.slice(0, first.length).map((item) => item.key)).toEqual(
      first.map((item) => item.key)
    );
  });

  it("stops when it runs out of cards", () => {
    expect(shape(interleaveFeedCards(reviews(10), [], true))).toBe(
      "RRRRRRRRRR"
    );
  });

  it("shows up to three cards when there are no reviews", () => {
    expect(shape(interleaveFeedCards([], cards(5), false))).toBe("VVV");
  });

  it("gives a short, complete feed one card at its end", () => {
    expect(shape(interleaveFeedCards(reviews(2), cards(2), false))).toBe("RRV");
    expect(shape(interleaveFeedCards(reviews(2), cards(2), true))).toBe("RR");
  });

  it("uses stable, distinct keys", () => {
    const items = interleaveFeedCards(reviews(10), cards(2), true);
    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
    expect(items[3].key).toBe("venue-card:top_near_you:1");
  });
});
