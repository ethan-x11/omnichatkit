import { EllipsisVertical, Folder, Pencil, Pin, Plus, Search, Tag, Trash2 } from "lucide-react";
import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import type { SessionRecord } from "../../core/state/types";
import { Button, Input } from "../../ui/forms";
import { Dialog, Drawer, Sheet, usePopup } from "../../ui/overlays";
import { Skeleton } from "../../ui/skeleton";
import { Toast } from "../../ui/toast";
import { ChatOptionsContext } from "../chat-manager/options";
import type { ManagerCustomization, RootStyleProps } from "../customization";
import { BrandIcon, type HeadingProps } from "../layout-shell/heading";
import { useLayoutWidth } from "../layout-shell/use-layout-width";
import { useListed, useSessionScope } from "../provider/session-scope";
import { NewChat, SessionsToggle } from "./controls";
import { useDirectory } from "./directory";

export interface SessionManagerProps extends ManagerCustomization, RootStyleProps {
  /** Source of the sessions. Defaults to the provider's sessionStorage. */
  storage?: SessionStorageAdapter;
  /**
   * The inline variants sit beside the chat, and open as a dropdown in a container under 768 px.
   * "panel" fills a place of your own at any width. It is always open and has no button.
   */
  variant?: "inline-drawer" | "inline-sheet" | "drawer" | "sheet" | "panel";
  side?: "left" | "right";
  defaultOpen?: boolean;
  /** Set it to open the list from your own button. The list then shows no button of its own. */
  open?: boolean;
  /** Also called with false after a chat is chosen, unless the list sits beside the chat. */
  onOpenChange?: (open: boolean) => void;
  slots?: Partial<Record<"loading" | "empty" | "searchEmpty" | "error", ReactNode>>;
}

type Directory = ReturnType<typeof useDirectory>;
type Mode = "rename" | "tags" | "delete";

