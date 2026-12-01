import type { Currency, MonthTotalsView } from "@budget/core";
import { Card } from "@/components/ui/card";
import { Amount } from "./fields";

export function MonthTiles({ totals, currency }: { totals: MonthTotalsView; currency: Currency }) {
  const left = totals.leftToAssign[currency];
  const tiles = [
    { label: "Expected income", minor: totals.income[currency] },
    { label: "Assigned", minor: totals.assigned[currency] },
    { label: left < 0 ? "Over-assigned" : "Left to assign", minor: left },
    { label: "Spent", minor: totals.actual[currency] },
  ];
  return (
    <section aria-label="Month totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((tile) => (
        <Card key={tile.label} className="gap-1 px-4 py-3 shadow-none">
          <span className="text-xs text-muted-foreground">{tile.label}</span>
          <span className="text-base font-semibold sm:text-xl">
            <Amount minor={tile.minor} currency={currency} />
          </span>
        </Card>
      ))}
    </section>
  );
}
