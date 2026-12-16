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
import { AvailablePill } from "./available-pill";
import { SpendBar } from "./spend-bar";

/** What the budget page is editing in its sheet. */
export type EditTarget =
  | { kind: "expense"; expense: ExpenseView }
  | { kind: "new-expense"; category: CategoryView }
  | { kind: "income"; income: IncomeView }
  | { kind: "new-income" }
  | { kind: "category"; category: CategoryView }
  | { kind: "new-category" };

/** Name, assigned, spent and available: the columns EveryDollar and YNAB share. */
const COLUMNS =
  "grid-cols-[minmax(0,1fr)_auto_1rem] sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_8rem_1rem]";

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
  const { totals } = category;
  const progress = SpendProgress.of(totals, currency);
  return (
    <section aria-label={category.name} className="overflow-hidden rounded-xl border bg-card">
      <button
        type="button"
        onClick={() => onEdit({ kind: "category", category })}
        aria-label={`Edit category ${category.name}`}
        className={`grid w-full items-center gap-x-3 gap-y-2 border-b bg-muted/40 px-4 py-3 text-left transition-colors hover:bg-muted ${COLUMNS}`}
      >
        <span className="min-w-0 truncate font-semibold">{category.name}</span>
        <span className="hidden text-right text-sm tabular-nums sm:block">
          <span className="sr-only">Assigned </span>
          {format(totals.assigned[currency], currency)}
        </span>
        <span className="hidden text-right text-sm text-muted-foreground tabular-nums sm:block">
          <span className="sr-only">Spent </span>
          {format(totals.actual[currency], currency)}
        </span>
        <span className="justify-self-end">
          <span className="sr-only">Available </span>
          <AvailablePill
            minor={totals.available[currency]}
            currency={currency}
            status={progress.status}
          />
        </span>
        <span aria-hidden />
      </button>
      <ColumnLabels labels={["Assigned", "Spent", "Available"]} />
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

/** Headings over the figure columns, from `sm` up. Screen readers get words in each row instead. */
function ColumnLabels({ labels }: { labels: string[] }) {
  return (
    <div
      aria-hidden
      className={`hidden gap-x-3 px-4 pt-2 text-xs text-muted-foreground sm:grid ${COLUMNS}`}
    >
      <span />
      {labels.map((label) => (
        <span key={label} className="text-right">
          {label}
        </span>
      ))}
      <span />
    </div>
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
        <span className="truncate">{expense.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          <span className="sm:hidden">
            {format(expense.actual, own)} of {format(expense.assigned, own)}
          </span>
          {sources.length > 0 && (
            <>
              <span className="sm:hidden"> · </span>
              {sources.join(", ")}
            </>
          )}
        </span>
      </span>
      <span className="hidden text-right tabular-nums sm:block">
        <span className="sr-only">Assigned </span>
        {format(expense.assigned, own)}
      </span>
      <span className="hidden text-right text-muted-foreground tabular-nums sm:block">
        <span className="sr-only">Spent </span>
        {format(expense.actual, own)}
      </span>
      <span className="justify-self-end">
        <span className="sr-only">Available </span>
        <AvailablePill minor={expense.available} currency={own} status={progress.status} />
      </span>
      <span className="col-span-2 sm:col-span-4">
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
    <section aria-label="Income" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-baseline gap-3 border-b bg-muted/40 px-4 py-3">
        <h2 className="mr-auto font-semibold">Income</h2>
        <span className="text-sm tabular-nums">
          <Amount short minor={month.totals.income.USD} currency="USD" />{" "}
          <span className="text-muted-foreground">expected</span>
        </span>
      </div>
      <ul className="divide-y">
        {month.incomes.map((income) => (
          <li key={income.id}>
            <Row
              onClick={() => onEdit({ kind: "income", income })}
              label={`Edit ${income.name}`}
              columns="grid-cols-[minmax(0,1fr)_auto_1rem]"
            >
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate">{income.name}</span>
                {income.linked > 0 && (
                  <span className="truncate text-xs text-muted-foreground">
                    {format(income.received, "USD")} received
                  </span>
                )}
              </span>
              <span className="tabular-nums">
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
  columns = COLUMNS,
  children,
}: {
  onClick: () => void;
  label: string;
  columns?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`group grid w-full items-center gap-x-3 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none ${columns}`}
    >
      {children}
      <ChevronRight
        aria-hidden
        className="col-start-[-2] row-start-1 size-4 text-muted-foreground group-hover:text-foreground"
      />
    </button>
  );
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 border-t px-4 py-3 text-sm font-medium text-primary transition-colors hover:bg-accent/60"
    >
      <Plus className="size-4" aria-hidden /> {label}
    </button>
  );
}

const format = shortAmount;
