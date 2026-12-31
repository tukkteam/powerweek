import type { Locale } from "@/lib/i18n/config";
import type { Comparison, Settings } from "./measurement";
import type { State } from "./definition";
import type { Feed } from "./program";

export const copy = {
  es: {
    allDone: "Todo hecho",
    mode: "Cómo usar los datos",
    each: "Un elemento por cada uno",
    gate: "Mostrar si hay coincidencias",
    sumMode: "Sumar contadores",
    anyItem: "Todos",
    field: "Elemento de origen",
    state: "Estado de origen",
    logged: "Con registro",
    unfinished: "Pendientes",
    finished: "Completados",
    min: "Valor mínimo",
    priority: "Prioridad (1 a 5)",
    practice: "Priorizar por dificultad y tiempo sin practicar",
    practiceHint:
      "Cada punto de prioridad equivale a dos días sin practicar. Se revisan los últimos 28 días.",
    eachHint: "Cada elemento de origen aporta su nombre. Tus registros se guardan aquí.",
    sumHint:
      "Suma solo los contadores de la misma unidad. El valor se actualiza en el módulo de origen.",
    broken: "Enlace no disponible. Revisa el origen en Todos los elementos.",
    overflow: "Se muestran los primeros 64 elementos. Acota los filtros.",
    linkedEmpty: "Todavía no hay coincidencias",
    startWith: "Empieza por",
    recency: (age?: number) =>
      age === undefined
        ? "Sin registro en 28 días"
        : age === 0
          ? "Hoy"
          : age === 1
            ? "Ayer"
            : "Hace " + age + " días",
    report: "Resumen del módulo",
    remainingItems: "Por completar",
    invalid: "No pude crear el módulo",
    after: "Mostrar al completar",
    equals: "Solo si elige",
    waiting: "Pasos por desbloquear",
    depends: "Este elemento desbloquea otros pasos. Cambia esas condiciones antes de borrarlo.",
    create: "Crear módulo",
    name: "Nombre del módulo",
    builder: "Combina casillas, medidas, opciones y notas en una tarjeta.",
    check: "Casilla",
    counter: "Contador",
    choice: "Elección",
    note: "Nota",
    sum: "Suma",
    average: "Media",
    done: "Completados",
    remaining: "Restante",
    day: "Cada día",
    week: "Toda la semana",
    period: "Reinicio",
    kind: "Tipo",
    source: "Conectar con",
    none: "Ninguno",
    meals: "Comidas",
    agenda: "Agenda",
    training: "Entreno",
    when: "Si aparece",
    always: "Siempre",
    target: "Objetivo",
    unit: "Unidad",
    amount: "Cantidad",
    options: "Opciones, una por línea",
    group: "Grupo",
    detail: "Detalle",
    time: "Hora",
    days: "Días",
    add: "Añadir elemento",
    edit: "Editar elemento",
    all: "Todos los elementos",
    title: "Título",
    empty: "Nada para este día",
    record: "Registrar",
    clear: "Borrar registro",
    suggested: "Sugerencia",
    confirm: "Marcar como sugerencia",
    total: "Indicador",
    pending: "Faltan elecciones en Comidas",
    unmapped: "Sin vincular",
    choose: "Elegir",
    start:
      "Una vez creado el módulo, pulsa + en su tarjeta para añadir elementos o pídeselo al asistente.",
    startItem: "Añadir el primer elemento",
    owner: "Propiedad de",
    standalone: "Elemento independiente",
    measure: "Medida",
    capture: "Valor a guardar",
    optionsFor: {
      capture: { last: "Último valor", max: "Máximo", min: "Mínimo", sum: "Acumulado" },
      compare: {
        previous: "Último registro",
        none: "Sin comparación",
        average: "Media reciente",
        best: "Récord histórico",
      },
      difference: { absolute: "Cambio neto", percent: "En porcentaje" },
      direction: { neutral: "Neutral", higher: "Más es mejor", lower: "Menos es mejor" },
      display: {
        number: "Número",
        bar: "Barra de progreso",
        trend: "Gráfica",
        indicator: "Indicador de meta",
      },
    },
    appearance: "Comparación y aspecto",
    compare: "Comparar con",
    difference: "Diferencia",
    direction: "Mejora",
    display: "Mostrar como",
    showHistory: "Mostrar el historial al registrar",
    windowDays: "Se usan los registros de los 28 días anteriores.",
    windowWeeks: "Se usan los registros de las 4 semanas anteriores.",
    recordHint: "Se usa tu mejor registro anterior desde el inicio.",
    previousBest: "Récord anterior",
    reached: "Meta alcanzada",
    pendingGoal: "Meta pendiente",
    better: "Mejora",
    worse: "Retroceso",
    keepMin:
      "Se conserva el mínimo de este periodo. Para aumentarlo, indica que quieres corregirlo.",
    keepSum: "Cada cantidad se suma al total de este periodo.",
    addAmount: "Cantidad que añadir",
    correctMin: "Corregir el mínimo guardado",
    correctSum: "Corregir el total guardado",
    keepOwner:
      "Este elemento tiene propiedades. Antes de borrarlo, reasigna o elimina sus propiedades.",
    keepMax:
      "Se conserva el máximo de este periodo. Para reducirlo, indica que quieres corregirlo.",
    correction: "Corregir el máximo guardado",
    retained:
      "Se conserva tu mejor registro del periodo. Si era un error, puedes pedir que lo corrija.",
    lastWeeks: "Últimas 4 semanas",
    lastDays: "Últimos 28 días",
    noHistory: "Aún no hay registros",
    noMeasure: "No encuentro esa medida en este módulo.",
    properties: "Propiedades",
    addProperty: "Añadir propiedad",
    editProperty: "Editar propiedad",
    history: "Evolución",
    weeklyAgo: (n: number) =>
      n === 0 ? "Esta semana" : n === 1 ? "Hace 1 semana" : "Hace " + n + " semanas",
    mapping: "Vincular por título (opcional)",
    mappingHint:
      "Relaciona elementos con platos, eventos o entrenos por su nombre. Configura otras conexiones al añadir cada elemento.",
    filter: "Filtrar por grupo",
    goal: "Meta del indicador",
    link: "Vincular",
    duplicate: "Elige otro nombre",
    sourceHint: "Usa el título exacto o * para todos. Deja en blanco para mostrar siempre.",
    review: "Revisa los ingredientes sugeridos y sus cantidades.",
    weekHint: "Un único registro de lunes a domingo.",
    groupHint: "Solo cuenta las filas del grupo indicado. En blanco incluye todos los grupos.",
    types: "Elige al menos dos opciones distintas",
  },
  en: {
    allDone: "All done",
    mode: "How to use the data",
    each: "One row per item",
    gate: "Show when there’s a match",
    sumMode: "Sum counters",
    anyItem: "All",
    field: "Source item",
    state: "Source status",
    logged: "Logged",
    unfinished: "Pending",
    finished: "Completed",
    min: "Minimum value",
    priority: "Priority (1 to 5)",
    practice: "Prioritise by difficulty and time since last practice",
    practiceHint: "Each priority point counts as two idle days. Looks back 28 days.",
    eachHint: "Each row takes its name from the source. Your entries stay here.",
    sumHint: "Only counters with a matching unit contribute. Edit the value at the source.",
    broken: "Link unavailable. Check the source in All items.",
    overflow: "Showing the first 64 rows. Narrow your filters.",
    linkedEmpty: "No matches yet",
    startWith: "Start with",
    recency: (age?: number) =>
      age === undefined
        ? "No log in 28 days"
        : age === 0
          ? "Today"
          : age === 1
            ? "Yesterday"
            : age + " days ago",
    report: "Module summary",
    remainingItems: "Still to do",
    invalid: "I couldn’t create the module",
    after: "Show after completing",
    equals: "Only when choosing",
    waiting: "Steps to unlock",
    depends: "This item unlocks other steps. Change those conditions before deleting it.",
    create: "Create module",
    name: "Module name",
    builder: "Combine checks, measurements, choices and notes on one card.",
    check: "Check",
    counter: "Counter",
    choice: "Choice",
    note: "Note",
    sum: "Sum",
    average: "Average",
    done: "Completed",
    remaining: "Remaining",
    day: "Every day",
    week: "Whole week",
    period: "Reset",
    kind: "Type",
    source: "Connect to",
    none: "None",
    meals: "Meals",
    agenda: "Agenda",
    training: "Training",
    when: "When present",
    always: "Always",
    target: "Target",
    unit: "Unit",
    amount: "Amount",
    options: "Options, one per line",
    group: "Group",
    detail: "Detail",
    time: "Time",
    days: "Days",
    add: "Add item",
    edit: "Edit item",
    all: "All items",
    title: "Title",
    empty: "Nothing for this day",
    record: "Log",
    clear: "Clear entry",
    suggested: "Suggestion",
    confirm: "Mark as suggested",
    total: "Metric",
    pending: "Meals still to choose",
    unmapped: "Unlinked",
    choose: "Choose",
    start: "Once you create the module, tap + on its card to add items or ask the assistant.",
    startItem: "Add the first item",
    owner: "Property of",
    standalone: "Standalone item",
    measure: "Measurement",
    capture: "Value to keep",
    optionsFor: {
      capture: { last: "Latest value", max: "Maximum", min: "Minimum", sum: "Running total" },
      compare: {
        previous: "Previous entry",
        none: "No comparison",
        average: "Recent average",
        best: "Personal best",
      },
      difference: { absolute: "Net change", percent: "Percentage" },
      direction: { neutral: "Neutral", higher: "Higher is better", lower: "Lower is better" },
      display: {
        number: "Number",
        bar: "Progress bar",
        trend: "Chart",
        indicator: "Goal indicator",
      },
    },
    appearance: "Comparison and display",
    compare: "Compare with",
    difference: "Difference",
    direction: "Improvement",
    display: "Display as",
    showHistory: "Show history when logging",
    windowDays: "Uses entries from the previous 28 days.",
    windowWeeks: "Uses entries from the previous 4 weeks.",
    recordHint: "Uses your best entry across all earlier periods.",
    previousBest: "Previous best",
    reached: "Goal reached",
    pendingGoal: "Goal pending",
    better: "Improvement",
    worse: "Decline",
    keepMin:
      "The lowest value for this period is kept. To increase it, select the correction option.",
    keepSum: "Each amount is added to the total for this period.",
    addAmount: "Amount to add",
    correctMin: "Correct the saved minimum",
    correctSum: "Correct the saved total",
    keepOwner: "Move or remove this item's properties before deleting it.",
    keepMax:
      "The highest value for this period is kept. To lower it, select the correction option.",
    correction: "Correct the saved maximum",
    retained:
      "Your best entry for the period still stands. You can ask me to correct it if it was a mistake.",
    lastWeeks: "Last 4 weeks",
    lastDays: "Last 28 days",
    noHistory: "No entries yet",
    noMeasure: "I couldn't find that measurement in this module.",
    properties: "Properties",
    addProperty: "Add property",
    editProperty: "Edit property",
    history: "Progress",
    weeklyAgo: (n: number) => (n === 0 ? "This week" : n === 1 ? "1 week ago" : n + " weeks ago"),
    mapping: "Match by title (optional)",
    mappingHint:
      "Match items to meals, events or workouts by name. Choose other connections when you add each item.",
    filter: "Filter by group",
    goal: "Metric target",
    link: "Link",
    duplicate: "Choose another name",
    sourceHint: "Enter the exact title or * for all. Leave blank to always show.",
    review: "Check the suggested ingredients and quantities.",
    weekHint: "One entry from Monday to Sunday.",
    groupHint: "Count just the rows in this group. Leave blank to include all groups.",
    types: "Choose at least two different options",
  },
};

