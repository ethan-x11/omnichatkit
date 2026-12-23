import { useEffect, useState } from "react";
import { Pause, Play, Radio, RotateCcw } from "lucide-react";
import { AutoScroll, RunningStatus } from "omnichatkit/motion";
import type { Theme } from "omnichatkit/ui";
import styles from "./motion.module.css";

const updates = [
  ["08:30", "Ticket confirmed for Kyoto."],
  ["08:36", "Your seat is 12A in car 4."],
  ["08:41", "Boarding opens in ten minutes."],
  ["08:49", "Platform 6 is ready."],
  ["08:51", "Boarding has started."],
  ["08:57", "Doors close in two minutes."],
  ["09:00", "Departed Tokyo on time."],
  ["09:07", "Next stop, Shinagawa."],
  ["09:18", "Approaching Shin-Yokohama."],
  ["09:25", "The quiet car is now open."],
  ["09:42", "Mount Fuji is on your right."],
  ["09:58", "Passing the tea fields of Shizuoka."],
  ["10:14", "Crossing the Tenryu River."],
  ["10:30", "Nagoya is seven minutes away."],
  ["10:37", "Arrived at Nagoya."],
  ["10:40", "Next stop, Kyoto."],
  ["10:52", "Kyoto station map is available."],
  ["11:03", "Please check your belongings."],
  ["11:08", "Welcome to Kyoto."],
];
const initial = 7;

export function MotionUpdates({ theme }: { theme: Theme }) {
  const [count, setCount] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const complete = count === updates.length;
  const running = playing && !complete;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setCount(n => Math.min(n + 1, updates.length)), 900);
    return () => clearInterval(timer);
  }, [running]);

  return (
    <div className={styles.updates}>
      <div className={styles.updateHeader}>
        <strong><Radio size={17} />Trip updates</strong>
        <button type="button" onClick={() => {
          if (complete) setCount(initial);
          setPlaying(!running);
        }}>
          {complete ? <><RotateCcw size={14} />Replay</> : running
            ? <><Pause size={14} />Pause</> : <><Play size={14} />{count === initial ? "Start stream" : "Resume"}</>}
        </button>
      </div>
      <AutoScroll className={styles.feed} aria-label={`Trip updates, ${theme}`}>
        <ol>
          {updates.slice(0, count).map(([time, text]) => (
            <li key={time}><time>{time}</time><span>{text}</span></li>
          ))}
        </ol>
      </AutoScroll>
      <div className={styles.hint}>
        {running ? <RunningStatus /> : complete
          ? <span role="status">Trip complete</span>
          : "Scroll up to pause following new updates."}
      </div>
    </div>
  );
}
