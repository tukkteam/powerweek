"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Ahead, useAheadHeight } from "@/components/app/ahead";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useFullView } from "@/components/app/module-sheet";
import { useRoom, useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import { linesIn } from "@/lib/room";
import type { CardProps, Glance, ModuleViews, ViewProps } from "../host";
import type { NotesMessages } from "./messages";
import { NOTE_LIMIT, type Notes } from "./module";

/**
 * The sizes a note is written in, smallest first, in pixels: a card shows the note at the
 * largest at which all of it fits, with the days ahead still in sight below it (a compact card
 * stops at the second). Smaller than all of it, the note is cut at a whole line and the card
 * offers to read the rest.
 */
const SIZES = [
  { font: 15, line: 1.5 },
  { font: 17, line: 1.45 },
  { font: 20, line: 1.4 },
  { font: 24, line: 1.35 },
] as const;
type TextSize = (typeof SIZES)[number];
/** What the button that reads the rest takes, in pixels. */
const READ_ALL = 36;

/**
 * How tall a text is at a size in a box this wide, in pixels. Measured by its length, a little
 * generously (words wrap before the edge), so that what is drawn is never taller.
 */
function textHeight(text: string, size: TextSize, width: number): number {
  const perLine = Math.max(1, Math.floor(width / (size.font * 0.52)));
  const lines = text
    .split("\n")
    .reduce(
      (sum, paragraph) => sum + Math.max(1, Math.ceil((paragraph.length * 1.12) / perLine)),
      0,
    );
  return lines * size.font * size.line;
}

/**
 * The day's note: read it, tap it to change it. It is written as large as the card allows it
 * all to be read; in a card too small for all of it, cut at a whole line, with a way to read it
 * whole.
 */
function NotesCard({ data, t, day, dispatch }: CardProps<Notes, NotesMessages>) {
  const { dict } = useLocale();
  const [editing, setEditing] = useState(false);
  const note = data.days[day];
  const room = useRoom();
  const full = useFullView();
  const [measure, space] = useSpace<HTMLDivElement>();
  // The note's button has 8 px of padding all round.
  const width = space.width - 16;
  const height = space.height - 16;
  const ahead = useAheadHeight();
  const fits = (size: TextSize, room = height) =>
    note !== undefined && textHeight(note, size, width) <= room;
  const larger = room.form === "compact" ? SIZES.slice(1, 2) : SIZES.slice(1);
  const size: TextSize = !room.bounded
    ? SIZES[0]
    : ([...larger].reverse().find((one) => fits(one, height - ahead)) ?? SIZES[0]);
  const cut = room.bounded && note !== undefined && space.height > 0 && !fits(SIZES[0]);
  const lines = cut ? Math.max(1, linesIn(height - READ_ALL, size.font * size.line)) : undefined;

  return (
    <>
      <ModuleCard
        title={t.name}
        addLabel={note ? undefined : dict.app.addTo(t.name)}
        onAdd={() => setEditing(true)}
      >
        <div ref={measure} className="flex min-h-0 flex-1 flex-col">
          {note ? (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label={dict.app.editItem(t.label)}
                className="-mx-2 shrink-0 rounded-[10px] p-2 text-left transition-colors hover:bg-surface-raised"
              >
                <span
                  className="block whitespace-pre-wrap"
                  style={{
                    fontSize: size.font,
                    lineHeight: size.line,
                    ...(lines
                      ? {
                          display: "-webkit-box",
                          WebkitBoxOrient: "vertical",
                          WebkitLineClamp: lines,
                          overflow: "hidden",
                        }
                      : {}),
                  }}
                >
                  {note}
                </span>
              </button>
              {cut ? (
                <button
                  type="button"
                  onClick={full.open}
                  className="-mx-1 flex shrink-0 items-center gap-1 self-start rounded-full px-2 text-[0.875rem] font-bold text-tone hover:bg-surface-raised"
                  style={{ height: READ_ALL }}
                >
                  {t.readAll}
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              ) : null}
            </>
          ) : (
            <p className="type-body shrink-0 py-2 text-ink-muted">{t.empty}</p>
          )}
          {cut ? null : <Ahead />}
        </div>
      </ModuleCard>

      <EditorDialog
        open={editing}
        formKey={day}
        title={t.editTitle}
        onClose={() => setEditing(false)}
        dispatch={dispatch}
        onSubmit={(form) => ({ op: "notes.set", day, note: form.orNull("note") })}
        onDelete={note ? () => ({ op: "notes.set", day, note: null }) : undefined}
      >
        <Field label={t.label}>
          <textarea
            name="note"
            required
            rows={4}
            maxLength={NOTE_LIMIT}
            defaultValue={note}
            placeholder={t.placeholder}
            className={`${fieldClass} h-auto py-3 leading-relaxed`}
          />
        </Field>
      </EditorDialog>
    </>
  );
}

function NotesCell({ data, t, day }: ViewProps<Notes, NotesMessages>) {
  return (
    <>
      <CellHeader title={t.name} />
      <span className="line-clamp-6 [overflow-wrap:anywhere] text-base leading-snug">
        {data.days[day]}
      </span>
    </>
  );
}

function NotesPeek({ data, day }: ViewProps<Notes, NotesMessages>) {
  return <p className="type-body whitespace-pre-wrap">{data.days[day]}</p>;
}

/** The day's note at a glance: its words, as many as fit. */
function notesGlance({ data, t, day }: CardProps<Notes, NotesMessages>): Glance {
  const note = data.days[day];
  return {
    value: "",
    label: note ? t.name : t.none,
    text: note ?? t.none,
    items: note ? [{ text: note }] : [],
  };
}

export const views: ModuleViews<Notes, NotesMessages> = {
  Card: NotesCard,
  glance: notesGlance,
  WeekCell: NotesCell,
  weekWeight: 2,
  hasDay: (data, day) => Boolean(data.days[day]),
  Peek: NotesPeek,
};
