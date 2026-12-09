import { redirect } from "next/navigation";

export default async function StoreReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ apple?: string; play?: string }>;
}) {
  const { apple, play } = await searchParams;
  const params = new URLSearchParams();
  if (apple) params.set("apple", apple);
  if (play) params.set("play", play);
  redirect(
    `/admin/marketing/${play && !apple ? "play-store" : "app-store"}${params.size ? `?${params}` : ""}`
  );
}
