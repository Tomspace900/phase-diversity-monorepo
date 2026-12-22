import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** Runs visible side by side in the band, Compare and Tree */
export const VISIBLE_RUNS = 4;

const smooth = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

export interface RunColumns {
  bandRef: React.RefObject<HTMLDivElement>;
  /** Of the scrolling element of Compare or Tree, mounted after the band */
  boardRef: (element: HTMLDivElement | null) => void;
  onBandScroll: () => void;
  onBoardScroll: () => void;
  /** Index of the leftmost visible run */
  first: number;
  lastFirst: number;
  scrollTo: (first: number) => void;
  /** Bring a run into view if it is hidden */
  reveal: (index: number) => void;
}

/** One horizontal scroll shared by the run band and the view under it */
export const useRunColumns = (count: number, columnWidth: number): RunColumns => {
  const bandRef = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement | null>(null);
  // Position given to an element by the other one: its scroll event must not come back
  const given = useRef(new Map<HTMLElement, number>());
  const lastFirst = Math.max(0, count - VISIBLE_RUNS);
  const [scrolled, setScrolled] = useState(lastFirst);
  const first = Math.min(scrolled, lastFirst);

  const place = useCallback((element: HTMLElement | null, left: number) => {
    if (!element || Math.abs(element.scrollLeft - left) < 1) return;
    element.scrollLeft = left;
    given.current.set(element, element.scrollLeft);
  }, []);

  const follow = useCallback(
    (from: HTMLElement | null, to: HTMLElement | null) => {
      if (!from) return;
      const left = from.scrollLeft;
      if (given.current.get(from) === left) {
        given.current.delete(from);
        return;
      }
      given.current.delete(from);
      place(to, left);
      if (columnWidth > 0) setScrolled(Math.round(left / columnWidth));
    },
    [columnWidth, place]
  );

  const onBandScroll = useCallback(() => follow(bandRef.current, board.current), [follow]);
  const onBoardScroll = useCallback(() => follow(board.current, bandRef.current), [follow]);

  const boardRef = useCallback(
    (element: HTMLDivElement | null) => {
      board.current = element;
      if (bandRef.current) place(element, bandRef.current.scrollLeft);
    },
    [place]
  );

  // Other width: same runs in view
  const firstRef = useRef(first);
  firstRef.current = first;
  useLayoutEffect(() => {
    place(bandRef.current, firstRef.current * columnWidth);
    place(board.current, firstRef.current * columnWidth);
  }, [columnWidth, place]);

  const scrollTo = useCallback(
    (to: number) =>
      bandRef.current?.scrollTo({
        left: Math.max(0, Math.min(lastFirst, to)) * columnWidth,
        behavior: smooth(),
      }),
    [columnWidth, lastFirst]
  );

  const reveal = useCallback(
    (index: number) => {
      const at = firstRef.current;
      if (index < at) scrollTo(index);
      else if (index >= at + VISIBLE_RUNS) scrollTo(index - VISIBLE_RUNS + 1);
    },
    [scrollTo]
  );

  return {
    bandRef,
    boardRef,
    onBandScroll,
    onBoardScroll,
    first,
    lastFirst,
    scrollTo,
    reveal,
  };
};
