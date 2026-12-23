/**
 * Whether to say, once, how the panel is arranged: until a card is moved, resized or selected for
 * the first time in this browser. Then it never shows again.
 */
import { useSyncExternalStore } from "react";

const KEY = "pw-panel-hint";
const listeners = new Set<() => void>();
/** Also kept here, for a browser that does not let the page store anything. */
let seen = false;

function wasSeen(): boolean {
  try {
    return seen || localStorage.getItem(KEY) === "seen";
  } catch {
    return seen;
  }
}

export function markHintSeen() {
  if (wasSeen()) return;
  seen = true;
  try {
    localStorage.setItem(KEY, "seen");
  } catch {}
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useHintSeen(): boolean {
  return useSyncExternalStore(subscribe, wasSeen, () => true);
}
