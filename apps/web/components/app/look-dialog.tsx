"use client";

import { MAX_NAME, type Look } from "@tukkteam/modules";
import type { DayKey, DayRelation } from "@tukkteam/modules/week";
import { Ban, Check, RotateCcw, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useApp } from "@/components/app/app-provider";
import { fieldClass } from "@/components/app/editor-dialog";
import { LookProvider } from "@/components/app/look";
import { ModuleCard } from "@/components/app/module-card";
import { ModuleFace } from "@/components/app/module-face";
import { useDialogMotion } from "@/components/app/use-dialog-motion";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { kernelFor } from "@/modules/registry";
import { wearing, type Shown } from "@/modules/board";
import { Background } from "@/modules/background";
import { ModuleIcon, toneStyle } from "@/modules/look";
import { BACKGROUNDS, ICONS, TONES } from "@/modules/palette";

const PARTS = ["name", "tone", "background", "icon"] as const;

/** Where the module is being looked at: the day on screen, for the card in the preview. */
interface Moment {
  day: DayKey;
  relation: DayRelation;
  now: number | null;
}

/**
 * How a module looks, changed by hand: its name, its colour, what its card has behind it and its
 * icon, with its own card above showing every choice as it is made. Nothing is saved until "Save",
 * which sends one operation: one line in the receipt and one undo, the same as asking for it by
 * voice.
 */
