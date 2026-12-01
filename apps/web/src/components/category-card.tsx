import type { CategoryView, Currency, MonthView } from "@budget/core";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { BudgetStore } from "@/state/budget-store";
import { MoveCommand, RenameCommand } from "@/state/commands/edit-commands";
import { AddExpenseCommand, RemoveLineCommand } from "@/state/commands/structure-commands";
import { AddLine } from "./add-line";
import { ExpenseRow } from "./expense-row";
import { Amount, NameField } from "./fields";
import { LineActions } from "./line-actions";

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
  return (
    <Card className="gap-3 py-4 shadow-none" role="group" aria-label={category.name}>
      <CardHeader className="grid grid-cols-1 gap-2 px-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <NameField
            label="Category name"
            name={category.name}
            className="[&_input]:font-semibold"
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
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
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
      <CardContent className="grid grid-cols-1 gap-3 px-4">
        {category.expenses.map((expense) => (
          <ExpenseRow
            key={expense.id}
            period={period}
            expense={expense}
            count={category.expenses.length}
            store={store}
          />
        ))}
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
