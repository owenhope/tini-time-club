import type { Metadata } from "next";
import { Suspense } from "react";
import AdminActionNotice from "@/components/AdminActionNotice";
import AdminUsageTracker from "@/components/AdminUsageTracker";
import AdminNavigationProgress from "@/components/AdminNavigationProgress";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <Suspense>
        <AdminNavigationProgress />
        <AdminUsageTracker />
        <AdminActionNotice />
      </Suspense>
    </>
  );
}
