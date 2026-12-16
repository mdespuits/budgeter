import type { Currency, MonthTotalsView } from "@budget/core";
import { Progress } from "@/components/ui/progress";
import { Amount } from "./fields";
import { Headline } from "./headline";

/** What's left to give a job leads, with how much of the income is already assigned under it. */
export function MonthSummary({
  totals,
  currency,
}: {
  totals: MonthTotalsView;
  currency: Currency;
}) {
  const left = totals.leftToAssign[currency];
  const income = totals.income[currency];
  const assigned = totals.assigned[currency];
  const available = totals.available[currency];
  // A share for drawing only, never an amount of money.
  const share = income > 0 ? Math.min(assigned / income, 1) : assigned > 0 ? 1 : 0;
  const money = (minor: number) => <Amount minor={minor} currency={currency} />;
  return (
    <Headline
      lead={{ label: left < 0 ? "Over-assigned" : "Left to assign", value: money(left) }}
      rest={[
        { label: "Expected income", value: money(income) },
        { label: "Assigned", value: money(assigned) },
        { label: "Spent", value: money(totals.actual[currency]) },
        { label: available < 0 ? "Overspent" : "Available", value: money(available) },
      ]}
    >
      <Progress
        value={share * 100}
        aria-label="Share of expected income assigned"
        className={`h-1.5 max-w-md bg-muted ${left < 0 ? "[&>div]:bg-destructive" : ""}`}
      />
    </Headline>
  );
}
