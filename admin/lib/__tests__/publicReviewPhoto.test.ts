import { fetchPublicReviewPhoto } from "@/lib/publicReview";

const mockSingle = jest.fn();
const mockDownload = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: mockSingle,
    }),
    storage: { from: () => ({ download: mockDownload }) },
  }),
}));

beforeEach(() => jest.clearAllMocks());

it.each([
  { is_public: false, deleted: false },
  { is_public: true, deleted: true },
  null,
])(
  "blocks photo access for a hidden or missing profile %p",
  async (profile) => {
    mockSingle.mockResolvedValue({ data: { image_url: "photo.jpg", profile } });
    await expect(fetchPublicReviewPhoto("42")).rejects.toThrow("404");
    expect(mockDownload).not.toHaveBeenCalled();
  }
);

it("downloads only the photo attached to the public review", async () => {
  mockSingle.mockResolvedValue({
    data: {
      image_url: "photo.jpg",
      profile: { is_public: true, deleted: false },
    },
  });
  const photo = new Blob(["photo"]);
  mockDownload.mockResolvedValue({ data: photo });
  await expect(fetchPublicReviewPhoto("42")).resolves.toBe(photo);
  expect(mockDownload).toHaveBeenCalledWith("photo.jpg");
});
