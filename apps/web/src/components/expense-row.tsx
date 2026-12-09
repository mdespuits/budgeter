import type { ExpenseView } from "@budget/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { BudgetStore } from "@/state/budget-store";
import {
  AssignAmountCommand,
  ChangeCurrencyCommand,
  MoveCommand,
  RecordActualCommand,
  RenameCommand,
} from "@/state/commands/edit-commands";
import { RemoveLineCommand } from "@/state/commands/structure-commands";
import { CurrencySelect } from "./currency-select";
import { Amount, MoneyField, NameField } from "./fields";
import { LineActions } from "./line-actions";

export const EXPENSE_COLUMNS = "xl:grid-cols-[minmax(0,1fr)_6rem_8.5rem_8.5rem_8rem_6rem]";

/** Stacked on phones, one row of a table on wider screens. */
export function ExpenseRow({
  period,
  expense,
  count,
  store,
}: {
  period: string;
  expense: ExpenseView;
  count: number;
  store: BudgetStore;
}) {
  return (
    <div
      className={`grid grid-cols-2 items-end gap-2 p-3 xl:items-center xl:py-2 ${EXPENSE_COLUMNS}`}
    >
      <Labeled text="Expense" className="col-span-2 sm:col-span-1">
        <NameField
          label="Expense name"
          name={expense.name}
          onSave={(name) => store.run(new RenameCommand(period, "expenses", expense, name))}
        />
      </Labeled>
      <Labeled text="Currency">
        <CurrencySelect
          label={`${expense.name} currency (amounts are not converted)`}
          value={expense.currency}
          onChange={(currency) => store.run(new ChangeCurrencyCommand(period, expense, currency))}
        />
      </Labeled>
      <Labeled text="Assigned" className="col-start-1 xl:col-start-auto">
        <MoneyField
          label={`${expense.name} assigned`}
          currency={expense.currency}
          minor={expense.assigned}
          onSave={(minor) => store.run(new AssignAmountCommand(period, expense, minor))}
        />
      </Labeled>
      <Labeled text="Actual">
        {expense.linked + expense.cash > 0 ? (
          <span className="flex h-9 flex-col justify-center text-sm xl:items-end">
            <Amount minor={expense.actual} currency={expense.currency} />
            <span className="flex gap-2 text-xs text-muted-foreground">
              {expense.linked > 0 && (
                <Link
                  className="underline"
                  to={`/transactions?period=${period}&line=expense-${expense.id}`}
                >
                  {expense.linked} {expense.linked === 1 ? "transaction" : "transactions"}
                </Link>
              )}
              {expense.cash > 0 && (
                <Link className="underline" to={`/cash?period=${period}`}>
                  {expense.cash} cash
                </Link>
              )}
            </span>
          </span>
        ) : (
          <MoneyField
            label={`${expense.name} actual`}
            currency={expense.currency}
            minor={expense.actual}
            onSave={(minor) => store.run(new RecordActualCommand(period, expense, minor))}
          />
        )}
      </Labeled>
      <Labeled text={expense.available < 0 ? "Overspent" : "Available"}>
        <span className="flex h-9 items-center text-sm xl:justify-end">
          <Amount minor={expense.available} currency={expense.currency} />
        </span>
      </Labeled>
      <LineActions
        name={expense.name}
        position={expense.position}
        count={count}
        onMove={(to) => store.run(new MoveCommand(period, "expenses", expense, to))}
        onRemove={() => store.run(new RemoveLineCommand(period, "expenses", expense.id))}
      />
    </div>
  );
}

function Labeled({
  text,
  className = "",
  children,
}: {
  text: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`grid min-w-0 grid-cols-1 gap-1 self-start xl:self-center ${className}`}>
      <span className="text-xs text-muted-foreground xl:sr-only">{text}</span>
      {children}
    </div>
  );
}
