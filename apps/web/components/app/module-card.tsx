"use client";

import { ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { CardSurface } from "@/components/app/card-surface";
import { useLook } from "@/components/app/look";
import { CLEAR_CORNER, useFullView } from "@/components/app/module-sheet";
import { useRoom } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import type { Room } from "@/lib/room";
import { ModuleIcon } from "@/modules/look";

/**
 * Lower than this, in pixels (five rows and more have it), a card adds from a plus in its header,
 * not a button at its foot: below it, the room a foot button takes is worth more as content.
 */
const ADD_AT_FOOT = 440;
/** Narrower than this, in pixels, a card keeps a slimmer margin. */
const ROOMY = 400;

/**
 * A card's margin, by the room it has rather than the screen it is on: slim in a compact card,
 * a little more in a roomy one, and more again in the sheet that shows the module whole. Every
 * card uses it, so their content lines up whatever draws it.
 */
export function cardPadding(room: Room): string {
  if (!room.bounded) return room.width < ROOMY ? "p-5" : "p-6";
  if (room.form === "compact") return "p-3";
  return room.width < ROOMY ? "p-4" : "p-5";
}

/**
 * The chrome most module cards share: icon, title, a counter and an add button, in the
 * module's tone, shaped by the room the card has (lib/room.ts): smaller in a compact card, the
 * add button as a plus in the header when the card is low, and flat inside the sheet that shows
 * the module whole. A module is free to draw its card another way, by the same rules.
 *
 * The card is a size container (`@max-[14rem]:…` asks how wide it is) and its body is a flex
 * column: a `FitList` placed last takes exactly the room that is left.
 */
export function ModuleCard({
  icon,
  title,
  meta,
  addLabel,
  onAdd,
  settingsLabel,
  onSettings,
  className = "",
  children,
}: {
  /** Another icon instead of the module's, which the person may have changed (`useLook`). */
  icon?: string;
  title: ReactNode;
  meta?: ReactNode;
  addLabel?: string;
  onAdd?: () => void;
  /** The module's own settings, if it has any: a button in the header, but not in a compact card. */
  settingsLabel?: string;
  onSettings?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const room = useRoom();
  const full = useFullView();
  const look = useLook();
  const { dict } = useLocale();
  const compact = room.form === "compact";
  const adds = Boolean(addLabel && onAdd);
  // On the panel, the title opens the whole module: from any card, at any size, everything it
  // holds and every way to change it are one tap away.
  const opens = room.bounded && full.name !== "";
  const heading = (
    <>
      <ModuleIcon
        name={icon ?? look.icon}
        size={compact ? 17 : 20}
        strokeWidth={1.75}
        className="shrink-0 text-tone"
      />
      <span className="truncate">{title}</span>
      {opens ? (
        <ChevronRight
          size={compact ? 14 : 16}
          strokeWidth={2}
          aria-hidden="true"
          className="-ml-0.5 shrink-0 text-ink-muted transition-colors group-hover:text-ink"
        />
      ) : null}
    </>
  );
  const addUp = adds && room.bounded && room.height < ADD_AT_FOOT;
  return (
    <CardSurface
      className={`@container flex min-h-0 flex-col ${room.bounded ? "h-full" : ""} ${cardPadding(room)} ${className}`}
    >
      <header
        className={`flex shrink-0 items-center justify-between ${compact ? "mb-2 gap-1.5" : "mb-3 gap-2"} ${
          full.inside ? CLEAR_CORNER : ""
        }`}
      >
        <h2
          className={`flex min-w-0 ${compact ? "text-[0.9375rem] leading-tight font-bold" : "type-heading"}`}
        >
          {opens ? (
            <button
              type="button"
              onClick={full.open}
              aria-label={dict.modules.open(full.name)}
              className={`group -my-1 -ml-1 flex min-w-0 items-center rounded-[8px] py-1 pl-1 text-left ${
                compact ? "gap-1.5" : "gap-2"
              }`}
            >
              {heading}
            </button>
          ) : (
            <span className={`flex min-w-0 items-center ${compact ? "gap-1.5" : "gap-2"}`}>
              {heading}
            </span>
          )}
        </h2>
        <span className="flex shrink-0 items-center gap-1">
          {meta !== undefined ? (
            <span className={`type-numeric text-ink-muted ${compact ? "text-[0.75rem]" : ""}`}>
              {meta}
            </span>
          ) : null}
          {settingsLabel && onSettings && !compact ? (
            <button
              type="button"
              onClick={onSettings}
              aria-label={settingsLabel}
              className={`-my-1.5 flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink ${
                addUp ? "" : "-mr-1.5"
              }`}
            >
              <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          {addUp ? (
            <button
              type="button"
              onClick={onAdd}
              aria-label={addLabel}
              className="-my-1.5 -mr-1.5 flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
            >
              <Plus size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      </header>
      <CardBody>{children}</CardBody>
      {adds && !addUp ? <AddButton label={addLabel!} onClick={onAdd!} /> : null}
    </CardSurface>
  );
}

/**
 * What a card holds, in the room its box leaves: a flex column. A card plans what it shows so
 * that nothing overflows (lib/room.ts); should something still not fit, the edge that hides more
 * fades out, and the whole module, one tap away, has it all. It never scrolls by wheel or finger:
 * over a card or beside it, the page is what moves. (Not even `overscroll-contain` without
 * scrolling: Chrome stops the page there although there is nothing to scroll.)
 */
export function CardBody({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const mark = () => {
      const start = node.scrollTop > 1;
      const end = node.scrollTop + node.clientHeight < node.scrollHeight - 1;
      const more = start && end ? "both" : start ? "start" : end ? "end" : null;
      if (more) node.dataset.more = more;
      else delete node.dataset.more;
    };
    const sizes = new ResizeObserver(mark);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(node);
      for (const child of node.children) sizes.observe(child);
      mark();
    };
    // Content that comes or goes changes what is hidden, as does a child that grows.
    const content = new MutationObserver(watch);
    content.observe(node, { childList: true });
    watch();
    node.addEventListener("scroll", mark, { passive: true });
    return () => {
      sizes.disconnect();
      content.disconnect();
      node.removeEventListener("scroll", mark);
    };
  }, []);
  return (
    <div
      ref={ref}
      className={`pw-card-body -mx-1 flex min-h-0 flex-1 flex-col overflow-y-hidden px-1 ${className}`}
    >
      {children}
    </div>
  );
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2 inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-full px-3 text-[0.9375rem] font-bold text-ink-muted hover:bg-surface-raised hover:text-ink"
    >
      <Plus size={18} strokeWidth={2} aria-hidden="true" />
      <span className="@max-[14rem]:sr-only">{label}</span>
    </button>
  );
}

/** The first line of a module's box in the week board: its name and one small fact. */
export function CellHeader({ title, extra }: { title: string; extra?: ReactNode }) {
  const { icon } = useLook();
  return (
    <span className="flex items-center justify-between gap-2 text-tone">
      <span className="flex min-w-0 items-center gap-2 font-bold">
        <ModuleIcon name={icon} size={19} className="shrink-0" />
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{title}</span>
      </span>
      {extra !== undefined ? (
        <span className="type-numeric shrink-0 text-sm text-ink-muted">{extra}</span>
      ) : null}
    </span>
  );
}
