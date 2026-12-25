import { createContext, type ReactNode } from "react";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import type { JsonValue, ModelParameters } from "../../core/state/types";
import type { TransportSendRequest } from "../../core/transport";
import type { ToolRendererRegistry } from "../tools/customization";

export interface ChatOptions {
  title?: string | undefined;
  icon?: ReactNode;
  surfaceTitle?: ((surfaceId: string) => string) | undefined;
  streaming?: boolean | undefined;
  mapReasoning?: ((effort: NonNullable<ModelParameters["reasoningEffort"]>, modelId: string | null) => Record<string, JsonValue>) | undefined;
  a2ui?: TransportSendRequest["a2ui"];
  toolRenderers?: ToolRendererRegistry | undefined;
  canvasMode?: "inline" | "docked" | "tabs" | "modal";
  storage?: SessionStorageAdapter | undefined;
  saving?: boolean;
  retry?: (() => void) | undefined;
  save?: (replyId: string, replyOnly: boolean) => void;
}

export const ChatOptionsContext = createContext<ChatOptions>({});
