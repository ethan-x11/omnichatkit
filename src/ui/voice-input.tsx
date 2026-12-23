import { Ellipsis, Mic } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./forms";

interface Recognition {
  start(): void;
  abort(): void;
  onaudiostart: () => void;
  onaudioend: () => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
}
type Recognizer = new () => Recognition;

export interface VoiceInputProps {
  insertText: (transcript: string) => void;
  className?: string | undefined;
  showLabel?: boolean;
}

/** Opt-in browser dictation. The browser may use its own speech service. */
export function VoiceInput({ insertText, className, showLabel = false }: VoiceInputProps) {
  const active = useRef<Recognition | null>(null);
  const [status, setStatus] = useState<"Starting microphone…" | "Listening" | "Finishing…">();
  const [error, setError] = useState("");
  useEffect(() => () => {
    const previous = active.current;
    active.current = null;
    previous?.abort();
  }, []);

  function toggle() {
    if (active.current) {
      const previous = active.current;
      active.current = null;
      previous.abort();
      setStatus(undefined);
      return;
    }
    const browser = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) {
      setError("Voice input is unavailable in this browser.");
      return;
    }
    setError("");
    const recognition = new Speech();
    active.current = recognition;
    recognition.onaudiostart = () => { if (active.current === recognition) setStatus("Listening"); };
    recognition.onaudioend = () => { if (active.current === recognition) setStatus("Finishing…"); };
    recognition.onresult = event => {
      const text = event.results[0]?.[0]?.transcript.trim();
      if (text && active.current === recognition) insertText(text);
    };
    recognition.onend = () => {
      if (active.current !== recognition) return;
      active.current = null;
      setStatus(undefined);
    };
    recognition.onerror = () => {
      if (active.current === recognition) setError("Could not dictate. Check microphone access or type a message.");
      recognition.onend();
    };
    try {
      setStatus("Starting microphone…");
      recognition.start();
    } catch {
      recognition.onerror();
    }
  }

  const recording = status === "Listening";
  return <div data-slot="oc-voice-input" data-recording={recording} data-label={recording && showLabel} className={className}>
    <Button variant="borderless" aria-live="polite" aria-label={status ? status + " · Cancel dictation" : "Dictate message"}
      title={status ? "Cancel dictation" : "Use browser speech recognition"} aria-pressed={!!status} onClick={toggle}>
      <span data-slot="oc-voice-glyph" aria-hidden>
        <Mic size={20} data-active={!status} />
        <Ellipsis size={20} data-active={!!status && !recording} />
        <span data-slot="oc-voice-wave" data-active={recording}><i /><i /><i /><i /><i /></span>
      </span>
      <span data-slot="oc-voice-label" aria-hidden>Listening</span>
    </Button>
    {error && <div role="alert">{error}
      <Button variant="borderless" onClick={() => { setError(""); }}>Dismiss</Button>
    </div>}
  </div>;
}
