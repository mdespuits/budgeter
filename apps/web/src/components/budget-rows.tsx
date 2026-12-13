import {
  type CategoryView,
  type Currency,
  type ExpenseView,
  type IncomeView,
  type MonthView,
} from "@budget/core";
import { ChevronRight, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { SpendProgress } from "@/lib/spend-progress";
import { Amount, shortAmount } from "./fields";
import { SpendBar } from "./spend-bar";

/** What the budget page is editing in its sheet. */
export type EditTarget =
  | { kind: "expense"; expense: ExpenseView }
  | { kind: "new-expense"; category: CategoryView }
  | { kind: "income"; income: IncomeView }
  | { kind: "new-income" }
  | { kind: "category"; category: CategoryView }
  | { kind: "new-category" };

/** A category as YNAB and EveryDollar show it: a header, then one tappable row per expense. */
export function CategorySection({
  category,
  currency,
  onEdit,
}: {
  category: CategoryView;
  currency: Currency;
  onEdit: (target: EditTarget) => void;
}) {
  const progress = SpendProgress.of(category.totals, currency);
  const left = category.totals.available[currency];
  return (
    <section aria-label={category.name} className="overflow-hidden rounded-2xl border bg-card">
      <button
        type="button"
        onClick={() => onEdit({ kind: "category", category })}
        aria-label={`Edit category ${category.name}`}
        className="grid w-full gap-2 bg-muted/50 px-4 py-3 text-left hover:bg-muted"
      >
        <span className="flex items-baseline gap-3">
          <span className="mr-auto min-w-0 truncate font-display font-semibold">
            {category.name}
          </span>
          <span className="shrink-0 text-sm">
            <Amount short minor={left} currency={currency} />{" "}
            <span className="text-muted-foreground">{left < 0 ? "over" : "left"}</span>
          </span>
        </span>
        <SpendBar progress={progress} />
      </button>
      <ul className="divide-y">
        {category.expenses.map((expense) => (
          <li key={expense.id}>
            <ExpenseRow expense={expense} onOpen={() => onEdit({ kind: "expense", expense })} />
          </li>
        ))}
      </ul>
      <AddRow label="Add expense" onClick={() => onEdit({ kind: "new-expense", category })} />
    </section>
  );
}

function ExpenseRow({ expense, onOpen }: { expense: ExpenseView; onOpen: () => void }) {
  const own = expense.currency;
  const progress = SpendProgress.of(expense.totals, own);
  const sources = [
    expense.linked > 0 && `${expense.linked} txn`,
    expense.cash > 0 && `${expense.cash} cash`,
  ].filter(Boolean);
  return (
    <Row onClick={onOpen} label={`Edit ${expense.name}`}>
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate font-medium">{expense.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          {format(expense.actual, own)} of {format(expense.assigned, own)}
          {sources.length > 0 && ` · ${sources.join(", ")}`}
        </span>
      </span>
      <span className="grid justify-items-end gap-0.5 text-right">
        <span className="font-medium">
          <Amount short minor={expense.available} currency={own} />
        </span>
        <span className="text-xs text-muted-foreground">
          {expense.available < 0 ? "over" : "left"}
        </span>
      </span>
      <span className="col-span-2">
        <SpendBar progress={progress} />
      </span>
    </Row>
  );
}

/** Income rows: name and what is expected, in dollars. */
export function IncomeSection({
  month,
  onEdit,
}: {
  month: MonthView;
  onEdit: (target: EditTarget) => void;
}) {
  return (
    <section aria-label="Income" className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex items-baseline gap-3 bg-muted/50 px-4 py-3">
        <h2 className="mr-auto font-display font-semibold">Income</h2>
        <span className="text-sm">
          <Amount short minor={month.totals.income.USD} currency="USD" />{" "}
          <span className="text-muted-foreground">expected</span>
        </span>
      </div>
      <ul className="divide-y">
        {month.incomes.map((income) => (
          <li key={income.id}>
            <Row onClick={() => onEdit({ kind: "income", income })} label={`Edit ${income.name}`}>
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate font-medium">{income.name}</span>
                {income.linked > 0 && (
                  <span className="truncate text-xs text-muted-foreground">
                    {format(income.received, "USD")} received
                  </span>
                )}
              </span>
              <span className="font-medium">
                <Amount short minor={income.expected} currency="USD" />
              </span>
            </Row>
          </li>
        ))}
      </ul>
      <AddRow label="Add income" onClick={() => onEdit({ kind: "new-income" })} />
    </section>
  );
}

function Row({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-left hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
    >
      {children}
      <ChevronRight
        aria-hidden
        className="col-start-3 row-start-1 size-4 text-muted-foreground group-hover:text-foreground"
      />
    </button>
  );
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 border-t px-4 py-3 text-sm font-medium text-primary hover:bg-accent/60"
    >
      <Plus className="size-4" aria-hidden /> {label}
    </button>
  );
}

const format = shortAmount;
