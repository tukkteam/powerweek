import {
  sameText,
  type Change,
  type Doc,
  type Json,
  type Operation,
  type Rejection,
} from "@tukkteam/modules";
import { isDayKey, weekDates } from "@tukkteam/modules/week";
import type { Locale } from "@/lib/i18n/config";
import { entryKey, factsFor, type Entries } from "@/lib/plan-api";
import { recordDate } from "@/lib/record-date";
import { isCustom, StateSchema } from "@/modules/custom/definition";
import { kernelFor } from "@/modules/registry";

type Entry = { isoDate: string; module: string; key: string; value: Json | null };

/** A single request can choose a dish and tick an ingredient, or hit a goal and
 * log the step it unlocks. Only confirmed writes can affect a later operation. */
export async function writeRecords(
  doc: Doc,
  records: readonly Operation[],
  today: string,
  lang: Locale,
  stored: Entries,
  save: (entry: Entry) => Promise<boolean>,
) {
  const week = weekDates(today);
  const bind = () => kernelFor(doc, factsFor(stored, week));
  let registry = bind();
  const changes: Change[] = [];
  const rejected: Rejection[] = [];
  let failed = 0;
  let keptPeak = false;
  for (const [index, record] of records.entries()) {
    const resolved = registry.resolveRecords(doc, [record], {
      lang,
      get: (module, day, key, upcoming) =>
        isDayKey(day)
          ? stored.get(entryKey(recordDate(today, day, upcoming), module, key))
          : undefined,
    });
    for (const rejection of resolved.rejected) {
      rejected.push({ ...rejection, index });
      // The model cannot see the previous maximum. Never echo a claim that
      // an equal or lower observation replaced it.
      const id = record.op.split(".")[0]!;
      if (rejection.reason === "noop" && isCustom(id) && typeof record.value === "number") {
        const data = StateSchema.safeParse(doc.modules[id]?.data);
        const owner = record.item,
          property = record.property;
        if (data.success && typeof owner === "string") {
          const roots = data.data.items.filter(
            (i) => !i.propertyOf && (i.id === owner || sameText(i.title, owner)),
          );
          keptPeak ||= data.data.items.some(
            (i) =>
              i.capture === "max" &&
              (property === undefined
                ? i.id === owner
                : typeof property === "string" &&
                  (i.id === property || sameText(i.title, property)) &&
                  roots.some((r) => i.propertyOf && sameText(i.propertyOf, r.title))),
          );
        }
      }
    }
    for (const [position, write] of resolved.writes.entries()) {
      const { module: moduleId, key, value, day, upcoming } = write;
      const isoDate = isDayKey(day) ? recordDate(today, day, upcoming) : null;
      if (!isoDate || !(await save({ isoDate, module: moduleId, key, value }))) {
        failed++;
        rejected.push({ index, op: record.op, reason: "unavailable" });
        continue;
      }
      const address = entryKey(isoDate, moduleId, key);
      if (value === null) stored.delete(address);
      else stored.set(address, value);
      if (index < records.length - 1) registry = bind();
      const change = resolved.changes[position];
      if (change) changes.push({ ...change, date: isoDate });
    }
  }
  return { changes, rejected, failed, keptPeak };
}
