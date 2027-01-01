"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Field, fieldClass, type FormReader } from "@/components/app/editor-dialog";
import { useLocale } from "@/components/i18n/locale-provider";
import { controls, directionOf, MAX_VALUE, needsGoal, type Settings } from "./measurement";
import { copy } from "./messages";

export function measurementFrom(form: FormReader) {
  if (form.text("kind") !== "counter" || !form.text("propertyOf")) return {};
  return {
    capture: form.orUndefined("capture"),
    compare: form.text("compare") === "previous" ? undefined : form.orUndefined("compare"),
    difference: form.text("difference") === "percent" ? "percent" : undefined,
    direction: form.orUndefined("direction"),
    display: form.text("display") === "number" ? undefined : form.orUndefined("display"),
    goal: form.text("goal") ? Number(form.text("goal")) : undefined,
    history: form.text("history") ? undefined : false,
  };
}

export function MeasurementFields({ field, period }: { field?: Settings; period: string }) {
  const { lang } = useLocale();
  const t = copy[lang];
  const labels = t.optionsFor;
  const [capture, setCapture] = useState(field?.capture ?? "last");
  const [compare, setCompare] = useState(field?.compare ?? "previous");
  const [display, setDisplay] = useState(field?.display ?? "number");
  const [direction, setDirection] = useState(field?.direction);
  const automatic = directionOf({ capture });
  const lower = (direction ?? automatic) === "lower";
  return (
    <>
      <Field label={t.capture}>
        <select
          className={fieldClass}
          name="capture"
          value={capture}
          onChange={(e) => setCapture(e.target.value as typeof capture)}
        >
          {controls.capture.map((k) => (
            <option key={k} value={k}>
              {labels.capture[k]}
            </option>
          ))}
        </select>
      </Field>
      <details className="group rounded-2xl border border-line bg-surface px-4">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block font-semibold">{t.appearance}</span>
            <span className="type-caption text-ink-muted">
              {labels.compare[compare]} · {labels.display[display]}
            </span>
          </span>
          <ChevronDown
            size={18}
            aria-hidden
            className="shrink-0 text-ink-muted group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-4 border-t border-line pt-4 pb-2">
          <Field label={t.compare}>
            <select
              className={fieldClass}
              name="compare"
              value={compare}
              onChange={(e) => setCompare(e.target.value as typeof compare)}
            >
              {controls.compare.map((k) => (
                <option key={k} value={k}>
                  {labels.compare[k]}
                </option>
              ))}
            </select>
          </Field>
          {compare !== "none" && (
            <p className="type-caption -mt-2 text-ink-muted">
              {compare === "best" ? t.recordHint : period === "week" ? t.windowWeeks : t.windowDays}
            </p>
          )}
          <div hidden={compare === "none"}>
            <Field label={t.difference}>
              <select
                className={fieldClass}
                name="difference"
                defaultValue={field?.difference ?? "absolute"}
              >
                {controls.difference.map((k) => (
                  <option key={k} value={k}>
                    {labels.difference[k]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t.direction}>
            <select
              className={fieldClass}
              name={direction ? "direction" : undefined}
              value={direction ?? automatic}
              onChange={(e) => setDirection(e.target.value as typeof direction)}
            >
              {controls.direction.map((k) => (
                <option key={k} value={k}>
                  {labels.direction[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.display}>
            <select
              className={fieldClass}
              name="display"
              value={display}
              onChange={(e) => setDisplay(e.target.value as typeof display)}
            >
              {controls.display.map((k) => (
                <option key={k} value={k}>
                  {labels.display[k]}
                </option>
              ))}
            </select>
          </Field>
          {needsGoal(display) && (
            <Field label={t.target + (lower ? " ≤" : " ≥")}>
              <input
                className={fieldClass}
                type="number"
                inputMode="decimal"
                name="goal"
                required
                min={0.001}
                step={0.001}
                max={MAX_VALUE}
                defaultValue={field?.goal}
              />
            </Field>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              className="size-5 shrink-0"
              type="checkbox"
              name="history"
              defaultChecked={field?.history !== false}
            />
            {t.showHistory}
          </label>
        </div>
      </details>
    </>
  );
}
