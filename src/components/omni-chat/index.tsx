import { useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { createMemorySessionAdapter } from "../../core/sessions/local-adapters";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import type { Theme, ThemeScopeProps } from "../../ui/theme-scope";
import { A2UICanvas } from "../a2ui-canvas";
import { useWorkspace } from "../a2ui-canvas/surface";
import { ChatManager, type ChatManagerProps } from "../chat-manager";
import { ChatOptionsContext, type ChatOptions } from "../chat-manager/options";
import { LayoutShell, type ChatDisplayMode, type LayoutShellProps } from "../layout-shell";
import { OmniChatProvider, type OmniChatConfig } from "../provider";
import { SessionManager, type SessionManagerProps } from "../session-manager";
import type { ToolRendererRegistry } from "../tools/customization";
import { DockedSurfaces } from "./docked-surfaces";
import { useSessionTitle, type SessionTitleGenerator } from "./session-title";

export interface ThemeConfig {
  mode?: Theme;
  seed?: ThemeScopeProps["seed"];
}

export interface OmniChatProps extends ChatManagerProps,
  Pick<OmniChatConfig, "transport" | "models" | "a2uiCatalogs" | "a2uiClassNames" | "motionPreset" | "telemetry" | "middleware" | "urlPolicy">,
  Pick<LayoutShellProps, "dockPosition" | "host" | "trigger" | "title" | "open" | "defaultOpen" | "onOpenChange"> {
  ref?: Ref<HTMLDivElement>;
  display?: ChatDisplayMode;
  theme?: ThemeConfig | Theme;
  defaultModelId?: string;
  /** Disabled by default. Supply an adapter to share history across mounts. */
  sessionStorage?: SessionStorageAdapter | { mode: "disabled" | "memory" };
  sessionVariant?: SessionManagerProps["variant"] | "none";
  /** Names a saved chat after its first reply. True asks the agent in an extra request; a function supplies the title. */
  generateTitle?: boolean | SessionTitleGenerator;
  toolRenderers?: ToolRendererRegistry;
  a2uiCanvasMode?: NonNullable<ChatOptions["canvasMode"]>;
}

function useCanvas(mode: ChatOptions["canvasMode"]) {
  const { processor } = useOmniChat();
  const ids = useChatStore(state => {
    if (!state.activeSessionId || mode === "inline" || mode === "modal") return [];
    const thread = state.threadIndex[state.activeSessionId] ?? [];
    return thread.flatMap(id => state.messagesById[id]?.parts.flatMap(part =>
      part.type === "a2ui-surface" ? [part.surfaceId] : []) ?? []);
  });
  const surfaces = useMemo(() => Array.from(new Set(ids), surfaceId => ({ surfaceId, title: surfaceId })), [ids]);
  const snapshots = useWorkspace(processor, surfaces);
  if (mode === "inline" || mode === "modal") return undefined;
  const live = surfaces.filter((_, index) => snapshots[index]);
  if (!live.length) return null;
  return mode === "tabs" ? <A2UICanvas mode="tabs" surfaces={surfaces} processor={processor} /> :
    <DockedSurfaces processor={processor} surfaces={live} />;
}

function Workspace({ source, config }: { source: SessionStorageAdapter | undefined; config: OmniChatProps }) {
  const { store, wrapStorage } = useOmniChat();
  const storage = useMemo(() => source && wrapStorage(source), [source, wrapStorage]);
  const { display = "embedded", sessionVariant = storage ? "inline-drawer" : "none", toolRenderers,
    a2uiCanvasMode = "inline", defaultModelId, components, classNames, modelSelector, attachments,
    acceptedFileTypes, voiceInput, showVoiceLabel, showEditLabel = false, showToolCalls = true, toolCallConfig } = config;
  const canvas = useCanvas(a2uiCanvasMode);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState<() => void>();
  const writes = useRef(Promise.resolve());
  // Each write needs the session version returned by the one before it.
  const write = (task: () => Promise<void>) => writes.current = writes.current.then(task, task);
  const nameSession = useSessionTitle(config, storage, write);
  const draft = useChatStore(state => !state.activeSessionId && !state.models.activeModelId);
  useLayoutEffect(() => {
    if (!draft || !defaultModelId) return;
    const registry = store.getState().models.registry;
    const model = Object.hasOwn(registry, defaultModelId) && registry[defaultModelId];
    if (!model) throw new RangeError("Unknown default model");
    store.dispatch({ type: "model/switch", modelId: model.id, discovered: model, timestamp: Date.now(), effective: model.capabilities });
  }, [defaultModelId, draft, store]);

  function save(replyId: string, replyOnly: boolean, retrying = false) {
    // Set before queueing, so no message is sent ahead of an unsaved reply.
    setSaving(true);
    void write(() => append(replyId, replyOnly, retrying)).finally(() => { setSaving(false); });
  }

  async function append(replyId: string, replyOnly: boolean, retrying: boolean) {
    if (!storage) return;
    const { messagesById, sessionsById } = store.getState();
    const reply = messagesById[replyId];
    if (!reply) { setRetry(undefined); return; }
    const parent = reply.parentId && messagesById[reply.parentId];
    const session = sessionsById[reply.sessionId];
    if (!session) return;
    try {
      // Appending cannot overwrite another device's edits, so a retry adopts its version instead of failing again.
      const latest = retrying ? (await storage.get(session.id))?.session : undefined;
      const version = await storage.appendMessages(session.id, !replyOnly && parent ? [parent, reply] : [reply],
        (latest ?? session).etag);
      const current = store.getState().sessionsById[session.id];
      if (current && version.etag) store.dispatch({ type: "session/upsert", session: { ...current, ...latest,
        modelId: current.modelId, modelParameters: current.modelParameters, etag: version.etag } });
      setRetry(undefined);
    } catch {
      setRetry(() => () => { save(replyId, replyOnly, true); });
    }
  }

  const custom = { ...(components && { components }), ...(classNames && { classNames }) };
  const sessions = sessionVariant !== "none" && <SessionManager {...custom} variant={sessionVariant}
    {...(source && { storage: source })} />;
  const chat = <ChatManager {...custom} showToolCalls={showToolCalls} toolCallConfig={toolCallConfig}
    streaming={config.streaming} mapReasoning={config.mapReasoning} a2ui={config.a2ui} showJumpLabel={config.showJumpLabel}
    showReasoningAfterGeneration={config.showReasoningAfterGeneration}
    showEditLabel={showEditLabel} {...(modelSelector && { modelSelector })}
    {...(attachments !== undefined && { attachments })} {...(acceptedFileTypes !== undefined && { acceptedFileTypes })}
    {...(voiceInput && { voiceInput })} {...(showVoiceLabel && { showVoiceLabel })} />;
  const panes = { sessions, canvas };
  return <ChatOptionsContext value={{ title: config.title, toolRenderers, canvasMode: a2uiCanvasMode, storage, saving, retry,
    ...(storage && { save: (id, replyOnly) => { save(id, replyOnly); void nameSession(id); } }) }}>
    {display === "embedded" ? <LayoutShell {...panes}>{chat}</LayoutShell> :
      <LayoutShell mode={display} {...config}><LayoutShell {...panes}>{chat}</LayoutShell></LayoutShell>}
  </ChatOptionsContext>;
}

/** Owns one isolated provider. Use OmniChatProvider directly to compose a headless chat. */
export function OmniChat(props: OmniChatProps) {
  const { sessionStorage, theme, ref } = props;
  const source = sessionStorage && "list" in sessionStorage ? sessionStorage : sessionStorage?.mode;
  const storage = useMemo(() => source === "memory" ? createMemorySessionAdapter() :
    !source || source === "disabled" || source.mode === "disabled" ? undefined : source, [source]);
  const { mode, seed } = typeof theme === "string" ? { mode: theme } : theme ?? {};
  return <OmniChatProvider config={{ ...props, theme: mode ?? "light", ...(seed && { seed }),
    ...(storage && { rehydrate: (id: string) => storage.get(id) }) }}>
    <div data-slot="oc-omni-chat" ref={ref}><Workspace source={storage} config={props} /></div>
  </OmniChatProvider>;
}
