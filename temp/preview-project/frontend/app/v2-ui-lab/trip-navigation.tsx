import { useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown, Ellipsis, Flag, MapPin, RotateCcw, Route, Search, Star, TrainFront,
} from "lucide-react";
import { Collapsible, Command, DropdownMenu, ScrollArea, Tabs, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import styles from "./navigation.module.css";

const stops = [
  ["Tokyo", "09:00", "Marunouchi Central Exit"],
  ["Shinagawa", "09:07", "Konan Exit"],
  ["Shin-Yokohama", "09:18", "North Exit"],
  ["Nagoya", "10:37", "Taiko-dori Exit"],
  ["Kyoto", "11:08", "Hachijo Exit"],
] as const;
const commands = stops.map(([name, time, exit]) => ({
  value: name, label: name, keywords: [time, exit], icon: <MapPin size={16} />,
}));

export function TripNavigation({ theme }: { theme: Theme }) {
  const [tab, setTab] = useState("route");
  const [station, setStation] = useState<string>("Tokyo");
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  const [name, time, exit] = stops.find(([stop]) => stop === station) ?? stops[0];

  useLayoutEffect(() => {
    const area = viewport.current;
    const selected = area?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!area || !selected || tab !== "route") return;
    area.scrollTop = selected.offsetTop - (area.clientHeight - selected.offsetHeight) / 2;
    if (focusResult.current) selected.focus({ preventScroll: true });
    focusResult.current = false;
  }, [station, tab]);

  function choose(value: string) {
    setStation(value);
    setTab("route");
  }

  return (
    <div className={styles.trip}>
      <div className={styles.scene}><RailScene theme={theme} /></div>
      <div className={styles.heading}>
        <TrainFront size={18} />
        <strong>Tokyo → Kyoto</strong>
        <small>{stops.length} stops</small>
        {saved && <Star size={16} fill="currentColor" aria-label="Saved" />}
        <DropdownMenu asChild trigger={<button type="button" aria-label="Trip menu"><Ellipsis size={19} /></button>}
          items={[
            { value: "save", label: saved ? "Remove from saved" : "Save trip", icon: <Star size={16} /> },
            { value: "end", label: "Jump to Kyoto", icon: <Flag size={16} /> },
            { value: "reset", label: "Reset trip", icon: <RotateCcw size={16} /> },
          ]}
          onSelect={value => {
            if (value === "save") setSaved(!saved);
            if (value === "end") choose("Kyoto");
            if (value === "reset") { choose("Tokyo"); setSaved(false); setExpanded(false); }
          }} />
      </div>
      <Tabs label="Journey" value={tab} onValueChange={setTab} items={[
        { value: "route", title: <><Route size={16} />Route</>, content: (
          <ScrollArea ref={viewport} className={styles.stops} aria-label={"Train stops, " + theme.replace("-", " ")}>
            {stops.map(([stop, arrival]) => (
              <button type="button" className={styles.stop} key={stop} aria-pressed={station === stop}
                onClick={() => choose(stop)}>
                <span aria-hidden="true" />{stop}<time>{arrival}</time>
              </button>
            ))}
          </ScrollArea>
        ) },
        { value: "search", title: <><Search size={16} />Find stop</>, content: (
          <Command className={styles.search} label="Search stations" placeholder="Station, time or exit"
            items={commands} empty="No matching stations" onSelect={value => {
              focusResult.current = true;
              choose(value);
            }} />
        ) },
      ]} />
      <Collapsible trigger={<><MapPin size={16} />{name} station<ChevronDown size={16} /></>}
        className={styles.details} open={expanded} onOpenChange={setExpanded}>
        <div className={styles.exit}>{time} · {exit}</div>
      </Collapsible>
    </div>
  );
}
