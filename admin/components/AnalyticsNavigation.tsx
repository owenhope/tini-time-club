import Link from "next/link";

export default function AnalyticsNavigation({
  items,
  active,
  label,
  children,
}: {
  items: readonly { key: string; href: string; label: string }[];
  active: string;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <nav className="border-y border-stone-200 bg-white px-8" aria-label={label}>
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <div className="flex min-w-0 gap-6 overflow-x-auto">
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.key === active ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 py-3 text-sm font-bold transition ${item.key === active ? "border-violet-700 text-violet-800" : "border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-900"}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
        {children && (
          <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 py-1.5 text-xs text-stone-500">
            {children}
          </div>
        )}
      </div>
    </nav>
  );
}