function Sessions({ data, components = {}, classNames: names = {} }: ManagerCustomization & { data: Directory }) {
  const { SessionItem, SessionActions } = components;
  const { rows, pending, activeSessionId } = data;
  const prefix = useId();
  const [current, setCurrent] = useState<string>();
  const [mode, setMode] = useState<Mode>();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const restore = useRef(false);
  const cursor = rows.find(r => r.id === current) ?? rows.find(r => r.id === activeSessionId) ?? rows[0];
  useLayoutEffect(() => {
    if (!restore.current) return;
    restore.current = false;
    if (cursor) refs.current.get(cursor.id)?.focus();
  }, [mode, cursor]);
  function endEdit() {
    restore.current = true;
    setMode(undefined);
  }
  function focus(row?: SessionRecord) {
    setMode(undefined);
    if (row) refs.current.get(row.id)?.focus();
  }
  function edit(row: SessionRecord, next: Mode) {
    setCurrent(row.id);
    setMode(next);
  }
  return <div className={names.sessionList} data-slot="oc-session-list" role="group" aria-label="Session list">
    {rows.map((row, index) => {
      const chosen = cursor === row;
      const action = current === row.id && mode;
      const tags = action === "tags";
      const menu = prefix + String(index);
      const label = "Actions for " + row.title;
      const actions = <>
        <strong tabIndex={0}>{row.title}</strong>
        {!row.archived && <>
          <Button variant="borderless" onClick={() => { edit(row, "rename"); }}><Pencil size={16} aria-hidden />Rename</Button>
          <Button variant="borderless" onClick={() => { edit(row, "tags"); }}><Tag size={16} aria-hidden />Tags</Button>
        </>}
        <Button variant="borderless" onClick={() => {
          data.update(row, { archived: !row.archived }, { archived: row.archived });
        }}><Folder size={16} aria-hidden />{row.archived ? "Restore" : "Archive"}</Button>
        <Button variant="borderless" onClick={() => { edit(row, "delete"); }}><Trash2 size={16} aria-hidden />Delete</Button>
      </>;
      return <div key={row.id} className={names.sessionRow} data-slot="oc-session-row" data-active={activeSessionId === row.id}>
        {action === "rename" || tags ?
          <form onSubmit={event => {
            event.preventDefault();
            if (pending) return;
            const value = event.currentTarget.querySelector("input")?.value.trim() ?? "";
            if (!tags && !value) return;
            if (tags) data.update(row, { tags: [...new Set(value.split(",").map(t => t.trim()).filter(Boolean))] },
              { tags: row.tags });
            else data.update(row, { title: value });
            endEdit();
          }}>
            <Input name="value" autoFocus aria-label={tags ? "Tags" : "Session title"} required={!tags}
              placeholder={tags ? "Tags separated by commas" : "Session title"}
              defaultValue={tags ? row.tags.join(", ") : row.title}
              onFocus={event => { event.target.select(); }}
              onKeyDown={event => {
                if (event.key === "Escape") { event.preventDefault(); endEdit(); }
              }} />
            <Button type="submit">Save</Button>
            <Button variant="borderless" onClick={endEdit}>Cancel</Button>
          </form> :
          <>
            <button type="button" className={names.sessionItem} data-slot="oc-session-title" tabIndex={chosen ? 0 : -1}
              ref={el => { if (el) refs.current.set(row.id, el); else refs.current.delete(row.id); }}
              aria-current={activeSessionId === row.id} aria-disabled={pending}
              onClick={() => { if (!pending) data.select(row); }}
              onFocus={() => { setCurrent(row.id); setMode(undefined); }}
              onKeyDown={event => {
                const { key } = event;
                if (key === "Home") focus(rows[0]);
                else if (key === "End") focus(rows.at(-1));
                else if (key === "ArrowDown") focus(rows[index + 1] ?? rows[0]);
                else if (key === "ArrowUp") focus(rows[index - 1] ?? rows.at(-1));
                else if (!pending && key === "F2" && !row.archived) edit(row, "rename");
                else if (!pending && (key === "Delete" || key === "Backspace")) edit(row, "delete");
                else return;
                event.preventDefault();
              }}>
              {SessionItem ? <SessionItem session={row} active={activeSessionId === row.id} /> :
                <span title={row.title}>{row.title}</span>}
            </button>
            {!row.archived && <Button variant="borderless" disabled={pending} tabIndex={chosen ? 0 : -1}
              aria-label={(row.pinned ? "Unpin " : "Pin ") + row.title} aria-pressed={row.pinned}
              onClick={() => {
                focus(row);
                data.update(row, { pinned: !row.pinned }, { pinned: row.pinned });
              }}><Pin size={16} aria-hidden /></Button>}
            <Button variant="borderless" disabled={pending} aria-label={label} aria-haspopup="dialog"
              popoverTarget={menu} tabIndex={chosen ? 0 : -1}>
              <EllipsisVertical size={18} aria-hidden />
            </Button>
            <div className={names.sessionActions} id={menu} popover="auto" role="dialog" aria-label={label} data-slot="oc-session-actions"
              onToggle={event => {
                if (event.newState === "open") event.currentTarget.querySelector("button")?.focus();
              }}
              onKeyDown={event => {
                if (event.key !== "Escape") return;
                // Handled here, so that the dropdown or panel around the menu stays open.
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.hidePopover();
              }}
              onClick={event => {
                if (event.target instanceof Element && event.target.closest("button")) event.currentTarget.hidePopover();
              }}>
              {SessionActions ? <SessionActions session={row} active={activeSessionId === row.id}>
                {actions}
              </SessionActions> : actions}
            </div>
            {row.tags.length > 0 && <div data-slot="oc-session-tags">{row.tags.map(t => <span key={t}>{t}</span>)}</div>}
          </>}
        {action === "delete" && <Dialog open title="Delete this session?" description={row.title}
          trigger={<button type="button" hidden />} asChild onOpenChange={endEdit}>
          <Button variant="outline" onClick={endEdit}>Cancel</Button>
          <Button onClick={() => { setMode(undefined); data.remove(row); }}>Delete session</Button>
        </Dialog>}
      </div>;
    })}
    {data.more && <Button variant="outline" onClick={data.more}>Load more</Button>}
  </div>;
}

