import { useId, useState } from "react";
import { Check, RotateCcw, TrainFront } from "lucide-react";
import { Button, Checkbox, Input, Select, Slider, Switch, Textarea, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import styles from "./lab.module.css";

export function TripPreferences({ theme }: { theme: Theme }) {
  const id = useId();
  const [minutes, setMinutes] = useState(30);
  const [alerts, setAlerts] = useState(true);
  const [applied, setApplied] = useState(false);

  return (
    <form className={styles.preferences} aria-label={"Trip preferences, " + theme.replace("-", " ")}
      onChange={() => setApplied(false)}
      onReset={() => { setMinutes(30); setAlerts(true); setApplied(false); }}
      onSubmit={event => { event.preventDefault(); setApplied(true); }}>
      <div className={styles.destination}>
        <div><RailScene theme={theme} /></div>
        <div>
          <strong>Tokyo → Kyoto</strong>
          <span><TrainFront size={14} /> 09:00 – 11:08</span>
        </div>
      </div>
      <div>
        <label htmlFor={id + "-name"}>Passenger name</label>
        <Input id={id + "-name"} name="passenger" defaultValue="Aiko Tanaka" required maxLength={80} autoComplete="off" />
      </div>
      <div>
        <label htmlFor={id + "-seat"}>Seat preference</label>
        <Select id={id + "-seat"} name="seat">
          <option>Window</option>
          <option>Aisle</option>
          <option>No preference</option>
        </Select>
      </div>
      <div>
        <label htmlFor={id + "-notes"}>Travel notes</label>
        <Textarea id={id + "-notes"} name="notes" rows={2} maxLength={300} placeholder="Add a request…" />
      </div>
      <div className={styles.toggle}>
        <label htmlFor={id + "-alerts"}>Departure reminder</label>
        <Switch id={id + "-alerts"} name="alerts" checked={alerts} onChange={event => setAlerts(event.target.checked)} />
      </div>
      <div className={styles.minutes}>
        <label htmlFor={id + "-minutes"}>Remind me</label>
        <span>{alerts ? minutes + " min before" : "Off"}</span>
        <Slider id={id + "-minutes"} name="minutes" min={5} max={60} step={5} disabled={!alerts}
          value={minutes} aria-valuetext={minutes + " minutes before departure"}
          onChange={event => setMinutes(event.target.valueAsNumber)} />
      </div>
      <div className={styles.bag}>
        <Checkbox id={id + "-bag"} name="bag" />
        <label htmlFor={id + "-bag"}>Reserve luggage space</label>
      </div>
      <div className={styles.actions}>
        <Button type="reset" variant="outline" aria-label="Reset preferences" title="Reset preferences"><RotateCcw size={17} /></Button>
        <Button type="submit">
          <Check size={17} /><span aria-live="polite">{applied ? "Preferences applied" : "Apply preferences"}</span>
        </Button>
      </div>
    </form>
  );
}
