"use client";

import { useEffect, type RefObject } from "react";

/** Native scrolling inside the text. Capture the edges and the rest of the dock too. */
export function useDockScroll(ref: RefObject<HTMLFormElement | null>) {
  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    const field = () => form.querySelector<HTMLElement>("[data-dock-scroll]");
    const atEdge = (area: HTMLElement, dy: number) =>
      dy > 0 ? area.scrollTop + area.clientHeight >= area.scrollHeight - 1 : area.scrollTop <= 0;

    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY) return;
      const area = field();
      if (area && area.contains(event.target as Node) && !atEdge(area, event.deltaY)) return;
      event.preventDefault();
      if (!area) return;
      const unit =
        event.deltaMode === 1
          ? parseFloat(getComputedStyle(area).lineHeight)
          : event.deltaMode === 2
            ? area.clientHeight
            : 1;
      area.scrollTop += event.deltaY * unit;
    };

    let lastY = 0;
    const start = (event: TouchEvent) => {
      lastY = event.touches[0]?.clientY ?? 0;
    };
    const move = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !event.cancelable) return;
      const y = event.touches[0]!.clientY;
      const dy = lastY - y;
      lastY = y;
      const area = field();
      if (!dy || (area && area.contains(event.target as Node) && !atEdge(area, dy))) return;
      event.preventDefault();
      if (
        area &&
        !area.contains(event.target as Node) &&
        !(event.target as Element).closest("button")
      ) {
        area.scrollTop += dy;
      }
    };
    form.addEventListener("wheel", wheel, { passive: false });
    form.addEventListener("touchstart", start, { passive: true });
    form.addEventListener("touchmove", move, { passive: false });
    return () => {
      form.removeEventListener("wheel", wheel);
      form.removeEventListener("touchstart", start);
      form.removeEventListener("touchmove", move);
    };
  }, [ref]);
}
