import { memo, useState } from "react";
import markdown, { type Components, type ExtraProps, type UrlTransform } from "react-markdown";
import gfm from "remark-gfm";

// Node's require(ESM) can expose these defaults as module namespaces in the CJS build.
function resolveDefault<T extends object>(value: T | { default: T }): T {
  return "default" in value ? value.default : value;
}

const Markdown = resolveDefault(markdown);
const plugins = [resolveDefault(gfm)];

type Element = NonNullable<ExtraProps["node"]>;

function textOf(node: Pick<Element, "children">): string {
  return node.children.map(child => {
    if (child.type === "text") return child.value;
    if (child.type !== "element" || child.tagName === "ul" || child.tagName === "ol") return "";
    return textOf(child);
  }).join("");
}

// GFM emits disabled checkboxes without a label, including inside loose list paragraphs.
function labelTasks() {
  function visit(parent: Pick<Element, "children">) {
    for (const node of parent.children) {
      if (node.type !== "element") continue;
      if (node.tagName === "input" && node.properties.type === "checkbox") {
        node.properties.ariaLabel = textOf(parent).trim() || "Task";
      } else {
        visit(node);
      }
    }
  }
  return visit;
}

// react-markdown invokes this on AST URL attributes after decoding Markdown escapes and entities.
const safeUrl: UrlTransform = (url, key, node) => {
  if (key === "href" && node.tagName === "a" && /^mailto:.+/i.test(url)) return url;
  if (key !== "href" && key !== "src") return undefined;
  return /^https?:\/\/[^/\\]/i.test(url) && URL.canParse(url) ? url : undefined;
};

const components: Components = {
  a({ href, title, children }) {
    return href ? <a href={href} title={title} rel="noopener noreferrer">{children}</a> : <>{children}</>;
  },
  img({ src, alt, title }) {
    return typeof src === "string"
      ? <img src={src} alt={alt ?? ""} title={title} loading="lazy" referrerPolicy="no-referrer" />
      : <>{alt}</>;
  },
};

const Block = memo(function Block({ text }: { text: string }) {
  return (
    <Markdown skipHtml remarkPlugins={plugins} rehypePlugins={[labelTasks]} urlTransform={safeUrl} components={components}>
      {text}
    </Markdown>
  );
});

interface Stream {
  source: string;
  blocks: { start: number; text: string }[];
}

// A blank line normally commits a paragraph. Keep fences, indented code and loose list
// continuations together. Rescan only the mutable tail on append, or start over on edits.
function split(source: string, previous?: Stream): Stream {
  const blocks = previous && source.startsWith(previous.source) ? previous.blocks.slice() : [];
  let start = blocks.pop()?.start ?? 0;
  let fence = "";
  let list = false;
  let gap = -1;
  let offset = start;

  for (const line of source.slice(start).split("\n")) {
    const trimmed = line.trim();
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker && marker.startsWith(fence) && trimmed === marker) fence = "";
    } else if (!trimmed) {
      if (gap < 0) gap = offset;
    } else {
      const item = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:\s|$)/.test(line);
      const continued = list && (item || /^\s/.test(line));
      if (gap > start && !continued && !/^(?: {4}|\t)/.test(line)) {
        blocks.push({ start, text: source.slice(start, gap).trimEnd() });
        start = offset;
        list = false;
      }
      if (item) list = true;
      if (marker) fence = marker;
      gap = -1;
    }
    offset += line.length + 1;
  }
  blocks.push({ start, text: source.slice(start).trimEnd() });
  return { source, blocks };
}

function StreamingDocument({ source }: { source: string }) {
  const [stream, setStream] = useState(() => split(source));
  if (stream.source !== source) {
    setStream(split(source, stream));
    return null;
  }
  return stream.blocks.map(block => <Block key={block.start} text={block.text} />);
}

export default function MarkdownDocument({ source, streaming }: { source: string; streaming: boolean }) {
  return streaming ? <StreamingDocument source={source} /> : <Block text={source} />;
}