function Results({ data, slots = {}, ...custom }: Pick<SessionManagerProps, "slots" | "components" | "classNames"> & { data: Directory }) {
  const { components = {}, classNames: names = {} } = custom;
  const state = { query: data.query, archived: data.archived };
  function content(Slot: typeof components.SessionEmpty, fallback: ReactNode) {
    return Slot ? <Slot {...state} /> : fallback;
  }
  if (data.failed) return <div className={names.sessionError} role="alert">
    {slots.error ?? content(components.SessionError, "Could not sync sessions.")}
    <Button variant="outline" onClick={data.retry}>Retry</Button></div>;
  if (data.loading) return <div className={names.sessionLoading} role="status" aria-label="Loading sessions">
    {slots.loading ?? content(components.SessionLoading, [0, 1, 2].map(i => <Skeleton key={i} style={{ height: 48 }} />))}
  </div>;
  if (data.rows.length) return <Sessions data={data} {...custom} />;
  if (data.query) return <div className={names.sessionSearchEmpty} role="status">
    {slots.searchEmpty ?? content(components.SessionSearchEmpty, "No matching sessions.")}
    <Button variant="outline" onClick={() => { data.setSearch(""); }}>Clear search</Button></div>;
  return <div className={names.sessionEmpty} role="status">
    {slots.empty ?? content(components.SessionEmpty, data.archived ? "No archived sessions." : "Start your first chat.")}
  </div>;
}

interface DropdownProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: HTMLElement | null;
  children: ReactNode;
}

function Dropdown({ children, ...props }: DropdownProps) {
  const { state, panel } = usePopup({ ...props, align: "end" }, false);
  return state.visible && <div ref={panel} role="dialog" aria-label="Sessions" popover="manual" tabIndex={-1}
    data-slot="oc-session-popup" onKeyDown={event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      state.change(false);
    }}>{children}</div>;
}

export function SessionManager(props: SessionManagerProps) {
  return <Manager {...props} />;
}

interface ManagerProps extends SessionManagerProps {
  /** The title and logo of OmniChat. Beside the chat, the list is then a sidebar that closes to a strip of icons. */
  sidebar?: Pick<HeadingProps, "title" | "subtitle" | "icon">;
}

