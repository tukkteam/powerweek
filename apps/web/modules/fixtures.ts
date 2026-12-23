import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";

/**
 * Sample data for every module, in three amounts: nothing yet, a light day and a full one. For
 * the dev gallery (/dev/cards), which draws each card at every size, and for tests. Every sample
 * is checked against its module's schema (fixtures.test.ts). Names are neutral on purpose: no
 * real plan goes into a sample.
 */
export type Amount = "empty" | "light" | "full";

const everyDay = <T>(value: T): Record<DayKey, T> =>
  Object.fromEntries(DAY_KEYS.map((day) => [day, value])) as Record<DayKey, T>;

const agendaDay = {
  light: [
    { id: "a1", title: "Trabajo", time: "09:00", endTime: "14:00" },
    { id: "a2", title: "Llamar al banco" },
  ],
  full: [
    { id: "a1", title: "Trabajo", time: "09:00", endTime: "14:00" },
    { id: "a2", title: "Dentista", time: "16:30", endTime: "17:15", note: "Llevar el informe" },
    { id: "a3", title: "Reunión de planificación con todo el equipo", time: "18:00" },
    { id: "a4", title: "Clase de inglés", time: "19:30", endTime: "20:30" },
    { id: "a5", title: "Cena con amigos", time: "21:30" },
    { id: "a6", title: "Llamar al banco" },
    { id: "a7", title: "Comprar pan" },
    { id: "a8", title: "Recoger el paquete en correos" },
  ],
};

const meals = {
  light: [
    { id: "m1", slot: "breakfast", title: "Avena con plátano" },
    { id: "m2", slot: "lunch", title: "Lentejas con verduras" },
  ],
  full: [
    { id: "m1", slot: "breakfast", title: "Huevos revueltos con frijoles negros" },
    {
      id: "m2",
      slot: "lunch",
      title: "Bowl de ternera con quinoa y aguacate",
      note: "Sin picante",
    },
    { id: "m3", slot: "snack", title: "Yogur con nueces" },
  ],
};

const exercises = [
  ["Curl de bíceps con mancuernas", "bicep-curl"],
  ["Peso muerto con barra", "deadlift"],
  ["Press de banca con mancuernas", "dumbbell-bench-press"],
  ["Remo con mancuerna", "dumbbell-bent-over-row"],
  ["Sentadilla goblet", "goblet-squat"],
  ["Zancada hacia delante", "forward-lunge"],
  ["Plancha", undefined],
] as const;

const workout = (count: number) => ({
  title: "Rutina en casa con mancuernas",
  time: "07:00",
  exercises: exercises.slice(0, count).map(([name, move], i) => ({
    id: `e${i + 1}`,
    name,
    sets: 3,
    reps: i === 6 ? "45 s" : "10",
    ...(i === 1 ? { load: "40 kg" } : {}),
    ...(move ? { move } : {}),
  })),
});

export const FIXTURES: Record<string, Record<Amount, unknown>> = {
  agenda: {
    empty: { days: everyDay([]) },
    light: { days: everyDay(agendaDay.light) },
    full: { days: everyDay(agendaDay.full) },
  },
  fuel: {
    empty: { days: everyDay({ meals: [] }) },
    light: { days: everyDay({ meals: meals.light }) },
    full: {
      // A set time for some meals and none for the rest, as people have them.
      days: everyDay({ meals: meals.full, times: { lunch: "14:00", dinner: "21:30" } }),
      menu: {
        dinner: {
          options: [
            { id: "o1", title: "Salmón al horno" },
            { id: "o2", title: "Tortilla de patatas" },
            { id: "o3", title: "Crema de calabaza" },
          ],
        },
      },
    },
  },
  train: {
    empty: { days: everyDay(null) },
    light: { days: everyDay(workout(2)) },
    full: { days: everyDay(workout(7)) },
  },
  habits: {
    empty: { items: [] },
    light: { items: [{ id: "h1", title: "Meditar" }] },
    full: {
      items: [
        { id: "h1", title: "Meditar" },
        { id: "h2", title: "Beber agua", target: 8, unit: "vasos" },
        { id: "h3", title: "Leer 20 minutos" },
        { id: "h4", title: "Estirar", days: ["mon", "wed", "fri", "thu"] },
        { id: "h5", title: "Caminar 10.000 pasos", target: 10, unit: "mil pasos" },
      ],
    },
  },
  notes: {
    empty: { days: {} },
    light: { days: everyDay("Día de descanso.") },
    full: {
      days: everyDay(
        "Preparar la maleta y llamar al banco antes de las doce para confirmar la transferencia. Recoger el paquete en correos y comprar regalos para el cumpleaños del sábado. Revisar el presupuesto del mes y apuntar los gastos del viaje.",
      ),
    },
  },
};

/** The day the gallery shows, a Thursday, so the week has days before and after it. */
export const FIXTURE_DAY: DayKey = "thu";

/**
 * Some dated facts, so cards show progress: an agenda tick, a habit half done, a dinner chosen
 * and a breakfast eaten.
 * A key is the fact's key on the day shown, or "day/key" on another day of the week.
 */
export const FIXTURE_RECORDS: Record<string, Record<string, unknown>> = {
  agenda: { a6: true },
  habits: {
    h1: 1,
    h2: 3,
    "mon/h1": 1,
    "mon/h2": 8,
    "mon/h3": 1,
    "mon/h4": 1,
    "mon/h5": 10,
    "tue/h1": 1,
    "tue/h2": 6,
    "tue/h5": 7,
    "wed/h2": 8,
    "wed/h3": 1,
    "wed/h4": 1,
    "wed/h5": 4,
  },
  fuel: { "pick:dinner": "o2", "eaten:breakfast": true },
};
