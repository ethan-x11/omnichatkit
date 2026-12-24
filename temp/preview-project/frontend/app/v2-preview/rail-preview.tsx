import { Button as BaseButton } from "@base-ui/react/button";
import {
  ArrowRight, Columns2, MessageCircle, MoonStar, PanelBottom, PanelRight,
  PanelsTopLeft, Rows2, Sun, TrainFront,
} from "lucide-react";
import { useId, useState } from "react";
import { OmniChat, useToolAction, type ChatDisplayMode, type OmniChatSlotComponents } from "omnichatkit";
import { Button, Textarea } from "omnichatkit/ui";
import { railDemo, reservation, trains } from "./rail-demo";
import styles from "./rail-preview.module.css";

const modes = [
  ["embedded", "Embedded", PanelsTopLeft], ["floating", "Floating", MessageCircle],
  ["drawer", "Drawer", PanelBottom], ["sheet", "Sheet", PanelRight],
  ["inline-drawer", "Inline drawer", Rows2], ["inline-sheet", "Inline sheet", Columns2],
] as const;

type Service = keyof typeof trains;

function Coast({ night }: { night: boolean }) {
  const sky = useId();
  return <svg className={styles.art} viewBox="0 0 480 148" aria-hidden="true">
    <defs>
      <linearGradient id={sky} x2="0" y2="1">
        <stop stopColor={night ? "#263771" : "#90d6ed"} />
        <stop offset="1" stopColor={night ? "#bc88bc" : "#ffe6bc"} />
      </linearGradient>
    </defs>
    <path fill={`url(#${sky})`} d="M0 0h480v148H0z" />
    <circle cx="353" cy="49" r="26" fill={night ? "#fff4db" : "#fff8cd"} />
    {night ? <path stroke="white" strokeWidth="2" strokeLinecap="round"
      d="M70 35h.1M120 18h.1M165 30h.1M251 14h.1M286 44h.1M393 23h.1M429 36h.1" /> :
      <path stroke="#426685" fill="none" strokeWidth="1.6" d="M222 31q5 0 7 4q3-5 8-5m-37 12q4 0 6 3q2-4 6-4" />}
    <path fill={night ? "#625892" : "#84b4c7"} d="M0 57L66 27l99 42 64-21 67 30 110-11 74-30v80H0z" />
    <path fill={night ? "#363e75" : "#428599"} d="M0 34l142 50 58-13 74 17 94-8 112-32v64H0z" />
    <path fill={night ? "#54679c" : "#75c6cf"} d="M0 89h480v59H0z" />
    <path stroke="#fff4cc" strokeWidth="2" opacity=".66" d="M333 94h40m-48 7h44m-30 8h45m-69 9h48m-26 11h52m-78 12h65" />
    <g stroke="#1e3454" strokeWidth="6" fill="none">
      <path d="M0 88h480" />
      {[63, 127, 191, 255, 319, 383].map(x => <path key={x} d={`M${x} 148v-30a32 27 0 0 1 64 0v30`} />)}
    </g>
    <path fill="#faf5e8" d="M101 85V66h183q17 0 32 19z" />
    <path stroke="#ed724b" strokeWidth="4" d="M101 82h210" />
    <path stroke={night ? "#ffbd67" : "#304f6a"} strokeWidth="6" strokeDasharray="10 4" d="M107 73h164" />
    <path fill="#263751" d="M281 69h16l9 7h-25zM157 66h3v19h-3zm61 0h3v19h-3z" />
    <path fill={night ? "#172744" : "#185768"} d="M0 74Q41 80 65 96l87 52H0zm480 1-61 28-44 45h105z" />
  </svg>;
}

function Journey({ service }: { service: Service }) {
  const train = trains[service];
  return <div className={styles.journey}>
    <Coast night={service === "evening"} />
    <div className={styles.route}>
      <div>Central<strong>{train.departure}</strong></div>
      <div><ArrowRight size={18} aria-hidden />1 h 25 min</div>
      <div>Bay Point<strong>{train.arrival}</strong></div>
    </div>
  </div>;
}

function Header({ service }: { service: Service }) {
  useToolAction(reservation);
  const Icon = service === "morning" ? Sun : MoonStar;
  return <div className={styles.heading}>
    <Icon aria-hidden size={19} /><strong>{trains[service].name}</strong>
    <span>{service === "morning" ? "Morning" : "Evening"}</span>
  </div>;
}

function PanelWelcome() {
  return <div className={styles.welcome}>
    <TrainFront aria-hidden size={26} />
    <strong>How many seats?</strong>
    <span>Choose 1–4 seats for the {trains.morning.departure} train to Bay Point.</span>
  </div>;
}

function RailChat({ service, mode }: { service: Service; mode: ChatDisplayMode }) {
  const [transport] = useState(() => railDemo(trains[service]));
  const [slots] = useState<Partial<OmniChatSlotComponents>>(() => ({
    ChatHeader: () => <Header service={service} />,
    EmptyState: () => <Journey service={service} />,
    ComposerInput: props => <Textarea {...props} placeholder="Try “Reserve 2 seats”" />,
  }));
  const title = trains[service].name;
  return <section aria-label={title} className={styles.stage}>
    <OmniChat display={mode} title={title} theme={service === "morning" ? "light" : "dark"}
      transport={transport} components={mode === "embedded" ? slots : { ...slots, EmptyState: PanelWelcome }}
      toolCallConfig={{ defaults: { defaultExpanded: false } }}
      host={<Journey service={service} />}
      trigger={<BaseButton aria-label={`Open ${title}`}><MessageCircle size={19} aria-hidden />
        {mode !== "floating" && "Open chat"}</BaseButton>} />
  </section>;
}

export function RailPreview() {
  const [mode, setMode] = useState<ChatDisplayMode>("embedded");
  return <div className={styles.showcase}>
    <h1><TrainFront aria-hidden />Coastal rail reservations</h1>
    <p>Ask for 1–4 seats, review the request and check the platform. All bookings are simulated.</p>
    <div className={styles.modes} role="group" aria-label="Chat layout">
      {modes.map(([value, label, Icon]) => <Button key={value} asChild variant="borderless">
        <BaseButton aria-pressed={mode === value} onClick={() => setMode(value)}>
          <Icon size={16} aria-hidden />{label}
        </BaseButton>
      </Button>)}
    </div>
    <div className={styles.chats}>
      <RailChat service="morning" mode={mode} />
      <div hidden={mode !== "embedded"}><RailChat service="evening" mode="embedded" /></div>
    </div>
  </div>;
}
