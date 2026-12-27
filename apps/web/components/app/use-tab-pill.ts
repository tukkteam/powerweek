"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Places the tabs' pill under the active tab, as a clip of a layer as wide as the tabs: no
 * measuring against the page, so it slides straight across however far the page was scrolled
 * (a `layoutId` measured it against the page and came in from far above or below). The CSS is
 * `pw-tab-pill` in app/globals.css. Returns the ref for the tabs.
 */
export function useTabPill<T extends HTMLElement = HTMLElement>(active: string | boolean | null) {
  const tabs = useRef<T>(null);
  useLayoutEffect(() => {
    if (tabs.current) placePill(tabs.current);
  }, [active]);
  // Fonts arriving or the language changing resize the tabs: the pill follows, without a slide.
  // One observer for good: a new one reports at once, and that would stop every slide.
  useEffect(() => {
    const nav = tabs.current;
    if (!nav) return;
    const resized = new ResizeObserver(() => {
      nav.dataset.still = "";
      placePill(nav);
      requestAnimationFrame(() => delete nav.dataset.still);
    });
    resized.observe(nav);
    return () => resized.disconnect();
  }, []);
  return tabs;
}

function placePill(nav: HTMLElement) {
  const tab = nav.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
  nav.dataset.pill = tab ? "on" : "off";
  if (!tab) return;
  const right = nav.clientWidth - tab.offsetLeft - tab.offsetWidth;
  nav.style.setProperty("--pill-left", `${tab.offsetLeft}px`);
  nav.style.setProperty("--pill-right", `${right}px`);
}
