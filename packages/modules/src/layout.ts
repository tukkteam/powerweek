import { DAY_KEYS, DayKeySchema, type DayKey } from "./week/days";
import { z } from "zod";
import { MAX_LAYOUT, isOnScreen, layoutIds, type Doc } from "./doc";
import { looseInt, opt } from "./fields";
import {
  GRID_COLUMNS,
  MAX_HEIGHT,
  MAX_ROW,
  bottomOf,
  byReading,
  flow,
  putAt,
  samePlaces,
  nearestSize,
  resizeIn,
  rise,
  sameSize,
  settle,
  stepSize,
  tidy,
  withinRows,
  type Place,
  type Size,
} from "./grid";
import type { SystemContext, SystemOperationSpec } from "./kernel";
import type { AnyInput, AnyModule, ModuleId } from "./module";

/** An empty override is an intentionally empty day. Equal custom grids share edits in the UI. */
export function panelFor(doc: Doc, day: DayKey): Doc {
  const layout = doc.layouts?.[day];
  return layout ? { ...doc, layout } : doc;
}

export function sharingPanel(doc: Doc, day: DayKey): DayKey[] {
  const own = doc.layouts?.[day];
  return DAY_KEYS.filter((key) => {
    const other = doc.layouts?.[key];
    return own ? !!other && samePlaces(own, other) : !other;
  });
}

function assignPanel(doc: Doc, day: DayKey, layout: Place[] | undefined) {
  if (!layout || samePlaces(layout, doc.layout)) {
    if (doc.layouts) delete doc.layouts[day];
  } else (doc.layouts ??= {})[day] = layout;
}

function compact(doc: Doc) {
  if (!doc.layouts) return;
  if (!Object.keys(doc.layouts).length) delete doc.layouts;
  else if (doc.layouts.mon && sharingPanel(doc, "mon").length === 7) {
    doc.layout = doc.layouts.mon;
    delete doc.layouts;
  }
}

const days = z
  .array(DayKeySchema)
  .min(1)
  .max(7)
  .refine((list) => new Set(list).size === list.length);

/** Apply a normal grid operation independently to each requested day. The kernel rolls the
 * entire operation back if any target fails. Without days only the default changes. */
function scoped<M extends AnyModule>(
  spec: SystemOperationSpec<M, AnyInput>,
): SystemOperationSpec<M, AnyInput> {
  return {
    ...spec,
    input: z.intersection(
      spec.input,
      z.object({ days: days.optional(), day: z.never().optional() }),
    ),
    apply(doc, input, ctx) {
      if (!input.days) return spec.apply(doc, input, ctx);
      for (const day of input.days as DayKey[]) {
        const view = { ...panelFor(doc, day) };
        const reason = spec.apply(view, input, {
          ...ctx,
          change: (change) => ctx.change({ ...change, day }),
        });
        if (reason === "noop") continue;
        if (reason) return reason;
        assignPanel(doc, day, view.layout);
      }
      compact(doc);
    },
  };
}

/** A module named by its id ("fuel") or by its name in any language ("Comidas"). */
const reference = z.string().trim().min(1).max(64);
const position = looseInt(1, MAX_LAYOUT);

/** Whether the ids, in reading order, are the same and in the same order. */
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * `places` with `id` (already in it) where it reads as the `to`-th module, counted from 0. It
 * takes the cell of the module that will come after it, which moves down, or goes under
 * everything at the end. When its width cannot keep that order there (a wide module next to a
 * narrow one), the screen is laid out again in the new order, each module keeping its size.
 */
function toPosition(places: readonly Place[], id: ModuleId, to: number): Place[] {
  const own = places.find((place) => place.module === id)!;
  const rest = places.filter((place) => place.module !== id);
  const restIds = layoutIds({ layout: rest });
  const next = rest.find((place) => place.module === restIds[to]);
  const tried = putAt(places, { ...own, x: next ? next.x : 0, y: next ? next.y : bottomOf(rest) });
  const wanted = [...restIds];
  wanted.splice(to, 0, id);
  if (sameIds(layoutIds({ layout: tried }), wanted)) return tried;
  const byId = new Map(places.map((place) => [place.module, place]));
  return flow(wanted.map((module) => byId.get(module)!));
}

/** Whether this build knows the module. One it does not know belongs to another device. */
const known = <M extends AnyModule>(ctx: SystemContext<M>, id: ModuleId) =>
  ctx.modules.some((module) => module.id === id);

/**
 * Receipt lines for a new screen: what came on, what left, what changed size, and the new order
 * when the modules that stayed now read in another order or only moved. False when nothing
 * changed.
 */
