"use client";

import { Settings } from "lucide-react";
import { MotionConfig } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AppProvider, useApp } from "@/components/app/app-provider";
import { ChangeReceipt, NoticeToast } from "@/components/app/change-receipt";
import { SCREENS, slideTo, type Screen } from "@/components/app/page-slide";
import { SwapSlide } from "@/components/app/swap-slide";
import { VoiceDock } from "@/components/app/voice-dock";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/ui/wordmark";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      {/* Springs from `motion` follow the reduced-motion setting: no movement, only fades. */}
      <MotionConfig reducedMotion="user">
        <Chrome>{children}</Chrome>
      </MotionConfig>
    </AppProvider>
  );
}

function Chrome({ children }: { children: ReactNode }) {
  const { phase } = useApp();
  const { lang, dict } = useLocale();
  const pathname = usePathname();
  const base = `/${lang}/app`;
  const isSettings = pathname.startsWith(`${base}/settings`);
  const isWeek = pathname.startsWith(`${base}/week`);
  const screen: Screen | null = isSettings
    ? "settings"
    : isWeek
      ? "week"
      : pathname === base
        ? "today"
        : null;

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const wentBack = useWentBack();
  const tabsRef = useTabPill(screen);
  useFocusOnArrival(screen);

  const tabs = [
    { href: base, label: dict.app.navToday, screen: "today" as const },
    { href: `${base}/week`, label: dict.app.navWeek, screen: "week" as const },
  ];

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-volt focus:px-4 focus:py-2 focus:text-on-volt"
      >
        {dict.common.skipToContent}
      </a>

      <header
        className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md"
        style={{ viewTransitionName: "pw-header" }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
          <Link
            href={base}
            transitionTypes={slideTo(screen, "today")}
            aria-label="PowerWeek"
            className="shrink-0"
          >
            <Wordmark className="text-[0.9375rem] sm:text-[1.0625rem]" />
          </Link>
          <div className="flex items-center gap-0.5 sm:gap-1">
            <nav
              ref={tabsRef}
              aria-label={dict.app.pulseLabel}
              className="relative flex gap-1 rounded-full border border-line bg-surface p-1"
            >
              {/* One pill for the tabs, first so the labels sit on it: it slides to the active one. */}
              <span aria-hidden="true" className="pw-tab-pill" />
              {tabs.map((tab) => {
                const active = tab.screen === screen;
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    transitionTypes={slideTo(screen, tab.screen)}
                    aria-current={active ? "page" : undefined}
                    className={`pw-pressable relative flex h-9 items-center rounded-full px-3 text-sm font-bold transition-colors duration-(--duration-quick) sm:px-4 ${
                      active ? "text-bg" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    <span className="relative">{tab.label}</span>
                  </Link>
                );
              })}
            </nav>
            <Link
              href={`${base}/settings`}
              transitionTypes={slideTo(screen, "settings")}
              aria-label={dict.app.navSettings}
              aria-current={isSettings ? "page" : undefined}
              className={`pw-pressable flex size-11 items-center justify-center rounded-full transition-colors ${
                isSettings ? "text-volt-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-48 sm:px-6 sm:pt-8">
        {/* Settings stay within reach when the plan cannot be loaded: signing out and deleting
            the account must never depend on it. */}
        {phase === "ready" || (phase !== "loading" && isSettings) ? (
          // The links slide the screens themselves (PageSlide); this is for the browser's buttons.
          <SwapSlide
            at={screen ? SCREENS.indexOf(screen) : -1}
            reach="screen"
            when={wentBack}
            className="pw-fade"
          >
            {children}
          </SwapSlide>
        ) : phase !== "loading" ? (
          <div className="flex max-w-xl flex-col items-start gap-4 py-16">
            <p className="type-heading">
              {phase === "outdated" ? dict.errors.outdated : dict.errors.generic}
            </p>
            {/* A full reload: it starts over, and brings the newer build when there is one. */}
            <Button variant="secondary" onClick={() => window.location.reload()}>
              {phase === "outdated" ? dict.common.reload : dict.common.retry}
            </Button>
          </div>
        ) : (
          <LoadingWeek label={dict.common.loading} />
        )}
      </main>

      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6"
        style={{ viewTransitionName: "pw-dock" }}
      >
        <div className="pointer-events-auto mx-auto flex w-full max-w-[640px] flex-col gap-3">
          <NoticeToast />
          <ChangeReceipt />
          {!isSettings && phase === "ready" ? <VoiceDock /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Places the tabs' pill under the active tab, as a clip of a layer as wide as the tabs: no
 * measuring against the page, so it slides straight across however far the page was scrolled
 * (a `layoutId` measured it against the page and came in from far above or below). The CSS is
 * `pw-tab-pill` in app/globals.css. Returns the ref for the tabs.
 */
function useTabPill(screen: Screen | null) {
  const tabs = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (tabs.current) placePill(tabs.current);
  }, [screen]);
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
  const tab = nav.querySelector<HTMLElement>('a[aria-current="page"]');
  nav.dataset.pill = tab ? "on" : "off";
  if (!tab) return;
  const right = nav.clientWidth - tab.offsetLeft - tab.offsetWidth;
  nav.style.setProperty("--pill-left", `${tab.offsetLeft}px`);
  nav.style.setProperty("--pill-right", `${right}px`);
}

/** The part of the Navigation API's event used here; TypeScript's DOM types don't have it yet. */
interface NavigateEvent extends Event {
  navigationType: "push" | "replace" | "reload" | "traverse";
  hasUAVisualTransition?: boolean;
}

/**
 * Whether the screen is changing because of the browser's back or forward button. React skips
 * view transitions there, so the screen slides another way. Not when the browser already moved
 * the page itself (iOS and Android swipe back), nor when it cannot say whether it did.
 *
 * `popstate` is too late: the router has changed the screen by the time it gets here.
 */
function useWentBack(): () => boolean {
  const back = useRef(false);
  useEffect(() => {
    const navigation = (window as { navigation?: EventTarget }).navigation;
    const onNavigate = (event: Event) => {
      const { navigationType, hasUAVisualTransition } = event as NavigateEvent;
      back.current = navigationType === "traverse" && hasUAVisualTransition === false;
    };
    navigation?.addEventListener("navigate", onNavigate);
    return () => navigation?.removeEventListener("navigate", onNavigate);
  }, []);
  return useCallback(() => back.current, []);
}

/**
 * When a screen goes and takes the focus with it (a day opened from the week board, the browser's
 * back and forward), the focus goes to the new screen's heading, so it is read out and the
 * keyboard carries on from there. A tab that was pressed is still there, and keeps it.
 */
function useFocusOnArrival(screen: Screen | null) {
  const last = useRef(screen);
  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    const focused = document.activeElement;
    // Outside the screens (a tab), it is still there. Asked first: it costs no layout.
    if (focused && focused !== document.body && !focused.closest("#main")) return;
    if (focused?.closest("#main") && focused.getClientRects().length > 0) return;
    // Next.js keeps the screens you leave, hidden, and what slides out is an inert copy
    // (swap-slide.tsx): the heading is the one that shows and can take the focus.
    const headings = document.querySelectorAll<HTMLElement>("#main h1[tabindex]");
    [...headings]
      .find((heading) => heading.getClientRects().length > 0 && !heading.closest("[inert]"))
      ?.focus({ preventScroll: true });
  }, [screen]);
}

function LoadingWeek({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6 py-4">
      <span className="sr-only">{label}</span>
      <span className="block h-3 w-28 animate-pulse rounded-full bg-surface-raised" />
      <span className="block h-11 w-64 animate-pulse rounded-xl bg-surface-raised" />
      <div className="grid gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-4">
        <div
          aria-hidden="true"
          className="grid h-24 max-w-xl grid-cols-7 items-end gap-2 lg:h-auto lg:max-w-none lg:grid-cols-1 lg:gap-6 lg:rounded-[14px] lg:border lg:border-line lg:p-6"
        >
          {[0.5, 0.3, 0.8, 0.4, 0.65, 0.2, 0.35].map((h, i) => (
            <span
              key={i}
              className="mx-auto block h-(--h) w-full max-w-7 animate-pulse rounded-full bg-surface-raised lg:mx-0 lg:h-3.5 lg:w-(--h) lg:max-w-none"
              style={{ "--h": `${h * 100}%` } as CSSProperties}
            />
          ))}
        </div>
        <span className="hidden h-80 animate-pulse rounded-[14px] bg-surface lg:block" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <span key={i} className="block h-48 animate-pulse rounded-[14px] bg-surface" />
        ))}
      </div>
    </div>
  );
}
