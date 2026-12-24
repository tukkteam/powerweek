"use client";

import { X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { RoomProvider } from "@/components/app/room";
import { useDialogMotion } from "@/components/app/use-dialog-motion";
import { useSize } from "@/components/app/use-size";
import { useLocale } from "@/components/i18n/locale-provider";
import { roomOf } from "@/lib/room";

/**
 * The whole module, one tap away from any card that cannot show all of it: a glance, or a list
 * that ends in "+N more". It is the same card, drawn where nothing bounds its height, so it
 * shows everything; the sheet scrolls, a card on the panel never does.
 */
interface FullView {
  /** Open the whole module. */
  open: () => void;
  /** The module's name, for labels such as "Open all of Agenda". */
  name: string;
  /** Whether this is the whole module already (inside the sheet). */
  inside: boolean;
}

const FullViewContext = createContext<FullView>({ open: () => {}, name: "", inside: false });

export function FullViewProvider({ value, children }: { value: FullView; children: ReactNode }) {
  return <FullViewContext.Provider value={value}>{children}</FullViewContext.Provider>;
}

/** How to open the whole module of the card this is drawn in. */
export function useFullView(): FullView {
  return useContext(FullViewContext);
}

export function ModuleSheet({
  open,
  name,
  onClose,
  style,
  children,
}: {
  open: boolean;
  name: string;
  onClose: () => void;
  /** The module's tone, so the card inside keeps its colour. */
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const { dict } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const { dismiss } = useDialogMotion(ref);
  const [measure, size] = useSize<HTMLDivElement>();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      // React passes a dialog's close on to the dialogs around it: only this one's own closing
      // closes it, not that of an editor opened inside it.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      aria-label={dict.modules.whole(name)}
      style={style}
      className="m-auto max-h-[88dvh] w-[min(94vw,560px)] overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-0 text-ink shadow-float"
    >
      {open ? (
        <div ref={measure} className="relative">
          <button
            type="button"
            onClick={dismiss}
            aria-label={dict.common.close}
            className="absolute top-2.5 right-2.5 z-10 flex size-11 items-center justify-center rounded-full bg-surface/80 text-ink-muted backdrop-blur hover:bg-surface-raised hover:text-ink"
          >
            <X size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          {size.width > 0 ? (
            <RoomProvider room={roomOf(size.width, Infinity, false)}>
              <FullViewProvider value={{ open: () => {}, name, inside: true }}>
                {children}
              </FullViewProvider>
            </RoomProvider>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
