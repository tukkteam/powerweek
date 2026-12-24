"use client";

import { Check, ChevronRight, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Ahead } from "@/components/app/ahead";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { FitList } from "@/components/app/fit-list";
import { cardPadding, CellHeader, ModuleCard } from "@/components/app/module-card";
import { useLook } from "@/components/app/look";
import { CLEAR_CORNER, useFullView } from "@/components/app/module-sheet";
import { useRoom, useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import { fitRows, type Density as RoomDensity } from "@/lib/room";
import { useJustDone } from "@/lib/use-just-done";
import type { CardProps, Glance, ModuleViews, ViewProps } from "../host";
import { ModuleIcon } from "../look";
import { ExerciseSheet, muscleList } from "./exercise-sheet";
import type { TrainMessages } from "./messages";
import {
  formatPrescription,
  TRAIN_LIMITS,
  WORKOUT_DONE,
  workoutMinutes,
  type Exercise,
  type Train,
  type Workout,
} from "./module";
import { MoveArt } from "./move-art";
import { muscleLoad, resolveMove, topMuscles } from "./moves";
import { MuscleMap } from "./muscle-map";
import { MAP, planTiles, TILE, type TilePlan } from "./plan";

type Editing = { kind: "exercise"; item?: Exercise } | { kind: "workout" } | null;

function workoutMeta(workout: Workout, t: TrainMessages): string {
  const sets = workout.exercises.reduce((sum, ex) => sum + (ex.sets ?? 0), 0);
  return [
    t.exercises(workout.exercises.length),
    sets ? t.sets(sets) : null,
    workout.exercises.length ? t.minutes(workoutMinutes(workout)) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const musclesOf = (workout: Workout, t: TrainMessages, limit = 3) => {
  const load = muscleLoad(workout.exercises);
  return {
    load,
    names: muscleList(
      topMuscles(load, limit).map((group) => t.muscles[group]),
      t,
    ),
  };
};

/**
 * The workout as something you glance at between sets, not a checklist: a muscle map, then one
 * illustrated tile per exercise with its sets drawn as pills. One button marks the session done.
 */
function TrainCard({ data, t, day, records, dispatch }: CardProps<Train, TrainMessages>) {
  const { dict } = useLocale();
  const [editing, setEditing] = useState<Editing>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const workout = data.days[day];
  const sheet = (sheetId && workout?.exercises.find((ex) => ex.id === sheetId)) || null;

  const editors = (
    <>
      <EditorDialog
        open={editing?.kind === "exercise"}
        formKey={editing?.kind === "exercise" ? (editing.item?.id ?? "new") : "none"}
        title={
          editing?.kind === "exercise" && editing.item
            ? t.editor.editExercise
            : t.editor.newExercise
        }
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) =>
          editing?.kind === "exercise" && editing.item
            ? {
                op: "train.exercise.update",
                id: editing.item.id,
                name: form.text("name"),
                sets: form.orNull("sets"),
                reps: form.orNull("reps"),
                load: form.orNull("load"),
                note: form.orNull("note"),
              }
            : {
                op: "train.exercise.add",
                day,
                name: form.text("name"),
                sets: form.orUndefined("sets"),
                reps: form.orUndefined("reps"),
                load: form.orUndefined("load"),
                note: form.orUndefined("note"),
              }
        }
        onDelete={
          editing?.kind === "exercise" && editing.item
            ? () => ({ op: "train.exercise.remove", id: (editing.item as Exercise).id })
            : undefined
        }
      >
        <ExerciseFields item={editing?.kind === "exercise" ? editing.item : undefined} t={t} />
      </EditorDialog>

      <EditorDialog
        open={editing?.kind === "workout"}
        formKey={`workout-${day}`}
        title={t.editor.editWorkout}
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) => ({
          op: "train.workout.update",
          day,
          title: form.text("title"),
          time: form.orNull("time"),
        })}
        onDelete={() => ({ op: "train.workout.clear", day })}
        deleteLabel={t.editor.removeWorkout}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
          <Field label={t.editor.workoutTitle}>
            <input
              name="title"
              required
              maxLength={TRAIN_LIMITS.title}
              defaultValue={workout?.title}
              className={fieldClass}
            />
          </Field>
          <Field label={t.editor.workoutTime} hint={dict.editor.optional}>
            <input name="time" type="time" defaultValue={workout?.time} className={fieldClass} />
          </Field>
        </div>
      </EditorDialog>

      <ExerciseSheet
        exercise={sheet}
        t={t}
        onClose={() => setSheetId(null)}
        onEdit={(exercise) => setEditing({ kind: "exercise", item: exercise })}
      />
    </>
  );

  const done = Boolean(records.get(day, WORKOUT_DONE));
  const justDone = useJustDone(done);
  const room = useRoom();
  const full = useFullView();
  const look = useLook();
  // What the exercises show depends on the room the card leaves them, measured.
  const [measureBody, body] = useSpace<HTMLDivElement>();

  if (!workout) {
    return (
      <>
        <ModuleCard
          title={t.name}
          meta={0}
          addLabel={dict.app.addTo(t.name)}
          onAdd={() => setEditing({ kind: "exercise" })}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <p className="type-body shrink-0 py-2 text-ink-muted">{t.empty}</p>
            <Ahead />
          </div>
        </ModuleCard>
        {editors}
      </>
    );
  }

  const { load, names } = musclesOf(workout, t);
  const count = workout.exercises.length;
  const compact = room.form === "compact";
  // Wide enough for the module's icon beside the title and the done switch's words.
  const roomy = room.width >= ROOMY;
  const narrow = body.width > 0 && body.width < NARROW_BELOW;
  const tiles = planTiles(count, body);
  // In a list, the muscle map goes above it when every exercise still shows at its richest.
  const mapAbove =
    !tiles &&
    room.form === "full" &&
    !narrow &&
    fitRows(count, { width: body.width, height: body.height - MAP.top - MAP.gap }, DENSITIES)
      .density === "rich";

  const doneSwitch = (
    <button
      type="button"
      aria-pressed={done}
      aria-label={compact ? (done ? t.done : t.markDone) : undefined}
      onClick={() => {
        if (!done) buzz("done");
        records.set(day, WORKOUT_DONE, done ? null : true);
      }}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-[0.9375rem] font-bold transition-colors ${
        compact ? "-my-1.5 -mr-1.5 size-9" : roomy ? "h-11 px-4" : "-my-1 h-9 px-3"
      } ${done ? "bg-tone text-bg" : "border border-tone/60 text-tone hover:bg-tone/10"}`}
    >
      {done ? (
        <Check
          size={compact ? 16 : 18}
          strokeWidth={2.5}
          aria-hidden="true"
          className={justDone ? "pw-pop" : undefined}
        />
      ) : (
        <span
          className={`${compact ? "size-3.5" : "size-4"} rounded-full border-2 border-current`}
          aria-hidden="true"
        />
      )}
      {compact ? null : <span>{roomy ? (done ? t.done : t.markDone) : t.doneShort}</span>}
    </button>
  );
  const title = (
    <h2
      className={`flex min-w-0 items-center gap-1 ${
        compact ? "text-[0.9375rem] leading-tight font-bold" : roomy ? "type-title" : "type-heading"
      }`}
    >
      <button
        type="button"
        onClick={() => setEditing({ kind: "workout" })}
        aria-label={t.editor.renameWorkout}
        className={`min-w-0 text-left ${compact || roomy ? "truncate" : "line-clamp-2"}`}
      >
        {workout.title}
      </button>
      {compact ? null : (
        <button
          type="button"
          onClick={() => setEditing({ kind: "workout" })}
          aria-label={t.editor.renameWorkout}
          className="-my-1 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
        >
          <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={() => setEditing({ kind: "exercise" })}
        aria-label={dict.app.addTo(t.name)}
        className="-my-1 ml-auto flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
      >
        <Plus size={18} strokeWidth={2} aria-hidden="true" />
      </button>
    </h2>
  );
  const labelText = (
    <>
      <span className="truncate">
        {t.name}
        {workout.time ? ` · ${workout.time}` : ""}
      </span>
      {room.bounded ? (
        <ChevronRight
          size={14}
          strokeWidth={2}
          aria-hidden="true"
          className="shrink-0 text-ink-muted group-hover:text-ink"
        />
      ) : null}
    </>
  );
  // On the panel, the module's name opens the whole module, as every card's title does.
  const label = room.bounded ? (
    <button
      type="button"
      onClick={full.open}
      aria-label={dict.modules.open(t.name)}
      className="group type-label -my-1 flex min-w-0 items-center gap-1 py-1 text-left text-tone"
    >
      {labelText}
    </button>
  ) : (
    <p className="type-label flex min-w-0 items-center gap-1 text-tone">{labelText}</p>
  );

  // In the whole module's sheet, its close button sits in the top right corner: keep clear of it.
  const clearClose = full.inside ? CLEAR_CORNER : "";

  return (
    <>
      <section
        className={`flex h-full min-h-0 flex-col overflow-hidden transition-colors ${cardPadding(room)} ${
          room.bounded
            ? `rounded-[14px] border bg-surface ${done ? "border-tone/60" : "border-line"}`
            : ""
        }`}
      >
        {/* The header gives its room to the workout: in a wide card, the module's icon, the
            title and the done switch in words; otherwise the switch beside the label and the
            title on a line of its own; in a compact card, one line each and no summary. The
            button to add an exercise is always up here: the body is the workout's. */}
        {roomy ? (
          <header className={`flex shrink-0 items-start justify-between gap-3 ${clearClose}`}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone">
                <ModuleIcon name={look.icon} size={22} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                {label}
                {title}
                <p className="type-caption text-ink-muted">{workoutMeta(workout, t)}</p>
              </div>
            </div>
            {count ? doneSwitch : null}
          </header>
        ) : (
          <header
            className={`flex shrink-0 flex-col ${compact ? "gap-1" : "gap-0.5"} ${clearClose}`}
          >
            <div className="flex min-h-7 items-center justify-between gap-2">
              {label}
              {count ? doneSwitch : null}
            </div>
            {title}
            {compact ? null : (
              <p className="type-caption truncate text-ink-muted">{workoutMeta(workout, t)}</p>
            )}
          </header>
        )}

        <div
          ref={measureBody}
          className={`${compact ? "mt-2" : "mt-4"} flex min-h-0 flex-1 flex-col`}
        >
          {count === 0 ? (
            <>
              <p className="type-body shrink-0 pt-3 text-ink-muted">{t.empty}</p>
              <Ahead />
            </>
          ) : tiles ? (
            <>
              <Tiles
                workout={workout}
                plan={tiles}
                t={t}
                muscles={{ load, names }}
                onOpen={setSheetId}
              />
              <Ahead gap={16} />
            </>
          ) : (
            <>
              {mapAbove ? <Muscles place="top" t={t} muscles={{ load, names }} /> : null}
              <FitList
                items={workout.exercises}
                densities={narrow ? NARROW : DENSITIES}
                keyOf={(exercise) => exercise.id}
                label={workout.title}
                className="-mx-1.5"
                row={(exercise, density, index) => (
                  <ExerciseRow
                    exercise={exercise}
                    index={index}
                    density={density}
                    narrow={narrow}
                    t={t}
                    onOpen={() => setSheetId(exercise.id)}
                  />
                )}
                after={
                  <div className="flex min-h-0 flex-1 flex-col px-1.5">
                    <Ahead />
                  </div>
                }
              />
            </>
          )}
        </div>
      </section>
      {editors}
    </>
  );
}

/**
 * Wider than this, in pixels, the card's header spreads out (see the header): the icon, the
 * title, its two buttons and the done switch in words take about 400 px, and the title needs the
 * rest. Narrower (two columns of a desktop, the whole module's sheet), the title gets a line.
 */
const ROOMY = 680;
/** Narrower than this, in pixels, a list leaves out what does not fit beside a name. */
const NARROW_BELOW = 200;

type Density = "rich" | "regular" | "dense";

/**
 * Three ways to list an exercise, richest first (lib/room.ts): a larger figure, the name and the
 * sets as pills; the same, smaller; one line with a small figure. Tiles, richer still, come when
 * every exercise fits as one (plan.ts).
 */
const DENSITIES = [
  { name: "rich", row: 72, column: 220 },
  { name: "regular", row: 56, column: 200 },
  { name: "dense", row: 44, column: 190 },
] as const satisfies readonly RoomDensity<Density>[];

/** In a narrow card (two columns of a phone). */
const NARROW = [
  { name: "rich", row: 72, column: 120 },
  { name: "regular", row: 56, column: 120 },
  { name: "dense", row: 44, column: 120 },
] as const satisfies readonly RoomDensity<Density>[];

/** How large an exercise's figure is in a list, by density. */
const THUMB: Record<Density, number> = { rich: 60, regular: 44, dense: 32 };

function ExerciseFields({ item, t }: { item?: Exercise; t: TrainMessages }) {
  const { dict } = useLocale();
  return (
    <>
      <Field label={t.editor.exercise}>
        <input
          name="name"
          required
          maxLength={TRAIN_LIMITS.exerciseName}
          defaultValue={item?.name}
          className={fieldClass}
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t.editor.sets}>
          <input
            name="sets"
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            defaultValue={item?.sets}
            className={fieldClass}
          />
        </Field>
        <Field label={t.editor.reps}>
          <input
            name="reps"
            maxLength={TRAIN_LIMITS.reps}
            defaultValue={item?.reps}
            placeholder="8"
            className={fieldClass}
          />
        </Field>
        <Field label={t.editor.load}>
          <input
            name="load"
            maxLength={TRAIN_LIMITS.load}
            defaultValue={item?.load}
            placeholder={t.editor.loadPlaceholder}
            className={fieldClass}
          />
        </Field>
      </div>
      <Field label={dict.editor.note} hint={dict.editor.optional}>
        <input
          name="note"
          maxLength={TRAIN_LIMITS.note}
          defaultValue={item?.note}
          className={fieldClass}
        />
      </Field>
    </>
  );
}

/** The muscle map and the muscles it shows, beside or above the exercises. */
function Muscles({
  place,
  t,
  muscles,
}: {
  place: "side" | "top";
  t: TrainMessages;
  muscles: { load: ReturnType<typeof muscleLoad>; names: string };
}) {
  return (
    <figure
      className={
        place === "side" ? "flex flex-col items-stretch gap-3" : "flex shrink-0 items-center gap-4"
      }
      style={place === "side" ? { width: MAP.side } : { height: MAP.top, marginBottom: MAP.gap }}
    >
      <MuscleMap
        load={muscles.load}
        label={t.musclesLabel(muscles.names)}
        className={place === "side" ? "h-40 shrink-0" : "h-full shrink-0"}
      />
      {muscles.names ? (
        <figcaption
          className={`type-caption text-ink-muted ${place === "side" ? "text-center" : ""}`}
        >
          {t.works(muscles.names.toLowerCase())}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** Every exercise as a tile, with the muscle map when there is room for it (plan.ts). */
function Tiles({
  workout,
  plan,
  t,
  muscles,
  onOpen,
}: {
  workout: Workout;
  plan: TilePlan;
  t: TrainMessages;
  muscles: { load: ReturnType<typeof muscleLoad>; names: string };
  onOpen: (id: string) => void;
}) {
  return (
    <div
      className={plan.map === "side" ? "flex items-start" : "flex flex-col"}
      style={{ gap: plan.map === "side" ? MAP.gap : 0 }}
    >
      {plan.map ? <Muscles place={plan.map} t={t} muscles={muscles} /> : null}
      <ol
        aria-label={workout.title}
        className="grid"
        style={{ gridTemplateColumns: `repeat(${plan.columns}, ${plan.tile}px)`, gap: TILE.gap }}
      >
        {workout.exercises.map((exercise, index) => (
          <ExerciseTile
            key={exercise.id}
            exercise={exercise}
            index={index}
            t={t}
            onOpen={() => onOpen(exercise.id)}
          />
        ))}
      </ol>
    </div>
  );
}

/** One exercise in a list: a figure, which moves on hover, its name and its sets. */
function ExerciseRow({
  exercise,
  index,
  density,
  narrow,
  t,
  onOpen,
}: {
  exercise: Exercise;
  index: number;
  density: Density;
  /** No room beside the name for the prescription, in one line. */
  narrow: boolean;
  t: TrainMessages;
  onOpen: () => void;
}) {
  const move = resolveMove(exercise);
  const thumb = THUMB[density];
  // One line has room for the sets and reps, not the load.
  const volume = formatPrescription({ sets: exercise.sets, reps: exercise.reps });
  const name = (
    <span className="truncate text-[0.875rem] leading-tight font-semibold">
      <span className="type-numeric mr-1.5 text-[0.6875rem] text-ink-muted">
        {String(index + 1).padStart(2, "0")}
      </span>
      {exercise.name}
    </span>
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.openExercise(exercise.name)}
      style={{ gridTemplateColumns: `${thumb}px minmax(0, 1fr)` }}
      className="group grid h-full w-full items-center gap-3 rounded-[10px] px-1.5 text-left transition-colors hover:bg-surface-raised"
    >
      <span
        className="relative rounded-[8px] bg-tone/[0.06] text-tone"
        style={{ width: thumb, height: thumb }}
      >
        <MoveArt
          slug={move?.slug}
          play="hover"
          className="absolute inset-1 size-[calc(100%-0.5rem)]"
        />
      </span>
      {density === "dense" ? (
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          {name}
          {volume && !narrow ? (
            <span className="type-numeric max-w-[40%] shrink-0 truncate text-[0.75rem] text-ink-muted">
              {volume}
            </span>
          ) : null}
        </span>
      ) : (
        <span className="flex min-w-0 flex-col gap-1">
          {name}
          <SetsLine exercise={exercise} t={t} className="mt-0" />
        </span>
      )}
    </button>
  );
}

function ExerciseTile({
  exercise,
  index,
  t,
  onOpen,
}: {
  exercise: Exercise;
  index: number;
  t: TrainMessages;
  onOpen: () => void;
}) {
  const move = resolveMove(exercise);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={t.openExercise(exercise.name)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-[12px] border border-line bg-bg/40 text-left transition duration-(--duration-quick) ease-standard hover:-translate-y-0.5 hover:border-tone/70"
      >
        <span className="relative block aspect-[4/3] w-full bg-tone/[0.06] text-tone">
          {/* Sized as well as placed: an SVG does not stretch between insets. In the flow, its
              square shape would push the 4:3 box taller instead. */}
          <MoveArt
            slug={move?.slug}
            play="hover"
            className="absolute inset-2.5 size-[calc(100%-1.25rem)]"
          />
          <span className="type-numeric absolute top-2 left-2.5 text-[0.6875rem] text-ink-muted">
            {String(index + 1).padStart(2, "0")}
          </span>
        </span>
        <span className="flex flex-1 flex-col gap-2.5 p-3">
          <span className="line-clamp-2 text-[0.875rem] leading-snug font-semibold">
            {exercise.name}
          </span>
          <SetsLine exercise={exercise} t={t} />
        </span>
      </button>
    </li>
  );
}

/** Sets drawn as pills (the Week Pulse in miniature), then reps and load. */
function SetsLine({
  exercise,
  t,
  className = "",
}: {
  exercise: Exercise;
  t: TrainMessages;
  className?: string;
}) {
  const sets = exercise.sets ?? 0;
  const volume = sets && exercise.reps ? `× ${exercise.reps}` : sets ? t.sets(sets) : exercise.reps;
  return (
    <span className={`mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
      <span className="sr-only">{formatPrescription(exercise)}</span>
      {sets ? (
        <span aria-hidden="true" className="flex items-end gap-[3px]">
          {Array.from({ length: Math.min(sets, 8) }, (_, i) => (
            <span key={i} className="h-3.5 w-1.5 rounded-full bg-tone" />
          ))}
          {sets > 8 ? <span className="type-numeric pl-0.5 text-tone">+</span> : null}
        </span>
      ) : null}
      {volume ? (
        <span aria-hidden="true" className="type-numeric">
          {volume}
        </span>
      ) : null}
      {exercise.load ? (
        <span aria-hidden="true" className="type-numeric text-ink-muted">
          {exercise.load}
        </span>
      ) : null}
    </span>
  );
}

