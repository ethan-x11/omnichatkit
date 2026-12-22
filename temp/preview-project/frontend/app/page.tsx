import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { MessagesSquare } from "lucide-react";
import pkg from "../.yalc/omnichatkit/package.json";
import { Explorer } from "./explorer";

export default function Preview() {
  const entries = Object.entries(pkg.exports).map(([key, target]) => ({
    name: pkg.name + key.slice(1),
    files: Object.entries(typeof target === "string" ? { css: target } : target)
      .map(([format, path]) => ({
        format,
        path,
        built: existsSync(resolve(".yalc", pkg.name, path)),
      })),
  }));

  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><MessagesSquare size={22} /></span>
          <strong>OmniChatKit</strong>
          <span className="version">v{pkg.version}</span>
          <span className="local">Local package · yalc</span>
        </div>
      </header>
      <main>
        <h1>Package explorer</h1>
        <p>Inspect public imports and the files included in your local build.</p>
        <Explorer entries={entries} />
      </main>
    </>
  );
}
