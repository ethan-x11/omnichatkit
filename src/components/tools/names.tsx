import { FileText, Pencil, Search, Send, Trash2, Wrench } from "lucide-react";
import type { ToolCallRecord } from "../../core/state/types";
import { configured, rendererProps, type ToolCallCustomizationConfig } from "./customization";

const icons = [
  [/^(search|find|query|look(up)?|browse|discover)\b|\bsearch$/i, Search],
  [/^(get|read|fetch|list|load|view|show|open|check|describe|retrieve)\b/i, FileText],
  [/^(create|add|write|update|edit|set|save|insert|rename|change|make)\b/i, Pencil],
  [/^(delete|remove|clear|drop)\b/i, Trash2],
  [/^(send|post|reply|email|notify|publish|share)\b/i, Send],
] as const;

/** The first word of a readable name usually says what the tool does. */
export function toolIcon(title: string) {
  return icons.find(([action]) => action.test(title))?.[1] ?? Wrench;
}

/** Turns mcp__github__create_issue into "Create issue" from "github". A name with spaces is already readable. */
export function readableName(toolName: string) {
  if (/\s/.test(toolName)) return { title: toolName, source: "" };
  // A namespace ends before a letter, so a version such as v1.2 stays in one piece.
  const segments = toolName.replace(/^mcp__/i, "").split(/(?:__+|[:/.])(?=\p{L})/u).filter(Boolean);
  const name = segments.pop() ?? "";
  let words = name.split(/[_-]+/).filter(Boolean);
  if (words.length > 1 && name === name.toUpperCase()) words = words.map(word => word.toLowerCase());
  else if (words.length === 1) words = name.replace(/[_-]+/g, "")
    .replace(/(\p{Ll})(?=\p{Lu})|(\d|\p{Lu}{2})(?=\p{Lu}\p{Ll})/gu, "$& ").split(" ")
    // Capitals inside a word belong to a name such as URL or OAuth.
    .map(word => /.\p{Lu}/u.test(word) ? word : word.toLowerCase());
  const title = words.join(" ");
  return {
    title: title ? title.charAt(0).toUpperCase() + title.slice(1) : toolName,
    source: segments.join(" ").replace(/[_-]+/g, " "),
  };
}

/** The app's own title and icon for a tool. Each may come from a different key, such as the icon from github:*. */
export function customDisplay(call: ToolCallRecord, tools: ToolCallCustomizationConfig["tools"]) {
  const entries = configured(tools, call.toolName);
  const title = entries.find(entry => entry?.title !== undefined)?.title;
  return {
    // Partial arguments would give titles such as "Weather in undefined".
    title: typeof title !== "function" ? title : call.status === "input-streaming" ? undefined
      : title({ ...rendererProps(call, readableName(call.toolName).title), args: call.args }),
    icon: entries.find(entry => entry?.icon !== undefined)?.icon,
  };
}

/** What a step and an approval show for a tool. */
export function describeTool(call: ToolCallRecord, tools?: ToolCallCustomizationConfig["tools"], title?: string) {
  const name = readableName(call.toolName);
  const own = customDisplay(call, tools);
  const label = title || own.title;
  const Icon = toolIcon(name.title);
  return { title: label || name.title, source: label ? "" : name.source, icon: own.icon ?? <Icon size={16} /> };
}

/** Names such as get_weather_data have no spaces, so let a line end between their words. */
export function breakable(name: string) {
  return name.replace(/[_.:]|[a-z](?=[A-Z])/g, "$&\n").split("\n").flatMap((word, i) => i ? [<wbr key={i} />, word] : word);
}

export function formatDuration(ms: number) {
  if (ms < 999.5) return `${String(Math.round(ms))} ms`;
  // Round first, or 59.96 seconds would read as "60 s".
  const seconds = Math.round(ms / 100) / 10;
  if (seconds < 60) return `${String(seconds)} s`;
  const total = Math.round(ms / 1000);
  return [`${String(Math.floor(total / 60))} min`, total % 60 && `${String(total % 60)} s`].filter(Boolean).join(" ");
}
