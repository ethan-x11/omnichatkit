import { useRef, useState } from "react";
import { Bell, CircleCheck, Info, PanelsTopLeft, TrainFront } from "lucide-react";
import {
  Alert, Avatar, AvatarFallback, Badge, Button, Card, Separator, Skeleton, Toast, type Theme,
} from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import styles from "./updates.module.css";

export function TripUpdates({ theme }: { theme: Theme }) {
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const toast = useRef<HTMLDivElement>(null);

  return (
    <div className={styles.updates}>
      <div className={styles.board} aria-busy={loading}>
        <Card className={styles.trip}>
          <RailScene theme={theme} />
          <div className={styles.body}>
            <div className={styles.passenger}>
              <Avatar aria-hidden="true"><AvatarFallback>AT</AvatarFallback></Avatar>
              <strong>Aiko Tanaka</strong>
              <Badge variant="success"><CircleCheck size={13} />On time</Badge>
            </div>
            <Separator />
            <div className={styles.journey}>
              <TrainFront size={20} />
              <strong>Tokyo → Kyoto</strong>
              <span>09:00</span>
            </div>
            <Card className={styles.seat}>
              <div>Platform<strong>6</strong></div>
              <Separator orientation="vertical" />
              <div>Car<strong>2</strong></div>
              <Separator orientation="vertical" />
              <div>Seat<strong>12A</strong></div>
            </Card>
          </div>
        </Card>
        {loading && (
          <div className={styles.placeholder} aria-hidden="true">
            <Skeleton className={styles.cover} />
            <div className={styles.passenger}>
              <Skeleton className={styles.circle} />
              <Skeleton className={styles.name} />
            </div>
            <Skeleton />
            <Skeleton className={styles.block} />
          </div>
        )}
      </div>
      <Alert className={styles.alert} role="note" variant="warning">
        <Info size={18} />
        <div><strong>Platform change</strong>Board at platform 6 instead of 4.</div>
      </Alert>
      <div className={styles.actions}>
        <Button variant="outline" aria-pressed={loading} onClick={() => setLoading(!loading)}>
          <PanelsTopLeft size={16} />Loading
        </Button>
        <Button ref={trigger} onClick={() => setNotice(true)} aria-disabled={notice}>
          <Bell size={16} />Test toast
        </Button>
      </div>
      <Toast ref={toast} className={styles.toast} open={notice} onOpenChange={open => {
        const restore = toast.current?.contains(document.activeElement);
        setNotice(open);
        if (restore) requestAnimationFrame(() => trigger.current?.focus());
      }}>
        <CircleCheck size={18} />Your train is boarding.
      </Toast>
    </div>
  );
}
