"use client";

import { CardSurface } from "@/components/app/card-surface";
import { useLocale } from "@/components/i18n/locale-provider";
import type { Room } from "@/lib/room";
import type { Glance } from "@/modules/host";
import { ModuleIcon } from "@/modules/look";

/** Height of one short line in a strip or a tower, in pixels. */
const LINE = 18;
/** What a tower keeps above its lines (icon, value, label), in pixels. */
const TOWER_HEAD = 112;
/** A strip this wide has room for the icon in its circle, and a larger value. */
const ROOMY_STRIP = 240;

/**
 * A module at a glance, drawn the same way for every module from its `glance`: a small square
 * (one cell), a strip (one row, any width) or a tower (one column of a phone, several rows).
 * The whole card is one button that opens the module whole.
 */
export function GlanceFace({
  glance,
  icon,
  name,
  room,
  onOpen,
}: {
  glance: Glance;
  icon: string;
  name: string;
  room: Room;
  onOpen: () => void;
}) {
  const { dict } = useLocale();
  const shape = room.glance ?? "cell";
  const said = glance.text ?? `${glance.value} ${glance.label}`;
  const lines = glance.lines ?? [];

  const value = (size: string) => (
    <span
      className={`type-numeric block truncate leading-none font-bold ${size} ${
        glance.done ? "text-tone" : ""
      }`}
    >
      {glance.value}
    </span>
  );

  return (
    <CardSurface
      as="button"
      type="button"
      onClick={onOpen}
      aria-label={`${name}: ${said}. ${dict.modules.open(name)}`}
      edge="border-edge hover:border-tone/50"
      className="group flex h-full w-full text-left transition-colors"
    >
      {shape === "strip" ? (
        <span className="flex min-w-0 flex-1 items-center gap-3 px-3.5">
          {room.width >= ROOMY_STRIP ? (
            <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone">
              <ModuleIcon name={icon} size={20} strokeWidth={1.75} />
              {glance.progress !== undefined ? (
                <Ring progress={glance.progress} className="absolute -inset-1 size-12" />
              ) : null}
            </span>
          ) : (
            <ModuleIcon name={icon} size={18} strokeWidth={1.75} className="shrink-0 text-tone" />
          )}
          {glance.text !== undefined ? (
            <span className="line-clamp-3 min-w-0 flex-1 text-[0.8125rem] leading-snug">
              {glance.text}
            </span>
          ) : (
            <>
              {value(`shrink-0 ${room.width >= ROOMY_STRIP ? "text-[1.5rem]" : "text-[1.25rem]"}`)}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[0.875rem] leading-tight font-semibold">
                  {glance.label}
                </span>
                {lines.length ? (
                  <span className="truncate text-[0.75rem] leading-tight text-ink-muted">
                    {lines.join(" · ")}
                  </span>
                ) : null}
              </span>
            </>
          )}
        </span>
      ) : shape === "tower" ? (
        <span className="flex min-w-0 flex-1 flex-col gap-2 p-2.5">
          <span className="flex items-center justify-between">
            <ModuleIcon name={icon} size={18} strokeWidth={1.75} className="text-tone" />
            {glance.progress !== undefined ? (
              <Ring progress={glance.progress} className="size-5" />
            ) : null}
          </span>
          {glance.text !== undefined ? (
            <span
              className="overflow-hidden text-[0.75rem] leading-snug"
              style={{ maxHeight: Math.max(LINE, room.height - 54) }}
            >
              {glance.text}
            </span>
          ) : (
            <>
              <span className="flex flex-col gap-1">
                {value("text-[1.25rem]")}
                <span className="line-clamp-2 text-[0.6875rem] leading-tight text-ink-muted">
                  {glance.label}
                </span>
              </span>
              {lines.length ? (
                <span className="flex flex-col border-t border-line pt-1.5">
                  {lines
                    .slice(0, Math.max(0, Math.floor((room.height - TOWER_HEAD) / LINE)))
                    .map((line, index) => (
                      <span
                        key={index}
                        className="truncate text-[0.6875rem] leading-[18px] text-ink-muted"
                      >
                        {line}
                      </span>
                    ))}
                </span>
              ) : null}
            </>
          )}
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col justify-between p-2.5">
          <span className="flex items-center justify-between">
            <ModuleIcon name={icon} size={16} strokeWidth={1.75} className="text-tone" />
            {glance.progress !== undefined ? (
              <Ring progress={glance.progress} className="size-5" />
            ) : null}
          </span>
          {glance.text !== undefined ? (
            <span className="line-clamp-3 text-[0.6875rem] leading-snug">{glance.text}</span>
          ) : (
            <span className="flex min-w-0 flex-col gap-0.5">
              {value("text-[1.25rem]")}
              <span className="truncate text-[0.6875rem] leading-tight text-ink-muted">
                {glance.label}
              </span>
            </span>
          )}
        </span>
      )}
    </CardSurface>
  );
}

/** How far along something is, as a ring in the module's tone. */
function Ring({ progress, className = "" }: { progress: number; className?: string }) {
  const done = Math.max(0, Math.min(1, progress));
  const r = 9;
  const length = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`-rotate-90 ${className}`}>
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth="3" className="stroke-tone/20" />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        className="stroke-tone"
        strokeDasharray={`${done * length} ${length}`}
      />
    </svg>
  );
}
