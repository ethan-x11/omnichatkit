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
  /** The provider's session storage as given. `storage` also applies its onBeforePersist hooks. */
  source?: SessionStorageAdapter | undefined;
  storage?: SessionStorageAdapter | undefined;
  saving?: boolean;
  retry?: (() => void) | undefined;
  /** Set after surfaces could not be saved. Unlike `retry`, it does not hold up the next message. */
  retrySurfaces?: (() => void) | undefined;
  save?: (replyId: string, replyOnly: boolean, streaming: boolean | undefined) => void;
}

export const ChatOptionsContext = createContext<ChatOptions>({});