function report<M extends AnyModule>(
  before: readonly Place[],
  after: readonly Place[],
  ctx: SystemContext<M>,
): boolean {
  const was = layoutIds({ layout: [...before] });
  const now = layoutIds({ layout: [...after] });
  let changed = false;
  for (const id of was)
    if (!now.includes(id)) {
      ctx.change({ kind: "remove", module: "app", scope: "app", label: id });
      changed = true;
    }
  for (const id of now)
    if (!was.includes(id)) {
      ctx.change({ kind: "add", module: "app", scope: "app", label: id });
      changed = true;
    }
  // A module given another size says so, with its new size.
  for (const place of after) {
    const was = before.find((other) => other.module === place.module);
    if (!was || sameSize(was, place)) continue;
    ctx.change({
      kind: "update",
      module: "app",
      scope: "app",
      label: place.module,
      data: { columns: place.w, rows: place.h },
    });
    changed = true;
  }
  // A module that moves down to make room for a new one has not been moved by anyone: the line
  // is for a new reading order, or for boxes moved when nothing else changed.
  const stayed = was.filter((id) => now.includes(id));
  const reordered = !sameIds(
    stayed,
    now.filter((id) => was.includes(id)),
  );
  // What the size changes alone would have done to the boxes; anything else moved.
  let expected = before.filter((place) => now.includes(place.module));
  for (const place of after) {
    const was = before.find((other) => other.module === place.module);
    if (was && !sameSize(was, place)) expected = resizeIn(expected, place.module, place);
  }
  const kept = after.filter((place) => was.includes(place.module));
  const moved = !samePlaces(
    expected.filter((place) => after.some((other) => other.module === place.module)),
    kept,
  );
  if (reordered || (moved && !now.some((id) => !was.includes(id)))) {
    ctx.change({ kind: "move", module: "app", scope: "app", label: "", data: { order: now } });
    changed = true;
  }
  return changed;
}

/**
 * The screen is part of the document: which modules a person sees and where, on a grid of four
 * columns. These operations change it, so the screen can be arranged by voice and undone like
 * anything else. Taking a module off the screen never deletes its data, and what was under it
 * rises into the room it took (ADR 0016).
 */
export function layoutOperations<M extends AnyModule>(): Record<
  string,
  SystemOperationSpec<M, AnyInput>
