"use client";

import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  MessageCircle,
  Mic,
  Square,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type PointerEvent,
} from "react";
import { useApp } from "@/components/app/app-provider";
import { MicLevel } from "@/components/app/mic-level";
import { useLocale } from "@/components/i18n/locale-provider";
import { speechLocale } from "@/lib/i18n";
import { useDockScroll } from "@/components/app/use-dock-scroll";
import { useDockMotion } from "@/components/app/use-dock-motion";
import { buzz } from "@/lib/haptics";
import { readVoiceOption, useVoiceDevice, useVoiceOptions } from "@/lib/voice/dictation";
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
  const { conversation, ask, thinking, notify, listening, setListening } = useApp();
  const { lang, dict } = useLocale();
  const device = useVoiceDevice();
  const { autoSend, hold, vibrate } = useVoiceOptions(device);
  const { form, top: cap, sides, shadow, copy } = useDockMotion();
  useDockScroll(form);
  const [wide, setWide] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const readingPosition = useRef<{ start: number; end: number; scroll: number } | null>(null);
  const liveWords = useRef<HTMLParagraphElement>(null);
  const followLiveWords = useRef(true);
  const held = useRef<{ id: number; bounds: DOMRect; onRelease?: () => void } | null>(null);
  const feedback = useRef(false);
  const [holding, setHolding] = useState(false);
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

  const busy = thinking || Boolean(pending);
  const expanded = wide && !collapsed && !busy;
  useLayoutEffect(() => {
    const words = liveWords.current;
    if (!words || !listening) return;
    const line = parseFloat(getComputedStyle(words).lineHeight);
    if (words.scrollHeight > 4 * line) setWide(true);
    const follow = () => {
      if (followLiveWords.current) words.scrollTop = words.scrollHeight;
    };
    follow();
    // The available line count can change after the controls move below the transcript.
    const resize = new ResizeObserver(follow);
    resize.observe(words);
    return () => resize.disconnect();
  }, [heard, listening, expanded]);

  // Show the draft without summoning the phone keyboard until the user taps to edit.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    const fit = () => {
      const scroll = field.scrollTop;
      const line = parseFloat(getComputedStyle(field).lineHeight);
      field.style.height = "auto";
      const full = field.scrollHeight;
      field.style.height = full + "px";
      field.scrollTop = scroll;
      // Use the entire width for longer messages. Allow room for the change in wrapping.
      if (full > 4 * line) setWide(true);
      else if (!field.value.trim() || (full <= line && field.clientWidth >= 200)) setWide(false);
    };
    fit();
    const saved = readingPosition.current;
    if (saved && !review.current) {
      field.setSelectionRange(saved.start, saved.end);
      field.scrollTop = saved.scroll;
    }
    readingPosition.current = null;
    if (review.current) {
      review.current = false;
      field.scrollTop = field.scrollHeight;
      if (window.matchMedia("(pointer: fine)").matches) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(text.length, text.length);
      }
    }
    let width = field.clientWidth;
    let height = field.clientHeight;
    let frame = 0;
    const resize = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fit);
      }
      if (field.clientHeight < height && field === document.activeElement) revealCaret(field);
      height = field.clientHeight;
    });
    resize.observe(field);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [text, listening, busy, expanded, collapsed]);

  const submit = useCallback(
    async (value: string) => {
      const input = value.trim();
      if (!input || thinking || sending.current || input.length > MAX_INPUT) return;
      sending.current = true;
      setCollapsed(false);
      readingPosition.current = null;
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
    held.current = null;
    setHolding(false);
    if (feedback.current) buzz("done", true);
    feedback.current = false;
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
    let final = "";
    const finish = (value: string, confirmed: boolean) => {
      if (!isCurrent() || delivered || !value.trim()) return;
      delivered = true;
      const draft = appendSpeech(text, value);
      // Another tab may have disabled automatic sending during the recording.
      if (
        autoSend &&
        confirmed &&
        !held.current &&
        draft.trim().length <= MAX_INPUT &&
        readVoiceOption(device, "autoSend")
      )
        void submit(draft);
      else {
        review.current = true;
        setText(draft);
      }
    };
    setHeard("");
    setCollapsed(false);
    followLiveWords.current = true;
    setListening(true);

    const started = await startSpeech(
      { lang: speechLocale[lang], microphone },
      {
        onPartial: (value) => {
          if (!isCurrent()) return;
          partial = value;
          setHeard(value);
        },
        onFinal: (value) => {
          final = value;
        },
        onDraft: (value) => {
          partial = value;
        },
        onError: (code) => {
          if (!isCurrent()) return;
          finish(partial, false);
          delivered = true;
          report(code);
        },
        onEnd: () => {
          if (!isCurrent()) return;
          const complete = () => {
            finish(final || partial, Boolean(final));
            attempt.current += 1;
            reset();
          };
          // Some recognisers end at a pause. Keep the gesture cancellable until release.
          if (held.current && !delivered && (final || partial)) {
            held.current.onRelease = complete;
            setStream(null);
            setHeard(final || partial);
          } else complete();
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
    feedback.current = vibrate;
    buzz("hold", vibrate);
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
    device,
    vibrate,
    text,
    thinking,
    listening,
  ]);

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelListening();
    };
    const interrupt = () => {
      if (held.current) cancelListening();
    };
    const onVisibilityChange = () => {
      if (document.hidden) interrupt();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [listening, cancelListening]);

  useEffect(
    () => () => {
      attempt.current += 1;
      session.current?.abort();
      setListening(false);
    },
    [setListening],
  );

  function beginHold(event: PointerEvent<HTMLButtonElement>) {
    if (!hold || !canSpeak || listening || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { id: event.pointerId, bounds: event.currentTarget.getBoundingClientRect() };
    setHolding(true);
    void startListening();
  }

  function endHold(event: PointerEvent<HTMLButtonElement>) {
    const press = held.current;
    if (!press || press.id !== event.pointerId) return;
    held.current = null;
    setHolding(false);
    const { left, top, right, bottom } = press.bounds;
    const { clientX: x, clientY: y } = event;
    if (event.type === "pointerup" && x >= left && x <= right && y >= top && y <= bottom) {
      if (press.onRelease) press.onRelease();
      else stopListening();
    } else cancelListening();
  }

  const collapse = () => {
    const field = inputRef.current;
    if (!field) return;
    readingPosition.current = {
      start: field.selectionStart,
      end: field.selectionEnd,
      scroll: field.scrollTop,
    };
    setCollapsed(true);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!listening) void submit(text);
  };

  const status = listening
    ? autoSend
      ? dict.dock.listeningAuto
      : dict.dock.listening
    : busy
      ? dict.dock.thinking
      : null;
  const shownText = listening ? heard : pending;
  const holdEnabled = hold && canSpeak;
  const hint = holding ? dict.dock.slideCancel : autoSend ? dict.dock.hintSend : dict.dock.hintStop;
  const release = autoSend ? dict.dock.releaseSend : dict.dock.release;

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      className={`relative isolate flex items-end gap-2 p-[9px] text-line focus-within:text-line-strong ${expanded ? "flex-wrap" : ""}`}
    >
      <span
        ref={shadow}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 origin-bottom rounded-[34px] shadow-float"
      />
      <span
        ref={sides}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 inset-y-[33px] -z-10 origin-bottom border-x border-current bg-surface-raised"
      />
      <span
        ref={cap}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34px] rounded-t-[34px] border-x border-t border-current bg-surface-raised"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[34px] rounded-b-[34px] border-x border-b border-current bg-surface-raised"
      />
      <button
        type="button"
        onPointerDown={beginHold}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onLostPointerCapture={endHold}
        onContextMenu={(event) => {
          if (holdEnabled) event.preventDefault();
        }}
        onClick={(event) => {
          // A pointer release also generates a click. Keyboard and assistive clicks have no count.
          if (holdEnabled && event.detail !== 0) return;
          if (listening) stopListening();
          else void startListening();
        }}
        disabled={busy}
        aria-label={
          listening
            ? autoSend
              ? dict.dock.stopAndSend
              : dict.dock.stop
            : holdEnabled
              ? dict.dock.hold
              : dict.dock.speak
        }
        className={`${holdEnabled ? "touch-none select-none [-webkit-touch-callout:none]" : ""} flex size-13 shrink-0 items-center justify-center rounded-full disabled:opacity-100 ${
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

      <div
        className={`min-w-0 self-center overflow-hidden ${expanded ? "order-first basis-full px-3 pt-1" : "flex-1 px-1"}`}
      >
        <div ref={copy}>
          {status ? (
            <div aria-live="polite">
              <p className="type-label flex items-center gap-2 text-volt-ink">
                {holding ? release : status}
                {listening && stream ? (
                  <MicLevel stream={stream} bars={5} className="h-3.5 w-7" />
                ) : null}
              </p>
              <p
                ref={liveWords}
                onScroll={(event) => {
                  const area = event.currentTarget;
                  followLiveWords.current =
                    area.scrollTop + area.clientHeight >= area.scrollHeight - 1;
                }}
                data-dock-scroll=""
                className={`max-h-[var(--dock-text-height,50dvh)] overflow-y-auto overscroll-y-contain wrap-anywhere text-base leading-6 ${shownText ? "text-ink" : "text-ink-muted"}`}
              >
                {shownText || (listening ? hint : "")}
              </p>
            </div>
          ) : collapsed ? (
            <button
              type="button"
              aria-label={dict.dock.expand}
              onClick={() => setCollapsed(false)}
              className="flex min-h-11 w-full items-center gap-2 rounded-full text-ink"
            >
              <span className="truncate">{text}</span>
              <ChevronUp size={18} className="shrink-0" aria-hidden="true" />
            </button>
          ) : (
            <div>
              <label htmlFor="pw-dock-input" className="sr-only">
                {dict.dock.inputLabel}
              </label>
              <div className="py-2.5">
                <textarea
                  ref={inputRef}
                  data-dock-scroll=""
                  id="pw-dock-input"
                  rows={1}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={holdEnabled ? dict.dock.hold : dict.dock.placeholder}
                  autoComplete="off"
                  enterKeyHint="send"
                  aria-invalid={tooLong || undefined}
                  aria-describedby={tooLong ? "pw-dock-limit" : undefined}
                  className="block max-h-[var(--dock-text-height,50dvh)] min-h-6 w-full resize-none overflow-y-auto overscroll-y-contain bg-transparent text-base leading-6 text-ink outline-none placeholder:text-ink-muted"
                />
              </div>
              {tooLong ? (
                <p id="pw-dock-limit" role="alert" className="type-caption text-danger">
                  {dict.dock.tooLong(excess)}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {expanded ? (
        <div className="flex flex-1 items-center justify-center gap-3 self-center text-ink-muted">
          {!listening ? (
            <button
              type="button"
              onClick={collapse}
              className="type-caption flex min-h-11 items-center gap-1 rounded-full px-2 hover:text-ink"
            >
              <ChevronDown size={16} aria-hidden="true" />
              {dict.dock.collapse}
            </button>
          ) : null}
          <span className="type-numeric">
            {(listening ? heard : text).trim().length}/{MAX_INPUT}
          </span>
        </div>
      ) : null}

      {/* Keep Cancel distinct so its click cannot submit when the draft reappears. */}
      {listening ? (
        <button
          key="cancel"
          type="button"
          onClick={cancelListening}
          aria-label={dict.dock.cancel}
          className="flex size-13 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
        >
          <X size={22} aria-hidden="true" />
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
      ) : !busy ? (
        <button
          type="button"
          aria-label={dict.chat.open}
          title={dict.chat.open}
          aria-haspopup="dialog"
          className="flex size-13 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
          onClick={() => conversation.show(true)}
        >
          <MessageCircle size={22} aria-hidden="true" />
        </button>
      ) : null}
    </form>
  );
}

// A virtual keyboard can reduce the field without changing its selection. Measure the
// caret with the same wrapping, without moving the selection or scrolling the page.
function revealCaret(field: HTMLTextAreaElement) {
  if (field.scrollHeight <= field.clientHeight) return;
  const offset =
    field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd;
  if (offset === field.value.length) {
    field.scrollTop = field.scrollHeight;
    return;
  }
  const mirror = document.createElement("div");
  const marker = document.createElement("span");
  const style = getComputedStyle(field);
  Object.assign(mirror.style, {
    position: "fixed",
    visibility: "hidden",
    top: "0",
    left: "0",
    width: field.clientWidth + "px",
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  });
  marker.textContent = field.value.slice(offset) || "\u200b";
  mirror.append(field.value.slice(0, offset), marker);
  document.body.append(mirror);
  const top = marker.offsetTop;
  mirror.remove();
  const line = parseFloat(style.lineHeight);
  if (top < field.scrollTop) field.scrollTop = Math.floor(top / line) * line;
  else if (top + line > field.scrollTop + field.clientHeight)
    field.scrollTop = (Math.floor(top / line) + 1) * line - field.clientHeight;
}
