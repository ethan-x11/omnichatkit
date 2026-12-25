import { History, PanelLeft, SquarePen } from "lucide-react";
import { useId, useMemo, type ReactNode, type Ref } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { Button } from "../../ui/forms";
import type { ManagerCustomization } from "../customization";
import { useListed, useSessionScope, type SessionPanel } from "../provider/session-scope";

interface SessionsToggleProps extends ManagerCustomization {
  ref: Ref<HTMLButtonElement>;
  panel: Pick<SessionPanel, "id" | "open" | "popup" | "toggle">;
  /** The list is a sidebar of OmniChat. */
  sidebar?: boolean;
  children?: ReactNode;
}

export function SessionsToggle({ ref, panel, sidebar, components = {}, classNames = {}, children }: SessionsToggleProps) {
  const { SessionsButton = "button" } = components;
  const { id, open, popup, toggle } = panel;
  return <Button ref={ref} variant="borderless" asChild>
    <SessionsButton type="button" className={classNames.sessionsButton} aria-label="Sessions" title="Sessions"
      aria-haspopup={popup ? "dialog" : undefined} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={toggle}
      onKeyDown={event => {
        // A dropdown is open while its icon has focus. Escape must not reach the panel around both.
        if (!open || !popup || event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        toggle?.();
      }}>
      {children}{sidebar ? <PanelLeft size={18} aria-hidden /> : <History size={18} aria-hidden />}
    </SessionsButton>
  </Button>;
}

interface NewChatProps extends ManagerCustomization {
  pending: boolean | undefined;
  create: () => void;
  children?: ReactNode;
}

export function NewChat({ pending, create, components = {}, classNames = {}, children }: NewChatProps) {
  const { NewChatButton = "button" } = components;
  const empty = useChatStore(state => state.activeSessionId === null);
  // aria-disabled keeps focus on the button after it starts a chat.
  const idle = empty || !!pending;
  return <Button variant="borderless" asChild>
    <NewChatButton type="button" className={classNames.newChatButton} aria-label="New chat" title="New chat" aria-disabled={idle}
      // Marked like a row of the list, which it is in a sidebar.
      aria-current={children === undefined ? undefined : empty}
      onClick={() => { if (!idle) create(); }}>
      <SquarePen size={18} aria-hidden />{children}
    </NewChatButton>
  </Button>;
}

export interface SessionControlsProps extends ManagerCustomization {
  /** Show New chat, which then leaves the SessionManager. Defaults to true. */
  showNewChat?: boolean;
  className?: string;
}

/**
 * New chat and history icons for your own header. They find the SessionManager of the same provider,
 * which then hides its own button. Without one, only New chat shows.
 */
export function SessionControls({ showNewChat = true, className, ...custom }: SessionControlsProps) {
  const { store } = useOmniChat();
  const { panel, setButtons, setAnchor } = useSessionScope();
  const id = useId();
  useListed(setButtons, useMemo(() => ({ id, newChat: showNewChat }), [id, showNewChat]));
  return <div className={className} data-slot="oc-session-controls">
    {showNewChat && <NewChat {...custom} pending={panel?.pending} create={() => {
      if (panel) panel.create();
      else void store.selectSession(null);
    }} />}
    {panel?.toggle && <SessionsToggle {...custom} ref={setAnchor} panel={panel} />}
  </div>;
}
