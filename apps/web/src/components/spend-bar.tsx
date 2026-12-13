import type { SpendProgress } from "@/lib/spend-progress";

/** A thin bar of how much of the plan is spent. The words beside it carry the meaning. */
export function SpendBar({ progress }: { progress: SpendProgress }) {
  const color =
    progress.status === "over"
      ? "bg-destructive"
      : progress.status === "nearly-spent"
        ? "bg-warning"
        : "bg-brand";
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted">
      <span
        className={`block h-full rounded-full ${color}`}
        style={{ width: `${Math.round(progress.share * 100)}%` }}
      />
    </span>
  );
}
