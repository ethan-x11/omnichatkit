import { useContext, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { modalKeys } from "../../ui/overlays";
import type { Theme, ThemeScopeProps } from "../../ui/theme-scope";
import { useThreadSurfaces } from "../a2ui-canvas/thread-surfaces";
import { ChatManager, type ChatManagerProps } from "../chat-manager";
import { ChatOptionsContext, type ChatOptions } from "../chat-manager/options";
import { Shell, type ChatDisplayMode, type LayoutShellProps } from "../layout-shell";
import { FullscreenToggle, useFullscreen } from "../layout-shell/fullscreen";
import { Heading, type HeadingProps } from "../layout-shell/heading";
import { OmniChatProvider, type OmniChatConfig } from "../provider";
import { SessionScope, useSessionScope } from "../provider/session-scope";
import { Manager, type SessionManagerProps } from "../session-manager";
import { SessionControls } from "../session-manager/controls";
import type { ToolRendererRegistry } from "../tools/customization";
import { DockedSurfaces } from "./docked-surfaces";
import { TabbedSurfaces } from "./tabbed-surfaces";

export interface ThemeConfig {
  mode?: Theme;
  seed?: ThemeScopeProps["seed"];
}

export interface OmniChatProps extends Omit<ChatManagerProps, "fill">,
  Pick<OmniChatConfig, "transport" | "models" | "a2uiCatalogs" | "a2uiClassNames" | "motionPreset" | "telemetry" | "middleware" | "urlPolicy" |
    "generateTitle">,
  Pick<LayoutShellProps, "dockPosition" | "host" | "trigger" | "title" | "subtitle" | "icon" | "headerActions" |
    "showFullscreen" | "open" | "defaultOpen" | "onOpenChange"> {
  ref?: Ref<HTMLDivElement>;
  display?: ChatDisplayMode;
  theme?: ThemeConfig | Theme;
  defaultModelId?: string;
  /** Disabled by default. Supply an adapter to share history across mounts. */
  sessionStorage?: NonNullable<OmniChatConfig["sessionStorage"]>;
  sessionVariant?: Exclude<SessionManagerProps["variant"], "panel"> | "none";
  /** Show New chat in the header. Defaults to true. A sidebar, or the list of a chat without a header, always has it. */
  showNewChat?: boolean;
  toolRenderers?: ToolRendererRegistry;
  a2uiCanvasMode?: NonNullable<ChatOptions["canvasMode"]>;
  /** Names a surface in tabs and dialogs and while it loads. Tabs show the surface ID by default. */
  a2uiSurfaceTitle?: (surfaceId: string) => string;
  /** Embedded chats show a header when subtitle, icon or headerActions is set. Panels always keep theirs. */
  showHeader?: boolean;
}

function useCanvas(mode: ChatOptions["canvasMode"]) {
  const { processor } = useOmniChat();
  const separate = mode === "docked" || mode === "tabs";
  const surfaces = useThreadSurfaces(separate);
  if (!separate) return undefined;
  if (!surfaces.length) return null;
  const Surfaces = mode === "tabs" ? TabbedSurfaces : DockedSurfaces;
  return <Surfaces processor={processor} surfaces={surfaces} />;
}

/** Fills the window from the browser's top layer, which no overflow or transform of the host page can clip. */
function useTopLayer(active: boolean) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current;
    const place = node?.parentElement;
    if (!active || !node || !place) return;
    const { minHeight } = place.style;
    // Without the chat's height the page behind could shrink and lose its scroll position.
    place.style.minHeight = String(place.offsetHeight) + "px";
    node.setAttribute("popover", "manual");
    node.showPopover();
    return () => {
      node.hidePopover();
      node.removeAttribute("popover");
      place.style.minHeight = minHeight;
    };
  }, [active]);
  return root;
}

/** The header above the chat. A session list beside the chat has the icon, New chat and, while open, the title. */
function ChatHeading({ controls, fullscreen, children, ...brand }: HeadingProps & { fullscreen: ReactNode }) {
  const { panel } = useSessionScope();
  const beside = panel && !panel.popup;
  const buttons = !beside && controls;
  if (beside && panel.open && !brand.headerActions && !fullscreen && !children) return null;
  return <Heading {...brand} {...(beside && { icon: undefined, ...(panel.open && { title: null, subtitle: undefined }) })}
    controls={(buttons || fullscreen) && <>{buttons}{fullscreen}</>}>{children}</Heading>;
}

