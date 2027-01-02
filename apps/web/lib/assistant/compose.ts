import {
  extractJson,
  parseOutput,
  type AssistantOutput,
  type Doc,
  type RejectionReason,
} from "@tukkteam/modules";
import { Report } from "./report";
import { Create, isCustom } from "@/modules/custom/definition";
import { kernelFor } from "@/modules/registry";
import type { Locale } from "@/lib/i18n/config";

const refused = {
  es: {
    not_found: "No puedo conectar ese origen. Revisa el módulo, el tipo de dato y la unidad.",
    conflict: "Ese nombre ya está en uso. Elige otro para tu módulo.",
    limit: "No cabe otro módulo. El límite es de 8 módulos personales y 24 tarjetas por panel.",
    invalid:
      "No pude crear el módulo entero. Puedo combinar casillas, contadores, notas y opciones, y conectarlos con otros módulos.",
  },
  en: {
    not_found: "That source cannot be linked. Check the module, field type and unit.",
    conflict: "That name is taken. Choose another name for your module.",
    limit:
      "There is no room for another module. The limit is 8 personal modules and 24 cards per panel.",
    invalid:
      "I couldn't build the whole module. I can combine checks, counters, notes and choices and link them to other modules.",
  },
};
export const refusal = (lang: Locale, reason?: RejectionReason) =>
  refused[lang][
    reason === "limit" || reason === "conflict" || reason === "not_found" ? reason : "invalid"
  ];

// Only infer explicitly named extrema. Plain "min" may be a time unit.
function normalizeItem(item: unknown) {
  if (!item || typeof item !== "object") return false;
  const field = item as Record<string, unknown>;
  if (
    field.propertyOf &&
    field.kind === "counter" &&
    field.capture === undefined &&
    typeof field.title === "string"
  ) {
    const low = /\b(?:m[ií]nim[oa]s?|minimum|mín)\b/i.test(field.title);
    const high = /\b(?:m[aá]x(?:im[oa]s?)?|maximum)\b/i.test(field.title);
    const best = /\bpersonal best\b/i.test(field.title);
    if (low !== high || best) {
      field.capture = low || (best && field.direction === "lower") ? "min" : "max";
      return true;
    }
  }
  return omitEmptyFilters(item);
}

// Some providers represent unused filters as null. Restrict this tolerance
// to known optional connection fields. Never strip a required id, an
// unknown key or the intentional null used to clear a recorded fact.
function omitEmptyFilters(item: unknown) {
  if (
    !item ||
    typeof item !== "object" ||
    !("from" in item) ||
    !item.from ||
    typeof item.from !== "object"
  )
    return false;
  const link = item.from as Record<string, unknown>;
  let changed = false;
  for (const field of ["item", "state", "group", "equals", "min", "order"]) {
    if (link[field] === null) {
      delete link[field];
      changed = true;
    }
  }
  return changed;
}

/** Creation cannot be partially parsed as a different edit or accompanied by record writes. */
export function readReply(
  doc: Doc,
  content: string,
  lang: Locale,
  chat = false,
):
  | (AssistantOutput & { invalidCreation?: boolean; report?: ReturnType<typeof Report.parse> })
  | null {
  const result = extractJson(content);
  if (
    result &&
    typeof result === "object" &&
    "operations" in result &&
    Array.isArray(result.operations)
  ) {
    const ops: unknown[] = result.operations;
    if (ops.some((o) => o && typeof o === "object" && "op" in o && o.op === "modules.report")) {
      const request = Report.safeParse(ops[0]);
      if (ops.length !== 1 || !request.success) return null;
      const { module, date, version, week } = request.data;
      if (!chat && (!isCustom(module) || date || version !== undefined || week !== undefined))
        return null;
      return { operations: [], records: [], reply: "", dropped: 0, report: request.data };
    }
    if (
      ops.some(
        (o) =>
          o &&
          typeof o === "object" &&
          "op" in o &&
          typeof o.op === "string" &&
          /^modules[._]create$/i.test(o.op.trim()),
      )
    ) {
      // Some providers spell an unbounded accumulator as target: 0. Keep the
      // stored language stricter than the assistant input, just as for day names.
      const candidate = ops[0];
      if (candidate && typeof candidate === "object" && "definition" in candidate) {
        const d = candidate.definition;
        if (d && typeof d === "object" && "items" in d && Array.isArray(d.items)) {
          for (const row of d.items) {
            normalizeItem(row);
            if (row?.kind === "counter" && row.target === 0) delete row.target;
          }
        }
      }
      const built = Create.safeParse(candidate);
      const reply =
        "reply" in result && typeof result.reply === "string"
          ? result.reply.trim().slice(0, 400)
          : "";
      if (built.success && ops.length === 1)
        return { operations: [built.data], records: [], reply, dropped: 0 };
      return {
        operations: [],
        records: [],
        reply: refusal(lang),
        dropped: ops.length,
        invalidCreation: true,
      };
    }
    let normalized = false;
    for (const op of ops) {
      if (
        op &&
        typeof op === "object" &&
        "op" in op &&
        typeof op.op === "string" &&
        op.op.endsWith(".put") &&
        "item" in op &&
        isCustom(op.op.split(".")[0]!)
      ) {
        // Some replies copy the entire stored item when editing. An identical
        // repeated id is redundant. A missing or conflicting outer id is unsafe.
        if (
          "id" in op &&
          typeof op.id === "string" &&
          op.item &&
          typeof op.item === "object" &&
          "id" in op.item &&
          op.item.id === op.id
        ) {
          Reflect.deleteProperty(op.item, "id");
          normalized = true;
        }
        if (normalizeItem(op.item)) normalized = true;
      }
    }
    const parsed = parseOutput(kernelFor(doc), normalized ? JSON.stringify(result) : content);
    // A follow-up may reshape many rows and remove a metric at once. If a
    // requested edit didn't parse, don't commit only the destructive half.
    if (
      parsed?.dropped &&
      ops.some(
        (op) =>
          op &&
          typeof op === "object" &&
          "op" in op &&
          typeof op.op === "string" &&
          isCustom(op.op.split(".")[0]!) &&
          /\.(put|configure|remove|metric)$/.test(op.op),
      )
    )
      return { operations: [], records: [], reply: "", dropped: ops.length };
    return parsed;
  }
  return parseOutput(kernelFor(doc), content);
}
