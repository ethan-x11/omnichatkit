// Edit the companion's suggestions here. Tests check that every link still resolves.
export type Tip = { title: string; text: string; links?: [label: string, href: string][] };

const guide = (slug: string) => "/docs/" + slug;
const start = guide("01-getting-started"), layouts = guide("02-layouts-and-theming"), sessions = guide("03-sessions-and-models"),
  tools = guide("04-tools-and-approvals"), surfaces = guide("05-a2ui-surfaces"), custom = guide("06-customization-and-headless"),
  adapters = guide("07-adapters"), server = guide("08-server-and-macros"), fixes = guide("09-troubleshooting"),
  components = guide("10-chat-components"), hooks = guide("11-hooks"), primitives = guide("12-ui-primitives"),
  motion = guide("13-motion"), catalog = guide("14-a2ui-basic-catalog"), engine = guide("15-core-and-a2ui-engine"), setup = guide("demo-setup");

const pages: Record<string, Tip[]> = {
  "/": [
    { title: "Shall we build one?", text: "You can mount a complete chat with one component and one adapter.", links: [["Start a chat", start + "#start-a-chat"]] },
    { title: "Go on, order a coffee", text: "The sample cards on this page really work. Add one to the cart, then check out. Nobody gets charged.", links: [["See more examples", "/explorer/examples/coffee-order"]] },
    { title: "Come and play", text: "The playground streams replies, draws forms and asks before it books anything.", links: [["Open the playground", "/demo"]] },
  ],
  "/docs": [
    { title: "New here?", text: "Read Getting started first. It takes you from install to a streaming chat.", links: [["Getting started", start]] },
    { title: "Already have a backend?", text: "Pick the adapter that speaks its protocol: AG-UI, A2A, MCP or Classic.", links: [["Compare adapters", adapters]] },
    { title: "Something not working?", text: "The troubleshooting table lists common problems with a likely fix for each.", links: [["Common issues", fixes + "#common-issues-and-fixes"]] },
  ],
  "/explorer": [
    { title: "Looking for a name?", text: "Search covers every export and every example, so part of a name is enough." },
    { title: "See it before you use it", text: "Pick a Basic Catalog example from the list to try it live and read its JSON.", links: [["Try the flight card", "/explorer/examples/flight-status"]] },
    { title: "Working on the server?", text: "Import core, adapters and server helpers from their own entry points to keep React out.", links: [["Entry points", start + "#entry-points"]] },
  ],
  "/explorer/examples": [
    { title: "It is all JSON", text: "The card and the source below it are the same thing. An agent only sends the messages.", links: [["How surfaces work", surfaces + "#render-a2ui-surfaces"]] },
    { title: "Poke at it", text: "Buttons and fields work with sample data. Use Reset preview to start over." },
    { title: "Need your own component?", text: "Register a custom catalog and agents can use your components too.", links: [["Add a catalog", surfaces + "#add-a-custom-catalog"]] },
  ],
  "/demo": [
    { title: "Try saying no", text: "Choose Approval, then reject or edit the booking. The agent hears about it either way.", links: [["How approvals work", tools + "#run-tools-and-ask-for-approval"]] },
    { title: "Change your mind", text: "Edit a message or regenerate a reply. The old answer stays on its own branch.", links: [["Start a chat", start + "#start-a-chat"]] },
    { title: "Look under the hood", text: "Layout Settings shows the surface data and stream events, and lets you switch layouts.", links: [["Choose a layout", layouts + "#choose-a-layout"]] },
    { title: "Want real answers?", text: "Run the demo on your machine and use your own model.", links: [["Setup guide", setup + "#start-the-agents"]] },
  ],
  [setup]: [
    { title: "Two terminals", text: "Run the website in one and the agents in another. The website alone still plays every guided example.", links: [["Start the agents", "#start-the-agents"]] },
    { title: "No API key?", text: "Ollama and LM Studio both run models on your own machine.", links: [["Connect a model", "#connect-a-model"]] },
  ],
  [start]: [
    { title: "One easy mistake", text: "Create the transport outside your component. Inside, every render replaces it and resets the stream.", links: [["Start a chat", "#start-a-chat"]] },
    { title: "Missing styles?", text: "Import omnichatkit/styles.css once, in your app entry point.", links: [["Before you start", "#before-you-start"]] },
  ],
  [layouts]: [
    { title: "Chat growing too tall?", text: "Give an embedded chat a parent with a fixed height so its messages scroll inside.", links: [["Choose a layout", "#choose-a-layout"]] },
    { title: "Try them side by side", text: "Layout Settings in the playground switches between all six layouts.", links: [["Open the playground", "/demo"]] },
  ],
  [sessions]: [
    { title: "Nothing is saved yet", text: "A chat forgets everything by default. Set sessionStorage to keep its sessions.", links: [["Save sessions", "#save-sessions"]] },
    { title: "No attachment button?", text: "Set acceptedFileTypes and choose a model whose modalities match.", links: [["Accept attachments", "#accept-attachments"]] },
  ],
  [tools]: [
    { title: "Ask first", text: "Add requiresApproval to anything that spends money, sends data or cannot be undone." },
    { title: "See one in action", text: "Choose Approval in the playground to review a booking before it runs.", links: [["Open the playground", "/demo"]] },
  ],
  [surfaces]: [
    { title: "Blank surface?", text: "It needs a component with the ID root, and its version must be \"1.0\".", links: [["More fixes", fixes + "#common-issues-and-fixes"]] },
    { title: "Rather see one?", text: "Every example in the explorer shows the card next to its messages.", links: [["Browse examples", "/explorer/examples/coffee-order"]] },
  ],
  [custom]: [
    { title: "Start small", text: "Replace a single part with the components prop before you go fully headless.", links: [["Replace parts", "#replace-parts-of-the-chat"]] },
    { title: "Keep slots still", text: "Define slot components outside render. A new function each time makes React remount them." },
  ],
  [adapters]: [
    { title: "Not sure which one?", text: "The playground uses AG-UI, and so do most examples in these guides.", links: [["AG-UI", "#ag-ui"]] },
    { title: "Slow agent?", text: "Adapters wait 30 seconds for the next chunk. Raise timeouts, or send a comment line to keep the stream open." },
  ],
  [server]: [
    { title: "Keep keys out of the browser", text: "Add your API key in resolveUpstream. It stays on the server.", links: [["Server configuration", "#server-configuration"]] },
  ],
  [fixes]: [
    { title: "Reply arrives in one lump?", text: "A proxy is probably buffering. Turn off buffering and compression for that route.", links: [["Common issues", "#common-issues-and-fixes"]] },
  ],
  [components]: [
    { title: "Just want it to work?", text: "OmniChat brings its own providers. The other components need OmniChatProvider above them.", links: [["OmniChat", "#omnichat"], ["OmniChatProvider", "#omnichatprovider"]] },
  ],
  [hooks]: [
    { title: "Hook throwing an error?", text: "Call it below OmniChatProvider, not in the component that renders the provider.", links: [["All hooks", "#hooks"]] },
  ],
  [primitives]: [
    { title: "Using these on their own?", text: "Wrap them in ThemeScope to get their styles. Inside a chat that is already done.", links: [["ThemeScope", "#themescope"]] },
  ],
  [motion]: [
    { title: "Too bouncy?", text: "The minimal preset only fades, and none turns motion off.", links: [["Presets", "#omnimotionprovider"]] },
  ],
  [catalog]: [
    { title: "Already registered", text: "Agents can use all 18 of these components without any setup." },
    { title: "See them for real", text: "The explorer renders live examples built from this catalog.", links: [["Browse examples", "/explorer/examples/flight-status"]] },
  ],
  [engine]: [
    { title: "No React? No problem", text: "The A2UI engine and core run on a server, at the edge or beside another framework.", links: [["A2UI engine", "#a2ui-engine"]] },
  ],
};

