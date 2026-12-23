import { EllipsisVertical, Folder, Pencil, Pin, Plus, Search, Tag, Trash2 } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import type { SessionRecord } from "../../core/state/types";
import { Button, Input } from "../../ui/forms";
import { Dialog, Drawer, Sheet } from "../../ui/overlays";
import { Skeleton } from "../../ui/skeleton";
import { Toast } from "../../ui/toast";
import type { ManagerCustomization } from "../customization";
import { useDirectory } from "./directory";

export interface SessionManagerProps extends ManagerCustomization {
  storage?: SessionStorageAdapter;
  variant?: "inline-drawer" | "inline-sheet" | "drawer" | "sheet";
  side?: "left" | "right";
  defaultOpen?: boolean;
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
              onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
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

export function SessionManager({ storage, variant = "inline-drawer", defaultOpen, side = "left", ...custom }: SessionManagerProps) {
  const { components: { SessionToolbar = "div", SessionSearch = Input } = {}, classNames: names = {} } = custom;
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [small, setSmall] = useState(false);
  const kind = small ? "drawer" : variant;
  const inline = kind.startsWith("inline");
  const [visible, show] = useState(defaultOpen);
  const open = visible ?? inline;
  const data = useDirectory(storage?.mode === "disabled" ? undefined : storage, () => { if (!inline) show(false); });

  useLayoutEffect(() => {
    const parent = root.current?.parentElement;
    function measure() {
      const width = parent?.clientWidth || window.innerWidth;
      setSmall(Math.min(window.innerWidth, width) < 768);
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (parent) observer?.observe(parent);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, []);

  useEffect(() => {
    let frame: number;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      const scope = event.target instanceof Element && event.target.closest("[data-omnichat-root]");
      if (scope && !scope.contains(root.current)) return;
      event.preventDefault();
      if (input.current) input.current.focus();
      else {
        show(true);
        frame = requestAnimationFrame(() => { input.current?.focus(); });
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => { document.removeEventListener("keydown", shortcut); cancelAnimationFrame(frame); };
  }, []);

  const toast = data.undo && <Toast onOpenChange={() => { data.dismiss(false); }}>
    {data.undo}<Button variant="borderless" onClick={() => { data.dismiss(true); }}>Undo</Button>
  </Toast>;
  const resolve = data.conflict;
  const content = <div id={id} className={names.sessionPanel} data-slot="oc-session-panel">
    <SessionToolbar className={names.sessionToolbar} data-slot="oc-session-toolbar">
      <Button onClick={() => { data.select(); }} disabled={data.pending}><Plus size={16} aria-hidden />New chat</Button>
      <Button variant="outline" aria-pressed={data.archived}
        onClick={() => { data.setArchived(!data.archived); }}><Folder size={16} aria-hidden />Archived</Button>
    </SessionToolbar>
    <div data-slot="oc-session-search"><Search aria-hidden size={16} />
      <SessionSearch className={names.sessionSearch} ref={input} type="search" placeholder="Search sessions" aria-label="Search sessions"
        value={data.search} onChange={event => { data.setSearch(event.target.value); }} />
    </div>
    {resolve && <div role="alert">This session changed elsewhere. Reload it or fork your changes.
      <Button variant="outline" onClick={() => { resolve("reload"); }}>Reload</Button>
      <Button onClick={() => { resolve("fork"); }}>Fork</Button>
    </div>}
    <Results data={data} {...custom} />
    {toast}
  </div>;
  const Overlay = kind === "sheet" ? Sheet : Drawer;
  return <div ref={root} className={names.sessionManager} data-slot="oc-session-manager" data-variant={kind}>
    {inline ? <>
      <Button variant="outline" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => { show(!open); }}>Sessions</Button>
      {open && content}
    </> : <Overlay asChild trigger={<Button variant="outline">Sessions</Button>} title="Sessions" side={side}
      open={open} onOpenChange={show}>{content}</Overlay>}
    {!open && toast}
  </div>;
}
