"use client";

import { panelFor } from "@tukkteam/modules";
import {
  DAY_KEYS,
  eachDay,
  DEFAULT_WINDOW,
  isoWeek,
  position,
  weekLoads,
  type DayKey,
  type DayLoad,
} from "@tukkteam/modules/week";
import { ArrowRight, LayoutGrid, Plus, Rows3, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useApp } from "@/components/app/app-provider";
import { CardSurface } from "@/components/app/card-surface";
import { LookProvider } from "@/components/app/look";
import { ModuleBoundary } from "@/components/app/module-boundary";
import { ModuleCount } from "@/components/app/module-count";
import { ModuleDesk } from "@/components/app/module-desk";
import { glanceOf } from "@/components/app/module-face";
import { slideTo } from "@/components/app/page-slide";
import { relationOf, useNowMinutes } from "@/components/app/use-day-clock";
import { useDialogMotion } from "@/components/app/use-dialog-motion";
import { useLongPress } from "@/components/app/use-long-press";
import { useTabPill } from "@/components/app/use-tab-pill";
import { WeekStack } from "@/components/app/week-stack";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { dateRange, dayOfMonth } from "@/lib/format";
import { reducedMotion } from "@/lib/motion";
import { kernelFor } from "@/modules/registry";
import { loadOf, shownModules, summaries, type Shown } from "@/modules/board";
import { ModuleIcon, toneStyle } from "@/modules/look";
import { viewsOf } from "@/modules/views";

type Peek = {
  day: DayKey;
  module: string;
  rect: DOMRect;
} & ({ mode: "hover"; source: HTMLElement } | { mode: "sheet" });

/** Whether a module holds anything on a day: its own answer, or "its load is above zero". */
function hasDay(entry: Shown, day: DayKey): boolean {
  if (!entry.readable) return false;
  const own = viewsOf(entry.module.id)?.hasDay;
  try {
    return own ? own(entry.state, day) : loadOf(entry, day) > 0;
  } catch {
    return false;
  }
}

const HOVER_DELAY = 320;

/**
 * Reading gives each card room to wrap. Overview uses the same glance as a small Today card.
 * The day button always opens Today. In Overview each filled card opens its detail in place.
 */
