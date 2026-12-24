import { useId, useState, type ReactNode } from "react";
import { category, TrackedBoundary } from "../provider/render-telemetry";
import { Button } from "../../ui/forms";
import { Skeleton } from "../../ui/skeleton";

export function SurfaceSkeleton({ title }: { title: string }) {
  return (
    <div data-slot="oc-surface-loading" role="status" aria-busy="true" aria-label={"Loading " + title}>
      <Skeleton style={{ width: "60%", height: "1.5rem" }} />
      <Skeleton style={{ width: "40%" }} />
      <Skeleton style={{ height: "2.75rem" }} />
      <Skeleton style={{ width: "75%" }} />
      <Skeleton style={{ width: "35%", height: "2.5rem" }} />
    </div>
  );
}

export interface SurfaceErrorBoundaryProps {
  title: string;
  children: ReactNode;
  /** A replacement graph can repair a broken renderer without a manual retry. */
  resetKey?: unknown;
  /** Restore host-owned resources before retrying this surface. */
  onReload?: () => void | Promise<void>;
}

type Reload = "idle" | "pending" | "failed";

function Failure({ title, error, reload, retry }: { title: string; error: string; reload: Reload; retry: () => void }) {
  const [inspect, setInspect] = useState(false);
  const id = useId();
  return (
    <div data-slot="oc-surface-error">
      <strong role="alert">{reload === "failed" ? "Could not reload" : "Could not display"} {title}</strong>
      <div data-slot="oc-surface-actions">
        <Button onClick={retry} disabled={reload === "pending"} aria-busy={reload === "pending"}>Reload surface</Button>
        <Button variant="outline" aria-expanded={inspect} aria-controls={id}
          onClick={() => { setInspect(!inspect); }}>Inspect error</Button>
      </div>
      <div id={id} hidden={!inspect}>
        {inspect && <><code>{error}</code> · {reload === "failed"
          ? "The host could not restore this surface. Try again."
          : "A catalog component failed to render. If reloading fails, check its renderer and inputs."}</>}
      </div>
    </div>
  );
}

type State = { resetKey: unknown; error: string | null; reload: Reload };

export class SurfaceErrorBoundary extends TrackedBoundary<SurfaceErrorBoundaryProps, State> {
  protected readonly boundary = "surface";
  state: State = { resetKey: this.props.resetKey, error: null, reload: "idle" };

  static getDerivedStateFromProps(props: SurfaceErrorBoundaryProps, state: State) {
    return Object.is(props.resetKey, state.resetKey) ? null : { resetKey: props.resetKey, error: null, reload: "idle" };
  }

  static getDerivedStateFromError(error: unknown) {
    return { error: category(error), reload: "idle" };
  }

  private retry = () => {
    const { resetKey, onReload } = this.props;
    const finish = (error: string | null) => {
      this.setState(state => Object.is(state.resetKey, resetKey)
        ? { error, reload: error ? "failed" : "idle" }
        : null);
    };
    const failed = (error: unknown) => {
      if (!Object.is(this.props.resetKey, resetKey)) return;
      this.report(error, "reload");
      finish(category(error));
    };
    try {
      const pending = onReload?.();
      if (!pending) {
        finish(null);
        return;
      }
      this.setState({ reload: "pending" });
      void pending.then(() => { finish(null); }, failed);
    } catch (error) {
      failed(error);
    }
  };

  render(): ReactNode {
    return this.state.error
      ? <Failure title={this.props.title} error={this.state.error} reload={this.state.reload} retry={this.retry} />
      : this.props.children;
  }
}
