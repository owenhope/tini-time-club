import StoreAnalyticsPage, {
  type StoreSearchParams,
} from "@/components/StoreAnalyticsPage";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<StoreSearchParams>;
}) {
  return <StoreAnalyticsPage platform="apple" params={await searchParams} />;
}
