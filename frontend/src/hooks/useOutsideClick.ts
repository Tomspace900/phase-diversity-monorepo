import { useEffect, useRef, type RefObject } from "react";

/** A longer movement is a drag: resizing a panel, zooming a map */
const CLICK_TOLERANCE_PX = 4;

/**
 * Clicks that start and end outside the element. On the click, not the press: the layout must not
 * move before the click has reached what it is for. Selecting text from inside to outside, or
 * dragging anything, does not count.
 */
export const useOutsideClick = (
  ref: RefObject<HTMLElement>,
  isActive: boolean,
  onOutside: () => void
): void => {
  const latest = useRef(onOutside);
  useEffect(() => {
    latest.current = onOutside;
  });

  useEffect(() => {
    if (!isActive) return;
    let press: { x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      const isInside = e.target instanceof Node && ref.current?.contains(e.target);
      press = isInside ? null : { x: e.clientX, y: e.clientY };
    };
    const onClick = (e: MouseEvent) => {
      const from = press;
      press = null;
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) <= CLICK_TOLERANCE_PX)
        latest.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [ref, isActive]);
};
