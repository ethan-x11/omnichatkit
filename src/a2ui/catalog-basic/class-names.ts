import { createContext, useContext } from "react";

/** A string styles the root. An object reaches its parts. */
type Parts<Name extends string = never> = string | { readonly [Part in "root" | "error" | Name]?: string };
type Field = Parts<"label" | "input">;

/** Extra classes for the Basic Catalog, keyed by component. Agents cannot set these. */
export interface A2UIClassNames {
  readonly Text?: Parts;
  readonly Image?: Parts<"image">;
  readonly Icon?: Parts;
  readonly Video?: Parts;
  readonly AudioPlayer?: Parts<"title" | "player">;
  readonly Row?: Parts<"item">;
  readonly Column?: Parts<"item">;
  readonly List?: Parts<"list" | "item">;
  readonly Card?: Parts;
  readonly Tabs?: Parts<"list" | "tab" | "indicator" | "panel">;
  readonly Modal?: Parts<"content">;
  readonly Divider?: Parts;
  readonly Button?: Parts<"spinner">;
  readonly TextField?: Field;
  readonly CheckBox?: Field;
  readonly ChoicePicker?: Parts<"label" | "filter" | "options" | "option" | "input">;
  readonly Slider?: Field;
  readonly DateTimeInput?: Field;
}

export const ClassNamesContext = createContext<A2UIClassNames>({});

export function useParts<Name extends keyof A2UIClassNames>(name: Name) {
  const value: string | object = useContext(ClassNamesContext)[name] ?? {};
  return (typeof value === "string" ? { root: value } : value) as Exclude<NonNullable<A2UIClassNames[Name]>, string>;
}
