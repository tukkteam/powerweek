"use client";

import type { ReactNode } from "react";
import { useFullView } from "@/components/app/module-sheet";
import { useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import { columnWidth, fitRows, type Density } from "@/lib/room";

/**
 * A list that makes good use of the room its card has, the same way in every module: the
 * richest density (first in `densities`) at which every item fits, in as many columns as the
 * width allows; when none fits them all, as many as fit at the densest, and "+N more", which
 * opens the whole module. Nothing scrolls.
 *
 * `row` draws one item at a density; it must fit the density's height (`fit.row`, or `heightOf`).
 * The list takes the room its parent gives it: put it last in a flex column, or give it a height.
 */
export function FitList<Item, Name extends string>({
  items,
  densities,
  row,
  keyOf,
  heightOf,
  singleColumn,
  gap = 12,
  className = "",
  label,
  after,
}: {
  items: readonly Item[];
  densities: readonly Density<Name>[];
  row: (item: Item, density: Name, index: number) => ReactNode;
  keyOf: (item: Item) => string;
  /** A row's own height at a density, in a column this wide; by default the density's. */
  heightOf?: (item: Item, density: Density<Name>, width: number) => number;
  /** Keep rows aligned when they already have their own internal columns. */
  singleColumn?: boolean;
  gap?: number;
  className?: string;
  /** Accessible name of the list. */
  label?: string;
  /**
   * What follows the list once every item shows (`<Ahead />`, say): it takes the room left below
   * it, and the rows keep their height rather than growing into that room.
   */
  after?: ReactNode;
}) {
  const [measure, space] = useSpace<HTMLDivElement>();
  const fit = fitRows(items.length, space, densities, {
    heightOf: heightOf
      ? (index, density, width) => heightOf(items[index]!, density, width)
      : undefined,
    gap,
    singleColumn,
    stretch: !after,
  });
  const density = densities.find((one) => one.name === fit.density)!;
  const width = columnWidth(space.width, fit.columns, gap);
  const height = (item: Item) => (heightOf ? heightOf(item, density, width) : fit.row);

  // Items in columns, in reading order: the first column top to bottom, then the next.
  const columns: { item: Item; index: number }[][] = [];
  let next = 0;
  for (const count of fit.split) {
    const column: { item: Item; index: number }[] = [];
    for (let k = 0; k < count && next < fit.shown; k += 1, next += 1)
      column.push({ item: items[next]!, index: next });
    columns.push(column);
  }

  return (
    <div ref={measure} className={`flex min-h-0 flex-1 flex-col ${className}`}>
      {space.width > 0 ? (
        <div
          className="grid shrink-0 items-start"
          style={{ gridTemplateColumns: `repeat(${fit.columns}, minmax(0, 1fr))`, columnGap: gap }}
        >
          {columns.map((column, c) => (
            <ol key={c} aria-label={c === 0 ? label : undefined} className="flex min-w-0 flex-col">
              {column.map(({ item, index }) => (
                <li key={keyOf(item)} className="min-w-0" style={{ height: height(item) }}>
                  {row(item, fit.density, index)}
                </li>
              ))}
              {c === columns.length - 1 && fit.more > 0 ? (
                <li style={{ height: fit.row }}>
                  <MoreRow count={fit.more} />
                </li>
              ) : null}
            </ol>
          ))}
        </div>
      ) : null}
      {after && space.width > 0 && fit.more === 0 ? after : null}
    </div>
  );
}

/**
 * The last place of a list too long for its card: how many more there are. It opens the whole
 * module, where everything shows.
 */
export function MoreRow({ count, label }: { count: number; label?: string }) {
  const { dict } = useLocale();
  const full = useFullView();
  return (
    <button
      type="button"
      onClick={full.open}
      aria-label={label ?? `${dict.modules.more(count)}. ${dict.modules.open(full.name)}`}
      className="flex h-full w-full items-center gap-2.5 rounded-[10px] px-1.5 text-left text-[0.875rem] font-bold text-tone hover:bg-surface-raised"
    >
      <span className="type-numeric flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-tone/60 px-1.5 text-[0.75rem]">
        +{count}
      </span>
      <span className="truncate">{label ?? dict.modules.more(count)}</span>
    </button>
  );
}