export function WeekView() {
  const { doc, today, dates, selectDay, edit, thinking, recordsOf } = useApp();
  const { lang, dict } = useLocale();
  const router = useRouter();
  const now = useNowMinutes();
  // A local reading preference. Switching views never edits the plan.
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("pw-week-view") === "overview";
    } catch {
      return false;
    }
  });
  const [peek, setPeek] = useState<Peek | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);

  const kernel = useMemo(() => kernelFor(doc, recordsOf("fuel").get), [doc, recordsOf]);
  const byDay = useMemo(
    () => eachDay((day) => shownModules(panelFor(doc, day), lang, kernel)),
    [doc, lang, kernel],
  );
  const shown = [
    ...new Map(
      DAY_KEYS.flatMap((day) => byDay[day]).map((entry) => [entry.module.id, entry]),
    ).values(),
  ];
  const loads = useMemo(() => weekLoads(kernel, doc), [doc, kernel]);

  const open = useCallback(
    (day: DayKey) => {
      selectDay(day);
      router.push(`/${lang}/app`, { transitionTypes: slideTo("week", "today") });
    },
    [selectDay, router, lang],
  );

  const clearHover = useCallback(() => {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  }, []);

  const startHover = useCallback(
    (day: DayKey, module: string, element: HTMLElement) => {
      clearHover();
      // Firefox may deliver the final scroll event after pointerenter. Only actual
      // movement since entering the card should cancel a pending preview.
      const scrollY = window.scrollY;
      hoverTimer.current = window.setTimeout(() => {
        hoverTimer.current = null;
        if (element.isConnected && window.scrollY === scrollY)
          setPeek((current) =>
            current?.mode === "sheet" || current?.source === element
              ? current
              : {
                  day,
                  module,
                  rect: element.getBoundingClientRect(),
                  mode: "hover",
                  source: element,
                },
          );
      }, HOVER_DELAY);
    },
    [clearHover],
  );

  const hidePreview = useCallback(() => {
    setPeek((current) => (current?.mode === "hover" ? null : current));
  }, []);

  const endHover = useCallback(() => {
    clearHover();
    hidePreview();
  }, [clearHover, hidePreview]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") endHover();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("scroll", hidePreview, { passive: true });
    window.addEventListener("resize", endHover);
    return () => {
      clearHover();
      window.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", hidePreview);
      window.removeEventListener("resize", endHover);
    };
  }, [endHover, clearHover, hidePreview]);

  // Nothing on screen yet: the person chooses what they want to organise, as on Today.
  if (shown.length === 0 && !doc.layouts)
    return (
      <ModuleDesk
        key={JSON.stringify(doc.layout)}
        doc={doc}
        busy={thinking}
        onDone={(order) => {
          if (order) void edit([{ op: "layout.set", modules: order }]);
        }}
      />
    );

  const peeked = peek ? shown.find((entry) => entry.module.id === peek.module) : undefined;
  // Cross in either direction without closing or resetting the preview’s scroll position.
  const leavePreview = (next?: EventTarget | null) => {
    if (
      peek?.mode === "hover" &&
      next instanceof Node &&
      (preview.current?.contains(next) || peek.source.contains(next))
    )
      return;
    endHover();
  };
  const peekTitle = (current: Peek) =>
    `${dict.days.long[current.day]} ${dayOfMonth(dates[current.day])}`;

  return (
    <div className="flex flex-col gap-6">
      <section className="grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,43%)]">
        <div className="flex flex-col gap-3">
          <p className="type-label text-ink-muted">
            {dict.app.weekEyebrow(isoWeek(today.isoDate), dateRange(dates.mon, dates.sun, lang))}
          </p>
          <h1 tabIndex={-1} className="type-display outline-none max-[360px]:text-[1.875rem]">
            {dict.app.weekTitle}
          </h1>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {summaries(shown, null).map((summary) => (
              <li key={summary.id}>
                <ModuleCount module={summary.id} tone={summary.tone}>
                  {summary.text}
                </ModuleCount>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <WeekMode
              compact={compact}
              onChange={(small) => {
                endHover();
                setCompact(small);
                try {
                  localStorage.setItem("pw-week-view", small ? "overview" : "reading");
                } catch {
                  /* The switch also works without storage. */
                }
              }}
            />
            {!compact ? (
              <p className="type-caption hidden text-ink-muted [@media(hover:none)]:block">
                {dict.week.peekHint}
              </p>
            ) : null}
          </div>
        </div>
        <div className={compact ? "hidden lg:block" : ""}>
          <WeekStack
            shown={shown}
            byDay={byDay}
            loads={loads}
            todayKey={today.dayKey}
            onSelect={(day) =>
              document
                .getElementById(`day-${day}`)
                ?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" })
            }
          />
        </div>
      </section>

      <ol
        className={
          compact ? "-mt-2 flex flex-col gap-1.5 max-[360px]:-mx-3 sm:gap-2" : "flex flex-col gap-7"
        }
      >
        {DAY_KEYS.map((day) => {
          const relation = relationOf(day, today.dayKey);
          const progress = relation === "today" && now !== null ? position(now, DEFAULT_WINDOW) : 0;
          return (
            <DayRow
              key={day}
              dayKey={day}
              compact={compact}
              now={now}
              columns={byDay[day].filter((entry) => viewsOf(entry.module.id)?.WeekCell)}
              load={loads[day]}
              date={dates[day]}
              isToday={relation === "today"}
              progress={progress}
              onOpen={() => open(day)}
              onHoverStart={(module, element) => startHover(day, module, element)}
              onHoverEnd={leavePreview}
              onLongPress={(module, element) =>
                setPeek({ day, module, rect: element.getBoundingClientRect(), mode: "sheet" })
              }
            />
          );
        })}
      </ol>

      {peek?.mode === "hover" && peeked ? (
        <HoverCard
          ref={preview}
          key={`${peek.day}-${peek.module}`}
          rect={peek.rect}
          onLeave={leavePreview}
        >
          <DayPeek entry={peeked} dayKey={peek.day} title={peekTitle(peek)} />
        </HoverCard>
      ) : null}

      <PeekSheet
        peek={peek?.mode === "sheet" ? peek : null}
        entry={peeked}
        title={peek ? peekTitle(peek) : ""}
        onClose={() => setPeek(null)}
        onOpenDay={(day) => {
          setPeek(null);
          open(day);
        }}
      />
    </div>
  );
}

function WeekMode({
  compact,
  onChange,
}: {
  compact: boolean;
  onChange: (compact: boolean) => void;
}) {
  const { dict } = useLocale();
  const tabsRef = useTabPill<HTMLDivElement>(compact);
  return (
    <div
      ref={tabsRef}
      role="group"
      aria-label={dict.week.density}
      className="relative flex rounded-full border border-line bg-surface p-1"
    >
      <span aria-hidden="true" className="pw-tab-pill" />
      {[false, true].map((small) => {
        const Icon = small ? Rows3 : LayoutGrid;
        return (
          <button
            key={String(small)}
            type="button"
            aria-pressed={compact === small}
            onClick={() => onChange(small)}
            className={`pw-pressable relative flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors duration-(--duration-quick) ${compact === small ? "text-bg" : "text-ink-muted hover:text-ink"}`}
          >
            <Icon aria-hidden="true" size={16} />
            {small ? dict.week.overview : dict.week.reading}
          </button>
        );
      })}
    </div>
  );
}

/** Everything one module holds on one day; shown on hover (desktop) or long press (touch). */
function DayPeek({ entry, dayKey, title }: { entry: Shown; dayKey: DayKey; title: string }) {
  const { recordsOf, version, today } = useApp();
  const { lang, dict } = useLocale();
  const Peek = viewsOf(entry.module.id)?.Peek;
  return (
    <div
      className="flex flex-col gap-3 [overflow-wrap:anywhere]"
      style={toneStyle(entry.look.tone)}
    >
      <p className="flex items-center gap-2 font-bold text-tone">
        <ModuleIcon name={entry.look.icon} className="shrink-0" size={19} />
        {entry.t.name} · {title}
      </p>
      {Peek ? (
        <ModuleBoundary
          resetKey={version}
          fallback={<p className="type-caption text-ink-muted">{dict.modules.failedBody}</p>}
        >
          <Peek
            data={entry.state}
            t={entry.t}
            lang={lang}
            day={dayKey}
            today={today.dayKey}
            records={recordsOf(entry.module.id)}
          />
        </ModuleBoundary>
      ) : null}
    </div>
  );
}

function DayRow({
  dayKey,
  columns,
  compact,
  now,
  load,
  date,
  isToday,
  progress,
  onOpen,
  onHoverStart,
  onHoverEnd,
  onLongPress,
}: {
  dayKey: DayKey;
  columns: readonly Shown[];
  compact: boolean;
  now: number | null;
  load: DayLoad;
  date: string;
  isToday: boolean;
  progress: number;
  onOpen: () => void;
  onHoverStart: (module: string, element: HTMLElement) => void;
  onHoverEnd: (next?: EventTarget | null) => void;
  onLongPress: (module: string, element: HTMLElement) => void;
}) {
  const { lang, dict } = useLocale();
  const { recordsOf, version, today } = useApp();
  const name = dict.days.long[dayKey];
  const filled = columns.map((entry) => hasDay(entry, dayKey));
  const empty = load.count === 0 && !filled.some(Boolean);
  return (
    <li id={`day-${dayKey}`} className="scroll-mt-24">
      <article
        aria-label={name}
        data-week={compact ? "summary" : "reading"}
        className={
          compact
            ? "grid grid-cols-[2.75rem_minmax(0,1fr)] items-stretch gap-1 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-3"
            : "flex flex-col gap-2"
        }
      >
        <button
          type="button"
          onClick={onOpen}
          aria-current={isToday ? "date" : undefined}
          aria-label={`${dict.week.openDay}: ${name}`}
          className={`group flex min-h-11 items-center rounded-xl text-left ${compact ? "flex-col justify-center gap-1 hover:bg-surface" : "gap-3"} ${isToday ? "text-volt-ink" : ""}`}
        >
          <span
            className={
              compact
                ? "type-label"
                : "font-display stretch-wide text-xl leading-none font-black uppercase sm:text-2xl"
            }
          >
            {compact ? dict.days.short[dayKey] : name}
          </span>
          <span
            className={`type-numeric ${compact ? "text-xl" : "text-lg"} ${isToday ? "" : "text-ink-muted"}`}
          >
            {dayOfMonth(date)}
          </span>
          {!compact ? (
            <>
              {isToday ? (
                <span className="type-label rounded-full bg-volt px-2 py-1 text-on-volt">
                  {dict.app.navToday}
                </span>
              ) : null}
              <span aria-hidden="true" className="h-px flex-1 bg-line" />
              <span className="type-label hidden text-ink-muted group-hover:text-ink sm:block">
                {dict.week.openDay}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </>
          ) : null}
          {isToday ? (
            <span
              aria-hidden="true"
              className={`${compact ? "w-8" : "hidden w-20 md:block"} h-1 overflow-hidden rounded-full bg-ink/10`}
            >
              <span
                className="pw-fill block h-full rounded-full bg-volt-ink"
                style={{ width: `${progress * 100}%` }}
              />
            </span>
          ) : null}
        </button>
        {empty || columns.length === 0 ? (
          <button
            type="button"
            onClick={onOpen}
            className="type-body flex min-h-14 items-center justify-between rounded-[14px] border border-dashed border-line px-4 text-ink-muted hover:border-line-strong"
          >
            {dict.week.freeDay}
            <Plus size={18} aria-hidden="true" />
          </button>
        ) : (
          <div className={compact ? "flex flex-wrap gap-1 sm:gap-2" : "flex flex-wrap gap-3"}>
            {columns.map((entry, index) => {
              const WeekCell = viewsOf(entry.module.id)!.WeekCell!;
              const has = filled[index]!;
              return (
                <Cell
                  key={entry.module.id}
                  entry={entry}
                  compact={compact}
                  filled={has}
                  label={dict.week.openCell(entry.t.name, name)}
                  onOpen={onOpen}
                  onHoverStart={(element) => onHoverStart(entry.module.id, element)}
                  onHoverEnd={onHoverEnd}
                  onLongPress={(element) => onLongPress(entry.module.id, element)}
                  className={
                    compact
                      ? "basis-11"
                      : `${has ? "" : "max-md:hidden"} ${columns.length === 4 ? "basis-[max(18rem,40%)]" : "basis-[19rem]"}`
                  }
                >
                  {/* A module that fails to draw leaves its box empty; the rest of the week stays. */}
                  <ModuleBoundary resetKey={version} fallback={null}>
                    {compact ? (
                      <WeekGlance entry={entry} day={dayKey} now={now} />
                    ) : (
                      <WeekCell
                        data={entry.state}
                        t={entry.t}
                        lang={lang}
                        day={dayKey}
                        today={today.dayKey}
                        records={recordsOf(entry.module.id)}
                      />
                    )}
                  </ModuleBoundary>
                </Cell>
              );
            })}
          </div>
        )}
      </article>
    </li>
  );
}

/** Same short fact as a small Today card. A narrow box keeps the icon and the figure. */
function WeekGlance({ entry, day, now }: { entry: Shown; day: DayKey; now: number | null }) {
  const { today, recordsOf, edit } = useApp();
  const { lang } = useLocale();
  const { module, look, state, t } = entry;
  const relation = relationOf(day, today.dayKey);
  const glance = glanceOf(
    viewsOf(module.id)!,
    {
      data: state,
      t,
      lang,
      day,
      today: today.dayKey,
      records: recordsOf(module.id),
      relation,
      now: relation === "today" ? now : null,
      size: { w: 1, h: 1 },
      dispatch: edit,
      focus: null,
    },
    entry,
  );
  const item = glance.items?.[0];
  const line =
    glance.text ??
    (item
      ? [item.time !== glance.value ? item.time : null, item.text].filter(Boolean).join(" ")
      : (glance.lines?.[0] ?? glance.label));
  return (
    <>
      <span className="flex w-full min-w-0 items-center justify-center gap-1.5 text-tone @min-[8rem]:justify-start">
        <ModuleIcon name={look.icon} size={17} className="shrink-0" />
        <span className="hidden min-w-0 flex-1 truncate text-sm font-bold @min-[8rem]:block">
          {t.name}
        </span>
        <span className="type-numeric hidden text-xs @min-[8rem]:block">{glance.value}</span>
      </span>
      <span className="hidden w-full truncate text-sm font-medium @min-[8rem]:block">{line}</span>
      <span className="type-numeric max-w-full truncate text-xs @min-[8rem]:hidden">
        {glance.value || "•••"}
      </span>
    </>
  );
}

function Cell({
  entry,
  compact,
  filled,
  label,
  onOpen,
  onHoverStart,
  onHoverEnd,
  onLongPress,
  className,
  children,
}: {
  entry: Shown;
  compact: boolean;
  filled: boolean;
  label: string;
  onOpen: () => void;
  onHoverStart: (element: HTMLElement) => void;
  onHoverEnd: (next?: EventTarget | null) => void;
  onLongPress: (element: HTMLElement) => void;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const { dict } = useLocale();
  const { look } = entry;
  // Suppress a second preview when the sheet returns focus to its origin.
  const returning = useRef(false);
  const inspect = () => {
    returning.current = true;
    onHoverEnd();
    if (ref.current) onLongPress(ref.current);
  };
  const press = useLongPress(filled ? inspect : null);
  return (
    <LookProvider look={look}>
      <CardSurface
        as="button"
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup={filled && compact ? "dialog" : undefined}
        aria-keyshortcuts={filled ? "Space" : undefined}
        aria-description={filled ? dict.week.details : undefined}
        data-pressing={press.pressing}
        style={{
          ...toneStyle(look.tone),
          flexGrow: compact ? 1 : (viewsOf(entry.module.id)?.weekWeight ?? 3),
        }}
        onClick={() => {
          if (press.consumeClick()) return;
          if (compact && filled) inspect();
          else {
            onHoverEnd();
            onOpen();
          }
        }}
        onKeyDown={(event) => {
          if (filled && event.key === " ") {
            event.preventDefault();
            if (!event.repeat) inspect();
          }
        }}
        onFocus={(event) => {
          if (returning.current) {
            returning.current = false;
            return;
          }
          if (filled && event.currentTarget.matches(":focus-visible"))
            onHoverStart(event.currentTarget);
        }}
        onBlur={(event) => onHoverEnd(event.relatedTarget)}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse" && filled) onHoverStart(event.currentTarget);
        }}
        onPointerLeave={(event) => {
          press.cancel();
          onHoverEnd(event.relatedTarget);
        }}
        {...press.handlers}
        edge={
          filled
            ? "border-edge hover:border-tone"
            : "border-dashed border-edge hover:border-line-strong"
        }
        className={`pw-press group flex min-w-0 flex-col text-left select-none [-webkit-touch-callout:none] hover:shadow-float ${compact ? "@container min-h-14 items-center justify-center gap-1 px-0.5 py-2 sm:px-2 lg:px-3" : "gap-3 p-4 sm:p-5"} ${className}`}
      >
        {filled ? (
          children
        ) : (
          <span className="flex w-full min-w-0 items-center justify-center gap-2 text-tone">
            <ModuleIcon name={look.icon} size={18} className="shrink-0" />
            <span
              className={`${compact ? "hidden @min-[8rem]:block" : ""} min-w-0 flex-1 truncate font-bold`}
            >
              {entry.t.name}
            </span>
            <Plus
              size={18}
              className={`${compact ? "hidden @min-[8rem]:block" : ""} shrink-0 text-ink-muted`}
              aria-hidden="true"
            />
          </span>
        )}
      </CardSurface>
    </LookProvider>
  );
}

/** Keep the hit area still while the surface rises into place. */
function HoverCard({
  ref,
  rect,
  onLeave,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  rect: DOMRect;
  onLeave: (next: EventTarget | null) => void;
  children: ReactNode;
}) {
  const width = Math.min(window.innerWidth - 24, 440, Math.max(360, rect.width + 48));
  const left = Math.min(
    Math.max(12, rect.left + rect.width / 2 - width / 2),
    window.innerWidth - width - 12,
  );
  const gap = 10;
  const spaceBelow = window.innerHeight - rect.bottom - gap - 100;
  const spaceAbove = rect.top - gap - 12 - 64;
  const below = spaceBelow >= 360 || spaceBelow >= spaceAbove;
  return (
    <div
      ref={ref}
      onPointerLeave={(event) => onLeave(event.relatedTarget)}
      className="fixed z-50"
      style={{
        width,
        left,
        ...(below ? { top: rect.bottom + gap } : { bottom: window.innerHeight - rect.top + gap }),
      }}
    >
      {/* Bridge the gap even when a wide card extends beyond the preview. */}
      <div
        aria-hidden="true"
        className={`absolute ${below ? "bottom-full" : "top-full"}`}
        style={{
          height: gap,
          left: Math.min(0, rect.left - left),
          right: Math.min(0, left + width - rect.right),
        }}
      />
      <div
        role="tooltip"
        tabIndex={-1}
        className="pw-rise overflow-y-auto overscroll-contain [overflow-wrap:anywhere] rounded-[18px] border border-line bg-surface-raised p-4 text-ink shadow-float"
        style={{ maxHeight: Math.max(160, below ? spaceBelow : spaceAbove) }}
      >
        {children}
      </div>
    </div>
  );
}

/** The same detail as a bottom sheet, opened by pressing and holding a box on touch screens. */
function PeekSheet({
  peek,
  entry,
  title,
  onClose,
  onOpenDay,
}: {
  peek: Peek | null;
  entry: Shown | undefined;
  title: string;
  onClose: () => void;
  onOpenDay: (day: DayKey) => void;
}) {
  const { dict } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const { dismiss } = useDialogMotion(ref);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (peek && !dialog.open) dialog.showModal();
    if (!peek && dialog.open) dialog.close();
  }, [peek]);

  return (
    <dialog
      ref={ref}
      aria-label={title || undefined}
      onClose={(event) => {
        // Not when a dialog opened inside this one closes (React passes that on).
        if (event.target === event.currentTarget) onClose();
      }}
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-b-0 border-line bg-surface-raised p-0 text-ink shadow-float sm:mb-auto sm:rounded-3xl sm:border-b"
    >
      {peek && entry ? (
        <div className="pw-stagger flex flex-col gap-4 [overflow-wrap:anywhere] p-5 pb-[max(20px,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-3">
            <span
              className="mx-auto block h-1 w-10 rounded-full bg-line-strong sm:hidden"
              aria-hidden="true"
            />
          </div>
          <DayPeek entry={entry} dayKey={peek.day} title={title} />
          <div className="flex justify-between gap-2 pt-1">
            <Button variant="ghost" onClick={dismiss}>
              <X size={18} strokeWidth={2} aria-hidden="true" />
              {dict.common.close}
            </Button>
            <Button variant="primary" onClick={() => onOpenDay(peek.day)}>
              {dict.week.openDay}
              <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
