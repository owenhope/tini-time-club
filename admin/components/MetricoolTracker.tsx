"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { canTrackMetricool } from "@/lib/metricoolPaths.mjs";

const TRACKER_ID = "753c7099d36c285cbc27bb060dac8bef";
const TRACKER_SCRIPT = "https://tracker.metricool.com/resources/be.js";
const SCRIPT_ID = "metricool-tracker";

declare global {
  interface Window {
    beTracker?: { t: (options: { hash: string }) => void };
  }
}

export default function MetricoolTracker() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const eligible = () =>
      pathname === window.location.pathname &&
      canTrackMetricool(window.location.href, document.referrer);
    if (!eligible()) {
      lastPath.current = null;
      return;
    }

    const track = () => {
      // The script can finish loading after the visitor has navigated away.
      if (!eligible() || !window.beTracker || lastPath.current === pathname)
        return;
      window.beTracker.t({ hash: TRACKER_ID });
      lastPath.current = pathname;
    };
    if (window.beTracker) {
      track();
      return;
    }

    const existing = document.getElementById(SCRIPT_ID);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", track);
    if (!existing && script instanceof HTMLScriptElement) {
      script.id = SCRIPT_ID;
      script.src = TRACKER_SCRIPT;
      script.async = true;
      document.head.appendChild(script);
    }
    return () => script.removeEventListener("load", track);
  }, [pathname]);

  return null;
}
