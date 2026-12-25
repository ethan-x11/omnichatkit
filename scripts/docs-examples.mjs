import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

/** GitHub's heading anchor for plain text and inline code. */
export function anchor(heading) {
  return heading.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").trim().replaceAll(" ", "-");
}

/** Split a Markdown file into its headings, prose and fenced examples. */
export function readDocument(markdown) {
  const sections = [];
  let section = { title: "", level: 0, text: "", examples: [] };
  let example;
  for (const [index, line] of markdown.split(/\r?\n/u).entries()) {
    if (example) {
      if (line === "```") example = undefined;
      else example.code += line + "\n";
      continue;
    }
    const fence = /^```(\w+)$/u.exec(line);
    const heading = /^(#{1,6}) (.+)$/u.exec(line);
    if (fence) {
      example = { lang: fence[1], code: "", line: index + 1 };
      section.examples.push(example);
    } else if (heading) {
      section = { title: heading[2], level: heading[1].length, text: "", examples: [] };
      sections.push(section);
    } else section.text += line + "\n";
  }
  if (example) throw new Error("Unclosed example at line " + String(example.line));
  return sections;
}

/** Return every A2UI message inside a JSON example, however deeply it is nested. */
export function envelopes(value) {
  if (!value || typeof value !== "object") return [];
  return "version" in value ? [value] : Object.values(value).flatMap(envelopes);
}

/** A TSX example is named after its component without props, and a JSON example after the surface that it creates. */
export function exampleName({ lang, code }) {
  if (lang === "tsx") return /^export function ([A-Z]\w*)\(\)/mu.exec(code)?.[1];
  if (lang === "json") {
    const create = envelopes(JSON.parse(code))[0]?.createSurface;
    return Array.isArray(create?.components) ? create.surfaceId : undefined;
  }
  return undefined;
}

// The preview serves these paths itself. Everything else in an example stays as the reader sees it.
const local = code => code.replaceAll('"/api/', '"/v1-docs/api/').replaceAll('"/media/', '"/catalog/')
  .replaceAll('"/logo.svg"', '"/catalog/pass.png"');

/** Copy the examples from the README and the guides into the local Next.js preview, so /v1-docs renders exactly what they show. */
export async function writePreview(root) {
  const target = new URL("temp/preview-project/frontend-modules-test/app/v1-docs/examples/", root);
  const items = [];
  const guideFiles = (await readdir(new URL("docs/guides/", root)))
    .filter(name => name.endsWith(".md"))
    .sort()
    .map(name => [`docs/guides/${name}`, ""]);
  for (const [path, prefix] of [["README.md", "Quickstart"], ...guideFiles]) {
    for (const { title, examples } of readDocument(await readFile(new URL(path, root), "utf8"))) {
      for (const example of examples) {
        const name = exampleName(example);
        if (name) items.push({ ...example, title, name, key: prefix + name });
      }
    }
  }
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const entries = [];
  for (const { key, name, title, lang, code } of items) {
    await writeFile(new URL(`${key}.${lang}`, target), local(code));
    const load = lang === "tsx"
      ? `Component: dynamic(() => import("./${key}").then(file => file.${name}), { ssr: false })`
      : `message: () => import("./${key}.json")`;
    // The other messages belong inside an event, a tool result or a custom catalog. The preview's agent sends those.
    if (lang === "tsx" || (Array.isArray(JSON.parse(code).createSurface?.components) && !code.includes("@catalogId"))) {
      entries.push(`  ${JSON.stringify(key)}: { title: ${JSON.stringify(title)}, ${load} },`);
    }
  }
  await writeFile(new URL("index.ts", target), `"use client";

// Generated from README.md and docs/guides/*.md by "pnpm docs:preview". Do not edit.
import dynamic from "next/dynamic";
import type { ComponentType } from "react";

export const examples: Record<string, { title: string; Component?: ComponentType; message?: () => Promise<{ default: unknown }> }> = {
${entries.join("\n")}
};
`);
  return entries.length;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = new URL("../", import.meta.url);
  console.log(`Wrote ${String(await writePreview(root))} examples to the preview in ${fileURLToPath(root)}`);
}
