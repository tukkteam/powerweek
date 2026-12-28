import type { Doc, Json, Look, ModuleMessages } from "@tukkteam/modules";
import {
  assignLanes,
  type AnyWeekModule,
  type DayKey,
  type Laned,
  type TimelineMarker,
  type TimelineSpan,
} from "@tukkteam/modules/week";
import { kernelFor } from "./registry";

/**
 * What the screens need from the modules, gathered in one place. Screens never ask a module
 * directly: they ask here, and a module that throws simply contributes nothing, so one faulty
 * module cannot take the app down with it.
 */

export interface Shown {
  module: AnyWeekModule;
  /**
   * How the person sees it: the name, icon and colour they gave it, and its own for the rest.
   * Screens draw a module from here, never from its definition.
   */
  look: Look;
  /** The module's data; its empty data when what is stored cannot be read. */
  state: unknown;
  /** The module's strings in the person's language; `name` is the one they gave it. */
  t: ModuleMessages;
  /** False when this version of the module cannot read what is stored. */
  readable: boolean;
}

/** The same module with another look: what is drawn from the result shows it everywhere. */
export const wearing = (entry: Shown, look: Look): Shown => ({
  ...entry,
  look,
  t: entry.t.name === look.name ? entry.t : { ...entry.t, name: look.name },
});

function entries(doc: Doc, lang: string, ids: readonly string[], kernel = kernelFor(doc)): Shown[] {
  const broken = kernel.unreadable(doc);
  return ids.map((id) => {
    const known = kernel.get(id)!;
    const entry: Shown = {
      module: known,
      look: kernel.look(id, undefined, lang),
      state: kernel.state(doc, known),
      t: kernel.messages(known, lang),
      readable: !broken.has(id),
    };
    return wearing(entry, kernel.look(id, doc, lang));
  });
}

const idsOf = (modules: readonly { id: string }[]) => modules.map((module) => module.id);

/** The modules on screen, in order, each with its look, its data and its strings. */
export const shownModules = (doc: Doc, lang: string, kernel = kernelFor(doc)): Shown[] =>
  entries(doc, lang, idsOf(kernel.onScreen(doc)), kernel);

/** Every module this build knows, on screen or not, in gallery order. */
export const allModules = (doc: Doc, lang: string): Shown[] =>
  entries(doc, lang, idsOf(kernelFor(doc).modules));

function attempt<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/** How many things a module plans on a day; zero when it does not count or fails. */
export function loadOf(shown: Shown, day: DayKey): number {
  if (!shown.readable) return 0;
  return attempt(() => Math.max(0, shown.module.week?.load?.(shown.state, day) ?? 0), 0);
}

export interface Summary {
  id: string;
  tone: string;
  text: string;
}

/** One short count per module for a day, or for the whole week when `day` is null. */
export function summaries(shown: readonly Shown[], day: DayKey | null): Summary[] {
  return shown.flatMap((entry) => {
    if (!entry.readable) return [];
    const text = attempt(
      () => entry.module.week?.summary?.(entry.state, day, entry.t) ?? null,
      null,
    );
    return text ? [{ id: entry.module.id, tone: entry.look.tone, text }] : [];
  });
}

interface Owner {
  module: string;
  tone: string;
  /** Name of the module's icon. */
  glyph: string;
  /** Row on the timeline, counting from the top. */
  row: number;
}

export interface DayTimeline {
  /** Things with a duration, each on its row: modules stack in screen order. */
  spans: (Laned<TimelineSpan> & Owner)[];
  spanRows: number;
  /** Things at a moment, one row per module that has any, below the spans. */
  markers: (TimelineMarker & Owner)[];
  markerRows: number;
}

/** Everything the modules on screen place on one day's timeline. */
export function dayTimeline(
  shown: readonly Shown[],
  day: DayKey,
  lang: string,
  record: (module: string, key: string) => Json | undefined,
): DayTimeline {
  const out: DayTimeline = { spans: [], spanRows: 0, markers: [], markerRows: 0 };
  for (const entry of shown) {
    const { module } = entry;
    if (!entry.readable || !module.week?.timeline) continue;
    const timeline = attempt(
      () =>
        module.week!.timeline!(entry.state, day, {
          lang,
          t: entry.t,
          record: (key) => record(module.id, key),
        }),
      {},
    );
    const owner = { module: module.id, tone: entry.look.tone, glyph: entry.look.icon };
    const spans = assignLanes((timeline.spans ?? []).filter((span) => span.end > span.start));
    if (spans.length > 0) {
      for (const span of spans)
        out.spans.push({ ...span, ...owner, row: out.spanRows + span.lane });
      out.spanRows += Math.max(...spans.map((span) => span.lane)) + 1;
    }
    const markers = timeline.markers ?? [];
    if (markers.length > 0) {
      for (const marker of markers) out.markers.push({ ...marker, ...owner, row: out.markerRows });
      out.markerRows += 1;
    }
  }
  return out;
}
