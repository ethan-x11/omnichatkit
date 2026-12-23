import type { useControl } from "./binding";

type FeedbackProps = Pick<ReturnType<typeof useControl>, "error" | "errorId" | "aria">;

export function Feedback({ error, errorId, aria }: FeedbackProps) {
  return error ? <span id={errorId} role="alert" aria-hidden={aria["aria-hidden"]} data-slot="oc-field-error">{error}</span> : null;
}