export function LookDialog({
  entry,
  onClose,
  ...moment
}: Moment & {
  /** The module being changed; null while none is, and the dialog is closed. */
  entry: Shown | null;
  onClose: () => void;
}) {
  const { dict } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const { close, dismiss } = useDialogMotion(ref);
  const open = entry !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={entry ? dict.modules.look.of(entry.look.name) : undefined}
      onClose={(event) => {
        // Not when a dialog inside this one closes (React passes that on).
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[min(92vw,440px)] overflow-hidden rounded-3xl border border-line bg-surface-raised p-0 text-ink shadow-float"
    >
      {entry ? (
        <LookForm key={entry.module.id} entry={entry} close={close} dismiss={dismiss} {...moment} />
      ) : null}
    </dialog>
  );
}

function LookForm({
  entry,
  close,
  dismiss,
  ...moment
}: Moment & { entry: Shown; close: () => void; dismiss: () => void }) {
  const { doc, edit } = useApp();
  const { lang, dict } = useLocale();
  const t = dict.modules.look;
  const nameId = useId();
  const problemId = useId();
  const id = entry.module.id;
  const kernel = kernelFor(doc);
  const comes = kernel.look(id, undefined, lang);

  /** How it looked when this opened. */
  const [was] = useState(entry.look);
  const [name, setName] = useState(was.name);
  const [tone, setTone] = useState(was.tone);
  const [background, setBackground] = useState(was.background);
  const [icon, setIcon] = useState(was.icon);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // An empty name is the module's own. The kernel tidies what is typed the same way.
  const look: Look = {
    name: name.replace(/\s+/g, " ").trim() || comes.name,
    tone,
    background,
    icon,
  };
  const plain = PARTS.every((part) => look[part] === comes[part]);
  // Only what is changed here: the rest may have been changed from another device meanwhile. The
  // way it came is one thing, though: all of it.
  const asked = Object.fromEntries(
    PARTS.filter((part) => look[part] !== was[part]).map((part) => [part, look[part]]),
  );
  const operation = plain
    ? { op: "look.reset", module: id }
    : { op: "look.set", module: id, ...asked };
  // Whether the name is free is the kernel's to say: this is what saving would do.
  const taken = kernel
    .apply(doc, [operation], { lang })
    .rejected.some((rejection) => rejection.reason === "conflict");
  const problem = taken ? t.taken : failed ? dict.errors.generic : null;

  const save = useRef<HTMLButtonElement>(null);
  const restore = () => {
    flushSync(() => {
      setName(comes.name);
      setTone(comes.tone);
      setBackground(comes.background);
      setIcon(comes.icon);
    });
    // With nothing left to restore its button goes, and the focus would go with it.
    save.current?.focus();
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (taken || busy) return;
    if (Object.keys(asked).length === 0) return close();
    setBusy(true);
    const ok = await edit([operation]);
    setBusy(false);
    if (ok) close();
    else setFailed(true);
  }

  return (
    <form
      onSubmit={submit}
      onChange={() => setFailed(false)}
      style={toneStyle(tone)}
      className="flex max-h-[88dvh] flex-col"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-1 sm:px-6">
        <h2 className="type-title">{t.title}</h2>
        <button
          type="button"
          onClick={dismiss}
          aria-label={dict.common.close}
          className="-mr-2 flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
        >
          <X size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 scroll-pt-60 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6 [@media(max-height:35rem)]:scroll-pt-0">
        {/* The card stays in sight while the choices scroll under it, and what gets the focus is
            scrolled clear of it (`scroll-pt`). A window with no height for both, such as a phone on
            its side, keeps the choices. */}
        <div className="sticky top-0 z-10 -mx-5 bg-surface-raised px-5 pt-2 pb-4 sm:-mx-6 sm:px-6 [@media(max-height:35rem)]:hidden">
          <Preview entry={wearing(entry, look)} {...moment} />
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={nameId} className="type-label text-ink-muted">
              {t.name}
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={comes.name}
              maxLength={MAX_NAME}
              autoComplete="off"
              enterKeyHint="done"
              aria-invalid={taken}
              aria-describedby={problem ? problemId : undefined}
              className={fieldClass}
            />
            {problem ? (
              <p id={problemId} role="alert" className="type-caption text-danger">
                {problem}
              </p>
            ) : null}
          </div>

          <Choice legend={t.tone} chosen={t.tones[tone as keyof typeof t.tones]}>
            <div className="-mx-1.5 flex justify-between">
              {TONES.map((option) => (
                <label
                  key={option}
                  style={toneStyle(option)}
                  className="relative flex size-11 cursor-pointer items-center justify-center rounded-full"
                >
                  <input
                    type="radio"
                    name="tone"
                    value={option}
                    checked={tone === option}
                    onChange={() => setTone(option)}
                    aria-label={t.tones[option]}
                    className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none flex size-8 items-center justify-center rounded-full bg-tone text-bg outline-2 outline-offset-2 outline-transparent transition-[outline-color,scale] duration-(--duration-quick) ease-standard peer-checked:outline-tone peer-not-checked:peer-hover:scale-110"
                  >
                    {tone === option ? <Check size={16} strokeWidth={3} /> : null}
                  </span>
                </label>
              ))}
            </div>
          </Choice>

          <Choice
            legend={t.background}
            chosen={t.backgrounds[(background ?? "none") as keyof typeof t.backgrounds]}
          >
            <div className="grid grid-cols-4 gap-2.5">
              {[null, ...BACKGROUNDS].map((option) => (
                <label
                  key={option ?? "none"}
                  className="relative aspect-[1.18] cursor-pointer rounded-[12px]"
                >
                  <input
                    type="radio"
                    name="background"
                    value={option ?? ""}
                    checked={background === option}
                    onChange={() => setBackground(option)}
                    aria-label={t.backgrounds[option ?? "none"]}
                    className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-[12px]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 isolate flex items-center justify-center overflow-hidden rounded-[12px] border border-line bg-surface text-ink-muted outline-2 outline-offset-2 outline-transparent transition-[outline-color,scale] duration-(--duration-quick) ease-standard peer-checked:outline-tone peer-not-checked:peer-hover:scale-105"
                  >
                    {option ? (
                      // As it is on a card, seen from further away.
                      <span className="absolute top-0 left-0 size-[172%] origin-top-left scale-[0.5814]">
                        <Background name={option} tone={tone} />
                      </span>
                    ) : (
                      <Ban size={22} strokeWidth={1.75} />
                    )}
                  </span>
                </label>
              ))}
            </div>
          </Choice>

          <Choice legend={t.icon} chosen={t.icons[icon as keyof typeof t.icons]}>
            <div className="-mx-1.5 grid grid-cols-7 sm:grid-cols-8">
              {ICONS.map((option) => (
                <label
                  key={option}
                  className="relative flex h-11 cursor-pointer items-center justify-center text-ink-muted hover:text-ink has-checked:text-tone"
                >
                  <input
                    type="radio"
                    name="icon"
                    value={option}
                    checked={icon === option}
                    onChange={() => setIcon(option)}
                    aria-label={t.icons[option]}
                    className="absolute inset-x-0 inset-y-0.5 cursor-pointer appearance-none rounded-[12px] transition-[background-color] duration-(--duration-quick) ease-standard checked:bg-tone/15 not-checked:hover:bg-surface"
                  />
                  <ModuleIcon
                    name={option}
                    size={21}
                    strokeWidth={1.75}
                    className="pointer-events-none relative"
                  />
                </label>
              ))}
            </div>
          </Choice>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-5 py-3.5 sm:px-6">
        <Button
          variant="ghost"
          onClick={restore}
          className={`-ml-3 px-3! ${plain ? "invisible" : ""}`}
        >
          <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
          {t.restore}
        </Button>
        <Button ref={save} type="submit" variant="primary" disabled={busy || taken}>
          {dict.common.save}
        </Button>
      </div>
    </form>
  );
}

/** A group to choose one thing from, with the name of the chosen one beside its title. */
function Choice({
  legend,
  chosen,
  children,
}: {
  legend: string;
  chosen: string | undefined;
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="type-label mb-2 text-ink-muted">
        {legend}
        {chosen ? (
          <span aria-hidden="true" className="ml-2 text-ink">
            {chosen}
          </span>
        ) : null}
      </legend>
      {children}
    </fieldset>
  );
}

/** The module's own card with the look being chosen: to be seen, not used. */
function Preview({ entry, day, relation, now }: Moment & { entry: Shown }) {
  const { recordsOf, version, today, doc } = useApp();
  const { lang } = useLocale();
  const { module, look, t } = entry;
  const plain = (
    <ModuleCard title={t.name}>
      <p className="type-body text-ink-muted">{t.description}</p>
    </ModuleCard>
  );
  return (
    <div inert aria-hidden="true" data-preview className="h-46 select-none">
      <LookProvider look={look}>
        {entry.readable ? (
          <ModuleFace
            entry={entry}
            size={kernelFor(doc).sizeOf(module.id)}
            resetKey={version}
            fallback={plain}
            props={{
              lang,
              day,
              today: today.dayKey,
              relation,
              now,
              records: recordsOf(module.id),
              dispatch: async () => false,
              focus: null,
            }}
          />
        ) : (
          plain
        )}
      </LookProvider>
    </div>
  );
}
