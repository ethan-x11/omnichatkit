"use client";

import Link from "next/link";
import { ArrowLeft, Layers, TrainFront } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { A2UIMessageProcessor, type A2UIRendererToAgentMessage } from "omnichatkit/a2ui";
import { Button, CheckBox, ChoicePicker, DateTimeInput, Slider, TextField } from "omnichatkit/a2ui/catalog-basic";
import { OmniMotionProvider } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import common from "../lab.module.css";
import styles from "./controls.module.css";

const surfaceId = "express";
const name = { "@path": "/name" };
const checks = { "@checks": [{ condition: { "@call": "required", args: { value: name } }, message: "Enter a passenger name" }] };
const action = { functionCall: { "@call": "reserveSeat", args: { trip: { "@path": "/" } } } };
const initial = { name: "Sam Rivera", departure: "2027-01-02T08:40", extras: ["Window"], seats: 2, quiet: false };
const options = ["Window", "Aisle", "Table", "Power outlet"].map(label => ({ label, value: label }));

function createTrip(onMessage: (frame: A2UIRendererToAgentMessage) => void) {
  const processor = new A2UIMessageProcessor({ onMessage });
  processor.process({ version: "1.0", createSurface: {
    surfaceId, dataModel: initial, components: [
      { id: "reserve", component: "Button", child: "label", action },
      { id: "label", component: "Text", text: "Reserve seats" },
    ],
  } });
  const surface = processor.getSurface(surfaceId);
  if (!surface) throw new Error("Could not create reservation");
  const subscribe = (notify: () => void) => surface.model.subscribe("/", notify);
  const read = () => surface.model.read("/") as typeof initial;
  return { processor, subscribe, read };
}

export default function ControlsLab() {
  const [pending, setPending] = useState<string>();
  const [status, setStatus] = useState("Ready to reserve");
  const [{ processor, subscribe, read }] = useState(() => createTrip(frame => {
    if ("callAgentFunction" in frame) {
      setPending(frame.callAgentFunction.functionCallId);
      setStatus("Waiting for a reply");
    } else if ("error" in frame) {
      setPending(undefined);
      setStatus("Reservation failed");
    }
  }));
  const trip = useSyncExternalStore(subscribe, read, read);
  const binding = { processor, surfaceId };

  function reply(approved: boolean) {
    if (!pending) return;
    processor.process({ version: "1.0", agentFunctionResponse: { functionCallId: pending,
      ...(approved ? { value: true } : { error: { code: "FULL", message: "Sold out" } }),
    } });
    setStatus(approved ? "Reservation confirmed" : "Reservation failed");
    setPending(undefined);
  }

  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><Layers size={22} /></span>
          <strong>A2UI lab</strong>
          <Link className={common.back} href="/v2-a2ui-lab"><ArrowLeft size={16} /> Catalog</Link>
        </div>
      </header>
      <main className={common.main}>
        <h1>Interactive controls</h1>
        <p>Basic Catalog · A2UI 1.0</p>
        <OmniMotionProvider instanceId="reservation">
          <ThemeScope className={common.grid + " " + styles.forms}>
            <section className={common.card}>
              <h2><TrainFront size={22} /> Alpine Express</h2>
              <TextField {...binding} {...checks} label="Passenger" value={name} placeholder="Full name" />
              <DateTimeInput {...binding} label="Departure" enableDate enableTime value={{ "@path": "/departure" }} />
              <ChoicePicker {...binding} label="Seat preferences" variant="multipleSelection" displayStyle="chips"
                filterable options={options} value={{ "@path": "/extras" }} />
              <Slider {...binding} label={"Seats · " + trip.seats} min={1} max={6} steps={5} value={{ "@path": "/seats" }} />
              <CheckBox {...binding} label="Quiet coach" value={{ "@path": "/quiet" }} />
              <Button {...binding} disabled={!trip.name.trim()} id="reserve" child="label" action={action} variant="primary"
                renderChild={() => <span>Reserve seats</span>} />
            </section>
            <section className={common.card}>
              <h2>Live surface model</h2>
              <pre>{JSON.stringify(trip, null, 2)}</pre>
              <h2>Simulated agent</h2>
              <output>{!pending && !trip.name.trim() ? "Passenger details incomplete" : status}</output>
              <div className={common.toolbar}>
                {pending ? <>
                  <button onClick={() => { reply(true); }}>Approve</button>
                  <button onClick={() => { reply(false); }}>Reject</button>
                </> : <button onClick={() => {
                  processor.process({ version: "1.0", updateDataModel: { surfaceId, value: {
                    ...initial, name: "Lin Chen", extras: ["Aisle"], seats: 1, quiet: true,
                  } } });
                  setStatus("Passenger details updated");
                }}>Load passenger</button>}
              </div>
            </section>
          </ThemeScope>
        </OmniMotionProvider>
      </main>
    </>
  );
}
