"use client";
// When the pressed control goes away (a form that turns into a sentence, a
// "Cancel" that closes its own area), the focus would fall back to the top
// of the page. focusNext(find) puts it on the element that `find` returns as
// soon as a render has brought it in. A message that always gets the focus
// needs no role="status": screen readers would read it twice.
import { useCallback, useEffect, useRef } from "react";

export function useFocusNext() {
  const next = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useEffect(() => {
    const element = next.current?.();
    if (!element) return;
    next.current = null;
    element.focus();
  });
  return useCallback((find: () => HTMLElement | null | undefined) => {
    next.current = find;
  }, []);
}
