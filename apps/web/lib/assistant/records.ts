import type { Change, Doc, Json, Operation, Rejection } from "@tukkteam/modules";
import { isDayKey, weekDates } from "@tukkteam/modules/week";
import type { Locale } from "@/lib/i18n/config";
import { entryKey, type Entries } from "@/lib/plan-api";
import { recordDate } from "@/lib/record-date";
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
  const bind = () => kernelFor(doc, (day, key) => stored.get(entryKey(week[day], "fuel", key)));
  let registry = bind();
  const changes: Change[] = [];
  const rejected: Rejection[] = [];
  let failed = 0;
  for (const [index, record] of records.entries()) {
    const resolved = registry.resolveRecords(doc, [record], {
      lang,
      get: (module, day, key, upcoming) =>
        isDayKey(day)
          ? stored.get(entryKey(recordDate(today, day, upcoming), module, key))
          : undefined,
    });
    for (const rejection of resolved.rejected) rejected.push({ ...rejection, index });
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
      if (record.op === "fuel.pick") registry = bind();
      const change = resolved.changes[position];
      if (change) changes.push({ ...change, date: isoDate });
    }
  }
  return { changes, rejected, failed };
}
