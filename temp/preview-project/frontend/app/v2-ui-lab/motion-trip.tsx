import { useState } from "react";
import { ArrowRight, ChevronDown, RotateCcw, TrainFront } from "lucide-react";
import { button as MotionButton, div as MotionDiv, span as MotionSpan } from "motion/react-m";
import { MotionAccordion, OmniMotionProvider, useOmniMotion, type MotionPreset } from "omnichatkit/motion";
import { Button, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import { MotionUpdates } from "./motion-updates";
import styles from "./motion.module.css";

const stops = [
  { name: "Tokyo", time: "09:00", note: "Board at platform 6. Your window seat is 12A in car 4." },
  { name: "Nagoya", time: "10:37", note: "Stay on board for Kyoto. Your next stop is 31 minutes away." },
  { name: "Kyoto", time: "11:08", note: "Leave the train here. Follow the signs for the Hachijo exit." },
];

function Journey({ theme }: { theme: Theme }) {
  const { instanceId, reducedMotion, tokens } = useOmniMotion();
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const last = index === stops.length - 1;
  const stop = stops[index];

  return (
    <div className={styles.trip} data-instance={instanceId}>
      <div className={styles.scene}><RailScene theme={theme} /></div>
      <div className={styles.summary} role="status">
        <strong>{stop.name}</strong>
        <span>{stop.time}</span>
      </div>
      <div className={styles.route}>
        <div className={styles.track} aria-hidden="true">
          {stops.map(item => <span key={item.name} />)}
          <MotionDiv className={styles.marker} initial={false}
            animate={{ x: (index / (stops.length - 1)) * 100 + "%" }}
            transition={tokens.tab.transition}>
            <TrainFront size={17} />
          </MotionDiv>
        </div>
        <ol>
          {stops.map((item, i) => (
            <li key={item.name} aria-current={index === i ? "step" : undefined}>{item.name}</li>
          ))}
        </ol>
      </div>
      <button className={styles.details} type="button" aria-controls={instanceId}
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        Stop details
        <MotionSpan initial={false} animate={{ rotate: expanded ? 180 : 0 }} transition={tokens.tab.transition}>
          <ChevronDown size={17} />
        </MotionSpan>
        <span className={styles.ring} aria-hidden="true" style={{ transition: tokens.focus }} />
      </button>
      <MotionAccordion id={instanceId} open={expanded}>
        <div className={styles.note}>{stop.note}</div>
      </MotionAccordion>
      <div className={styles.footer}>
        <span>{reducedMotion ? "Reduced motion" : "Standard motion"}</span>
        <Button asChild>
          <MotionButton type="button" {...tokens.press} onClick={() => setIndex(last ? 0 : index + 1)}>
            {last ? "Restart" : "Next stop"}
            <MotionSpan key={index} {...tokens.morph}>
              {last ? <RotateCcw size={15} /> : <ArrowRight size={15} />}
            </MotionSpan>
          </MotionButton>
        </Button>
      </div>
    </div>
  );
}

export default function MotionTrip({ theme }: { theme: Theme }) {
  const [preset, setPreset] = useState<MotionPreset>("fluid");
  return (
    <OmniMotionProvider instanceId={`rail-${theme}`} preset={preset}>
      <div className={styles.presets} role="group" aria-label="Motion preset">
        {(["fluid", "snappy", "minimal", "none"] as const).map(name => (
          <button key={name} type="button" aria-pressed={preset === name}
            onClick={() => setPreset(name)}>{name}</button>
        ))}
      </div>
      <Journey theme={theme} />
      <MotionUpdates theme={theme} />
    </OmniMotionProvider>
  );
}
