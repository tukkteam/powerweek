import { z } from "zod";

// The editor, assistant vocabulary and persisted contract share this catalogue.
// Omitted fields keep the behaviour of cards created before these controls existed.
export const controls = {
  capture: ["last", "max", "min", "sum"],
  compare: ["previous", "none", "average", "best"],
  difference: ["absolute", "percent"],
  direction: ["neutral", "higher", "lower"],
  display: ["number", "bar", "trend", "indicator"],
} as const;
export const MAX_VALUE = 1_000_000;
export const positive = z.number().min(0.001).max(MAX_VALUE).multipleOf(0.001);
export const Settings = z.strictObject({
  capture: z.enum(controls.capture).optional(),
  compare: z.enum(controls.compare).optional(),
  difference: z.enum(controls.difference).optional(),
  direction: z.enum(controls.direction).optional(),
  display: z.enum(controls.display).optional(),
  goal: positive.optional(),
  history: z.boolean().optional(),
});
export type Settings = z.infer<typeof Settings>;
const keys = Settings.keyof().options;
export const needsGoal = (display?: string) => display === "bar" || display === "indicator";
export function validMeasurement(field: Settings & { kind: string; propertyOf?: string }) {
  if (field.kind !== "counter" || !field.propertyOf)
    return keys.every((k) => field[k] === undefined);
  return needsGoal(field.display) === (field.goal !== undefined);
}

export const directionOf = (field: Settings) =>
  field.direction ??
  (field.capture === "min" ? "lower" : field.capture === "max" ? "higher" : "neutral");
export const lowerBest = (field: Settings) =>
  directionOf(field) === "lower" || (directionOf(field) === "neutral" && field.capture === "min");
export const extreme = (field: Settings, numbers: number[]) =>
  lowerBest(field) ? Math.min(...numbers) : Math.max(...numbers);
export const round = (n: number) => Math.round(n * 1000) / 1000;

export type Comparison = {
  reference: number;
  change: number;
  improved?: boolean;
};

/** 'prior' is the previous 28 days / 4 weeks, excluding the selected date.
 * 'record' includes all earlier dates, independent of the chart window. */
export function comparison(
  field: Settings,
  current: number | null,
  prior: number[],
  record?: number,
): Comparison | undefined {
  if (field.compare === "none" || current === null) return;
  const reference =
    field.compare === "best"
      ? record
      : field.compare === "average" && prior.length
        ? prior.reduce((a, b) => a + b, 0) / prior.length
        : prior.at(-1);
  if (reference === undefined) return;
  const percent = field.difference === "percent";
  if (percent && reference === 0) return;
  const delta = current - reference;
  const value = round(percent ? (100 * delta) / reference : delta);
  const direction = directionOf(field);
  return {
    reference: round(reference),
    change: value,
    improved:
      !value || direction === "neutral" ? undefined : direction === "lower" ? value < 0 : value > 0,
  };
}

export function progress(field: Settings, value: number | null) {
  if (value === null || !field.goal) return;
  const lower = directionOf(field) === "lower";
  return {
    reached: lower ? value <= field.goal : value >= field.goal,
    ratio: Math.min(1, lower ? field.goal / (value || field.goal) : value / field.goal),
  };
}
