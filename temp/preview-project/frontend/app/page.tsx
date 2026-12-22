import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MessagesSquare } from "lucide-react";
import pkg from "../.yalc/omnichatkit/package.json";
import { Explorer } from "./explorer";

function inspectFile(format: string, path: string) {
  const file = resolve(".yalc", pkg.name, path);
  const built = existsSync(file);
  const javascript = format === "import" || format === "require";
  return {
    format,
    path,
    built,
    mapped: built && !format.startsWith("css") ? existsSync(file + ".map") : null,
    client: built && javascript ? /^"use client";(?:\r?\n|$)/.test(readFileSync(file, "utf8")) : null,
  };
}

export default function Preview() {
  const entries = Object.entries(pkg.exports).map(([key, target]) => ({
    name: pkg.name + key.slice(1),
    files: "default" in target
      ? [inspectFile("css", target.default), inspectFile("cssTypes", target.types)]
      : [
          inspectFile("types", target.types.import),
          inspectFile("requireTypes", target.types.require),
          inspectFile("import", target.import),
          inspectFile("require", target.require),
        ],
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
