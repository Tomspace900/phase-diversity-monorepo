import { useCallback, useEffect, useRef, useState } from "react";

/** Below this width, the pages with several panels scroll sideways */
export const MIN_PAGE_WIDTH = 1120;

const load = <S extends Record<string, number>>(key: string, defaults: S): S => {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
    return Object.fromEntries(
      Object.entries(defaults).map(([name, value]) => [
        name,
        Number.isFinite(stored?.[name]) ? stored[name] : value,
      ])
    ) as S;
  } catch {
    return defaults;
  }
};

/** Width of a page and sizes of its panels, in px, remembered in the browser */
export const usePanelSizes = <S extends Record<string, number>>(
  storageKey: string,
  defaults: S
) => {
  const pageRef = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<S>(() => load(storageKey, defaults));
  const [width, setWidth] = useState(() => Math.max(MIN_PAGE_WIDTH, window.innerWidth));

  useEffect(() => {
    if (!pageRef.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(pageRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sizes));
    } catch {
      // Not remembered, that is all
    }
  }, [storageKey, sizes]);

  const setSize = useCallback(
    (name: keyof S, value: number) => setSizes((current) => ({ ...current, [name]: value })),
    []
  );

  return { pageRef, width, sizes, setSize };
};
