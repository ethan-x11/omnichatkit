import { createRoot } from "react-dom/client";
import {
  A2UICanvas, ChatManager, OmniChat, OmniChatProvider, SessionControls, SessionManager, useA2UISurfaces, useOmniChat, useToolAction,
} from "omnichatkit";
import { createA2AAdapter } from "omnichatkit/adapters/a2a";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createClassicAdapter } from "omnichatkit/adapters/classic";
import { createMCPAdapter } from "omnichatkit/adapters/mcp";
import { createApiSessionAdapter } from "omnichatkit/core";
import "omnichatkit/tokens.css";
import "omnichatkit/styles.css";

// The published package, used as an application would. Every request goes through omnichatkit/server.
const params = new URLSearchParams(location.search);
const base = "/api/" + params.get("space") + "/";
const railCatalog = "https://rail.example/catalogs/v1.json";

const transport = {
  "ag-ui": () => createAGUIAdapter({ url: base + "ag-ui", envelopeUrl: base + "ag-ui/envelopes" }),
  a2a: () => createA2AAdapter({ url: base + "a2a", sendDataModel: true }),
  mcp: () => createMCPAdapter({ url: base + "mcp", toolName: "rail_chat" }),
  classic: () => createClassicAdapter({ url: base + "classic" }),
}[params.get("protocol") ?? "ag-ui"]();

const signature = name => ({ type: "object", properties: { "@call": { const: name } }, required: ["@call"] });

// The agent owns fare. The app owns doorSide and lets the agent call it.
const catalogs = [{
  catalogId: railCatalog,
  schema: { components: {}, functions: {
    fare: { ...signature("fare"), returnType: "string" },
    doorSide: { ...signature("doorSide"), returnType: "string", allowedCallers: "rendererOrAgent" },
  } },
  components: {},
  functions: { doorSide: { execute: ({ platform }) => platform % 2 ? "right" : "left" } },
}];

const middleware = [{ onError(error) { (window.chatErrors ??= []).push(String(error)); } }];
const storage = params.has("sessions") ?
  createApiSessionAdapter({ baseUrl: base + "sessions", saveSurfaces: params.has("surfaces") }) : undefined;

function Tools() {
  useToolAction({
    name: "reserveSeats", description: "Reserve seats", requiresApproval: true,
    parameters: { type: "object", required: ["seats"], properties: { seats: { type: "integer", minimum: 1, maximum: 4 } } },
    execute({ seats }) {
      (window.reservations ??= []).push(seats);
      return { code: "RAIL-7" };
    },
  });
  return null;
}

function Canvas() {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  return <aside aria-label="Cards"><A2UICanvas mode="tabs" processor={processor} surfaces={surfaces} /></aside>;
}

function Parts() {
  return <OmniChatProvider config={{ transport, a2uiCatalogs: catalogs, middleware, motionPreset: "none", sessionStorage: storage,
    generateTitle: params.has("titles") }}>
    <header><h2>Trips</h2><SessionControls /></header>
    <SessionManager />
    <ChatManager showSurfaces={false} components={{ ChatHeader: Tools }} />
    <Canvas />
  </OmniChatProvider>;
}

createRoot(document.getElementById("app")).render(params.has("parts") ? <Parts /> :
  <OmniChat transport={transport} title="Rail assistant" motionPreset="none" a2uiCatalogs={catalogs} middleware={middleware}
    components={{ ChatHeader: Tools }} {...(storage && { sessionStorage: storage })}
    generateTitle={params.has("titles")}
    {...(params.has("suggestions") && { suggestions: ["Kyoto", { label: "Plan a trip", prompt: "Autumn in Nara" }] })} />,
);
