"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { ModuleIcon } from "@/modules/look";

/**
 * The chrome most module cards share: icon, title, a counter and an add button, in the
 * module's tone. A module is free to draw its card another way. The card is a size container:
 * what it holds can ask how wide its box is (`@max-[14rem]:…`), and in a narrow box the add
 * button keeps only its plus.
 */
export function ModuleCard({
  icon,
  title,
  meta,
  addLabel,
  onAdd,
  className = "",
  children,
}: {
  /** The module's icon name. */
  icon: string;
  title: ReactNode;
  meta?: ReactNode;
  addLabel?: string;
  onAdd?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`@container flex h-full min-h-0 flex-col overflow-hidden rounded-[14px] border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      <header className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <h2 className="type-heading flex min-w-0 items-center gap-2">
          <ModuleIcon name={icon} size={20} strokeWidth={1.75} className="shrink-0 text-tone" />
          <span className="truncate">{title}</span>
        </h2>
        {meta !== undefined ? <span className="type-numeric text-ink-muted">{meta}</span> : null}
      </header>
      <CardBody>{children}</CardBody>
      {addLabel && onAdd ? <AddButton label={addLabel} onClick={onAdd} /> : null}
    </section>
  );
}

/**
 * What a card holds, in the room its box leaves. On the panel's grid a card is as tall as its
 * box, so content taller than that scrolls here, and the edge that hides more fades out.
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
      className={`pw-card-body -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 ${className}`}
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
  return (
    <span className="type-label flex items-center justify-between gap-2 text-tone">
      <span className="truncate">{title}</span>
      {extra !== undefined ? <span className="shrink-0 text-ink-muted">{extra}</span> : null}
    </span>
  );
}
