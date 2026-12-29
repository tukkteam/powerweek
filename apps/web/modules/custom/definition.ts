import { MAX_NAME, sameText } from "@tukkteam/modules";
import { DayKeySchema, TimeSchema } from "@tukkteam/modules/week";
import { z } from "zod";
import { ICONS, TONES } from "../palette";

// A small language of values, never property paths, templates, expressions or callbacks.
// Stored definitions and assistant output have the same limits, including after an edit.
export const MAX_CUSTOM = 8;
export const MAX_ITEMS = 64;
export const MAX_VALUE = 1_000_000;
export const PREFIX = "made-";
export const isCustom = (id: string) => /^made-[a-z0-9]{1,24}$/.test(id);
const word = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const both = (max: number) => z.strictObject({ es: word(max), en: word(max) });
const positive = z.number().min(0.001).max(MAX_VALUE).multipleOf(0.001);
const unit = word(16);
const unique = (values: string[]) =>
  values.length <= MAX_ITEMS &&
  !values.some((a, i) => values.slice(i + 1).some((b) => sameText(a, b)));

export const kinds = ["check", "counter", "choice", "note"] as const;
export const sources = ["meals", "agenda", "training"] as const;
export const metrics = ["sum", "average", "remaining", "done"] as const;
export const Metric = z
  .strictObject({
    op: z.enum(metrics),
    group: word(36).optional(),
    unit: unit.optional(),
    goal: positive.optional(),
  })
  .refine((m) => m.op !== "remaining" || m.goal !== undefined, "remaining needs a goal");

export const nativeIds = ["agenda", "fuel", "train", "notes", "habits"] as const;
export const modes = ["gate", "each", "sum"] as const;
export const filters = ["done", "pending", "logged"] as const;
// Only host-owned outputs, never a path into another module's state.
export const Link = z
  .strictObject({
    module: z.union([z.enum(nativeIds), z.string().refine(isCustom)]),
    item: word(64).optional(),
    mode: z.enum(modes).optional(),
    state: z.enum(filters).optional(),
    group: word(36).optional(),
    equals: word(48).optional(),
    min: z.number().min(0).max(MAX_VALUE).optional(),
    order: z.literal("practice").optional(),
  })
  .refine((l) => !(l.min !== undefined && l.equals) && (!l.order || l.mode === "each"));
export type Link = z.infer<typeof Link>;
const fields = {
  // Properties are records of their own, scoped to one named item.
  propertyOf: word(96).optional(),
  capture: z.literal("max").optional(),
  from: Link.optional(),
  priority: z.number().int().min(1).max(5).optional(),
  title: word(96),
  kind: z.enum(kinds),
  group: word(36).optional(),
  detail: word(160).optional(),
  time: TimeSchema.optional(),
  days: z.array(DayKeySchema).min(1).max(7).refine(unique).optional(),
  target: positive.optional(),
  unit: unit.optional(),
  options: z.array(word(48)).min(2).max(8).refine(unique).optional(),
  // An exact title in a source, or "*" for every occurrence.
  when: word(140).optional(),
  after: word(96).optional(),
  equals: word(48).optional(),
  amount: positive.optional(),
  suggested: z.boolean().optional(),
};
const validItem = (item: z.infer<typeof RawItem>) =>
  (!item.capture || (item.propertyOf && item.kind === "counter")) &&
  (!item.propertyOf ||
    (!item.from &&
      !item.when &&
      !item.days &&
      !item.time &&
      !item.after &&
      !item.equals &&
      !item.priority &&
      !item.amount &&
      !item.suggested &&
      !item.group &&
      !item.target)) &&
  (!item.from || (!item.when && !item.after)) &&
  (item.from?.mode !== "sum" || (item.kind === "counter" && !item.from.equals)) &&
  (item.kind === "choice") === Boolean(item.options) &&
  (item.kind === "counter" || item.target === undefined) &&
  (item.kind === "check" || item.amount === undefined) &&
  (!item.unit || item.kind === "counter" || item.amount !== undefined);
