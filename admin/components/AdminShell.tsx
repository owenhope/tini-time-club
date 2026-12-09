import AdminActionForm from "@/components/AdminActionForm";
import AdminSubmitButton from "@/components/AdminSubmitButton";
import Link from "next/link";
import { logout } from "@/lib/actions";
import AdminNavGroup from "@/components/AdminNavGroup";
import ThemeToggle from "@/components/ThemeToggle";

type ActiveSection =
  | "dashboard"
  | "live"
  | "health"
  | "users"
  | "marketing-web"
  | "marketing-app-store"
  | "marketing-play-store"
  | "marketing-social"
  | "reviews"
  | "locations"
  | "claims"
  | "inquiries"
  | "golden-glass"
  | "reports"
  | "analytics"
  | "notifications"
  | "emails"
  | "share-preview";

const CORE_NAV = [
  { href: "/admin", key: "dashboard", label: "Dashboard" },
  { href: "/admin/live", key: "live", label: "Live", meta: "Now" },
  { href: "/admin/health", key: "health", label: "Health" },
  { href: "/admin/users", key: "users", label: "Members" },
  { href: "/admin/reviews", key: "reviews", label: "Reviews" },
  {
    href: "/admin/places",
    key: "locations",
    label: "Places",
  },
  {
    href: "/admin/places/golden-glass",
    key: "golden-glass",
    label: "Golden Glass",
  },
  { href: "/admin/analytics", key: "analytics", label: "Analytics" },
  {
    href: "/admin/notifications",
    key: "notifications",
    label: "Notifications",
  },
] as const;

const MARKETING_NAV = [
  { href: "/admin/marketing/web", key: "marketing-web", label: "Web" },
  {
    href: "/admin/marketing/app-store",
    key: "marketing-app-store",
    label: "App Store",
  },
  {
    href: "/admin/marketing/play-store",
    key: "marketing-play-store",
    label: "Google Play",
  },
  { href: "/admin/marketing/social", key: "marketing-social", label: "Social" },
] as const;

const MODERATION_NAV = [
  { href: "/admin/claims", key: "claims", label: "Claims" },
  { href: "/admin/inquiries", key: "inquiries", label: "Inquiries" },
  { href: "/admin/reports", key: "reports", label: "Reports" },
] as const;

const SECONDARY_NAV = [
  { href: "/admin/emails", key: "emails", label: "Emails" },
  {
    href: "/admin/share-preview",
    key: "share-preview",
    label: "Share preview",
  },
] as const;

const navLink = (
  item: { href: string; key: string; label: string; meta?: string },
  active: ActiveSection
) => {
  const isActive = active === item.key;
  return (
    <Link
      key={item.key}
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={`group flex items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
        isActive
          ? "bg-emerald-900 text-white shadow-sm"
          : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
      }`}
    >
      <span className="font-bold">{item.label}</span>
      {item.meta ? (
        <span
          className={`font-mono text-[10px] uppercase tracking-[0.12em] ${
            isActive ? "text-chartreuse" : "text-stone-400"
          }`}
        >
          {item.meta}
        </span>
      ) : null}
    </Link>
  );
};

export default function AdminShell({
  active,
  children,
}: {
  active: ActiveSection;
  children: React.ReactNode;
}) {
  return (
    <div className="admin-theme min-h-screen bg-stone-50 text-stone-900">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-stone-200 bg-white px-4 py-5 xl:block">
        <div className="flex h-full flex-col">
          <Link href="/admin" className="block shrink-0 rounded-lg px-2">
            <span className="block text-lg font-black tracking-tight text-emerald-950">
              tini time club<span className="text-violet-500">.</span>
            </span>
            <span className="mt-0.5 block font-mono text-xs uppercase tracking-[0.18em] text-stone-400">
              operator console
            </span>
          </Link>

          <nav
            className="mt-8 min-h-0 flex-1 space-y-6 overflow-y-auto pb-4"
            aria-label="Admin"
          >
            <div>
              <p className="mb-2 px-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">
                Core
              </p>
              <div className="space-y-1">
                {CORE_NAV.map((item) => navLink(item, active))}
              </div>
            </div>

            <AdminNavGroup title="Marketing">
              {MARKETING_NAV.map((item) => navLink(item, active))}
            </AdminNavGroup>
            <AdminNavGroup title="Moderation">
              {MODERATION_NAV.map((item) => navLink(item, active))}
            </AdminNavGroup>
            <AdminNavGroup title="Tools">
              {SECONDARY_NAV.map((item) => navLink(item, active))}
            </AdminNavGroup>
          </nav>

          <div className="shrink-0 border-t border-stone-200 pt-4">
            <p className="mb-2 px-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">
              Account
            </p>
            <ThemeToggle />
            <AdminActionForm action={logout}>
              <AdminSubmitButton
                pendingLabel="Signing out…"
                type="submit"
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-bold text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
              >
                Sign out
              </AdminSubmitButton>
            </AdminActionForm>
          </div>
        </div>
      </aside>

      <header className="border-b border-stone-200 bg-white px-5 py-3 xl:hidden">
        <div className="flex items-center justify-between gap-4">
          <Link href="/admin" className="font-black text-emerald-950">
            tini time club<span className="text-violet-500">.</span> admin
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <AdminActionForm action={logout}>
              <AdminSubmitButton
                pendingLabel="Signing out…"
                type="submit"
                className="text-sm font-bold text-stone-500 hover:text-stone-900"
              >
                Sign out
              </AdminSubmitButton>
            </AdminActionForm>
          </div>
        </div>
        <nav
          className="mt-3 flex gap-1 overflow-x-auto pb-1"
          aria-label="Admin"
        >
          {[
            ...CORE_NAV,
            ...MARKETING_NAV,
            ...MODERATION_NAV,
            ...SECONDARY_NAV,
          ].map((item) => navLink(item, active))}
        </nav>
      </header>

      <main className="min-h-screen xl:pl-64">
        <div className="mx-auto max-w-[1480px]">{children}</div>
      </main>
    </div>
  );
}
