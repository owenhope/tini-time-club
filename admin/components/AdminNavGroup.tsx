"use client";

import { useSyncExternalStore, useState, useId } from "react";

const CHANGE_EVENT = "ttc-admin-nav-change";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
};

export default function AdminNavGroup({
  title,
  defaultCollapsed = true,
  children,
}: {
  title: string;
  defaultCollapsed?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const storageKey = `ttc-admin-nav-${title.toLowerCase()}`;
  const savedCollapsed = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const preference = window.localStorage.getItem(storageKey);
        return preference === null
          ? defaultCollapsed
          : preference !== "expanded";
      } catch {
        return defaultCollapsed;
      }
    },
    () => defaultCollapsed
  );
  const [override, setOverride] = useState<boolean | null>(null);
  const collapsed = override ?? savedCollapsed;
  const toggle = () => {
    setOverride(!collapsed);
    try {
      window.localStorage.setItem(
        storageKey,
        collapsed ? "expanded" : "collapsed"
      );
    } catch {
      /* Keep the control usable without storage. */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-controls={id}
        className="mb-2 flex w-full items-center justify-between rounded-lg px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400 hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-2 focus-visible:outline-violet-500"
      >
        {title}
        <span aria-hidden="true">{collapsed ? "+" : "−"}</span>
      </button>
      <div id={id} hidden={collapsed} className="space-y-1">
        {children}
      </div>
    </div>
  );
}
