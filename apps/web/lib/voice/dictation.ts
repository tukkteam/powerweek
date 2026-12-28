import { useSyncExternalStore } from "react";

// Like the microphone choice, the send preference belongs to this browser.
const KEY = "pw-voice-auto-send";
const listeners = new Set<() => void>();

export function readAutoSend() {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function setAutoSend(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(KEY, "on");
    else localStorage.removeItem(KEY);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAutoSend() {
  return useSyncExternalStore(subscribe, readAutoSend, () => false);
}
