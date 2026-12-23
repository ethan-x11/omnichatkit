import { useState } from "react";
import {
  Armchair, ChevronRight, CircleHelp, Clock3, MapPinned, PanelBottom, PanelRight,
  PanelsTopLeft, SquareMousePointer, Ticket, TrainFront,
} from "lucide-react";
import { Button, Dialog, Drawer, Popover, Sheet, Tooltip, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import styles from "./overlays.module.css";

const tools = {
  Dialog: [PanelsTopLeft, "View ticket"],
  Sheet: [PanelRight, "Journey details"],
  Drawer: [PanelBottom, "Choose a seat"],
  Popover: [SquareMousePointer, "Platform info"],
  Tooltip: [CircleHelp, "Luggage policy"],
} as const;

function trigger(name: keyof typeof tools) {
  const [Icon, label] = tools[name];
  return (
    <button type="button" className={styles.row}>
      <span><Icon size={18} /></span>
      <strong>{name}</strong>
      <small>{label}</small>
      <ChevronRight size={15} />
    </button>
  );
}

export function TripOverlays({ theme }: { theme: Theme }) {
  const [ticket, setTicket] = useState(false);
  const [details, setDetails] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [seat, setSeat] = useState("12A");

  return (
    <div className={styles.tools}>
      <div className={styles.scene}><RailScene theme={theme} /></div>
      <div className={styles.route}><TrainFront size={18} />Tokyo → Kyoto<span>Seat {seat}</span></div>
      <Dialog asChild trigger={trigger("Dialog")} title="Your ticket" open={ticket} onOpenChange={setTicket}>
        <div className={styles.scene}><RailScene theme={theme} /></div>
        <div className={styles.route}><Ticket size={18} />Tokyo → Kyoto<span>Seat {seat}</span></div>
        <div className={styles.info}>09:00 – 11:08 · Platform 6 · Car 2</div>
        <Button onClick={() => setTicket(false)}>Done</Button>
      </Dialog>
      <Sheet asChild trigger={trigger("Sheet")} title="Journey details" open={details} onOpenChange={setDetails}>
        <div className={styles.scene}><RailScene theme={theme} /></div>
        <div className={styles.route}><Clock3 size={18} />2 hours 8 minutes</div>
        <ol className={styles.stops}>
          <li>Tokyo <time>09:00</time></li>
          <li>Shinagawa <time>09:07</time></li>
          <li>Shin-Yokohama <time>09:18</time></li>
          <li>Nagoya <time>10:37</time></li>
          <li>Kyoto <time>11:08</time></li>
        </ol>
        <Button onClick={() => setDetails(false)}>Back to trip</Button>
      </Sheet>
      <Drawer asChild trigger={trigger("Drawer")} title="Choose a seat" description="Car 2 · Select a seat to update this preview."
        open={drawer} onOpenChange={setDrawer}>
        <div className={styles.seats}>
          {["12A", "12B", "12C", "12D", "13A", "13B", "13C", "13D"].map(value => (
            <Button key={value} variant={seat === value ? "primary" : "outline"} aria-pressed={seat === value}
              onClick={() => { setSeat(value); setDrawer(false); }}>
              <Armchair size={20} />{value}
            </Button>
          ))}
        </div>
      </Drawer>
      <Popover asChild trigger={trigger("Popover")} title="Platform 6">
        <div className={styles.platform}><MapPinned size={20} />Use the central gate and follow the signs for tracks 5 and 6.</div>
      </Popover>
      <Tooltip asChild trigger={trigger("Tooltip")}>Keep small bags on the overhead rack. Reserve space for large bags.</Tooltip>
    </div>
  );
}