function TrainCell({ data, t, day }: ViewProps<Train, TrainMessages>) {
  const { dict } = useLocale();
  const workout = data.days[day];
  if (!workout) return null;
  const { load, names } = musclesOf(workout, t);
  const shown = workout.exercises.slice(0, 5);
  const more = workout.exercises.length - shown.length;
  return (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col gap-1">
          <CellHeader title={t.name} extra={workout.time} />
          <span className="line-clamp-2 text-[0.9375rem] leading-tight font-bold">
            {workout.title}
          </span>
          <span className="type-caption text-ink-muted">{workoutMeta(workout, t)}</span>
        </span>
        {workout.exercises.length ? (
          <MuscleMap load={load} label={t.musclesLabel(names)} className="h-[4.5rem] shrink-0" />
        ) : null}
      </span>
      {shown.length ? (
        <span className="mt-auto flex flex-wrap gap-1.5 text-tone" aria-hidden="true">
          {shown.map((exercise) => (
            <span
              key={exercise.id}
              className="flex size-13 items-center justify-center rounded-[10px] bg-tone/10"
            >
              <MoveArt slug={resolveMove(exercise)?.slug} className="size-12" />
            </span>
          ))}
          {more > 0 ? (
            <span className="type-numeric flex size-13 items-center justify-center rounded-[10px] bg-tone/10">
              {dict.week.more(more)}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

function TrainPeek({ data, t, day }: ViewProps<Train, TrainMessages>) {
  const workout = data.days[day];
  if (!workout) return null;
  const { load, names } = musclesOf(workout, t);
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="type-title text-[1.25rem]">{workout.title}</p>
          <p className="type-caption text-ink-muted">
            {[workout.time, workoutMeta(workout, t)].filter(Boolean).join(" · ")}
          </p>
        </div>
        <MuscleMap load={load} label={t.musclesLabel(names)} className="h-24 shrink-0" />
      </div>
      <ol className="flex flex-col gap-1.5">
        {workout.exercises.map((exercise) => (
          <li key={exercise.id} className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-tone/10 text-tone">
              <MoveArt slug={resolveMove(exercise)?.slug} className="size-10" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-[0.875rem] font-semibold">{exercise.name}</span>
              <SetsLine exercise={exercise} t={t} />
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * Training at a glance: when it is (or how many exercises it has), the workout, and whether it is
 * done; the lines are its exercises.
 */
function trainGlance({ data, t, day, records }: CardProps<Train, TrainMessages>): Glance {
  const workout = data.days[day];
  if (!workout) return { value: "–", label: t.none };
  const done = Boolean(records.get(day, WORKOUT_DONE));
  const count = workout.exercises.length;
  return {
    value: workout.time ?? String(count),
    label: workout.title,
    progress: count ? (done ? 1 : 0) : undefined,
    done,
    lines: workout.exercises.map((exercise) => exercise.name),
    items: [
      { text: workout.title, time: workout.time },
      ...(count ? [{ text: t.exercises(count) }] : []),
    ],
  };
}

export const views: ModuleViews<Train, TrainMessages> = {
  Card: TrainCard,
  glance: trainGlance,
  WeekCell: TrainCell,
  weekWeight: 5,
  Peek: TrainPeek,
};
