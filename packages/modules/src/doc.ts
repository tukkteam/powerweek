import { dayRecord, type DayKey } from "./week/days";
import { z } from "zod";
import { MODULE_ID_PATTERN, type ModuleId } from "./module";
import { GRID_COLUMNS, MAX_HEIGHT, MAX_ROW, stack, type Place } from "./grid";
import type { OwnLook } from "./look";

/**
 * The document: one JSON value per person, made of modules.
 *
 *     {
 *       "schemaVersion": 3,
 *       "layout": [                              // modules on screen, on a grid of 4 columns
 *         { "module": "agenda", "x": 0, "y": 0, "w": 4, "h": 3 },
 *         { "module": "habits", "x": 0, "y": 3, "w": 2, "h": 2 }
 *       ],
 *       "modules": {
 *         "agenda": { "v": 1, "data": { … } },   // each module's data and its version
 *         "fuel":   { "v": 1, "data": { … } }    // kept after it leaves the screen
 *       },
 *       "looks": {                               // how the person sees a module, where it is
 *         "train": { "name": "Gym" },            // not how it comes; left out when nothing is
 *         "habits": { "tone": "rose", "icon": "sprout", "background": "dots" }
 *       }
 *     }
 *
 * The kernel owns this envelope; what is inside each `data` belongs to its module. Version 2
 * had `layout` as a plain list of ids, in order; the kernel still reads it (see `upgradeV2`).
 */
export const DOC_VERSION = 3;

/** At most this many modules on one screen. */
export const MAX_LAYOUT = 24;

/** The longest name a person can give a module. */
export const MAX_NAME = 24;

export const ModuleIdSchema = z.string().regex(MODULE_ID_PATTERN, "Expected a module id");

export const ModuleEntrySchema = z
  .object({
    /** Version of the module's data shape when it was written. */
    v: z.number().int().min(1).max(9999),
    data: z.record(z.string(), z.unknown()),
  })
  .strict();

/**
 * Where a module sits: its column `x` (0 is the left) and row `y` (0 is the top), and how many
 * columns and rows it takes. What a JSON Schema cannot say (that it fits in the width, that two
 * never overlap, that a module is placed once) the kernel puts right when it reads a document.
 */
export const PlaceSchema = z
  .object({
    module: ModuleIdSchema,
    x: z
      .number()
      .int()
      .min(0)
      .max(GRID_COLUMNS - 1),
    y: z.number().int().min(0).max(MAX_ROW),
    w: z.number().int().min(1).max(GRID_COLUMNS),
    h: z.number().int().min(1).max(MAX_HEIGHT),
  })
  .strict();

/** Something of the host's palette by its name, whether or not this build has it. */
const paletteName = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "Expected a palette name");

/** What a person changed of how a module looks; what is left out is as the module comes. */
export const LookSchema = z
  .object({
    name: z.string().min(1).max(MAX_NAME).optional(),
    icon: paletteName.optional(),
    tone: paletteName.optional(),
    background: paletteName.optional(),
  })
  .strict();

export const DocSchema = z
  .object({
    schemaVersion: z.literal(DOC_VERSION),
    layout: z.array(PlaceSchema).max(MAX_LAYOUT),
    layouts: dayRecord(z.array(PlaceSchema).max(MAX_LAYOUT)).partial().optional(),
    modules: z.record(ModuleIdSchema, ModuleEntrySchema),
    looks: z.record(ModuleIdSchema, LookSchema).optional(),
  })
  .strict();

/** The envelope before the grid: `layout` was the ids on screen, in order. */
export const DocV2Schema = z
  .object({
    schemaVersion: z.literal(2),
    layout: z.array(ModuleIdSchema).max(MAX_LAYOUT),
    modules: z.record(ModuleIdSchema, ModuleEntrySchema),
  })
  .strict();

export interface ModuleEntry {
  v: number;
  data: Record<string, unknown>;
}

export interface Doc {
  schemaVersion: typeof DOC_VERSION;
  layout: Place[];
  layouts?: Partial<Record<DayKey, Place[]>>;
  modules: Record<ModuleId, ModuleEntry>;
  /** How the person sees the modules whose look they changed. */
  looks?: Record<ModuleId, OwnLook>;
}

/** A document as version 2 wrote it. */
export interface DocV2 {
  schemaVersion: 2;
  layout: ModuleId[];
  modules: Record<ModuleId, ModuleEntry>;
}

/** The ids of the modules on screen, in reading order: row by row, left to right. */
export function layoutIds(doc: Pick<Doc, "layout">): ModuleId[] {
  return [...doc.layout].sort((a, b) => a.y - b.y || a.x - b.x).map((place) => place.module);
}

/** Whether a module is on screen. */
export function isOnScreen(doc: Pick<Doc, "layout">, id: ModuleId): boolean {
  return doc.layout.some((place) => place.module === id);
}

/**
 * Freeze a value and everything inside it. Documents are values: once the kernel has read or
 * produced one, nothing can change it in place, so a view, a hook or a record operation that
 * tried to would fail loudly instead of slipping a change in without a receipt.
 */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

/**
 * Whether two JSON values hold the same thing. Keys may come in any order (a database is free
 * to reorder them); lists are compared in order.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => sameJson(item, b[index]));
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  const others = Object.keys(right).filter((key) => right[key] !== undefined);
  return (
    keys.length === others.length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]))
  );
}

/**
 * A document with nothing in it. Modules named by id are stacked top to bottom, full width, at
 * the default height; places are taken as given.
 */
export function emptyDoc(layout: readonly (ModuleId | Place)[] = []): Doc {
  const given = layout.filter((item): item is Place => typeof item !== "string");
  const ids = layout.filter((item): item is ModuleId => typeof item === "string");
  return {
    schemaVersion: DOC_VERSION,
    layout: [...given.map((place) => ({ ...place })), ...stack(ids, () => undefined, given)],
    modules: {},
  };
}

/**
 * JSON Schema (draft 2020-12) of the envelope. A database can enforce it without knowing any
 * module: it bounds the shape, and the kernel guards what each module stores.
 */
export function docJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(DocSchema, { target: "draft-2020-12" }) as Record<string, unknown>;
}
