import type { NormalizedStreamEvent, TransportAdapter } from "omnichatkit/core";

export const trains = {
  morning: { name: "Coastal Express", departure: "08:40", arrival: "10:05", platform: 6 },
  evening: { name: "Moonlight Limited", departure: "19:15", arrival: "20:40", platform: 3 },
};

export const reservation = {
  name: "reserveSeats",
  description: "Reserve one to four seats on the selected train",
  requiresApproval: true,
  parameters: {
    type: "object", required: ["seats"], additionalProperties: false,
    properties: { seats: { type: "integer", minimum: 1, maximum: 4 } },
  },
  execute: ({ seats }: { seats?: unknown }) => Number(seats),
};

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function railDemo(train: typeof trains.morning): TransportAdapter {
  return {
    protocol: "custom",
    async *send({ messages, runId, signal }): AsyncGenerator<NormalizedStreamEvent> {
      const last = messages.at(-1);
      if (last?.role === "tool") {
        // The runtime sends the validated result on approval, or a status object on rejection.
        const seats = Number(last.content);
        if (!Number.isInteger(seats) || seats < 1 || seats > 4) {
          yield { type: "text-delta", partId: "reply", delta: "No seats were reserved." };
          return;
        }
        yield { type: "text-delta", partId: "reply", delta: `Reserved **${seats} ${seats === 1 ? "seat" : "seats"}**` };
        await pause(240);
        if (signal?.aborted) return;
        yield { type: "text-delta", partId: "reply", delta: ` on the **${train.departure} ${train.name}**.` };
        yield { type: "a2ui", payload: { version: "1.0", createSurface: {
          surfaceId: runId, components: [
            { id: "root", component: "Button", child: "label", variant: "primary", action: { event: { name: "platform" } } },
            { id: "label", component: "Text", text: "Show platform" },
          ],
        } } };
        return;
      }

      const count = typeof last?.content === "string" ? last.content.match(/\b(\d+)\b/)?.[1] : undefined;
      const seats = Number(count ?? 2);
      if (seats < 1 || seats > 4) {
        yield { type: "text-delta", partId: "reply", delta: "Choose between 1 and 4 seats." };
        return;
      }
      yield { type: "reasoning-delta", delta: `Checking availability on the ${train.name}.` };
      await pause(700);
      if (signal?.aborted) return;
      yield { type: "tool-call", payload: {
        type: "input-available", toolCallId: runId, toolName: reservation.name, input: { seats },
      } };
    },
    async sendProtocolEnvelope(message) {
      if (!("action" in message) || message.action.name !== "platform") return [];
      return [{ version: "1.0", updateComponents: {
        surfaceId: message.action.surfaceId,
        components: [{ id: "root", component: "Text", text: `Platform ${train.platform} · Central Station` }],
      } }];
    },
  };
}
