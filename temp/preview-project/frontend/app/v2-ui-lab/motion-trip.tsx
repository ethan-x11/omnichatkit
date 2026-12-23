import { useState } from "react";
import { ArrowRight, RotateCcw, TrainFront } from "lucide-react";
import { div as MotionDiv } from "motion/react-m";
import { OmniMotionProvider, useOmniMotion } from "omnichatkit/motion";
import { Button, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import styles from "./motion.module.css";

const stops = [
  { name: "Tokyo", time: "09:00" },
  { name: "Nagoya", time: "10:37" },
  { name: "Kyoto", time: "11:08" },
];

function Journey({ theme }: { theme: Theme }) {
  const { instanceId, reducedMotion } = useOmniMotion();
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
            transition={{ duration: reducedMotion ? 0 : 0.6, ease: "easeInOut" }}>
            <TrainFront size={17} />
          </MotionDiv>
        </div>
        <ol>
          {stops.map((item, i) => (
            <li key={item.name} aria-current={index === i ? "step" : undefined}>{item.name}</li>
          ))}
        </ol>
      </div>
      <div className={styles.footer}>
        <span>{reducedMotion ? "Reduced motion" : "Standard motion"}</span>
        <Button onClick={() => setIndex(last ? 0 : index + 1)}>
          {last ? <>Restart <RotateCcw size={15} /></> : <>Next stop <ArrowRight size={15} /></>}
        </Button>
      </div>
    </div>
  );
}

export default function MotionTrip({ theme }: { theme: Theme }) {
  return (
    <OmniMotionProvider instanceId={`rail-${theme}`}>
      <Journey theme={theme} />
    </OmniMotionProvider>
  );
}
