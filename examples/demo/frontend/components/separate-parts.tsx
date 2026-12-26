"use client";
import { useState, type ComponentProps } from "react";
import {
  A2UICanvas, ChatManager, OmniChatProvider, SessionControls, SessionManager, useA2UISurfaces, useOmniChat,
  type ChatManagerProps, type OmniChatConfig,
} from "omnichatkit";
import { BrandMark } from "./shell";

type Title = (surfaceId: string) => string;

/** Tells visitors which component they are looking at. */
function Name({ of }: { of: string }) {
  return <code className="part-name">{`<${of} />`}</code>;
}

// Inside the list, so its name also shows in the dropdown that phones get.
const listSlots = {
  SessionToolbar: (props: ComponentProps<"div">) => <><Name of="SessionManager" /><div {...props} /></>,
};

/** Opens the newest interface. A tab that somebody picks stays open until another one arrives. */
function Canvas({ title }: { title: Title }) {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  const newest = surfaces.at(-1)?.surfaceId;
  const [picked, pick] = useState({ surfaceId: "", newest });
  if (!newest) return <p className="part-empty">Cards, forms and charts from the chat appear here. Try <strong>Dashboard</strong>.</p>;
  const open = picked.newest === newest && surfaces.some(({ surfaceId }) => surfaceId === picked.surfaceId) ? picked.surfaceId : newest;
  return <A2UICanvas mode="tabs" processor={processor} value={open} onValueChange={surfaceId => pick({ surfaceId, newest })}
    surfaces={surfaces.map(({ surfaceId }) => ({ surfaceId, title: title(surfaceId) }))} />;
}

/** The same chat as OmniChat, built from its parts in a layout that belongs to the page. */
export function SeparateParts({ config, surfaceTitle, ...chat }: ChatManagerProps & { config: OmniChatConfig; surfaceTitle: Title }) {
  return <OmniChatProvider config={config} className="parts">
    <header className="parts-head"><BrandMark /><strong>Your own header</strong>
      <div><Name of="SessionControls" /><SessionControls /></div></header>
    {/* The list measures its parent, so it has to share this one with the chat. */}
    <div className="parts-body">
      <SessionManager className="parts-list" classNames={{ sessionPanel: "parts-list-panel" }} components={listSlots} />
      <section className="part" aria-label="Chat"><Name of="ChatManager" /><ChatManager {...chat} fill showSurfaces={false} /></section>
      <section className="part" aria-label="Canvas"><Name of="A2UICanvas" /><Canvas title={surfaceTitle} /></section>
    </div>
  </OmniChatProvider>;
}
