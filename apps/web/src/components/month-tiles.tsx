import type { Currency, MonthTotalsView } from "@budget/core";
import { Amount } from "./fields";

/** One card split into four figures. */
export function MonthTiles({ totals, currency }: { totals: MonthTotalsView; currency: Currency }) {
  const left = totals.leftToAssign[currency];
  const tiles = [
    { label: "Expected income", minor: totals.income[currency], dot: "bg-tone-yellow" },
    { label: "Assigned", minor: totals.assigned[currency], dot: "bg-tone-blue" },
    { label: left < 0 ? "Over-assigned" : "Left to assign", minor: left, dot: "bg-tone-green" },
    { label: "Spent", minor: totals.actual[currency], dot: "bg-tone-orange" },
  ];
  return (
    <section
      aria-label="Month totals"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-4"
    >
      {tiles.map((tile) => (
        <div key={tile.label} className="grid gap-1 bg-card px-5 py-4">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={`size-2 rounded-full ${tile.dot}`} aria-hidden />
            {tile.label}
          </span>
          <span className="font-display text-3xl leading-none font-semibold tracking-tight">
            <Amount minor={tile.minor} currency={currency} />
          </span>
        </div>
      ))}
    </section>
  );
}