// Shown first while someone reads the matching section.
const headings: Record<string, Tip> = {
  [setup + "#connect-a-model"]: { title: "Load it first", text: "The first reply is much quicker if the model is already loaded." },
  [start + "#choose-streaming-or-complete-replies"]: { title: "Which one?", text: "Streaming suits long answers because people can read along and stop early.", links: [["AG-UI events", adapters + "#ag-ui"]] },
  [layouts + "#theming"]: { title: "Two chats, two looks", text: "Themes stay inside each chat, so they never touch the rest of your page.", links: [["ThemeScope", primitives + "#themescope"]] },
  [sessions + "#save-sessions"]: { title: "Two tabs open?", text: "Send an ETag and reject stale writes with a 412. The chat then asks which version to keep." },
  [sessions + "#add-voice-input"]: { title: "Say it out loud", text: "The voice button also works on its own, outside the composer.", links: [["VoiceInput", primitives + "#voiceinput"]] },
  [surfaces + "#limit-links-and-media"]: { title: "Good place to be strict", text: "Cards can open any web link by default. Set urlPolicy to allow only the hosts you trust." },
  [custom + "#mask-saved-text"]: { title: "Worth doing early", text: "Mask private text before it is saved. It is much harder to remove later." },
  [server + "#server-configuration"]: { title: "Getting a 503?", text: "backendUrl is missing. Check the environment variable on the server.", links: [["More fixes", fixes + "#common-issues-and-fixes"]] },
};

export function tipsFor(path: string, section = ""): Tip[] {
  const known = pages[path]
    ?? (path.startsWith("/explorer/examples/") ? pages["/explorer/examples"] : path.startsWith("/explorer") ? pages["/explorer"] : pages["/docs"]);
  const local = headings[path + "#" + section];
  return local ? [local, ...known] : known;
}

export const everyTip = () => [
  ...Object.entries(pages).flatMap(([path, tips]) => tips.map(tip => ({ path, tip }))),
  ...Object.entries(headings).map(([path, tip]) => ({ path, tip })),
];
