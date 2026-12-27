"use client";

import type { Json } from "@tukkteam/modules";
import type { DayKey } from "@tukkteam/modules/week";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ModuleCard } from "@/components/app/module-card";
import { ModuleFace } from "@/components/app/module-face";
import { useLocale } from "@/components/i18n/locale-provider";
import { kernel, MODULES } from "@/modules";
import { FIXTURE_DAY, FIXTURE_RECORDS, FIXTURES, type Amount } from "@/modules/fixtures";
import type { ModuleRecords } from "@/modules/host";
import { toneStyle } from "@/modules/look";

/** The boxes of the panel's grid on a phone (Pixel 7) and on a desktop (1280 px wide). */
const DEVICES = {
  phone: { cell: 86, row: 88, gap: 12 },
  desktop: { cell: 296, row: 88, gap: 16 },
} as const;
type Device = keyof typeof DEVICES;

const SIZES = [1, 2, 3, 4].flatMap((w) =>
  [1, 2, 3, 4, 5, 6, 7, 8].map((h) => ({ w, h, key: `${w}x${h}` })),
);

/** Dated facts kept in memory, by day, so ticking and picking work in the gallery. */
function useRecords(module: string): ModuleRecords {
  const [facts, setFacts] = useState<Record<string, Json>>(() =>
    Object.fromEntries(
      Object.entries(FIXTURE_RECORDS[module] ?? {}).map(([key, value]) => {
        const [day, fact] = key.includes("/") ? key.split("/") : [FIXTURE_DAY, key];
        return [`${day}:${fact}`, value as Json];
      }),
    ),
  );
  return useMemo(
    () => ({
      get: (day: DayKey, key: string) => facts[`${day}:${key}`],
      set: (day: DayKey, key: string, value: Json | null) =>
        setFacts((was) => {
          const next = { ...was };
          if (value === null) delete next[`${day}:${key}`];
          else next[`${day}:${key}`] = value;
          return next;
        }),
    }),
    [facts],
  );
}

export function CardGallery() {
  const { lang } = useLocale();
  const params = useSearchParams();
  const id = params?.get("module") ?? "agenda";
  const device = (params?.get("device") ?? "phone") as Device;
  const amount = (params?.get("data") ?? "full") as Amount;
  const only = params?.get("size");
  const now = Number(params?.get("now") ?? 630);
  const picked = MODULES.find((one) => one.id === id) ?? MODULES[0];
  const records = useRecords(picked.id);
  const metrics = DEVICES[device] ?? DEVICES.phone;
  const comes = kernel.look(picked.id, undefined, lang);
  const look = {
    ...comes,
    tone: params?.get("tone") ?? comes.tone,
    background: params?.get("background") ?? null,
  };
  const entry = {
    module: picked,
    look,
    state: FIXTURES[picked.id]?.[amount] ?? picked.empty(),
    t: kernel.messages(picked, lang),
    readable: true,
  };

  return (
    <main className="flex flex-col gap-6 p-6">
      <h1 className="type-title">
        {picked.id} · {device} · {amount}
      </h1>
      <div className="flex flex-wrap items-start gap-8">
        {SIZES.filter((size) => !only || only === size.key).map((size) => (
          <figure key={size.key} className="flex flex-col gap-2">
            <figcaption className="type-label text-ink-muted">{size.key}</figcaption>
            <div
              data-size={size.key}
              style={{
                ...toneStyle(look.tone),
                width: size.w * metrics.cell + (size.w - 1) * metrics.gap,
                height: size.h * metrics.row + (size.h - 1) * metrics.gap,
              }}
            >
              <ModuleFace
                entry={entry}
                size={{ w: size.w, h: size.h }}
                resetKey={0}
                fallback={
                  <ModuleCard icon="triangle-alert" title="Failed">
                    <span />
                  </ModuleCard>
                }
                props={{
                  lang,
                  day: FIXTURE_DAY,
                  today: FIXTURE_DAY,
                  relation: "today",
                  now,
                  records,
                  dispatch: async () => true,
                  focus: null,
                }}
              />
            </div>
          </figure>
        ))}
      </div>
    </main>
  );
}
