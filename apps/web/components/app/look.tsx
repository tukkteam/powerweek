"use client";

import type { Look } from "@tukkteam/modules";
import { createContext, useContext, type ReactNode } from "react";

/**
 * How the person sees the module being drawn: its name, icon, colour and background, as they
 * chose them. `ModuleFace` provides it around every card; `ModuleCard` draws its icon from it and
 * `CardSurface` its background, so a module that names nothing of its own is right wherever it is
 * drawn. The colour needs nothing: classes like `text-tone` follow it.
 */
const LookContext = createContext<Look>({ name: "", icon: "", tone: "", background: null });

export function LookProvider({ look, children }: { look: Look; children: ReactNode }) {
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}

/** The look of the module this is drawn in, for a card that draws its own header. */
export function useLook(): Look {
  return useContext(LookContext);
}
