"use client";

import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { SurfaceDataModel } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const initial = { trip: { city: "Kyoto", day: 1 } };
const paths = ["/", "/trip", "/trip/city", "/trip/day"];

function TripSurface({ name }: { name: string }) {
  const [model] = useState(() => new SurfaceDataModel(initial));
  const [counts, setCounts] = useState(() => paths.map(() => 0));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const stops = paths.map((path, index) => model.subscribe(path, () => {
      setCounts(previous => previous.map((count, i) => i === index ? count + 1 : count));
    }));
    setReady(true);
    return () => stops.forEach(stop => stop());
  }, [model]);

  const city = String(model.read("/trip/city"));
  const day = Number(model.read("/trip/day"));
  const nextCity = city === "Kyoto" ? "Osaka" : "Kyoto";
  return (
    <div role="group" aria-label={name} className={styles.sample}>
      <div aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{name}</strong>
          <code>{city} · Day {day}</code>
        </div>
        <dl>{paths.map((path, i) => (
          <div key={path}><dt>{path}</dt><dd>{counts[i]}</dd></div>
        ))}</dl>
      </div>
      <div className={styles.action}>
        <button disabled={!ready} onClick={() => model.update({ path: "/trip/city", value: nextCity })}>Change city</button>
        <button disabled={!ready} onClick={() => model.update({ path: "/trip", value: { city: nextCity, day: day + 1 } })}>
          Replace trip
        </button>
      </div>
    </div>
  );
}

export function SurfaceProbe() {
  return (
    <section className={styles.stores} aria-labelledby="surface-title">
      <h2 id="surface-title"><Layers size={21} /> Surface subscriptions</h2>
      <p>Each counter tracks notifications for one path. Change a city or replace a trip and compare the two surfaces.</p>
      <div className={styles.columns}>
        <TripSurface name="Surface A" />
        <TripSurface name="Surface B" />
      </div>
    </section>
  );
}
