"use client";

import { useState } from "react";
import { Braces, Check, ChevronRight, Copy, FileCode2, Palette, Plug, Search, ShieldCheck } from "lucide-react";

type Entry = {
  name: string;
  files: {
    format: string;
    path: string;
    built: boolean;
    mapped: boolean | null;
    client: boolean | null;
  }[];
};

const formats: Record<string, string> = {
  types: "ES module declarations",
  requireTypes: "CommonJS declarations",
  cssTypes: "Stylesheet declarations",
  import: "ES module",
  require: "CommonJS",
  css: "Stylesheet",
};

function importPolicy(name: string) {
  if (name.startsWith("omnichatkit/adapters/") || name === "omnichatkit/core") {
    return ["Layer 2", "Core and adapters can import each other and the A2UI engine."];
  }
  switch (name) {
    case "omnichatkit":
      return ["Layer 6", "The facade can compose layers 1–5 and must exclude the server."];
    case "omnichatkit/a2ui":
      return ["Layer 1", "The engine can import its own modules. The React catalog is separate."];
    case "omnichatkit/a2ui/catalog-basic":
      return ["Layer 4", "The catalog can use the engine, hooks, UI, motion and core types."];
    case "omnichatkit/ui":
    case "omnichatkit/motion":
      return ["Layer 4", "UI and motion can use each other, the engine and core types."];
    case "omnichatkit/server":
      return ["Server sidecar", "The server can use A2UI validators, protocol types and Hono. Node built-ins are excluded."];
  }
}

function Boundary({ name, files }: Entry) {
  const outputs = files.filter(file => file.client !== null);
  if (outputs.length !== 2) return null;
  if (outputs[0].client !== outputs[1].client) {
    return <p role="alert">ES module and CommonJS client directives disagree.</p>;
  }
  const client = outputs[0].client;
  const policy = importPolicy(name);
  return (
    <div className="boundary">
      <ShieldCheck size={20} aria-hidden="true" />
      <div>
        <strong>{client ? "Client entry" : "Universal entry"}</strong>
        <div>{client
          ? 'Both formats begin with "use client".'
          : "Both formats exclude client directives and React imports."}</div>
        {policy && <div className="policy"><b>{policy[0]}</b> {policy[1]}</div>}
        <details className="lint-rules">
          <summary>Source lint rules</summary>
          <ul>
            <li>Strict TypeScript checks flag explicit <code>any</code> and unhandled promises.</li>
            <li>Markdown must keep raw HTML disabled. Imports of <code>rehype-raw</code> are blocked.</li>
            <li>{name === "omnichatkit/server"
              ? <>Server code can read <code>process.env</code>. Keep credentials on the server.</>
              : <>This code can run in the browser. Pass public settings explicitly instead of reading <code>process.env</code>.</>}</li>
          </ul>
        </details>
      </div>
    </div>
  );
}

export function Explorer({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState(entries[0].name);
  const [feedback, setFeedback] = useState("");
  const matches = entries.filter(entry => entry.name.includes(query.trim().toLowerCase()));
  const current = matches.find(entry => entry.name === selection) ?? matches[0];

  async function copy() {
    try {
      await navigator.clipboard.writeText(current.name);
      setFeedback("Copied");
    } catch {
      setFeedback("Select the path to copy it manually.");
    }
  }

  return (
    <div className="workspace">
      <nav aria-label="Package exports">
        <label>
          <Search size={17} />
          <input type="search" aria-label="Filter exports" placeholder="Filter exports"
            value={query} onChange={event => {
              setQuery(event.target.value);
              setFeedback("");
            }} />
          <span>{matches.length}</span>
        </label>
        <div className="items">
          {matches.map(({ name }) => {
            const Icon = name.endsWith(".css") ? Palette : name.includes("/adapters/") ? Plug : Braces;
            return (
              <button key={name} aria-current={current.name === name}
                onClick={() => { setSelection(name); setFeedback(""); }}>
                <Icon size={16} />{name.replace("omnichatkit/", "")}
                {current.name === name && <ChevronRight size={16} />}
              </button>
            );
          })}
        </div>
      </nav>
      {current ? (
        <section aria-label="Selected export">
          <h2>Import path</h2>
          <div className="path">
            <code>{current.name}</code>
            <button aria-label="Copy import path" onClick={copy}>
              {feedback === "Copied" ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </div>
          <div className="feedback" role="status">{feedback}</div>
          <Boundary name={current.name} files={current.files} />
          <h2>Output files</h2>
          {current.files.map(({ path, format, built, mapped, client }) => (
            <div className="file" key={format}>
              <FileCode2 size={19} />
              <div>
                <strong>{formats[format] ?? format}</strong>
                <code>{path}</code>
                {mapped !== null && (
                  <small>
                    {mapped ? "Source map present" : "Source map missing"}
                    {client !== null && (client ? " · Client directive" : " · No client directive")}
                  </small>
                )}
              </div>
              <span className={built ? "built" : "pending"}>{built ? "Present" : "Pending"}</span>
            </div>
          ))}
          {current.files.some(file => !file.built) &&
            <p>Pending files are declared in the manifest but missing from the local package.</p>}
        </section>
      ) : (
        <section><h2>No matching exports</h2><p>Clear the filter to see all import paths.</p></section>
      )}
    </div>
  );
}
