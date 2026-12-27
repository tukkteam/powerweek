import type { Change, ChangeKind, Doc, Json, Look } from "@tukkteam/modules";
import { isDayKey } from "@tukkteam/modules/week";
import type { Dictionary, Locale } from "@/lib/i18n";
import { kernel } from "@/modules";
import type { BackgroundName, Tone } from "@/modules/palette";

const intlLocale: Record<Locale, string> = { es: "es-ES", en: "en-GB" };

function utcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** "11 NOV" — day and short month, uppercase, for eyebrows. */
export function shortDate(isoDate: string, lang: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[lang], {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
    .format(utcDate(isoDate))
    .replace(".", "")
    .toUpperCase();
}

/** "9–15 NOV" or "30 NOV – 6 DIC". */
export function dateRange(fromIso: string, toIso: string, lang: Locale): string {
  const from = utcDate(fromIso);
  const to = utcDate(toIso);
  if (from.getUTCMonth() === to.getUTCMonth()) {
    const month = new Intl.DateTimeFormat(intlLocale[lang], { month: "short", timeZone: "UTC" })
      .format(to)
      .replace(".", "");
    return `${from.getUTCDate()}–${to.getUTCDate()} ${month}`.toUpperCase();
  }
  return `${shortDate(fromIso, lang)} – ${shortDate(toIso, lang)}`;
}

/** "3 h 28 min", "45 min", "10 h". Same in both languages. */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Day of the month as a number, for week cards. */
export function dayOfMonth(isoDate: string): number {
  return utcDate(isoDate).getUTCDate();
}

export const OP_SYMBOL: Record<ChangeKind, string> = {
  add: "+",
  update: "~",
  remove: "−",
  move: "→",
};
export const OP_CLASS: Record<ChangeKind, string> = {
  add: "text-volt-ink",
  update: "text-tone-blue",
  move: "text-tone-blue",
  remove: "text-danger",
};

/** Where what the person chose of how their modules look is. */
type Looks = Pick<Doc, "looks">;

/**
 * The name a person sees for a module: with their plan, the one they gave it. Its id when this
 * build does not know it.
 */
export function moduleName(id: string, lang: Locale, doc?: Looks): string {
  return kernel.look(id, doc, lang).name;
}

/** What a change of look says of one side of it, before or after: only the parts that changed. */
function lookIn(value: Json | undefined): Partial<Look> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

/** How a module looks now. One part changed: which one; more than one: that it looks different. */
function describeLook(change: Change, name: string, dict: Dictionary): string {
  const t = dict.modules.receipt;
  const was = lookIn(change.data?.was);
  const is = lookIn(change.data?.look);
  if (change.data?.plain) return t.restored(name);
  if (Object.keys(is).length > 1) return t.restyled(name);
  // The new name first: a long line is cut at its end.
  if (is.name && was.name) return t.renamed(is.name, was.name);
  if (is.tone) return t.toned(name, dict.modules.look.tones[is.tone as Tone] ?? is.tone);
  if (is.background === null) return t.bare(name);
  if (is.background) {
    const { backgrounds } = dict.modules.look;
    return t.backed(name, backgrounds[is.background as BackgroundName] ?? is.background);
  }
  return t.iconed(name);
}

/**
 * One readable line per change for the Change Receipt. Each module describes its own changes;
 * changes to the screen itself, and to how a module looks, are described here. With their plan,
 * modules go by the names the person gave them. User content stays as written.
 */
export function describeChange(
  change: Change,
  dict: Dictionary,
  lang: Locale,
  doc?: Looks,
): string {
  if (change.module === "app") {
    const t = dict.modules.receipt;
    if (change.data?.reset) return dict.panels.reset;
    if (change.data?.shared) return dict.panels.shared;
    const order = change.data?.order;
    // The order may hold a module this build does not know (another device shows it): the
    // line names the ones on this screen.
    if (Array.isArray(order))
      return t.order(
        order
          .map(String)
          .filter((id) => kernel.get(id))
          .map((id) => moduleName(id, lang, doc))
          .join(", "),
      );
    const name = moduleName(change.label, lang, doc);
    if (change.data?.look) return describeLook(change, name, dict);
    const position = change.data?.position;
    if (change.kind === "move" && typeof position === "number") return t.moved(name, position);
    // Where on the grid and how many cells is how the screen is stored, not how anyone thinks of
    // it: the card itself shows both.
    if (change.kind === "update") return t.resized(name);
    if (change.kind === "move") return t.placed(name);
    return change.kind === "remove" ? t.removed(name) : t.added(name);
  }
  const moved =
    change.kind === "move" && isDayKey(change.toDay) ? ` → ${dict.days.long[change.toDay]}` : "";
  return `${kernel.describe(change, lang)}${moved}`;
}

/**
 * Where a change happened, for the middle column of the receipt. A dated fact that landed on a
 * date outside the week on screen says which one ("LUN 30 NOV"): the card for that weekday will
 * not show it, and the receipt must not suggest it does.
 */
export function whereChanged(
  change: Change,
  dict: Dictionary,
  lang: Locale,
  onScreen: Record<string, string>,
): string {
  if (change.scope === "app")
    return isDayKey(change.day) ? dict.days.long[change.day] : dict.modules.receipt.screen;
  if (change.scope === "week" || !isDayKey(change.day)) return dict.receipt.week;
  if (change.date && onScreen[change.day] !== change.date)
    return `${dict.days.short[change.day]} ${shortDate(change.date, lang)}`;
  return dict.days.long[change.day];
}
