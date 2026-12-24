import { createOmniChatHandler, MacroExpander } from "omnichatkit/server";

export default {
  fetch(request, env) {
    return createOmniChatHandler({
      backendUrl: env.BACKEND,
      basePath: "/api/v1-chat",
      macroExpander: () => new MacroExpander([{
        name: "Platform",
        properties: { number: { type: "integer" } },
        required: ["number"],
        validate: call => Number.isInteger(call.number),
        expand: ({ id, number }) => [
          { id, component: "Card", child: id + "_label" },
          { id: id + "_label", component: "Text", text: "Platform " + number },
        ],
      }]),
    })(request);
  },
};
