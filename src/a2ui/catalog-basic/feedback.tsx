import type { useControl } from "./binding";

type FeedbackProps = Pick<ReturnType<typeof useControl>, "error" | "errorId" | "aria"> & { className?: string | undefined };

export function Feedback({ error, errorId, aria, className }: FeedbackProps) {
  return error ? <span id={errorId} role="alert" aria-hidden={aria["aria-hidden"]} data-slot="oc-field-error"
    className={className}>{error}</span> : null;
}
