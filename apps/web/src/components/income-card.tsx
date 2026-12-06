import type { MonthView } from "@budget/core";
import { Banknote } from "lucide-react";
import { Link } from "react-router";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { CardHeading } from "./card-heading";
import type { BudgetStore } from "@/state/budget-store";
import { ExpectIncomeCommand, MoveCommand, RenameCommand } from "@/state/commands/edit-commands";
import { AddIncomeCommand, RemoveLineCommand } from "@/state/commands/structure-commands";
import { AddLine } from "./add-line";
import { Amount, MoneyField, NameField } from "./fields";
import { LineActions } from "./line-actions";

export function IncomeCard({ month, store }: { month: MonthView; store: BudgetStore }) {
  const { period, incomes } = month;
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={Banknote} tone="green" title="Expected income (USD)">
          <span className="text-sm font-medium">
            <Amount minor={month.totals.income.USD} currency="USD" />
          </span>
        </CardHeading>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-3 px-5">
        {incomes.map((income) => (
          <div
            key={income.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
          >
            <NameField
              label="Income name"
              name={income.name}
              className="col-span-2 sm:col-span-1"
              onSave={(name) => store.run(new RenameCommand(period, "incomes", income, name))}
            />
            <MoneyField
              label={`${income.name} expected`}
              currency="USD"
              minor={income.expected}
              onSave={(minor) => store.run(new ExpectIncomeCommand(period, income, minor))}
            />
            {income.linked > 0 && (
              <Link
                className="col-span-2 text-xs text-muted-foreground underline sm:col-span-3"
                to={`/transactions?period=${period}&line=income-${income.id}`}
              >
                Received <Amount minor={income.received} currency="USD" /> from {income.linked}{" "}
                {income.linked === 1 ? "transaction" : "transactions"}
              </Link>
            )}
            <LineActions
              name={income.name}
              position={income.position}
              count={incomes.length}
              onMove={(to) => store.run(new MoveCommand(period, "incomes", income, to))}
              onRemove={() => store.run(new RemoveLineCommand(period, "incomes", income.id))}
            />
          </div>
        ))}
        <AddLine
          what="income"
          amountLabel="Expected"
          onAdd={({ name, minor }) =>
            store.run(new AddIncomeCommand(period, { name, expected: minor }))
          }
        />
      </CardContent>
    </Card>
  );
}
