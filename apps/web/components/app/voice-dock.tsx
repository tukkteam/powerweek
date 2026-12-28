"use client";

import { ArrowUp, LoaderCircle, Mic, Square } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useApp } from "@/components/app/app-provider";
import { MicLevel } from "@/components/app/mic-level";
import { useLocale } from "@/components/i18n/locale-provider";
import { speechLocale } from "@/lib/i18n";
import { readAutoSend, useAutoSend } from "@/lib/voice/dictation";
import { readMicChoice } from "@/lib/voice/microphone";
import {
  appendSpeech,
  speechSupported,
  startSpeech,
  type SpeechErrorCode,
  type SpeechSession,
} from "@/lib/voice/speech";

const MAX_INPUT = 600;
const subscribeNothing = () => () => {};

/**
 * The primary input: microphone orb + text field. One per screen, pinned to the bottom on
 * mobile and centred at 640px on desktop. Voice and text both go to the assistant.
 */
export function VoiceDock() {
  const { ask, thinking, notify, listening, setListening } = useApp();
  const { lang, dict } = useLocale();
  const autoSend = useAutoSend();
  const [text, setText] = useState("");
  const [heard, setHeard] = useState("");
  const [pending, setPending] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const session = useRef<SpeechSession | null>(null);
  /** Bumped on every start and cancel, so a start that resolves late knows it is stale. */
  const attempt = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const review = useRef(false);
  const sending = useRef(false);
  const hasText = Boolean(text.trim());
  const excess = text.trim().length - MAX_INPUT;
  const tooLong = excess > 0;
  const canSpeak = useSyncExternalStore(subscribeNothing, speechSupported, () => false);

  // Show the draft without summoning the phone keyboard until the user taps to edit.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + "px";
    if (review.current) {
      review.current = false;
      field.scrollTop = field.scrollHeight;
      if (window.matchMedia("(pointer: fine)").matches) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(text.length, text.length);
      }
    }
  }, [text, listening, thinking, pending]);

  const submit = useCallback(
    async (value: string) => {
      const input = value.trim();
      if (!input || thinking || sending.current || input.length > MAX_INPUT) return;
      sending.current = true;
      setText("");
      setPending(input);
      try {
        if (!(await ask(input))) setText(value);
      } finally {
        sending.current = false;
        setPending("");
      }
    },
    [ask, thinking],
  );

  const reset = useCallback(() => {
    session.current = null;
    setStream(null);
    setListening(false);
    setHeard("");
  }, [setListening]);

  const cancelListening = useCallback(() => {
    attempt.current += 1;
    session.current?.abort();
    reset();
  }, [reset]);

  // Before the microphone opens, stopping means cancelling.
  const stopListening = useCallback(() => {
    if (session.current) session.current.stop();
    else cancelListening();
  }, [cancelListening]);

  const report = useCallback(
    (code: SpeechErrorCode) => {
      if (code === "unsupported") {
        notify(dict.dock.voiceUnsupported, "info");
        return;
      }
      const messages: Record<Exclude<SpeechErrorCode, "unsupported">, string> = {
        "not-allowed": dict.dock.micDenied,
        "no-microphone": dict.dock.noMicrophone,
        busy: dict.dock.micBusy,
        "device-lost": dict.dock.micLost,
        "no-speech": dict.dock.noSpeech,
        network: dict.dock.speechNetwork,
        service: dict.dock.speechService,
        other: dict.dock.speechFailed,
      };
      notify(messages[code], code === "no-speech" ? "info" : "error");
    },
    [dict, notify],
  );

  const startListening = useCallback(async () => {
    if (sending.current || thinking || listening) return;
    if (!canSpeak) {
      notify(dict.dock.voiceUnsupported, "info");
      inputRef.current?.focus();
      return;
    }
    attempt.current += 1;
    const id = attempt.current;
    const isCurrent = () => attempt.current === id;
    const microphone = readMicChoice();
    let partial = "";
    let delivered = false;
    const finish = (value: string, confirmed: boolean) => {
      if (!isCurrent() || delivered || !value.trim()) return;
      delivered = true;
      const draft = appendSpeech(text, value);
      // Another tab may have disabled automatic sending during the recording.
      if (autoSend && confirmed && draft.trim().length <= MAX_INPUT && readAutoSend())
        void submit(draft);
      else {
        review.current = true;
        setText(draft);
      }
    };
    setHeard("");
    setListening(true);

    const started = await startSpeech(
      { lang: speechLocale[lang], microphone },
      {
        onPartial: (value) => {
          if (!isCurrent()) return;
          partial = value;
          setHeard(value);
        },
        onFinal: (value) => finish(value, true),
        onDraft: (value) => finish(value, false),
        onError: (code) => {
          if (!isCurrent()) return;
          finish(partial, false);
          delivered = true;
          report(code);
        },
        onEnd: () => {
          if (!isCurrent()) return;
          finish(partial, false);
          attempt.current += 1;
          reset();
        },
      },
    );
    if (!isCurrent()) {
      started?.abort();
      return;
    }
    if (!started) {
      reset();
      return;
    }
    session.current = started;
    setStream(started.stream);
    if (started.fellBack) notify(dict.dock.micFallback(microphone?.label ?? ""), "info");
  }, [
    canSpeak,
    lang,
    notify,
    dict,
    submit,
    setListening,
    report,
    reset,
    autoSend,
    text,
    thinking,
    listening,
  ]);

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelListening();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, cancelListening]);

  useEffect(
    () => () => {
      attempt.current += 1;
      session.current?.abort();
      setListening(false);
    },
    [setListening],
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!listening) void submit(text);
  };

  const busy = thinking || Boolean(pending);
  const status = listening
    ? autoSend
      ? dict.dock.listeningAuto
      : dict.dock.listening
    : busy
      ? dict.dock.thinking
      : null;
  const shownText = listening ? heard : pending;

  return (
    <form
      onSubmit={onSubmit}
      className="flex items-end gap-2 rounded-[34px] border border-line bg-surface-raised p-2 shadow-float focus-within:border-line-strong"
    >
      <button
        type="button"
        onClick={listening ? stopListening : () => void startListening()}
        disabled={busy}
        aria-label={
          listening ? (autoSend ? dict.dock.stopAndSend : dict.dock.stop) : dict.dock.speak
        }
        className={`flex size-13 shrink-0 items-center justify-center rounded-full disabled:opacity-100 ${
          hasText && !listening ? "border border-line-strong text-ink" : "bg-volt text-on-volt"
        } ${listening ? "pw-halo" : ""}`}
      >
        {busy ? (
          <LoaderCircle className="animate-spin" size={24} strokeWidth={2} aria-hidden="true" />
        ) : listening ? (
          <Square size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" />
        ) : (
          <Mic size={24} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      {status ? (
        <div className="min-w-0 flex-1 self-center px-1" aria-live="polite">
          <p className="type-label flex items-center gap-2 text-volt-ink">
            {status}
            {listening && stream ? (
              <MicLevel stream={stream} bars={5} className="h-3.5 w-7" />
            ) : null}
          </p>
          <p className={`type-body truncate ${shownText ? "text-ink" : "text-ink-muted"}`}>
            {shownText || (listening ? (autoSend ? dict.dock.hintSend : dict.dock.hintStop) : "")}
          </p>
        </div>
      ) : (
        <div className="min-w-0 flex-1 self-center px-1">
          <label htmlFor="pw-dock-input" className="sr-only">
            {dict.dock.inputLabel}
          </label>
          <textarea
            ref={inputRef}
            id="pw-dock-input"
            rows={1}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={dict.dock.placeholder}
            autoComplete="off"
            enterKeyHint="send"
            aria-invalid={tooLong || undefined}
            aria-describedby={tooLong ? "pw-dock-limit" : undefined}
            className="block max-h-29 min-h-11 w-full resize-none bg-transparent py-2.5 text-base leading-6 text-ink outline-none placeholder:text-ink-muted"
          />
          {tooLong ? (
            <p id="pw-dock-limit" role="alert" className="type-caption text-danger">
              {dict.dock.tooLong(excess)}
            </p>
          ) : null}
        </div>
      )}

      {/* Keep Cancel distinct so its click cannot submit when the draft reappears. */}
      {listening ? (
        <button
          key="cancel"
          type="button"
          onClick={cancelListening}
          className="h-11 shrink-0 self-center rounded-full px-3 text-[0.9375rem] font-bold text-ink-muted hover:text-ink"
        >
          {dict.dock.cancel}
        </button>
      ) : hasText && !busy ? (
        <button
          key="send"
          type="submit"
          disabled={tooLong}
          aria-label={dict.dock.send}
          className="flex size-13 shrink-0 items-center justify-center rounded-full bg-volt text-on-volt disabled:opacity-50"
        >
          <ArrowUp size={24} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : null}
    </form>
  );
}
