import { ArrowUp, Plus, Square } from "lucide-react";
import { useContext, useEffect, useRef, useState, type ComponentPropsWithRef } from "react";
import { defaultSessionTitle } from "../../core/sessions/controller";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { Button, Textarea } from "../../ui/forms";
import type { ComposerProps } from "../customization";
import { ModelSelector } from "../model-selector";
import { AttachmentCard } from "./attachment";
import { ChatOptionsContext } from "./options";
import { accepts, inputModalities, startTurn, type Attachment } from "./turn";

function readFile(file: File, signal: AbortSignal) {
  return new Promise<Attachment>((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => { reader.abort(); };
    signal.addEventListener("abort", abort, { once: true });
    reader.onloadend = () => {
      signal.removeEventListener("abort", abort);
      if (typeof reader.result !== "string") reject(new Error("Could not read attachment"));
      else resolve({ type: "attachment", id: crypto.randomUUID(), mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size, name: file.name, url: reader.result });
    };
    reader.readAsDataURL(file);
  });
}

// The picker only knows extensions. Check the browser-reported MIME type again on selection.
const mediaExtensions = {
  image: /^\.(png|jpe?g|gif|bmp|webp|avif|heic|heif|svg|ico|tiff?)$/,
  audio: /^\.(mp3|wav|m4a|ogg|flac|aac|opus|weba)$/,
  video: /^\.(mp4|webm|mov|avi|mkv|m4v|ogv|mpeg)$/,
};

function DefaultAttachButton(props: ComponentPropsWithRef<"button">) {
  return <Button variant="borderless" {...props} />;
}

function DefaultSuggestion(props: ComponentPropsWithRef<"button">) {
  return <Button variant="outline" {...props} />;
}

