import { parts, sameText } from "@tukkteam/modules";
import { DAY_KEYS, defineWeekModule, DayKeySchema, toMinutes } from "@tukkteam/modules/week";
import { z } from "zod";
import {
  belongsTo,
  fieldName,
  Id,
  ItemInput,
  MAX_ITEMS,
  MAX_VALUE,
  Metric,
  StateSchema,
  type State,
} from "./definition";
import { Settings, needsGoal, validMeasurement } from "./measurement";
import { words, type Messages } from "./messages";
import {
  answerFor,
  complete,
  emptyFeed,
  next,
  project,
  propertiesFor,
  read,
  recordDay,
  Value,
  type Feed,
} from "./program";

const { operation, record } = parts<State, Messages>();

/** One module per definition. Only application code supplies operations and hooks.
 * No generated text belongs in the instructions, examples or rules. */
export function customModule(id: string, initial: State, feed: Feed = emptyFeed) {
  return defineWeekModule<State, Messages>({
    id,
    version: 1,
    author: "PowerWeek",
    icon: initial.icon,
    tone: initial.tone,
    size: {
      // A blank card will usually gain more rows. Reserve the standard width.
      w: initial.items.length !== 1 || initial.source || initial.items.some((i) => i.from) ? 4 : 2,
      h: initial.items.length > 3 ? 4 : 3,
    },
    schema: StateSchema,
    empty: () => structuredClone(initial),
    messages: { es: words("es", id, initial, feed), en: words("en", id, initial, feed) },
    operations: {
      put: operation({
        input: z.strictObject({ id: Id.optional(), item: ItemInput }),
        examples: [
          {
            fields: { id: "item-id", item: { kind: "check", title: "Tune" } },
            hint: "omit id to add, include id and the full item to edit",
          },
        ],
        apply(data, { id, item }, ctx) {
          if (item.when && !data.source) return "invalid";
          const at = data.items.findIndex((i) => i.id === id);
          const old = data.items[at];
          if (id && !old) return "not_found";
          if (!old && data.items.length >= MAX_ITEMS) return "limit";
          const sameOrigin =
            old?.from?.module === item.from?.module &&
            old?.from?.item === item.from?.item &&
            (old?.from?.mode ?? "gate") === (item.from?.mode ?? "gate");
          // A former minutes counter must never become a tempo reading. Moving a
          // matching BPM counter under an exercise, however, keeps its dated values.
          const sameScale =
            !(old?.propertyOf || item.propertyOf) ||
            (old?.unit ?? "").toLowerCase() === (item.unit ?? "").toLowerCase();
          const key =
            old && old.kind === item.kind && sameOrigin && sameScale ? old.id : ctx.newId();
          const row = { ...item, id: key };
          if (old) {
            // Keep dependent steps connected across a rename.
            if (!old.propertyOf)
              for (const other of data.items) {
                if (belongsTo(other, old)) {
                  if (item.propertyOf) return "conflict";
                  other.propertyOf = item.title;
                }
                if (other.after && sameText(other.after, old.title)) {
                  if (item.propertyOf) return "conflict";
                  other.after = item.title;
                }
              }
            data.items[at] = row;
          } else data.items.push(row);
          ctx.change({ kind: old ? "update" : "add", scope: "week", label: fieldName(item) });
        },
      }),
      configure: operation({
        input: z.strictObject({
          id: Id,
          settings: Settings.refine((s) => Object.keys(s).length > 0),
        }),
        examples: [
          {
            fields: { id: "field-id", settings: { compare: "none" } },
            hint: "change only these settings on a numeric property, retaining its logs",
          },
        ],
        apply(data, { id, settings }, ctx) {
          const field = data.items.find((i) => i.id === id);
          if (!field) return "not_found";
          if (!field.propertyOf || field.kind !== "counter") return "invalid";
          const updated = { ...field, ...settings };
          if (settings.display && !needsGoal(settings.display) && settings.goal === undefined)
            delete updated.goal;
          if (!validMeasurement(updated)) return "invalid";
          data.items[data.items.indexOf(field)] = updated;
          ctx.change({ kind: "update", scope: "week", label: fieldName(updated) });
        },
      }),
      remove: operation({
        input: z.strictObject({ id: Id }),
        examples: [{ fields: { id: "item-id" } }],
        apply(data, { id }, ctx) {
          const at = data.items.findIndex((i) => i.id === id);
          if (at < 0) return "not_found";
          const old = data.items[at]!;
          if (
            !old.propertyOf &&
            data.items.some(
              (row) => belongsTo(row, old) || (row.after && sameText(row.after, old.title)),
            )
          )
            return "conflict";
          ctx.change({ kind: "remove", scope: "week", label: fieldName(old) });
          data.items.splice(at, 1);
        },
      }),
      metric: operation({
        input: z.strictObject({ metric: Metric.nullable() }),
        examples: [
          {
            fields: { metric: null },
            hint: 'null restores progress, e.g. {"op":"sum","unit":"min"} for a total',
          },
        ],
        apply(data, { metric }, ctx) {
          if (metric) data.metric = metric;
          else delete data.metric;
          ctx.change({ kind: "update", scope: "week", label: ctx.t.total });
        },
      }),
    },
    records: {
      log: record({
        input: z.strictObject({
          item: z.string().trim().min(1).max(140),
          property: z.string().trim().min(1).max(96).optional(),
          correct: z.boolean().optional(),
          day: initial.period === "week" ? DayKeySchema.default("mon") : DayKeySchema,
          value: Value.optional(),
          add: z.number().min(-MAX_VALUE).max(MAX_VALUE).optional(),
        }),
        examples: [
          {
            fields: { item: "<id or title>", day: "mon", value: null },
            hint: "check, number, choice or text. null clears. Use add instead of value to increment",
          },
        ],
        resolve(data, input, ctx) {
          const day = recordDay(data, input.day);
          const { rows } = project(data, input.day, feed, (key) => ctx.get(day, key));
          const exact = rows.find(
            (r) =>
              r.key === input.item ||
              (r.from?.mode !== "each" && r.parts.some((i) => i.id === input.item)),
          );
          const matches = rows.filter(
            (r) =>
              sameText(r.title, input.item) ||
              (r.from?.mode !== "each" && r.parts.some((i) => sameText(i.title, input.item))),
          );
          if (!exact && matches.length > 1) return "conflict";
          const owner = exact ?? matches[0];
          const row = input.property
            ? owner &&
              propertiesFor(data, owner).find(
                (f) => f.id === input.property || sameText(f.title, input.property!),
              )
            : (owner ??
              rows.flatMap((r) => propertiesFor(data, r)).find((p) => p.id === input.item));
          if (!row) return "not_found";
          if (row.total !== undefined) return "invalid";
          const before = read(row, ctx.get(day, row.key));
          const value = next(row, before, input);
          if (value === undefined) return "invalid";
          if (value === before) return "noop";
          ctx.write(
            { day, key: row.key, value },
            {
              kind: value === null ? "remove" : before === null ? "add" : "update",
              ...(data.period === "week" ? { scope: "week" } : { day }),
              label: fieldName(row),
              data: { value, unit: row.unit ?? "" },
            },
          );
        },
      }),
    },
    describe(change, t) {
      const value = change.data?.value;
      const result =
        value === null
          ? t.clear
          : value === true
            ? "✓"
            : typeof value === "number"
              ? value + " " + change.data?.unit
              : value;
      return [t.name, change.label, result].filter(Boolean).join(" · ").trim();
    },
    assistant: {
      about:
        "custom module (" +
        initial.period +
        "). Edit via .put using existing id and full item. Log each property via .log item=the field id from items, value=observed value. Match propertyOf to the activity.",
      view: (state) => ({
        period: state.period,
        source: state.source,
        metric: state.metric,
        items: state.items,
      }),
    },
    week: {
      load: (state, day) => project(state, day, feed).rows.length,
      summary(state, day, t) {
        const n =
          day || state.period === "week"
            ? project(state, day ?? "mon", feed).rows.length
            : state.items.some((i) => i.from)
              ? new Set(DAY_KEYS.flatMap((d) => project(state, d, feed).rows.map((r) => r.key)))
                  .size
              : state.items.filter((i) => !i.propertyOf).length;
        return n ? t.name + " · " + n : null;
      },
      timeline(state, day, facts) {
        if (state.period === "week") return {};
        return {
          markers: project(state, day, feed, facts.record).rows.flatMap((row) =>
            row.time
              ? [
                  {
                    id: row.id,
                    title: row.title,
                    at: toMinutes(row.time),
                    pending: !complete(row, answerFor(row, facts.record(row.key))),
                  },
                ]
              : [],
          ),
        };
      },
    },
  });
}
