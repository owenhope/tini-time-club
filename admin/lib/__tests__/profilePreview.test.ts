import { generateMetadata } from "@/app/u/[username]/page";
import { fetchPublicAvatar } from "@/lib/publicProfile";
import { siteAuthor } from "@/lib/seo";

const mockSingle = jest.fn();
const mockEq = jest.fn().mockReturnThis();
const mockDownload = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  cache: (fn: unknown) => fn,
}));
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: jest.fn().mockReturnThis(),
      eq: mockEq,
      maybeSingle: mockSingle,
    }),
    storage: { from: () => ({ download: mockDownload }) },
  }),
}));

const params = Promise.resolve({ username: "Club_Member" });
const member = {
  id: "owner",
  username: "Club_Member",
  avatar_url: "owner/photo.jpg",
};
beforeEach(() => jest.clearAllMocks());

it("previews only the member avatar and keeps the username deep link", async () => {
  mockSingle.mockResolvedValue({ data: member });
  const card = await generateMetadata({ params });
  const url = "https://tinitimeclub.com/u/Club_Member";
  expect(card.openGraph?.url).toEqual(url);
  expect(card.openGraph?.images).toEqual([
    { url: url + "/photo", alt: "@Club_Member’s profile picture" },
  ]);
  expect(card.twitter?.images).toEqual([url + "/photo"]);
  expect(card.other?.["al:ios:url"]).toBe("tini-time-club:///u/Club_Member");
  expect(card.other?.["al:android:url"]).toBe(
    "tini-time-club:///u/Club_Member"
  );
  expect(card.robots).toMatchObject({ index: false });
  const image = new Blob(["avatar"]);
  mockDownload.mockResolvedValue({ data: image });
  await expect(fetchPublicAvatar(member.username)).resolves.toBe(image);
  expect(mockDownload).toHaveBeenCalledWith(member.avatar_url);
});

it("requires a public, non-deleted match for the page and every photo request", async () => {
  mockSingle.mockResolvedValue({ data: null });
  await expect(generateMetadata({ params })).rejects.toThrow("404");
  await expect(fetchPublicAvatar(member.username)).rejects.toThrow("404");
  expect(mockEq.mock.calls).toEqual(
    Array(2)
      .fill([
        ["username", member.username],
        ["is_public", true],
        ["deleted", false],
      ])
      .flat()
  );
  expect(mockDownload).not.toHaveBeenCalled();
});

it.each([
  null,
  "other/photo.jpg",
  "owner/../other/photo.jpg",
  "https://example.org/photo.jpg",
])(
  "falls back safely for an unavailable or unowned avatar %s",
  async (avatar_url) => {
    mockSingle.mockResolvedValue({ data: { ...member, avatar_url } });
    const card = await generateMetadata({ params });
    expect(card.twitter?.images).toEqual([siteAuthor.logo.url]);
    await expect(fetchPublicAvatar(member.username)).rejects.toThrow("404");
    expect(mockDownload).not.toHaveBeenCalled();
  }
);