const RawItem = z.strictObject(fields);
export const ItemInput = RawItem.refine(validItem, "Incompatible fields for item kind");
export const Id = z.string().regex(/^[a-z0-9-]{1,32}$/);
export const StoredItem = RawItem.extend({ id: Id }).refine(validItem);
export type Item = z.infer<typeof StoredItem>;

const meta = {
  name: both(MAX_NAME),
  description: both(140).optional(),
  example: both(140).optional(),
  tone: z.enum(TONES),
  icon: z.enum(ICONS),
  period: z.enum(["day", "week"]),
  source: z.enum(sources).optional(),
  metric: Metric.optional(),
};
const raw = z.strictObject({ ...meta, items: z.array(ItemInput).max(MAX_ITEMS) });
export type Definition = z.infer<typeof raw>;
type Field = Definition["items"][number];

export const belongsTo = (item: Field, owner: Field) =>
  !!item.propertyOf && !owner.propertyOf && sameText(item.propertyOf, owner.title);

export const canOwn = (item: Field, items: Field[]) =>
  !item.propertyOf &&
  !item.when &&
  item.from?.mode !== "each" &&
  items.filter((i) => !i.propertyOf && sameText(i.title, item.title)).length === 1;

export const fieldName = (item: Field) =>
  item.propertyOf ? item.propertyOf + " · " + item.title : item.title;

/** Reject forward references, cycles and ambiguous titles. Rules can only
 * consult earlier rows of this module, and a condition can never write a fact. */
const validLinks = (d: Definition) =>
  d.items.length <= MAX_ITEMS &&
  d.items.every((item, index) => {
    if (item.propertyOf) {
      const owner = d.items.find((i) => belongsTo(item, i));
      return (
        !!owner &&
        canOwn(owner, d.items) &&
        d.items.every(
          (other) =>
            other === item || !belongsTo(other, owner) || !sameText(item.title, other.title),
        )
      );
    }
    if (item.when && !d.source) return false;
    if (item.from?.order && d.period !== "day") return false;
    if (d.period === "week" && (item.time || (item.days && !item.when))) return false;
    if (!item.after) return item.equals === undefined;
    if (item.when) return false;
    const matches = d.items.filter((i) => !i.propertyOf && sameText(i.title, item.after!));
    const parent = matches[0];
    return (
      matches.length === 1 &&
      !!parent &&
      parent.from?.mode !== "each" &&
      d.items.indexOf(parent) < index &&
      (!item.equals || !!parent.options?.some((o) => sameText(o, item.equals!)))
    );
  });
const compatible = (d: Definition) => {
  const m = d.metric;
  if (!m || m.op === "done" || m.unit) return true;
  return (
    new Set(
      d.items
        .filter((i) => !i.propertyOf && i.kind === "counter" && (!m.group || m.group === i.group))
        .map((i) => i.unit),
    ).size <= 1
  );
};
const fits = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length <= 24_576;
export const DefinitionSchema = raw
  .refine(validLinks, "Check sources and earlier item references")
  .refine(compatible, "Name a unit for this metric")
  .refine((d) => d.items.length > 0 || d.source, "An empty module needs a source")
  .refine(fits, "The definition is too large");
export const StateSchema = raw
  .extend({ items: z.array(StoredItem).max(MAX_ITEMS) })
  .refine(validLinks)
  .refine(compatible)
  .refine((d) => unique(d.items.map((i) => i.id)), "Duplicate ids")
  .refine(fits, "The module is too large");
export type State = z.infer<typeof StateSchema>;
// Starting an empty card is an explicit manual action. A malformed assistant
// definition with no items must still fail validation.
export const Start = z.strictObject({
  op: z.literal("modules.start"),
  definition: z.strictObject({
    name: meta.name,
    tone: meta.tone,
    icon: meta.icon,
    period: meta.period,
    source: meta.source,
    items: z.array(ItemInput).length(0),
  }),
});
export const Create = z.strictObject({
  op: z.literal("modules.create"),
  definition: DefinitionSchema,
});
