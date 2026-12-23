"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { A2UIMessageProcessor, type A2UIAgentToRendererMessage, type A2UIRendererToAgentMessage } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const surfaceId = "trip";
const catalogId = "travel";

export function RoutingProbe() {
  const [processor, setProcessor] = useState<A2UIMessageProcessor>();
  const [status, setStatus] = useState("Ready");
  const [callId, setCallId] = useState("");
  const [pending, setPending] = useState(false);
  const [trace, setTrace] = useState<A2UIRendererToAgentMessage | A2UIAgentToRendererMessage>();

  useEffect(() => {
    const runtime = new A2UIMessageProcessor({
      resolveFunction(catalog, name) {
        if (catalog !== catalogId) return;
        if (name === "localOnly") return { allowedCallers: "rendererOnly", execute: () => "Local" };
        if (name === "label") return {
          allowedCallers: "agentOnly",
          execute: (args, ctx) => ctx.formatString(typeof args.text === "string" ? args.text : ""),
        };
      },
      onMessage(message) {
        setTrace(message);
        if ("callAgentFunction" in message) {
          setCallId(message.callAgentFunction.functionCallId);
          setPending(true);
          setStatus("Waiting for agent");
        } else if ("rendererFunctionResponse" in message) {
          const reply = message.rendererFunctionResponse;
          setCallId(reply.functionCallId);
          setStatus("error" in reply ? reply.error.code : "Renderer replied · " + String(reply.value));
        } else if ("error" in message) {
          setPending(false);
          setStatus(message.error.code + " · " + message.error.message);
        }
      },
    });
    runtime.process({ version: "1.0", createSurface: { surfaceId, catalogId, dataModel: { city: "Kyoto" } } });
    setProcessor(runtime);
    return () => runtime.dispose();
  }, []);

  async function ask() {
    try {
      const fare = await processor?.bind(surfaceId, "number", {
        "@call": "fare", args: { city: { "@path": "/city" } },
      });
      if (fare != null) setStatus("Fare received · $" + fare);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setStatus("Request failed");
    } finally {
      setPending(false);
    }
  }

  function reply(success: boolean) {
    const response: A2UIAgentToRendererMessage = { version: "1.0", agentFunctionResponse: {
      functionCallId: callId, ...(success ? { value: 125 } : { error: { code: "UNAVAILABLE", message: "Fare unavailable" } }),
    } };
    if (processor?.process(response)) setTrace(response);
  }

  function render(restricted: boolean) {
    processor?.process({ version: "1.0", callRendererFunction: {
      surfaceId, functionCallId: "trip-preview",
      callFunction: { catalogId, "@call": "label", args: { text: restricted ? "${localOnly()}" : "${/city}" } },
    } });
  }

  return (
    <section className={styles.stores} aria-labelledby="routing-title">
      <h2 id="routing-title"><ArrowLeftRight size={21} /> Function routing</h2>
      <p>Answer a fare request as the agent, or ask the renderer for a city label. The restricted example calls a local-only function inside the label.</p>
      <div className={styles.sample}>
        <output className={styles.toolHeader}><strong>{status}</strong></output>
        {trace && <>
          <p>Call ID <code className={styles.callId}>{callId}</code></p>
          <pre className={styles.message}>{JSON.stringify(trace, null, 2)}</pre>
        </>}
      </div>
      <div className={styles.action}>
        {pending ? <>
          <button onClick={() => reply(true)}>Reply $125</button>
          <button onClick={() => reply(false)}>Reject request</button>
        </> : <>
          <button disabled={!processor} onClick={ask}>Ask for fare</button>
          <button disabled={!processor} onClick={() => render(false)}>Call renderer</button>
          <button disabled={!processor} onClick={() => render(true)}>Try restricted call</button>
        </>}
      </div>
    </section>
  );
}
