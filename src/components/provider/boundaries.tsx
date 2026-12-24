import type { ReactElement, ReactNode } from "react";
import { Button } from "../../ui/forms";
import { TrackedBoundary } from "./render-telemetry";

export interface MessageErrorBoundaryProps {
  children: ReactNode;
  /** Change when replacing or repairing this message. */
  resetKey?: unknown;
}

export interface ToolCallErrorBoundaryProps extends MessageErrorBoundaryProps {
  /** The standard tool view without any of the custom renderer or slot overrides. */
  fallback: ReactElement;
}

type State = { resetKey: unknown; failed: boolean };

abstract class ItemBoundary<Props extends MessageErrorBoundaryProps> extends TrackedBoundary<Props, State> {
  state: State = { resetKey: this.props.resetKey, failed: false };

  static getDerivedStateFromProps(props: MessageErrorBoundaryProps, state: State) {
    return Object.is(props.resetKey, state.resetKey) ? null : { resetKey: props.resetKey, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }
}

/** Wrap one message so adjacent messages and the composer remain mounted. */
export class MessageErrorBoundary extends ItemBoundary<MessageErrorBoundaryProps> {
  protected readonly boundary = "message";

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div data-slot="oc-message-error">
        <strong role="alert">Could not display this message</strong>
        <Button variant="outline" onClick={() => { this.setState({ failed: false }); }}>Retry message</Button>
      </div>
    );
  }
}

/** Keep the standard view until the host supplies a new reset key. */
export class ToolCallErrorBoundary extends ItemBoundary<ToolCallErrorBoundaryProps> {
  protected readonly boundary = "tool";

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
