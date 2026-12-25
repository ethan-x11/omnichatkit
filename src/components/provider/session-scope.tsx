import {
  createContext, useContext, useLayoutEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction,
} from "react";

/** A mounted SessionManager as seen by the buttons that open it. */
export interface SessionPanel {
  id: string;
  open: boolean;
  /** Opens above the page instead of beside the chat. */
  popup: boolean;
  /** Creating a chat has to wait. */
  pending: boolean;
  create: () => void;
  /** Undefined for a list that is always in view. */
  toggle: (() => void) | undefined;
}

/** The mounted SessionControls. */
interface SessionButtons {
  id: string;
  newChat: boolean;
}

type Update<T> = Dispatch<SetStateAction<readonly T[]>>;

interface SessionScopeState {
  panel: SessionPanel | undefined;
  buttons: SessionButtons | undefined;
  /** The history icon, where a dropdown opens and focus returns. */
  anchor: HTMLButtonElement | null;
  setPanels: Update<SessionPanel>;
  setButtons: Update<SessionButtons>;
  setAnchor: (node: HTMLButtonElement | null) => void;
}

const noop = () => {};
const SessionScopeContext = createContext<SessionScopeState>({
  panel: undefined, buttons: undefined, anchor: null, setPanels: noop, setButtons: noop, setAnchor: noop,
});

export const useSessionScope = () => useContext(SessionScopeContext);

/** Keeps a memoized entry listed while its component is mounted. */
export function useListed<T extends { id: string }>(update: Update<T>, entry: T) {
  const { id } = entry;
  useLayoutEffect(() => {
    update(list => list.some(item => item.id === id) ? list.map(item => item.id === id ? entry : item) : [...list, entry]);
  }, [update, id, entry]);
  useLayoutEffect(() => () => { update(list => list.filter(item => item.id !== id)); }, [update, id]);
}

const expected: SessionPanel = { id: "", open: false, popup: true, pending: true, create: noop, toggle: noop };
const beside: SessionPanel = { ...expected, open: true, popup: false };

interface SessionScopeProps {
  /** Known before anything mounts, so server HTML already has the right buttons. */
  list?: "beside" | "popup" | undefined;
  newChat?: boolean | undefined;
  children: ReactNode;
}

/** Lets SessionControls find the SessionManager anywhere below, in any order. */
export function SessionScope({ list, newChat, children }: SessionScopeProps) {
  const [panels, setPanels] = useState<readonly SessionPanel[]>([]);
  const [listed, setButtons] = useState<readonly SessionButtons[]>([]);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const panel = panels.at(-1) ?? (list && (list === "beside" ? beside : expected));
  const buttons = useMemo(() => listed.at(-1) ?? (newChat === undefined ? undefined : { id: "", newChat }), [listed, newChat]);
  const value = useMemo(() => ({ panel, buttons, anchor, setPanels, setButtons, setAnchor }), [panel, buttons, anchor]);
  return <SessionScopeContext value={value}>{children}</SessionScopeContext>;
}
