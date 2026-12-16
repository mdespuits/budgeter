import { Progress } from "@/components/ui/progress";
import type { SpendProgress } from "@/lib/spend-progress";

/** A thin bar of how much of the plan is spent. Blue, or red once it's over. */
export function SpendBar({ progress }: { progress: SpendProgress }) {
  return (
    <Progress
      aria-hidden
      value={progress.share * 100}
      className={`h-[3px] bg-muted ${progress.status === "over" ? "[&>div]:bg-destructive" : ""}`}
    />
  );
}