export function Manager({
  storage: own, variant = "inline-drawer", defaultOpen, open, onOpenChange, side = "left", sidebar: brand,
  className, style, ...custom
}: ManagerProps) {
  const { components: { SessionToolbar = "div", SessionSearch = Input } = {}, classNames: names = {} } = custom;
  const { source } = useContext(ChatOptionsContext);
  const storage = own ?? source;
  const { buttons, anchor, setPanels } = useSessionScope();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const id = useId();
  const small = useLayoutWidth(root, "parent") < 768;
  const fixed = variant === "panel";
  const hasButton = !fixed && !buttons && open === undefined;
  // A list opened by the host's own button has no icon to open a dropdown from.
  const kind = fixed || !small ? variant : variant.startsWith("inline") && (hasButton || buttons) ? "dropdown" : "drawer";
  const inline = kind.startsWith("inline");
  // Kept apart, so that closing the dropdown after a choice does not close the sidebar of a wider chat.
  const [sidebar, setSidebar] = useState(defaultOpen ?? true);
  const [popup, setPopup] = useState(defaultOpen ?? false);
  const visible = fixed || (open ?? (inline ? sidebar : popup));
  function change(next: boolean) {
    if (visible === next) return;
    if (open === undefined) (inline ? setSidebar : setPopup)(next);
    onOpenChange?.(next);
  }
  const data = useDirectory(storage?.mode === "disabled" ? undefined : storage, () => { if (!inline) change(false); });
  const { pending } = data;

  const latest = useRef({ create: () => {}, toggle: () => {} });
  useLayoutEffect(() => {
    latest.current = { create: () => { data.select(); }, toggle: () => { change(!visible); } };
  });
  const panel = useMemo(() => ({
    id, open: visible, popup: !inline, pending,
    create: () => { latest.current.create(); },
    toggle: fixed ? undefined : () => { latest.current.toggle(); },
  }), [id, visible, inline, pending, fixed]);
  useListed(setPanels, panel);

  const opener = buttons ? anchor : button;
  const modal = visible && (kind === "drawer" || kind === "sheet");
  useLayoutEffect(() => modal ? () => { opener?.focus({ preventScroll: true }); } : undefined, [modal, opener]);

  const bar = inline ? brand : undefined;
  const [searching, setSearching] = useState(false);
  const finder = useRef<HTMLButtonElement>(null);
  const frame = useRef(0);
  function find() {
    if (input.current) { input.current.focus(); return; }
    change(true);
    setSearching(true);
    frame.current = requestAnimationFrame(() => { input.current?.focus(); });
  }
  function endSearch() {
    data.setSearch("");
    setSearching(false);
  }
  const shortcutFind = useEffectEvent(find);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      const scope = event.target instanceof Element && event.target.closest("[data-omnichat-root]");
      if (scope && !scope.contains(root.current)) return;
      event.preventDefault();
      shortcutFind();
    }
    document.addEventListener("keydown", shortcut);
    return () => { document.removeEventListener("keydown", shortcut); cancelAnimationFrame(frame.current); };
  }, []);

  const toast = data.undo && <Toast onOpenChange={() => { data.dismiss(false); }}>
    {data.undo}<Button variant="borderless" onClick={() => { data.dismiss(true); }}>Undo</Button>
  </Toast>;
  const resolve = data.conflict;
  const search = <div data-slot="oc-session-search"><Search aria-hidden size={16} />
    <SessionSearch className={names.sessionSearch} ref={input} type="search" placeholder="Search sessions" aria-label="Search sessions"
      value={data.search} onChange={event => { data.setSearch(event.target.value); }}
      onKeyDown={event => {
        if (!bar || event.key !== "Escape") return;
        // Full screen and panels close on an unhandled Escape.
        event.preventDefault();
        finder.current?.focus();
        endSearch();
      }} />
  </div>;
  const archive = { "aria-pressed": data.archived, onClick: () => { data.setArchived(!data.archived); } };
  const finderButton = bar && <Button ref={finder} variant="borderless" aria-label="Search sessions" title="Search sessions"
    aria-expanded={visible && searching} onClick={() => { if (visible && searching) endSearch(); else find(); }}>
    <Search size={18} aria-hidden />
  </Button>;
  // The toggle and New chat keep their place in both states, and with it the keyboard focus.
  const top = bar ? <>
    <div data-slot="oc-sidebar-heading">
      {bar.icon && <BrandIcon>{bar.icon}</BrandIcon>}
      {visible && <div data-slot="oc-layout-titles"><strong>{bar.title ?? "Sessions"}</strong>
        {bar.subtitle && <small>{bar.subtitle}</small>}</div>}
      {visible && finderButton}
      <SessionsToggle {...custom} ref={setButton} panel={panel} sidebar />
    </div>
    <SessionToolbar className={names.sessionToolbar} data-slot="oc-session-toolbar">
      <NewChat {...custom} pending={pending} create={() => { data.select(); }}>{visible && "New chat"}</NewChat>
      {visible ? searching && search : finderButton}
    </SessionToolbar>
    {visible && <div data-slot="oc-sidebar-label">{data.archived ? "Archived chats" : "Chats"}
      <Button {...archive} variant="borderless" aria-label="Archived" title="Archived"><Folder size={16} aria-hidden /></Button>
    </div>}
  </> : <>
    <SessionToolbar className={names.sessionToolbar} data-slot="oc-session-toolbar">
      {buttons?.newChat ? search :
        <Button onClick={() => { data.select(); }} disabled={pending}><Plus size={16} aria-hidden />New chat</Button>}
      <Button {...archive} variant="outline"><Folder size={16} aria-hidden />Archived</Button>
    </SessionToolbar>
    {!buttons?.newChat && search}
  </>;
  const content = <div id={id} className={names.sessionPanel} data-slot="oc-session-panel">
    {top}
    {(visible || !bar) && <>
      {resolve && <div role="alert">This session changed elsewhere. Reload it or fork your changes.
        <Button variant="outline" onClick={() => { resolve("reload"); }}>Reload</Button>
        <Button onClick={() => { resolve("fork"); }}>Fork</Button>
      </div>}
      <Results data={data} {...custom} />
      {toast}
    </>}
  </div>;
  const Overlay = kind === "sheet" ? Sheet : Drawer;
  return <div ref={root} className={twMerge(names.sessionManager, className) || undefined} style={style}
    data-slot="oc-session-manager" data-variant={bar ? "sidebar" : kind} data-open={visible} data-button={bar ? undefined : hasButton}>
    {!bar && hasButton && <SessionsToggle {...custom} ref={setButton} panel={panel}>{inline && visible && "Sessions"}</SessionsToggle>}
    {fixed || inline ? (visible || bar) && content : kind === "dropdown" ?
      <Dropdown open={visible} onOpenChange={change} anchor={opener}>{content}</Dropdown> :
      <Overlay asChild trigger={null} title="Sessions" side={side} open={visible} onOpenChange={change}>{content}</Overlay>}
    {!visible && toast}
  </div>;
}
