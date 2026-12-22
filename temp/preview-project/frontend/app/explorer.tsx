"use client";

import { useState } from "react";
import { Braces, Check, ChevronRight, Copy, FileCode2, Palette, Plug, Search } from "lucide-react";

type Entry = {
  name: string;
  files: { format: string; path: string; built: boolean }[];
};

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
          <h2>Output files</h2>
          {current.files.map(({ path, format, built }) => (
            <div className="file" key={format}>
              <FileCode2 size={19} />
              <div><strong>{format}</strong><code>{path}</code></div>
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