/** The provider's element takes className and style, so they must not reach the layout shell too. */
function Workspace({ config }: { config: Omit<OmniChatProps, "className" | "style"> }) {
  const { store } = useOmniChat();
  const saved = useContext(ChatOptionsContext);
  const { display = "embedded", sessionVariant = saved.storage ? "inline-drawer" : "none", toolRenderers,
    a2uiCanvasMode = "inline", defaultModelId, components, classNames, modelSelector, attachments,
    acceptedFileTypes, voiceInput, showVoiceLabel, showEditLabel = false, showToolCalls = true, toolCallConfig,
    title, subtitle, icon, headerActions, showHeader = !!(subtitle || icon || headerActions), showNewChat = true,
    showFullscreen = true, a2uiSurfaceTitle } = config;
  const embedded = display === "embedded";
  const header = embedded && showHeader;
  const { full, restore, ...fullscreen } = useFullscreen(header && showFullscreen);
  const root = useTopLayer(full);
  useLayoutEffect(restore, [full]);
  useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(config.ref, () => root.current, []);
  const canvas = useCanvas(a2uiCanvasMode);
  const draft = useChatStore(state => !state.activeSessionId && !state.models.activeModelId);
  useLayoutEffect(() => {
    if (!draft || !defaultModelId) return;
    const registry = store.getState().models.registry;
    const model = Object.hasOwn(registry, defaultModelId) && registry[defaultModelId];
    if (!model) throw new RangeError("Unknown default model");
    store.dispatch({ type: "model/switch", modelId: model.id, discovered: model, timestamp: Date.now(), effective: model.capabilities });
  }, [defaultModelId, draft, store]);

  const custom = { ...(components && { components }), ...(classNames && { classNames }) };
  const list = sessionVariant === "none" ? undefined : sessionVariant.startsWith("inline") ? "beside" : "popup";
  const brand = { title: title ?? "Chat", subtitle, icon };
  const sessions = sessionVariant !== "none" &&
    <Manager {...custom} variant={sessionVariant} sidebar={header || !embedded ? brand : {}} />;
  const chat = <ChatManager {...custom} showToolCalls={showToolCalls} showSurfaces={config.showSurfaces} toolCallConfig={toolCallConfig}
    streaming={config.streaming} mapReasoning={config.mapReasoning} a2ui={config.a2ui} showJumpLabel={config.showJumpLabel}
    showReasoningAfterGeneration={config.showReasoningAfterGeneration}
    showEditLabel={showEditLabel} {...(modelSelector && { modelSelector })}
    welcome={config.welcome} suggestions={config.suggestions} placeholder={config.placeholder} disclaimer={config.disclaimer}
    assistantName={config.assistantName} userName={config.userName}
    assistantAvatar={config.assistantAvatar} userAvatar={config.userAvatar}
    {...(attachments !== undefined && { attachments })} {...(acceptedFileTypes !== undefined && { acceptedFileTypes })}
    {...(voiceInput && { voiceInput })} {...(showVoiceLabel && { showVoiceLabel })} />;
  const panes = { sessions, canvas };
  const heading = { ...brand, headerActions, headerClassName: classNames?.header,
    controls: (showNewChat || list) && <SessionControls {...custom} showNewChat={showNewChat} /> };
  return <ChatOptionsContext value={{ ...saved, title, icon, surfaceTitle: a2uiSurfaceTitle, toolRenderers, canvasMode: a2uiCanvasMode }}>
    <SessionScope list={list} newChat={header || !embedded ? showNewChat : undefined}>
      <div data-slot="oc-omni-chat" ref={root} {...(full && { role: "dialog", "aria-modal": true, "aria-label": title ?? "Chat", tabIndex: -1 })}
        onKeyDown={event => { if (full) modalKeys(event, { change: fullscreen.set }); }}>
        {/* React keeps the open state when display changes, so an embedded chat must carry defaultOpen for a later panel. */}
        {embedded ? <Shell {...panes} defaultOpen={config.defaultOpen ?? false} heading={header ?
          <ChatHeading {...heading} fullscreen={showFullscreen && <FullscreenToggle {...custom} {...fullscreen} full={full} />} /> : null}>
          {chat}
        </Shell> : <Shell mode={display} {...config}>
          {(toggle, close) => <Shell {...panes} heading={<ChatHeading {...heading} fullscreen={toggle}>{close}</ChatHeading>}>
            {chat}
          </Shell>}
        </Shell>}
      </div>
    </SessionScope>
  </ChatOptionsContext>;
}

/** Owns one isolated provider. Use OmniChatProvider directly to compose a headless chat. */
export function OmniChat({ theme, className, style, ...props }: OmniChatProps) {
  const { mode, seed } = typeof theme === "string" ? { mode: theme } : theme ?? {};
  return <OmniChatProvider className={className} style={style} config={{ ...props, theme: mode ?? "light", ...(seed && { seed }) }}>
    <Workspace config={props} />
  </OmniChatProvider>;
}
