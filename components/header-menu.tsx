"use client";
// The header's menu on phones: a <details>, so it opens without JavaScript
// too. With it, the menu closes when an entry is chosen, on Escape (the
// focus goes back to its button), on a tap outside and on going back.
import { useEffect, useRef, type ReactNode } from "react";

export function HeaderMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.current?.open) return;
      close();
      menu.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("popstate", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", close);
    };
  }, []);
  return (
    <details className="menu" ref={menu}>
      <summary aria-label={label}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </svg>
      </summary>
      <div
        className="menu-panel"
        role="group"
        aria-label={label}
        onClick={(e) => {
          if ((e.target as Element).closest("a")) close();
        }}
      >
        {children}
      </div>
    </details>
  );
}
