import type { Change, Doc, Rejection } from "@tukkteam/modules";
import { weekDates } from "@tukkteam/modules/week";
import { getDictionary, type Locale } from "@/lib/i18n";
import { describeChange, whereChanged } from "@/lib/format";
import { unmet } from "@/lib/receipt";
import { safeOutcome, type Turn } from "./conversation";

interface Result {
  status: string;
  doc: Doc;
  version: number;
  heading?: string;
  explanation?: string;
  changes: Change[];
  rejected: Rejection[];
  dropped: number;
  reply: string;
  report?: string;
  hasRecords?: boolean;
  recorded?: number;
  undoable?: boolean;
}

export function toTurn(
  body: Result,
  request: {
    input: string;
    lang: Locale;
    today: string;
    thread?: string;
    reference?: string;
    requestId: string;
  },
): Turn {
  const { lang, today, input, thread, requestId: id, reference } = request;
  const dict = getDictionary(lang);
  const dates = weekDates(today);
  const { changes } = body;
  const skipped = body.explanation
    ? { count: 0, problem: null }
    : unmet({ changes: changes.length, rejected: body.rejected ?? [], dropped: body.dropped ?? 0 });
  const answer =
    !changes.length && skipped.problem
      ? dict.receipt.failed[skipped.problem]
      : body.explanation ||
        body.reply ||
        body.heading ||
        (changes.length ? dict.receipt.title(changes.length) : dict.receipt.nothing);
  const actions = changes.map(
    (change) =>
      `${dict.receipt.kind[change.kind]} · ${whereChanged(change, dict, lang, dates)} · ${describeChange(change, dict, lang, body.doc)}`,
  );
  return {
    id,
    thread: thread ?? id,
    at: Date.now(),
    reference,
    version: changes.length && body.undoable !== false ? body.version : null,
    answer,
    actions,
    skipped: skipped.count,
    context: { date: today, input, ...safeOutcome(body, answer, actions, skipped.count) },
  };
}
