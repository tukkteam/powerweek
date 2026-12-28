"use client";

import { isOnScreen, type Doc, type Place } from "@tukkteam/modules";
import { Plus, X, Blocks } from "lucide-react";
import { useEffect, useRef } from "react";
import { useDialogMotion } from "@/components/app/use-dialog-motion";
import { useLocale } from "@/components/i18n/locale-provider";
import { canCreate } from "@/modules/registry";
import { copy } from "@/modules/custom/messages";
import { allModules } from "@/modules/board";
import { ModuleIcon, toneStyle } from "@/modules/look";

/** The modules that are not on screen, to bring one on: it comes with whatever it held before. */
export function AddModule({
  open,
  doc,
  places,
  onAdd,
  onCreate,
  onClose,
}: {
  open: boolean;
  doc: Doc;
  /** The screen as it is being left, which may not be saved yet. */
  places: readonly Place[];
  onCreate: () => void;
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  const { lang, dict } = useLocale();
  const t = dict.modules;
  const ref = useRef<HTMLDialogElement>(null);
  const { close, dismiss } = useDialogMotion(ref);
  const chosen = useRef<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const available = allModules(doc, lang).filter(
    ({ module }) => !isOnScreen({ layout: places as Place[] }, module.id),
  );
  return (
    <dialog
      ref={ref}
      aria-label={t.add}
      onClose={() => {
        const id = chosen.current;
        chosen.current = null;
        onClose();
        if (id === "new") onCreate();
        else if (id) onAdd(id);
      }}
      className="m-auto w-[min(92vw,440px)] rounded-3xl border border-line bg-surface-raised p-0 text-ink shadow-float"
    >
      {open ? (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="type-heading">{t.add}</h2>
            <button
              type="button"
              onClick={dismiss}
              aria-label={dict.common.close}
              className="-my-2 -mr-2 flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
            >
              <X size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <ul className="flex flex-col gap-2">
            {available.map(({ module, look, t: own }) => {
              return (
                <li key={module.id} style={toneStyle(look.tone)}>
                  <button
                    type="button"
                    onClick={() => {
                      chosen.current = module.id;
                      close();
                    }}
                    aria-label={t.addOne(own.name)}
                    className="group flex w-full items-center gap-3 rounded-[14px] border border-line p-3 text-left transition-colors hover:border-tone/60 hover:bg-tone/[0.06]"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone">
                      <ModuleIcon name={look.icon} size={20} strokeWidth={1.75} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="type-heading">{own.name}</span>
                      <span className="type-caption text-ink-muted">{own.description}</span>
                    </span>
                    <Plus
                      size={18}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="shrink-0 text-ink-muted group-hover:text-tone"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
          {canCreate(doc) && (
            <button
              type="button"
              className="flex items-center gap-3 rounded-[14px] border border-dashed border-line-strong p-3 text-left hover:bg-surface"
              onClick={() => {
                chosen.current = "new";
                close();
              }}
            >
              <Blocks size={22} aria-hidden="true" className="shrink-0" />
              <span className="flex flex-col gap-1">
                <span className="type-heading">{copy[lang].create}</span>
                <span className="type-caption text-ink-muted">{copy[lang].builder}</span>
              </span>
            </button>
          )}
        </div>
      ) : null}
    </dialog>
  );
}
