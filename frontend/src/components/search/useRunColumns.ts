import { useCallback, useLayoutEffect, useRef } from "react";

/** Runs visible side by side in the band and Compare */
export const VISIBLE_RUNS = 4;

/** Card of the initial setup, before the first run */
export const SETUP_CELL_WIDTH = 150;

const smooth = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

export interface RunColumns {
  bandRef: React.RefObject<HTMLDivElement>;
  /** Of the scrolling element of Compare, mounted after the band */
  boardRef: (element: HTMLDivElement | null) => void;
  onBandScroll: () => void;
  onBoardScroll: () => void;
  /** Bring a run into view if it is hidden, −1 = initial setup */
  reveal: (index: number) => void;
}

/** One horizontal scroll shared by the run band and Compare. `offset` = what precedes the runs. */
export const useRunColumns = (count: number, columnWidth: number, offset: number): RunColumns => {
  const bandRef = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement | null>(null);
  // Position given to an element by the other one: its scroll event must not come back
  const given = useRef(new Map<HTMLElement, number>());
  /** Index of the leftmost visible run, negative = from the very beginning */
  const first = useRef(count - VISIBLE_RUNS);
  const leftOf = useCallback(
    (index: number) => (index < 0 ? 0 : offset + index * columnWidth),
    [offset, columnWidth]
  );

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
      first.current =
        left < offset / 2 ? -1 : Math.max(0, Math.round((left - offset) / columnWidth));
    },
    [columnWidth, offset, place]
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

  // Other width, or other view: same runs in view
  useLayoutEffect(() => {
    place(bandRef.current, leftOf(first.current));
    place(board.current, leftOf(first.current));
  }, [leftOf, place]);

  const reveal = useCallback(
    (index: number) => {
      const band = bandRef.current;
      if (!band) return;
      const start = leftOf(index);
      const end = index < 0 ? offset : start + columnWidth;
      const { scrollLeft, clientWidth } = band;
      // The first run comes with the initial setup
      if (start < scrollLeft - 1)
        band.scrollTo({ left: index === 0 ? 0 : start, behavior: smooth() });
      else if (end > scrollLeft + clientWidth + 1)
        band.scrollTo({ left: end - clientWidth, behavior: smooth() });
    },
    [columnWidth, leftOf, offset]
  );

  return {
    bandRef,
    boardRef,
    onBandScroll,
    onBoardScroll,
    reveal,
  };
};
