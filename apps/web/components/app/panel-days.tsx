"use client";

import { sharingPanel } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import { ChevronDown, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import type { Dictionary, Locale } from "@/lib/i18n";
import { useApp } from "./app-provider";

export function panelName(days: DayKey[], dict: Dictionary, lang: Locale) {
  const t = dict.panels;
  if (days.length === 7) return t.every;
  if (days.join() === "sat,sun") return t.weekend;
  if (days.join() === "mon,tue,wed,thu,fri") return t.weekdays;
  if (days.length === 1) return t.only + t.names[days[0]!];
  const except = days.length >= 4;
  const list = new Intl.ListFormat(lang).format(
    (except ? DAY_KEYS.filter((key) => !days.includes(key)) : days).map((key) => t.names[key]),
  );
  return except ? t.except + list : list.charAt(0).toUpperCase() + list.slice(1);
}

export function PanelDays() {
  const { doc, selectedDay: day, edit, thinking } = useApp();
  const { dict, lang } = useLocale();
  const [open, setOpen] = useState(false);
  const days = sharingPanel(doc, day);
  const title = panelName(days, dict, lang);
  if (!doc.layouts?.[day])
    return <h2 className="type-label flex min-h-11 items-center text-ink-muted">{title}</h2>;
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="type-label flex min-h-11 items-center gap-1.5 text-left text-volt-ink"
          >
            {title}
            <ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180" : ""} />
          </button>
        </h2>
        <button
          type="button"
          disabled={thinking}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised"
          title={dict.panels.reset}
          aria-label={dict.panels.reset}
          onClick={() => void edit([{ op: "layout.reset" }], day)}
        >
          <RotateCcw aria-hidden="true" size={18} />
        </button>
      </div>
      {open ? (
        <div
          role="group"
          aria-label={dict.panels.scope}
          className="pw-fade grid max-w-sm grid-cols-7 rounded-3xl bg-surface"
        >
          {DAY_KEYS.map((key) => (
            <button
              type="button"
              key={key}
              aria-label={dict.days.long[key]}
              aria-pressed={days.includes(key)}
              disabled={thinking}
              className="type-label flex h-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised aria-pressed:bg-volt aria-pressed:text-on-volt"
              onClick={() =>
                void edit([
                  days.includes(key)
                    ? { op: "layout.reset", days: [key] }
                    : { op: "layout.share", from: day, days: [key] },
                ])
              }
            >
              {dict.days.initial[key]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
