import { createContext } from "react";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import type { ToolRendererRegistry } from "../tools/customization";

export interface ChatOptions {
  title?: string | undefined;
  streaming?: boolean | undefined;
  toolRenderers?: ToolRendererRegistry | undefined;
  canvasMode?: "inline" | "docked" | "tabs" | "modal";
  storage?: SessionStorageAdapter | undefined;
  saving?: boolean;
  retry?: (() => void) | undefined;
  save?: (replyId: string, replyOnly: boolean) => void;
}

export const ChatOptionsContext = createContext<ChatOptions>({});
