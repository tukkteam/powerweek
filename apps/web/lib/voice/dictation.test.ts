import { afterEach, describe, expect, it, vi } from "vitest";
import { readVoiceOption, setVoiceOption } from "./dictation";
import { buzz, BUZZ } from "../haptics";

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe("dictation preferences", () => {
  it("defaults to holding on mobile, tapping on desktop, and reviewing both", () => {
    storage();
    expect(readVoiceOption("mobile", "hold")).toBe(true);
    expect(readVoiceOption("desktop", "hold")).toBe(false);
    for (const device of ["mobile", "desktop"] as const) {
      expect(readVoiceOption(device, "autoSend")).toBe(false);
      expect(readVoiceOption(device, "vibrate")).toBe(true);
    }
  });

  it("keeps all three preferences independent between profiles", () => {
    storage();
    for (const option of ["autoSend", "hold", "vibrate"] as const) {
      setVoiceOption("desktop", option, true);
      setVoiceOption("mobile", option, false);
      expect(readVoiceOption("desktop", option)).toBe(true);
      expect(readVoiceOption("mobile", option)).toBe(false);
    }
  });

  it("inherits previous preferences until explicitly overridden", () => {
    const values = storage();
    values.set("pw-voice-auto-send", "on");
    values.set("pw-haptics", "off");
    expect(readVoiceOption("mobile", "autoSend")).toBe(true);
    expect(readVoiceOption("mobile", "vibrate")).toBe(false);
    setVoiceOption("mobile", "autoSend", false);
    expect(readVoiceOption("mobile", "autoSend")).toBe(false);
    expect(readVoiceOption("desktop", "autoSend")).toBe(true);
  });

  it("fails safely when storage is denied", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(setVoiceOption("desktop", "autoSend", true)).toBe(false);
    expect(readVoiceOption("desktop", "autoSend")).toBe(false);
  });

  it("gives feedback only when enabled and tolerates unavailable hardware", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    buzz("hold", true);
    buzz("done", true);
    buzz("hold", false);
    expect(vibrate.mock.calls).toEqual([[BUZZ.hold], [BUZZ.done]]);
    vi.stubGlobal("navigator", {});
    expect(() => buzz("hold", true)).not.toThrow();
  });
});
