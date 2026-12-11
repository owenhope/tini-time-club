import { fetchClaimLocation, fetchPublicLocation } from "../publicLocation";

const mockSign = jest.fn();
const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({
    from: mockFrom,
    rpc: mockRpc,
    storage: { from: () => ({ createSignedUrls: mockSign }) },
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFrom.mockImplementation(() => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    single: async () => ({ data: { id: 42, name: "Test venue" } }),
    limit: async () => ({
      data: [
        { id: 1, image_url: "one.jpg" },
        { id: 2, image_url: "one.jpg" },
        { id: 3, image_url: null },
        { id: 4, image_url: "missing.jpg" },
      ],
    }),
  }));
  mockRpc.mockResolvedValue({ data: [] });
  mockSign.mockResolvedValue({
    data: [
      { path: "one.jpg", signedUrl: "signed" },
      { path: "missing.jpg", error: "unavailable" },
    ],
  });
});

it("serves the claim form without reading or signing any photos", async () => {
  expect(await fetchClaimLocation("42")).toMatchObject({
    id: "42",
    name: "Test venue",
  });
  expect(mockFrom).toHaveBeenCalledTimes(1);
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockSign).not.toHaveBeenCalled();
});

it("signs each distinct venue path once and retains missing-photo placeholders", async () => {
  const location = await fetchPublicLocation("42");
  expect(mockSign).toHaveBeenCalledTimes(1);
  expect(mockSign).toHaveBeenCalledWith(["one.jpg", "missing.jpg"], 3600);
  expect(location.reviews.map((r) => r.image_public_url)).toEqual([
    "signed",
    "signed",
    null,
    null,
  ]);
});