export function formatChange(lang: Locale, field: Settings, result: Comparison) {
  const percent = field.difference === "percent";
  const places = percent && Math.abs(result.change) >= 0.1 ? 1 : 3;
  const formatted = result.change.toLocaleString(lang, {
    maximumFractionDigits: places,
    signDisplay: "exceptZero",
  });
  return formatted + (percent ? "%" : "");
}

export function describeChange(
  lang: Locale,
  field: Settings & { unit?: string },
  result?: Comparison,
) {
  if (!result) return "";
  const t = copy[lang];
  return [
    (field.compare === "best"
      ? t.previousBest
      : t.optionsFor.compare[field.compare ?? "previous"]) +
      " " +
      result.reference +
      (field.unit ? " " + field.unit : ""),
    formatChange(lang, field, result),
    result.improved === undefined ? "" : result.improved ? t.better : t.worse,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function words(lang: Locale, id: string, data: State, feed: Feed) {
  const name = data.name[lang];
  return {
    ...copy[lang],
    lang,
    id,
    name,
    feed: () => feed,
    origin: (source?: string) => feed.links?.ports.find((p) => p.id === source)?.name[lang],
    description:
      data.description?.[lang] ??
      (lang === "es" ? "Módulo personal de " + name : "Personal module for " + name),
    example:
      data.example?.[lang] ??
      (lang === "es" ? "Añade una tarea a " + name : "Add a task to " + name),
  };
}
export type Messages = ReturnType<typeof words>;
