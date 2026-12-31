import { Circle, CircleCheck } from "lucide-react";
import { progress } from "./measurement";
import { series, type Measured, type Feed } from "./program";
import type { State } from "./definition";
import type { DayKey } from "@tukkteam/modules/week";

// Keep elapsed time visible between entries. Never turn a missing sample into a zero.
function Trend({ values }: { values: (number | null)[] }) {
  const numbers = values.filter((n) => n !== null);
  if (!numbers.length) return null;
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  const first = values.findIndex((v) => v !== null);
  const points = values.flatMap((v, i) =>
    v === null
      ? []
      : [
          {
            x: 3 + (44 * (i - first)) / Math.max(1, values.length - 1 - first),
            y: high === low ? 10 : 17 - (14 * (v - low)) / (high - low),
          },
        ],
  );
  return (
    <svg
      aria-hidden
      className="order-2 w-12 max-w-[25%] shrink-0 text-tone @max-[7rem]:hidden"
      viewBox="0 0 50 20"
    >
      <path d="M2 18 H48" stroke="currentColor" opacity=".25" />
      {points.length > 1 && (
        <polyline
          points={points.map(({ x, y }) => x + "," + y).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
      )}
      {points.map(({ x, y }, i) => (
        <circle key={i} cx={x} cy={y} r={i === points.length - 1 ? 2.5 : 1.5} fill="currentColor" />
      ))}
    </svg>
  );
}

export function MeasurementMark({
  field,
  period,
  day,
  feed,
}: {
  field: Measured;
  period: State["period"];
  day: DayKey;
  feed: Feed;
}) {
  if (field.display === "trend") return <Trend values={series(field, period, day, feed)} />;
  const result = progress(field, typeof field.value === "number" ? field.value : null);
  if (field.display === "bar")
    return (
      <span
        aria-hidden
        className="absolute inset-x-2.5 bottom-1 h-[3px] overflow-hidden rounded-full bg-tone/15"
      >
        <span
          className="block h-full rounded-full bg-tone"
          style={{ width: (result?.ratio ?? 0) * 100 + "%" }}
        />
      </span>
    );
  if (field.display === "indicator") {
    const Icon = result?.reached ? CircleCheck : Circle;
    return (
      <Icon
        size={16}
        aria-hidden
        className={"order-2 shrink-0 " + (result?.reached ? "text-tone" : "text-ink-muted")}
      />
    );
  }
  return null;
}