function Draft({ modelSelector, acceptedFileTypes, attachments = acceptedFileTypes !== undefined,
  voiceInput, showVoiceLabel = false, placeholder = "Write a message…", suggestions, ...custom }: ComposerProps) {
  const { components = {}, classNames: names = {} } = custom;
  const { Attachment = AttachmentCard, ComposerInput = Textarea, ComposerToolbar = "div",
    AttachButton = DefaultAttachButton, Suggestion = DefaultSuggestion, SendButton = Button, StopButton = Button, ModelSelector: Picker = ModelSelector } = components;
  const selector = typeof modelSelector === "object" ? modelSelector : {};
  const VoiceInput = voiceInput === true ? components.VoiceInput : voiceInput;
  const runtime = useOmniChat();
  const options = useContext(ChatOptionsContext);
  const createKey = useRef<string | null>(null);
  const models = useChatStore(state => state.models);
  const streaming = useChatStore(state => !!state.stream.activeMessageId);
  const error = useChatStore(state => state.stream.lastError);
  const empty = useChatStore(state => !state.activeSessionId || !state.threadIndex[state.activeSessionId]?.length);
  const modalities = inputModalities(models, runtime.transport.protocol);
  const rules = acceptedFileTypes === undefined ? undefined :
    String(acceptedFileTypes).toLowerCase().split(",").map(rule => rule.trim()).filter(rule => {
      if (!rule.startsWith(".")) return rule.includes("/") && accepts(modalities, rule);
      return rule.length > 1 && modalities.some(kind =>
        kind === "file" || (kind !== "text" && mediaExtensions[kind].test(rule)));
    });
  const accept = rules?.join(",") ?? (modalities.includes("file") ? undefined :
    modalities.filter(m => m !== "text").map(m => m + "/*").join(","));
  const showAttach = attachments && (acceptedFileTypes === undefined || !!acceptedFileTypes.length);
  const canAttach = showAttach && modalities.some(m => m !== "text") && accept !== "";
  function allowed(name: string, type: string) {
    return canAttach && accepts(modalities, type) && (!rules || rules.some(rule => rule.startsWith(".")
      ? name.toLowerCase().endsWith(rule)
      : rule === type || (rule.endsWith("/*") && type.startsWith(rule.slice(0, -1)))));
  }
  const textEnabled = modalities.includes("text");
  const picker = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  useEffect(() => () => { reading.current?.abort(); }, []);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const incompatible = files.some(file => !allowed(file.name, file.mimeType)) || (!textEnabled && !!text.trim());
  const retry = options.retry ?? options.retrySurfaces;
  const blocked = incompatible || streaming || loading || options.saving || !!options.retry || models.negotiating;
  const disabled = blocked || (!text.trim() && !files.length);

  async function attach(selection: File[]) {
    if (selection.some(file => !allowed(file.name, file.type))) {
      setNotice(rules && accept ? "Supported files: " + accept.split(",").join(", ") :
        "This model does not support the selected file type.");
      return;
    }
    const controller = new AbortController();
    reading.current = controller;
    setNotice("");
    setLoading(true);
    try {
      const batch = await Promise.all(selection.map(file => readFile(file, controller.signal)));
      if (!controller.signal.aborted) setFiles(current => [...current, ...batch]);
    } catch {
      if (!controller.signal.aborted) setNotice("Could not read the selected files.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(value = text) {
    const { store } = runtime;
    try {
      if (options.storage && !store.getState().activeSessionId) {
        setLoading(true);
        const now = Date.now();
        createKey.current ??= "draft_" + crypto.randomUUID();
        const session = await options.storage.create({ title: defaultSessionTitle(value), createdAtMs: now, updatedAtMs: now,
          pinned: false, archived: false, tags: [], modelId: models.activeModelId, modelParameters: models.parameters }, createKey.current);
        if (store.getState().activeSessionId || !form.current) return;
        store.dispatch({ type: "session/upsert", session });
        store.dispatch({ type: "session/select", sessionId: session.id });
      }
      startTurn(runtime, { text: value.trim(), files }, options);
      setText("");
      setFiles([]);
      setNotice("");
    } catch {
      setNotice("Could not send this message. Try again.");
    } finally {
      setLoading(false);
    }
  }

  const form = useRef<HTMLFormElement>(null);
  const starters = !!suggestions?.length && empty && textEnabled && !text &&
    <div role="group" aria-label="Suggestions" data-slot="oc-suggestions" className={names.suggestions}>
      {suggestions.map((item, index) => {
        const { label, prompt } = typeof item === "string" ? { label: item, prompt: item } : item;
        return <Suggestion key={index} type="button" className={names.suggestion} disabled={blocked}
          onClick={() => { void submit(prompt); }}>{label}</Suggestion>;
      })}
    </div>;
  return <>{starters}<form ref={form} data-slot="oc-composer" className={names.composer} onSubmit={event => {
    event.preventDefault();
    if (!disabled) void submit();
  }}>
    {retry && <div role="alert">Could not save this conversation.
      <Button disabled={options.saving} onClick={retry}>Retry</Button>
    </div>}
    {(incompatible || notice || error) && <div role="alert">
      {incompatible ? "Remove unsupported attachments or text to send." : notice || error?.message}
    </div>}
    {files.length > 0 && <div data-slot="oc-attachments" className={names.attachments}>
      {files.map(file => <Attachment className={names.attachment} key={file.id} file={file}
        remove={() => { setFiles(current => current.filter(item => item !== file)); }} />)}
    </div>}
    <ComposerToolbar className={names.composerToolbar} data-slot="oc-composer-actions">
      {showAttach && <>
        <input hidden multiple type="file" aria-label="Choose attachments" ref={picker}
          disabled={loading || !canAttach} accept={accept}
          onChange={event => {
            void attach(Array.from(event.target.files ?? []));
            event.target.value = "";
          }} />
        <AttachButton className={names.attachButton} type="button"
          disabled={loading || !canAttach} title={canAttach && accept ? accept : undefined}
          onClick={() => { picker.current?.click(); }} aria-label="Attach files">
          <Plus size={23} aria-hidden /><span>{loading ? "Reading…" : "Attach"}</span>
        </AttachButton>
      </>}
      <ComposerInput className={names.composerInput} rows={1} aria-label="Message" placeholder={textEnabled ? placeholder : "Attach a file"}
        readOnly={loading || (!textEnabled && !text)} value={text} onChange={event => { setText(event.target.value); }}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!disabled) event.currentTarget.form?.requestSubmit();
          }
        }} />
      {modelSelector && <Picker {...custom} {...selector} modelsEndpoint={selector.modelsEndpoint ?? "/api/models"} />}
      {VoiceInput && !streaming && textEnabled && <VoiceInput className={names.voiceInput} showLabel={showVoiceLabel}
        insertText={words => { setText(value => value ? value + " " + words : words); }} />}
      {streaming ? <StopButton type="button" className={names.stopButton} key="stop" aria-label="Stop" onClick={runtime.store.stopStream}>
        <Square size={14} aria-hidden /><span>Stop</span></StopButton> :
        (!VoiceInput || !textEnabled || !!text || !!files.length) &&
        <SendButton className={names.sendButton} key="send" aria-label="Send" disabled={disabled} type="submit">
          <span>Send</span><ArrowUp size={20} aria-hidden /></SendButton>}
    </ComposerToolbar>
  </form></>;
}

export function Composer(props: ComposerProps = {}) {
  const sessionId = useChatStore(state => state.activeSessionId);
  return <Draft key={sessionId} {...props} />;
}
