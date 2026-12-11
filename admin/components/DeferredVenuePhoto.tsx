"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Native lazy loading can still fetch the entire 30-photo grid on first paint.
// Keep the tile's dimensions and start loading about two rows before it appears.
export default function DeferredVenuePhoto({
  children,
}: {
  children: ReactNode;
}) {
  const tile = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = tile.current;
    if (!element) return;
    if (!window.IntersectionObserver) {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setVisible(true);
        }
      },
      { rootMargin: "260px 0px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={tile} className="absolute inset-0">
      {visible ? children : <noscript>{children}</noscript>}
    </span>
  );
}
