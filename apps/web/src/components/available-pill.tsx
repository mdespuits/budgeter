import type { Currency } from "@budget/core";
import { Badge } from "@/components/ui/badge";
import type { SpendStatus } from "@/lib/spend-progress";
import { shortAmount } from "./fields";

const LOOK: Record<SpendStatus, string> = {
  "on-track": "bg-good/12 text-good",
  "nearly-spent": "bg-warning/15 text-warning",
  over: "bg-destructive/12 text-destructive",
  unplanned: "bg-muted text-muted-foreground",
};

/**
 * What's left of a line, as YNAB shows it: the only colored thing in a row. Overspent
 * keeps its minus sign and says "over", so the meaning never rests on color alone.
 */
export function AvailablePill({
  minor,
  currency,
  status,
}: {
  minor: number;
  currency: Currency;
  status: SpendStatus;
}) {
  return (
    <Badge className={`rounded-md px-2 text-sm tabular-nums ${LOOK[status]}`}>
      {shortAmount(minor, currency)}
      {minor < 0 && <span className="font-normal">over</span>}
    </Badge>
  );
}
