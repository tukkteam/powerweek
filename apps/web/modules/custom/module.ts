import { parts, sameText } from "@tukkteam/modules";
import { DAY_KEYS, defineWeekModule, DayKeySchema, toMinutes } from "@tukkteam/modules/week";
import { z } from "zod";
import { Id, ItemInput, MAX_ITEMS, MAX_VALUE, Metric, StateSchema, type State } from "./definition";
import { words, type Messages } from "./messages";
import {
  answerFor,
  complete,
  emptyFeed,
  next,
  project,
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
      w: initial.items.length > 1 || initial.source || initial.items.some((i) => i.from) ? 4 : 2,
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
          const key = old && old.kind === item.kind && sameOrigin ? old.id : ctx.newId();
          const row = { ...item, id: key };
          if (old) {
            // Keep dependent steps connected across a rename.
            for (const other of data.items)
              if (other.after && sameText(other.after, old.title)) other.after = item.title;
            data.items[at] = row;
          } else data.items.push(row);
          ctx.change({ kind: old ? "update" : "add", scope: "week", label: item.title });
        },
      }),
      remove: operation({
        input: z.strictObject({ id: Id }),
        examples: [{ fields: { id: "item-id" } }],
        apply(data, { id }, ctx) {
          const at = data.items.findIndex((i) => i.id === id);
          if (at < 0) return "not_found";
          if (data.items.some((row) => row.after && sameText(row.after, data.items[at]!.title)))
            return "conflict";
          ctx.change({ kind: "remove", scope: "week", label: data.items[at]!.title });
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
          const row = exact ?? matches[0];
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
              label: row.title,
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
      about: "custom module (" + initial.period + "). Use its own operations for changes and logs.",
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
              : state.items.length;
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
