/**
 * Speech-to-text behind one small interface, so the same web code works everywhere:
 *
 *  1. Native bridge — native shells (Capacitor on Android/iOS, Tauri on desktop) can expose
 *     `window.PowerWeekNative.speech` backed by the OS recogniser or on-device Whisper.
 *  2. Web Speech API — Chrome, Edge and Safari in the browser. On desktop Chromium it listens to
 *     the microphone PowerWeek opens (the one picked in Settings, see `microphone.ts`).
 *
 * Without either, the Voice Dock falls back to typing.
 */

import {
  feedsTrackToSpeech,
  micErrorCode,
  openMicrophone,
  releaseMicrophone,
  userAgentData,
  type MicChoice,
  type OpenedMicrophone,
} from "./microphone";

export type SpeechErrorCode =
  /** Microphone permission denied. */
  | "not-allowed"
  /** No microphone connected, or it could not be opened. */
  | "no-microphone"
  /** The microphone is in use elsewhere or not responding. */
  | "busy"
  /** The microphone was unplugged while listening. */
  | "device-lost"
  /** Listened, heard no words. */
  | "no-speech"
  /** The browser's speech service could not be reached. */
  | "network"
  /** The browser refuses its speech service (Safari with macOS Dictation off, Brave…). */
  | "service"
  /** No speech recognition in this browser. */
  | "unsupported"
  | "other";

export interface SpeechCallbacks {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  /** Incomplete words on timeout or service failure. Never execute these as a command. */
  onDraft?: (text: string) => void;
  onError: (code: SpeechErrorCode) => void;
  onEnd: () => void;
}

/** What a native shell returns from `start`. */
export interface NativeSpeechSession {
  /** Stop listening and deliver what was heard through onFinal. */
  stop: () => void;
  /** Stop listening and discard the transcript. */
  abort: () => void;
}

export interface SpeechSession extends NativeSpeechSession {
  /** The microphone PowerWeek opened, for level meters; null when the browser or shell listens. */
  stream: MediaStream | null;
  /** True when the chosen microphone was not connected and the system default listens instead. */
  fellBack: boolean;
}

/** Contract for native shells. Documented in docs/native-strategy.md. */
export interface NativeSpeechBridge {
  start(options: { lang: string }, callbacks: SpeechCallbacks): NativeSpeechSession;
}

export interface SpeechOptions {
  /** BCP 47 tag, e.g. "es-ES". */
  lang: string;
  /** The microphone picked in Settings; null or absent means the system default. */
  microphone?: MicChoice | null;
}

interface RecognitionResultList {
  length: number;
  [index: number]: { isFinal: boolean; 0: { transcript: string } };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(audioTrack?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { resultIndex: number; results: RecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionCtor = new () => Recognition;

declare global {
  interface Window {
    PowerWeekNative?: { speech?: NativeSpeechBridge };
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  }
}

/** After stop(), how long the recogniser gets to deliver its last words before we finish. */
export const STOP_GRACE_MS = 3000;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.PowerWeekNative?.speech || recognitionCtor());
}

export function mapRecognitionError(error: string): SpeechErrorCode {
  switch (error) {
    case "not-allowed":
      return "not-allowed";
    case "no-speech":
      return "no-speech";
    case "audio-capture":
      return "no-microphone";
    case "network":
      return "network";
    case "service-not-allowed":
    case "language-not-supported":
      return "service";
    default:
      return "other";
  }
}

/** Preserve a typed draft or a previous take. Do not separate punctuation from the last word. */
export function appendSpeech(draft: string, take: string) {
  const spoken = take.trim();
  if (!spoken) return draft;
  const space = draft && !/\s$/.test(draft) && !/^[.,;:!?…]/.test(spoken);
  return draft + (space ? " " : "") + spoken;
}

/** Starts listening. Resolves to null, after reporting the reason through onError, if it can't. */
export async function startSpeech(
  options: SpeechOptions,
  callbacks: SpeechCallbacks,
): Promise<SpeechSession | null> {
  const native = typeof window !== "undefined" ? window.PowerWeekNative?.speech : undefined;
  if (native) {
    const session = native.start({ lang: options.lang }, callbacks);
    return { stop: session.stop, abort: session.abort, stream: null, fellBack: false };
  }

  const Ctor = recognitionCtor();
  if (!Ctor) {
    callbacks.onError("unsupported");
    return null;
  }

  let mic: OpenedMicrophone | null = null;
  if (feedsTrackToSpeech(userAgentData())) {
    try {
      mic = await openMicrophone(options.microphone ?? null);
    } catch (error) {
      callbacks.onError(micErrorCode(error));
      return null;
    }
  }
  let track = mic?.stream.getAudioTracks()[0];

  const recognition = new Ctor();
  recognition.lang = options.lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let transcript = "";
  let provisional = false;
  let failed = false;
  let discarded = false;
  let done = false;
  let grace: ReturnType<typeof setTimeout> | undefined;

  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(grace);
    track?.removeEventListener("ended", onTrackEnded);
    releaseMicrophone(mic?.stream);
    if (!discarded && transcript) {
      if (failed) callbacks.onDraft?.(transcript);
      else if (provisional && callbacks.onDraft) callbacks.onDraft(transcript);
      else callbacks.onFinal(transcript);
    }
    callbacks.onEnd();
  };
  const abort = () => {
    if (done) return;
    discarded = true;
    try {
      recognition.abort();
    } catch {}
    finish();
  };
  // An unplugged microphone ends its track, and the recogniser would wait for audio forever.
  function onTrackEnded() {
    if (done) return;
    callbacks.onError("device-lost");
    abort();
  }

  recognition.onresult = ({ results }) => {
    if (done || discarded) return;
    // Each event carries the current list, including any revised or removed interim words.
    transcript = "";
    provisional = false;
    for (let i = 0; i < results.length; i++) {
      const result = results[i]!;
      transcript = appendSpeech(transcript, result[0].transcript);
      if (!result.isFinal) provisional = true;
    }
    callbacks.onPartial(transcript);
  };
  recognition.onerror = (event) => {
    if (done || discarded) return;
    failed = true;
    if (event.error !== "aborted") callbacks.onError(mapRecognitionError(event.error));
    finish();
  };
  recognition.onend = finish;

  try {
    if (track) recognition.start(track);
    else recognition.start();
  } catch {
    releaseMicrophone(mic?.stream);
    if (!track) {
      callbacks.onError("other");
      return null;
    }
    // An engine that refuses the track can still listen to its own microphone.
    mic = null;
    track = undefined;
    try {
      recognition.start();
    } catch {
      callbacks.onError("other");
      return null;
    }
  }
  track?.addEventListener("ended", onTrackEnded);

  return {
    stop: () => {
      if (done || grace !== undefined) return;
      grace = setTimeout(() => {
        provisional = true;
        finish();
      }, STOP_GRACE_MS);
      try {
        recognition.stop();
      } catch {}
    },
    abort,
    stream: mic?.stream ?? null,
    fellBack: mic?.fellBack ?? false,
  };
}