> {
  const add: SystemOperationSpec<M, { module: string; position?: number }> = {
    input: z.object({ module: reference, position: opt(position) }),
    examples: [{ fields: { module: "<module id>" }, hint: "puts a module on screen, at the end" }],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      if (isOnScreen(doc, module.id)) return "noop";
      if (doc.layout.length >= MAX_LAYOUT) return "limit";
      const size = ctx.sizeOf(module.id);
      const below = [...doc.layout, { module: module.id, x: 0, y: bottomOf(doc.layout), ...size }];
      // In the place of the module that is there now, which moves down to make room.
      const next = input.position
        ? toPosition(below, module.id, Math.min(doc.layout.length, input.position - 1))
        : below;
      if (!withinRows(next)) return "limit";
      doc.layout = next;
      ctx.change({ kind: "add", module: "app", scope: "app", label: module.id });
    },
  };

  const remove: SystemOperationSpec<M, { module: string }> = {
    input: z.object({ module: reference }),
    examples: [
      {
        fields: { module: "<module id>" },
        hint: "takes a module off the screen; everything in it is kept for when it comes back",
      },
    ],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      if (!isOnScreen(doc, module.id)) return "noop";
      doc.layout = rise(doc.layout.filter((place) => place.module !== module.id));
      ctx.change({ kind: "remove", module: "app", scope: "app", label: module.id });
    },
  };

  const move: SystemOperationSpec<M, { module: string; position: number }> = {
    input: z.object({ module: reference, position }),
    examples: [
      {
        fields: { module: "<module id>", position: 1 },
        hint: "moves a module to the n-th place in reading order (1 is the top left, the last place is under everything)",
      },
    ],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      const place = doc.layout.find((other) => other.module === module.id);
      if (!place) return "not_found";
      const ids = layoutIds(doc);
      const to = Math.min(ids.length, input.position) - 1;
      if (ids[to] === module.id) return "noop";
      const next = toPosition(doc.layout, module.id, to);
      if (!withinRows(next)) return "limit";
      doc.layout = next;
      ctx.change({
        kind: "move",
        module: "app",
        scope: "app",
        label: module.id,
        data: { position: layoutIds(doc).indexOf(module.id) + 1 },
      });
    },
  };

  const place: SystemOperationSpec<M, { module: string; column: number; row: number }> = {
    input: z.object({
      module: reference,
      column: looseInt(1, GRID_COLUMNS),
      row: looseInt(1, MAX_ROW + 1),
    }),
    examples: [
      {
        fields: { module: "<module id>", column: 3, row: 1 },
        hint: "puts a module with its top left corner in that cell; what is there moves down",
      },
    ],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      const was = doc.layout.find((other) => other.module === module.id);
      if (!was && doc.layout.length >= MAX_LAYOUT) return "limit";
      const size = was ?? { ...ctx.sizeOf(module.id) };
      // A row under everything else is the first free one: a misheard "row 100" does not send
      // a module far down an empty page.
      const others = doc.layout.filter((other) => other.module !== module.id);
      const next = putAt(doc.layout, {
        module: module.id,
        x: input.column - 1,
        y: Math.min(input.row - 1, bottomOf(others)),
        w: size.w,
        h: size.h,
      });
      if (samePlaces(doc.layout, next)) return "noop";
      if (!withinRows(next)) return "limit";
      doc.layout = next;
      const landed = next.find((other) => other.module === module.id)!;
      ctx.change({
        kind: was ? "move" : "add",
        module: "app",
        scope: "app",
        label: module.id,
        data: { column: landed.x + 1, row: landed.y + 1 },
      });
    },
  };

  const resize: SystemOperationSpec<
    M,
    { module: string; size?: "bigger" | "smaller"; columns?: number; rows?: number }
  > = {
    input: z.object({
      module: reference,
      size: opt(z.enum(["bigger", "smaller"])),
      columns: opt(looseInt(1, GRID_COLUMNS)),
      rows: opt(looseInt(1, MAX_HEIGHT)),
    }),
    examples: [
      {
        fields: { module: "<module id>", size: "bigger" },
        hint: "one step bigger or smaller: 1×1, 2×2, 4×2, 4×4, 4×6, 4×8",
      },
      {
        fields: { module: "<module id>", columns: 2, rows: 2 },
        hint: "that many columns (1–4) and rows (1–8); leave one out to keep it",
      },
    ],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      const box = doc.layout.find((place) => place.module === module.id);
      if (!box) return "not_found";
      const sizes = ctx.sizesOf(module.id);
      const wanted =
        input.columns !== undefined || input.rows !== undefined
          ? nearestSize(sizes, { w: input.columns, h: input.rows }, box)
          : input.size
            ? stepSize(sizes, box, input.size)
            : null;
      if (!wanted) return input.size ? "limit" : "invalid";
      if (sameSize(wanted, box)) return "noop";
      const next = resizeIn(doc.layout, module.id, wanted);
      if (!withinRows(next)) return "limit";
      doc.layout = next;
      ctx.change({
        kind: "update",
        module: "app",
        scope: "app",
        label: module.id,
        data: { columns: wanted.w, rows: wanted.h },
      });
    },
  };

  const set: SystemOperationSpec<M, { modules: string[] }> = {
    input: z.object({ modules: z.array(reference).max(MAX_LAYOUT) }),
    examples: [
      {
        fields: { modules: ["<module id>", "<module id>"] },
        hint: "the screen shows exactly these modules in this reading order",
        // True of every module a model can name. One this build does not know stays as it is.
      },
    ],
    apply(doc, input, ctx) {
      const wanted: string[] = [];
      for (const name of input.modules) {
        const module = ctx.find(name);
        if (module && !wanted.includes(module.id)) wanted.push(module.id);
      }
      if (input.modules.length > 0 && wanted.length === 0) return "not_found";
      const before = doc.layout;
      const ids = layoutIds(doc);
      // A module on screen that this build does not know cannot be named here, and is not ours
      // to take off: another device may be showing it. It stays right after what came before
      // it, so taking a module off or moving one never moves it on that other screen.
      let anchor: string | null = null;
      for (const id of ids) {
        if (known(ctx, id)) {
          if (wanted.includes(id)) anchor = id;
          continue;
        }
        wanted.splice(anchor === null ? 0 : wanted.indexOf(anchor) + 1, 0, id);
        anchor = id;
      }
      if (wanted.length > MAX_LAYOUT) return "limit";
      const boxOf = (id: string) => before.find((place) => place.module === id);
      const stayed = ids.filter((id) => wanted.includes(id));
      let next: Place[];
      if (sameIds(stayed, wanted.slice(0, stayed.length))) {
        // The same order, with any new ones at the end: the modules that stay keep their boxes
        // and new ones go below them.
        const kept = before.filter((place) => wanted.includes(place.module));
        const fresh = flow(
          wanted.filter((id) => !boxOf(id)).map((id) => ({ module: id, ...ctx.sizeOf(id) })),
        );
        const below = bottomOf(kept);
        next = [...kept, ...fresh.map((place) => ({ ...place, y: place.y + below }))];
      } else {
        // A new order: everything is laid out again in it, each module keeping its size.
        next = flow(wanted.map((id) => ({ module: id, ...(boxOf(id) ?? ctx.sizeOf(id)) })));
      }
      if (!report(before, next, ctx)) return "noop";
      doc.layout = next;
    },
  };

  const arrange: SystemOperationSpec<
    M,
    { places: { module: string; x: number; y: number; w: number; h: number }[] }
  > = {
    input: z.object({
      places: z
        .array(
          z.object({
            module: reference,
            x: looseInt(0, GRID_COLUMNS - 1),
            y: looseInt(0, MAX_ROW),
            w: looseInt(1, GRID_COLUMNS),
            h: looseInt(1, MAX_HEIGHT),
          }),
        )
        .max(MAX_LAYOUT),
    }),
    examples: [
      {
        fields: { places: [{ module: "<module id>", x: 0, y: 0, w: 4, h: 3 }] },
        hint: "the whole screen at once, as the panel editor leaves it; prefer the operations above",
      },
    ],
    apply(doc, input, ctx) {
      const places: Place[] = [];
      for (const given of input.places) {
        const module = ctx.find(given.module);
        if (!module || places.some((other) => other.module === module.id)) continue;
        // At a size the module allows: the closest one.
        const sizes = ctx.sizesOf(module.id);
        const size = sizes.some((allowed) => sameSize(allowed, given))
          ? { w: given.w, h: given.h }
          : nearestSize(sizes, given);
        places.push({ ...given, ...size, module: module.id });
      }
      if (input.places.length > 0 && places.length === 0) return "not_found";
      // Modules this build does not know keep their boxes, below anything they would overlap.
      const strangers = doc.layout.filter((place) => !known(ctx, place.module));
      const mine = tidy(places);
      const next = settle(
        [...mine, ...strangers],
        mine.map((place) => place.module),
      );
      if (next.length > MAX_LAYOUT || !withinRows(next)) return "limit";
      if (!report(doc.layout, next, ctx)) return "noop";
      doc.layout = next;
    },
  };

  return {
    "layout.reset": {
      input: z.object({ days }),
      examples: [{ fields: { days: ["sat"] }, hint: "make Saturday like the other days again" }],
      apply(doc, { days }: { days: DayKey[] }, ctx) {
        for (const day of days)
          if (doc.layouts?.[day]) {
            assignPanel(doc, day, undefined);
            ctx.change({
              kind: "update",
              module: "app",
              scope: "app",
              day,
              label: "",
              data: { reset: true },
            });
          }
        compact(doc);
      },
    },
    "layout.share": {
      input: z.object({ from: DayKeySchema, days }),
      examples: [
        {
          fields: { from: "sat", days: ["sun"] },
          hint: "give Sunday Saturday's panel, keeping all content",
        },
      ],
      apply(doc, { from, days }: { from: DayKey; days: DayKey[] }, ctx) {
        const source = doc.layouts?.[from];
        for (const day of days) {
          if (day === from) continue;
          assignPanel(doc, day, source);
          ctx.change({
            kind: "update",
            module: "app",
            scope: "app",
            day,
            label: "",
            data: { shared: from },
          });
        }
        compact(doc);
      },
    },
    "layout.add": scoped(add),
    "layout.remove": scoped(remove),
    "layout.move": scoped(move),
    "layout.place": scoped(place),
    "layout.resize": scoped(resize),
    "layout.set": scoped(set),
    "layout.arrange": scoped(arrange),
  };
}

/**
 * The screen in reading order, each module with its box and, when it can take more than one,
 * the range of sizes it allows, as the assistant is told it.
 */
export function describeScreen(
  doc: Doc,
  name: (id: ModuleId) => string | undefined,
  sizes: (id: ModuleId) => readonly Size[] = () => [],
): string {
  return [...doc.layout]
    .sort(byReading)
    .flatMap((place) => {
      const label = name(place.module);
      if (!label) return [];
      const allowed = sizes(place.module);
      const first = allowed[0];
      const last = allowed.at(-1);
      const options =
        first && last && allowed.length > 1
          ? `; any size from ${first.w}×${first.h} to ${last.w}×${last.h}`
          : "";
      return [
        `${label} (column ${place.x + 1}, row ${place.y + 1}, ${place.w}×${place.h}${options})`,
      ];
    })
    .join("; ");
}
