"use client";

import { Check, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import { useJustDone } from "@/lib/use-just-done";
import { useSize } from "@/components/app/use-size";
import type { CardProps, ModuleViews, ViewProps } from "../host";
import { ModuleIcon } from "../look";
import { ExerciseSheet, muscleList } from "./exercise-sheet";
import type { TrainMessages } from "./messages";
import {
  formatPrescription,
  TRAIN_LIMITS,
  train,
  WORKOUT_DONE,
  workoutMinutes,
  type Exercise,
  type Train,
  type Workout,
} from "./module";
import { MoveArt } from "./move-art";
import { muscleLoad, resolveMove, topMuscles } from "./moves";
import { MuscleMap } from "./muscle-map";
import { MAP, planExercises, ROW, TILE, type ExercisePlan } from "./plan";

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
  // What the exercises show depends on the room the card leaves them, measured.
  const [measureBody, body] = useSize<HTMLDivElement>();

  if (!workout) {
    return (
      <>
        <ModuleCard
          icon={train.icon}
          title={t.name}
          meta={0}
          addLabel={dict.app.addTo(t.name)}
          onAdd={() => setEditing({ kind: "exercise" })}
        >
          <p className="type-body py-2 text-ink-muted">{t.empty}</p>
        </ModuleCard>
        {editors}
      </>
    );
  }

  const { load, names } = musclesOf(workout, t);
  const plan = planExercises(workout.exercises.length, body);
  const doneSwitch = (
    <button
      type="button"
      aria-pressed={done}
      onClick={() => {
        if (!done) buzz("done");
        records.set(day, WORKOUT_DONE, done ? null : true);
      }}
      className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-[0.9375rem] font-bold transition-colors @max-[14rem]:-my-2 @max-[14rem]:-mr-2 @max-[14rem]:w-11 @max-[14rem]:justify-center @max-[14rem]:px-0 @min-[30rem]:px-4 ${
        done ? "bg-tone text-bg" : "border border-tone/60 text-tone hover:bg-tone/10"
      }`}
    >
      {done ? (
        <Check
          size={18}
          strokeWidth={2.5}
          aria-hidden="true"
          className={justDone ? "pw-pop" : undefined}
        />
      ) : (
        <span className="size-4 rounded-full border-2 border-current" aria-hidden="true" />
      )}
      <span className="hidden @min-[30rem]:inline">{done ? t.done : t.markDone}</span>
      <span className="@min-[30rem]:hidden @max-[14rem]:sr-only">{t.doneShort}</span>
    </button>
  );

  return (
    <>
      <section
        className={`@container flex h-full min-h-0 flex-col overflow-hidden rounded-[14px] border bg-surface p-4 transition-colors sm:p-5 ${
          done ? "border-tone/60" : "border-line"
        }`}
      >
        {/* Compact under 30rem of width: the card gives its room to the workout, not its title.
            In a narrow box (two columns on a phone) the done switch moves up beside the label,
            the title takes the whole width and renames the workout when tapped. The button to
            add an exercise is always up here: the body is the workout's. */}
        <header className="flex shrink-0 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone @min-[30rem]:flex">
              <ModuleIcon name={train.icon} size={22} strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="type-label min-w-0 truncate text-tone">
                  {t.name}
                  {workout.time ? ` · ${workout.time}` : ""}
                </p>
                {workout.exercises.length ? (
                  <span className="hidden @max-[14rem]:contents">{doneSwitch}</span>
                ) : null}
              </div>
              <h2 className="type-heading mt-0.5 flex min-w-0 items-center gap-1 @min-[30rem]:type-title">
                <button
                  type="button"
                  onClick={() => setEditing({ kind: "workout" })}
                  aria-label={t.editor.renameWorkout}
                  className="line-clamp-2 min-w-0 text-left @min-[14rem]:pointer-events-none @min-[30rem]:truncate"
                  tabIndex={-1}
                >
                  {workout.title}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing({ kind: "workout" })}
                  aria-label={t.editor.renameWorkout}
                  className="-my-1 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink @max-[14rem]:hidden"
                >
                  <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditing({ kind: "exercise" })}
                  aria-label={dict.app.addTo(t.name)}
                  className="-my-1 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
                >
                  <Plus size={18} strokeWidth={2} aria-hidden="true" />
                </button>
              </h2>
              <p className="type-caption text-ink-muted @max-[14rem]:hidden">
                {workoutMeta(workout, t)}
              </p>
            </div>
          </div>
          {workout.exercises.length ? (
            <span className="contents @max-[14rem]:hidden">{doneSwitch}</span>
          ) : null}
        </header>

        <div ref={measureBody} className="mt-4 min-h-0 flex-1">
          {workout.exercises.length ? (
            <Exercises
              workout={workout}
              plan={plan}
              t={t}
              muscles={{ load, names }}
              onOpen={setSheetId}
            />
          ) : (
            <p className="type-body pt-3 text-ink-muted">{t.empty}</p>
          )}
        </div>
      </section>
      {editors}
    </>
  );
}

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

/**
 * The exercises in the room the card has, as `planExercises` decides: tiles (with the muscle map
 * when there is room), a list, or a list that ends in "+N more". Nothing scrolls inside the card.
 */
function Exercises({
  workout,
  plan,
  t,
  muscles,
  onOpen,
}: {
  workout: Workout;
  plan: ExercisePlan;
  t: TrainMessages;
  muscles: { load: ReturnType<typeof muscleLoad>; names: string };
  onOpen: (id: string) => void;
}) {
  const shown = workout.exercises.slice(0, plan.shown);
  const hidden = workout.exercises[plan.shown];
  const map = plan.map ? (
    <figure
      className={
        plan.map === "side" ? "flex flex-col items-stretch gap-3" : "flex items-center gap-4"
      }
      style={plan.map === "side" ? { width: MAP.side } : { height: MAP.top }}
    >
      <MuscleMap
        load={muscles.load}
        label={t.musclesLabel(muscles.names)}
        className={plan.map === "side" ? "h-40 shrink-0" : "h-full shrink-0"}
      />
      {muscles.names ? (
        <figcaption
          className={`type-caption text-ink-muted ${plan.map === "side" ? "text-center" : ""}`}
        >
          {t.works(muscles.names.toLowerCase())}
        </figcaption>
      ) : null}
    </figure>
  ) : null;

  if (plan.kind === "tiles")
    return (
      <div
        className={plan.map === "side" ? "flex items-start" : "flex flex-col"}
        style={{ gap: MAP.gap }}
      >
        {map}
        <ol
          className="grid"
          style={{ gridTemplateColumns: `repeat(${plan.columns}, ${plan.tile}px)`, gap: TILE.gap }}
        >
          {shown.map((exercise, index) => (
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

  return (
    <ol
      className="grid"
      style={{
        gridTemplateColumns: `repeat(${plan.columns}, minmax(0, 1fr))`,
        gridAutoRows: plan.row,
        columnGap: ROW.gap,
      }}
    >
      {shown.map((exercise, index) => (
        <ExerciseRow
          key={exercise.id}
          exercise={exercise}
          index={index}
          thumb={plan.row - 12}
          t={t}
          onOpen={() => onOpen(exercise.id)}
        />
      ))}
      {hidden ? (
        <li>
          <button
            type="button"
            onClick={() => onOpen(hidden.id)}
            className="flex h-full w-full items-center gap-3 rounded-[10px] px-1.5 text-left text-[0.875rem] font-bold text-tone hover:bg-surface-raised"
          >
            <span
              className="flex shrink-0 items-center justify-center rounded-[8px] border border-dashed border-tone/50 type-numeric"
              style={{ width: plan.row - 12, height: plan.row - 12 }}
            >
              +{plan.more}
            </span>
            {plan.shown > 0 ? t.moreExercises(plan.more) : t.exercises(plan.more)}
          </button>
        </li>
      ) : null}
    </ol>
  );
}

/** One exercise in a list: a small figure, which moves on hover, its name and its sets. */
function ExerciseRow({
  exercise,
  index,
  thumb,
  t,
  onOpen,
}: {
  exercise: Exercise;
  index: number;
  /** The figure's square, in pixels: larger when the card gives the rows more height. */
  thumb: number;
  t: TrainMessages;
  onOpen: () => void;
}) {
  const move = resolveMove(exercise);
  return (
    <li className="min-w-0">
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
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[0.875rem] leading-tight font-semibold">
            <span className="type-numeric mr-1.5 text-[0.6875rem] text-ink-muted">
              {String(index + 1).padStart(2, "0")}
            </span>
            {exercise.name}
          </span>
          <SetsLine exercise={exercise} t={t} className="mt-0" />
        </span>
      </button>
    </li>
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

export const views: ModuleViews<Train, TrainMessages> = {
  Card: TrainCard,
  WeekCell: TrainCell,
  weekWeight: 5,
  Peek: TrainPeek,
};
