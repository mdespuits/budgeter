import type { CategoryView, Currency, MonthView } from "@budget/core";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SpendProgress } from "@/lib/spend-progress";
import type { BudgetStore } from "@/state/budget-store";
import { MoveCommand, RenameCommand } from "@/state/commands/edit-commands";
import { AddExpenseCommand, RemoveLineCommand } from "@/state/commands/structure-commands";
import { AddLine } from "./add-line";
import { ExpenseRow } from "./expense-row";
import { Amount, NameField } from "./fields";
import { EXPENSE_COLUMNS } from "./expense-row";
import { LineActions } from "./line-actions";
import { ProgressRing, StatusPill } from "./progress";

export function CategoryCard({
  month,
  category,
  currency,
  store,
}: {
  month: MonthView;
  category: CategoryView;
  currency: Currency;
  store: BudgetStore;
}) {
  const { period } = month;
  const totals = [
    ["Assigned", category.totals.assigned],
    ["Actual", category.totals.actual],
    ["Available", category.totals.available],
  ] as const;
  const progress = SpendProgress.of(category.totals, currency);
  return (
    <Card className="gap-4 py-5" role="group" aria-label={category.name}>
      <CardHeader className="grid grid-cols-1 gap-3 px-5">
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
          <ProgressRing progress={progress} />
          <NameField
            label="Category name"
            name={category.name}
            className="[&_input]:border-transparent [&_input]:bg-transparent [&_input]:px-2 [&_input]:text-base [&_input]:font-semibold [&_input]:shadow-none hover:[&_input]:border-input"
            onSave={(name) => store.run(new RenameCommand(period, "categories", category, name))}
          />
          <LineActions
            name={category.name}
            position={category.position}
            count={month.categories.length}
            confirm={
              category.expenses.length > 0
                ? `Its ${category.expenses.length} expense(s) in this month will be deleted too. This cannot be undone.`
                : undefined
            }
            onMove={(to) => store.run(new MoveCommand(period, "categories", category, to))}
            onRemove={() => store.run(new RemoveLineCommand(period, "categories", category.id))}
          />
        </div>
        <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <StatusPill status={progress.status} />
          {totals.map(([label, both]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                <Amount minor={both[currency]} currency={currency} />
              </dd>
            </div>
          ))}
        </dl>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-3 px-5">
        {category.expenses.length > 0 && (
          <div className="overflow-hidden rounded-xl border">
            <div
              aria-hidden
              className={`hidden gap-2 bg-muted/60 px-3 py-2 text-xs text-muted-foreground xl:grid ${EXPENSE_COLUMNS}`}
            >
              <span>Expense</span>
              <span>Currency</span>
              <span className="text-right">Assigned</span>
              <span className="text-right">Actual</span>
              <span className="text-right">Available</span>
            </div>
            <div className="divide-y">
              {category.expenses.map((expense) => (
                <ExpenseRow
                  key={expense.id}
                  period={period}
                  expense={expense}
                  count={category.expenses.length}
                  store={store}
                />
              ))}
            </div>
          </div>
        )}
        <AddLine
          what="expense"
          amountLabel="Assigned"
          withCurrency
          onAdd={({ name, minor, currency: own }) =>
            store.run(
              new AddExpenseCommand(period, category.id, { name, currency: own, assigned: minor }),
            )
          }
        />
      </CardContent>
    </Card>
  );
}
