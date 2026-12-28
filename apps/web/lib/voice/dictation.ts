import { useSyncExternalStore } from "react";
import { hapticsOn } from "@/lib/haptics";

export type VoiceDevice = "mobile" | "desktop";
export type VoiceOption = "hold" | "vibrate" | "autoSend";

const pointerQuery = "(pointer: coarse)";
const listeners = new Set<() => void>();

function watchPointer(listener: () => void) {
  const pointer = window.matchMedia(pointerQuery);
  pointer.addEventListener("change", listener);
  return () => pointer.removeEventListener("change", listener);
}

// A narrow desktop window still uses a mouse. Tablets usually have a coarse primary pointer.
export function useVoiceDevice(): VoiceDevice {
  const touch = useSyncExternalStore(
    watchPointer,
    () => window.matchMedia(pointerQuery).matches,
    () => false,
  );
  return touch ? "mobile" : "desktop";
}

function key(device: VoiceDevice, option: VoiceOption) {
  return `pw-voice-${device}-${option}`;
}

export function readVoiceOption(device: VoiceDevice, option: VoiceOption): boolean {
  try {
    const value = localStorage.getItem(key(device, option));
    if (value !== null) return value === "on";
    // Respect the previous, shared preference until this profile has its own value.
    if (option === "autoSend") return localStorage.getItem("pw-voice-auto-send") === "on";
  } catch {}
  if (option === "vibrate") return hapticsOn();
  return option === "hold" && device === "mobile";
}

export function setVoiceOption(device: VoiceDevice, option: VoiceOption, enabled: boolean) {
  try {
    localStorage.setItem(key(device, option), enabled ? "on" : "off");
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith("pw-voice-") || event.key === "pw-haptics") listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function useVoiceOption(device: VoiceDevice, option: VoiceOption) {
  return useSyncExternalStore(
    subscribe,
    () => readVoiceOption(device, option),
    () => false,
  );
}

export function useVoiceOptions(device: VoiceDevice) {
  const hold = useVoiceOption(device, "hold");
  const vibrate = useVoiceOption(device, "vibrate");
  const autoSend = useVoiceOption(device, "autoSend");
  return { hold, vibrate, autoSend };
}
