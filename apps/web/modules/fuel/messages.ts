import type { ModuleMessages } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import type { Locale } from "@/lib/i18n/config";
import { plural } from "@/lib/i18n/plural";
import type { MealSlot } from "./module";

export interface FuelMessages extends ModuleMessages {
  empty: string;
  /** A day with nothing planned, in one line. */
  none: string;
  summary: (n: number) => string;
  slots: Record<MealSlot, string>;
  planned: (n: number, total: number) => string;
  addSlot: (slot: string) => string;
  picked: (title: string) => string;
  /** A tick, or one taken back. */
  eaten: (title: string, yes: boolean) => string;
  /** A meal's time, or none; on some days of the week, when not on one or all of them. */
  timed: (slot: string, time: string | null, days: DayKey[]) => string;
  /** The question inside the bar of the meal that is next, while nothing is chosen. */
  ask: string;
  askOther: string;
  askEmpty: string;
  toChoose: string;
  unpick: string;
  /** How much of the day's plan is eaten, for the header. */
  progress: (n: number, total: number) => string;
  allEaten: string;
  options: (n: number) => string;
  pickLabel: (title: string) => string;
  editOptions: string;
  editor: {
    newMeal: string;
    editMeal: string;
    slot: string;
    meal: string;
    /** From one dish to several to choose from. */
    several: string;
    optionsTitle: string;
    optionsHint: string;
    optionsScope: string;
    scopeThisDay: string;
    scopeEveryDay: string;
  };
  times: {
    open: string;
    title: string;
    intro: string;
    days: string;
    all: string;
    clear: (slot: string) => string;
  };
}

const SHORT: Record<Locale, Record<DayKey, string>> = {
  es: { mon: "lun", tue: "mar", wed: "mié", thu: "jue", fri: "vie", sat: "sáb", sun: "dom" },
  en: { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" },
};

/** The days a time is for, three or more in a row as a range: "lun–vie", "lun, mié". */
const listed = (days: DayKey[], names: Record<DayKey, string>) => {
  const runs: DayKey[][] = [];
  for (const day of DAY_KEYS.filter((key) => days.includes(key))) {
    const run = runs.at(-1);
    if (run && DAY_KEYS.indexOf(run.at(-1)!) === DAY_KEYS.indexOf(day) - 1) run.push(day);
    else runs.push([day]);
  }
  const words = runs.flatMap((run) =>
    run.length > 2 ? [`${names[run[0]!]}–${names[run.at(-1)!]}`] : run.map((day) => names[day]),
  );
  return words.length > 0 ? ` · ${words.join(", ")}` : "";
};

export const messages: Record<Locale, FuelMessages> = {
  es: {
    name: "Comidas",
    description: "Desayuno, comida, cena y picoteo, con opciones para elegir cada día.",
    example: "Entre semana desayuno avena con plátano",
    empty: "Sin comidas. Prueba: «el viernes ceno salmón con verduras».",
    none: "Sin comidas",
    summary: (n) => plural(n, "1 comida", "# comidas"),
    slots: { breakfast: "Desayuno", lunch: "Comida", snack: "Picoteo", dinner: "Cena" },
    planned: (n, total) => `${n}/${total}`,
    addSlot: (slot) => `Añadir ${slot.toLowerCase()}`,
    picked: (title) => `Elegido: ${title}`,
    eaten: (title, yes) => (yes ? `Hecho: ${title}` : `Sin marcar: ${title}`),
    timed: (slot, time, days) =>
      `${slot}: ${time ? `a las ${time}` : "sin hora"}${listed(days, SHORT.es)}`,
    ask: "¿Qué te apetece?",
    askOther: "Elige otra",
    askEmpty: "¿Qué comes?",
    toChoose: "por elegir",
    unpick: "Quitar elección",
    progress: (n, total) => `${n}/${total}`,
    allEaten: "Todo comido",
    options: (n) => plural(n, "1 opción", "# opciones"),
    pickLabel: (title) => `Elegir «${title}» para este día`,
    editOptions: "Editar opciones",
    editor: {
      newMeal: "Nueva comida",
      editMeal: "Editar comida",
      slot: "Momento",
      meal: "Qué comes",
      several: "Mejor varias opciones para elegir",
      optionsTitle: "Opciones",
      optionsHint: "Una por línea",
      optionsScope: "Para",
      scopeThisDay: "Solo este día",
      scopeEveryDay: "Toda la semana",
    },
    times: {
      open: "Horas de las comidas",
      title: "Horas",
      intro: "Opcional. Pon hora solo a lo que la tenga; puede cambiar según el día.",
      days: "Días",
      all: "Todos",
      clear: (slot) => `Quitar la hora de ${slot.toLowerCase()}`,
    },
  },
  en: {
    name: "Meals",
    description: "Breakfast, lunch, dinner and snacks, with options to choose from each day.",
    example: "Oatmeal with banana for breakfast on weekdays",
    empty: "No meals. Try: “salmon and veggies for dinner on Friday”.",
    none: "No meals",
    summary: (n) => plural(n, "1 meal", "# meals"),
    slots: { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" },
    planned: (n, total) => `${n}/${total}`,
    addSlot: (slot) => `Add ${slot.toLowerCase()}`,
    picked: (title) => `Chosen: ${title}`,
    eaten: (title, yes) => (yes ? `Eaten: ${title}` : `Not eaten: ${title}`),
    timed: (slot, time, days) =>
      `${slot}: ${time ? `at ${time}` : "no set time"}${listed(days, SHORT.en)}`,
    ask: "What do you fancy?",
    askOther: "Pick another",
    askEmpty: "What’s on?",
    toChoose: "to choose",
    unpick: "Undo choice",
    progress: (n, total) => `${n}/${total}`,
    allEaten: "All eaten",
    options: (n) => plural(n, "1 option", "# options"),
    pickLabel: (title) => `Choose “${title}” for this day`,
    editOptions: "Edit options",
    editor: {
      newMeal: "New meal",
      editMeal: "Edit meal",
      slot: "When",
      meal: "What you eat",
      several: "Several options to choose from",
      optionsTitle: "Options",
      optionsHint: "One per line",
      optionsScope: "For",
      scopeThisDay: "This day only",
      scopeEveryDay: "Every day",
    },
    times: {
      open: "Meal times",
      title: "Times",
      intro: "Optional. Set one only where it helps; it can change by day.",
      days: "Days",
      all: "All",
      clear: (slot) => `Remove the time for ${slot.toLowerCase()}`,
    },
  },
};
