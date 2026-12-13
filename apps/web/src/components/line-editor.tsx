import { CURRENCIES, type Currency, type MonthView } from "@budget/core";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountInput, Sheet, SheetField } from "@/components/ui/sheet";
import type { BudgetStore } from "@/state/budget-store";
import type { LineKind } from "@/api/api-client";
import type { Command } from "@/state/commands/command";
import { EditLineCommand, MoveCommand } from "@/state/commands/edit-commands";
import {
  AddCategoryCommand,
  AddExpenseCommand,
  AddIncomeCommand,
  RemoveLineCommand,
} from "@/state/commands/structure-commands";
import { DraftError, ExpenseDraft, IncomeDraft, readName } from "@/state/drafts/line-draft";
import type { EditTarget } from "./budget-rows";
import { Confirm } from "./confirm";
import { Amount } from "./fields";
import { Segmented } from "./segmented";

/** One sheet for every line of the budget. `target` null means closed. */
export function LineEditor({
  target,
  month,
  store,
  onClose,
}: {
  target: EditTarget | null;
  month: MonthView;
  store: BudgetStore;
  onClose: () => void;
}) {
  // A fresh form each time a line is opened.
  const key = target
    ? `${target.kind}-${"expense" in target ? target.expense.id : "income" in target ? target.income.id : "category" in target ? target.category.id : ""}`
    : "closed";
  return (
    <Sheet
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={target ? TITLES[target.kind](target) : ""}
    >
      {target && <Form key={key} target={target} month={month} store={store} onClose={onClose} />}
    </Sheet>
  );
}

const TITLES: Record<EditTarget["kind"], (t: EditTarget) => string> = {
  expense: (t) => (t.kind === "expense" ? t.expense.name : ""),
  "new-expense": (t) => (t.kind === "new-expense" ? `New expense in ${t.category.name}` : ""),
  income: (t) => (t.kind === "income" ? t.income.name : ""),
  "new-income": () => "New income",
  category: (t) => (t.kind === "category" ? t.category.name : ""),
  "new-category": () => "New category",
};

interface FormProps {
  target: EditTarget;
  month: MonthView;
  store: BudgetStore;
  onClose: () => void;
}

function Form(props: FormProps) {
  switch (props.target.kind) {
    case "expense":
    case "new-expense":
      return <ExpenseForm {...props} />;
    case "income":
    case "new-income":
      return <IncomeForm {...props} />;
    case "category":
    case "new-category":
      return <CategoryForm {...props} />;
  }
}

/**
 * Edits close at once: the page shows them while they save, and takes them back
 * with a message if refused. New lines wait for the server, which gives them ids.
 */
function useSubmit({ store, onClose }: FormProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (build: () => Command | null, waitForServer: boolean) => {
    let command: Command | null;
    try {
      command = build();
    } catch (error) {
      if (!(error instanceof DraftError) && !(error instanceof Error)) throw error;
      return setProblem(error.message);
    }
    if (!command) return onClose();
    setProblem(null);
    if (!waitForServer) {
      void store.run(command);
      return onClose();
    }
    setBusy(true);
    const saved = await store.run(command);
    setBusy(false);
    if (saved) onClose();
    else setProblem(store.snapshot().error ?? "It wasn't saved. Try again.");
  };
  return { problem, busy, submit };
}

function ExpenseForm(props: FormProps) {
  const { target, month } = props;
  const expense = target.kind === "expense" ? target.expense : null;
  const [draft, setDraft] = useState(() =>
    expense ? ExpenseDraft.of(expense) : ExpenseDraft.blank(lastCurrency(month)),
  );
  const { problem, busy, submit } = useSubmit(props);
  const { fields } = draft;
  const category =
    target.kind === "new-expense"
      ? target.category
      : month.categories.find((c) => c.expenses.some((e) => e.id === expense?.id));
  const save = () =>
    submit(() => {
      if (!expense) {
        return new AddExpenseCommand(month.period, category!.id, draft.create());
      }
      const changes = draft.changes();
      return Object.keys(changes).length
        ? new EditLineCommand(month.period, "expenses", expense, changes)
        : null;
    }, !expense);

  return (
    <Fields onSubmit={save} problem={problem} busy={busy} isNew={!expense}>
      <SheetField label="Name" htmlFor="line-name">
        <Input
          id="line-name"
          autoComplete="off"
          enterKeyHint="next"
          autoFocus={!expense}
          className="h-12 text-base"
          value={fields.name}
          onChange={(e) => setDraft(draft.with({ name: e.target.value }))}
        />
      </SheetField>
      <SheetField
        label="Currency"
        hint={expense ? "Changing it relabels the amounts. It doesn't convert them." : undefined}
      >
        <Segmented
          size="lg"
          label="Currency"
          value={fields.currency}
          options={CURRENCIES}
          onChange={(currency: Currency) => setDraft(draft.with({ currency }))}
        />
      </SheetField>
      <SheetField label="Budgeted" htmlFor="line-assigned">
        <AmountInput
          id="line-assigned"
          currency={fields.currency}
          value={fields.assigned}
          onChange={(assigned) => setDraft(draft.with({ assigned }))}
        />
      </SheetField>
      {expense && fields.actual !== undefined && (
        <SheetField label="Spent" htmlFor="line-actual">
          <AmountInput
            id="line-actual"
            currency={fields.currency}
            value={fields.actual}
            onChange={(actual) => setDraft(draft.with({ actual }))}
          />
        </SheetField>
      )}
      {expense && fields.actual === undefined && (
        <SheetField label="Spent">
          <p className="text-sm">
            <span className="font-display text-2xl font-semibold">
              <Amount minor={expense.actual} currency={expense.currency} />
            </span>
            <span className="mt-1 flex flex-wrap gap-x-3 text-muted-foreground">
              {expense.linked > 0 && (
                <Link
                  className="underline"
                  to={`/transactions?period=${month.period}&line=expense-${expense.id}`}
                >
                  From {expense.linked} {expense.linked === 1 ? "transaction" : "transactions"}
                </Link>
              )}
              {expense.cash > 0 && (
                <Link className="underline" to={`/cash?period=${month.period}`}>
                  {expense.cash} cash {expense.cash === 1 ? "purchase" : "purchases"}
                </Link>
              )}
            </span>
          </p>
        </SheetField>
      )}
      {expense && (
        <p className="text-sm text-muted-foreground">
          {expense.available < 0 ? "Overspent by " : "Left: "}
          <Amount minor={expense.available} currency={expense.currency} />
          {" when this was opened."}
        </p>
      )}
      {expense && category && (
        <LineTools
          {...props}
          kind="expenses"
          line={expense}
          count={category.expenses.length}
          confirm="Its amounts in this month will be deleted. This can't be undone."
        />
      )}
    </Fields>
  );
}

function IncomeForm(props: FormProps) {
  const { target, month } = props;
  const income = target.kind === "income" ? target.income : null;
  const [draft, setDraft] = useState(() => (income ? IncomeDraft.of(income) : IncomeDraft.blank()));
  const { problem, busy, submit } = useSubmit(props);
  const save = () =>
    submit(() => {
      if (!income) return new AddIncomeCommand(month.period, draft.create());
      const changes = draft.changes();
      return Object.keys(changes).length
        ? new EditLineCommand(month.period, "incomes", income, changes)
        : null;
    }, !income);

  return (
    <Fields onSubmit={save} problem={problem} busy={busy} isNew={!income}>
      <SheetField label="Name" htmlFor="line-name">
        <Input
          id="line-name"
          autoComplete="off"
          autoFocus={!income}
          className="h-12 text-base"
          value={draft.name}
          onChange={(e) => setDraft(draft.with({ name: e.target.value }))}
        />
      </SheetField>
      <SheetField label="Expected" htmlFor="line-expected" hint="Income is in dollars.">
        <AmountInput
          id="line-expected"
          currency="USD"
          value={draft.expected}
          onChange={(expected) => setDraft(draft.with({ expected }))}
        />
      </SheetField>
      {income && (
        <LineTools
          {...props}
          kind="incomes"
          line={income}
          count={month.incomes.length}
          confirm="This can't be undone."
        />
      )}
    </Fields>
  );
}

function CategoryForm(props: FormProps) {
  const { target, month } = props;
  const category = target.kind === "category" ? target.category : null;
  const [name, setName] = useState(category?.name ?? "");
  const { problem, busy, submit } = useSubmit(props);
  const save = () =>
    submit(() => {
      const read = readName(name);
      if (!category) return new AddCategoryCommand(month.period, read);
      return read === category.name
        ? null
        : new EditLineCommand(month.period, "categories", category, { name: read });
    }, !category);

  return (
    <Fields onSubmit={save} problem={problem} busy={busy} isNew={!category}>
      <SheetField label="Name" htmlFor="line-name">
        <Input
          id="line-name"
          autoComplete="off"
          autoFocus={!category}
          className="h-12 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </SheetField>
      {category && (
        <LineTools
          {...props}
          kind="categories"
          line={category}
          count={month.categories.length}
          confirm={
            category.expenses.length > 0
              ? `Its ${category.expenses.length} ${category.expenses.length === 1 ? "expense" : "expenses"} in this month will be deleted too. This can't be undone.`
              : "This can't be undone."
          }
        />
      )}
    </Fields>
  );
}

/** The form, with Save kept at the bottom of the screen. */
function Fields({
  onSubmit,
  problem,
  busy,
  isNew,
  children,
}: {
  onSubmit: () => void;
  problem: string | null;
  busy: boolean;
  isNew: boolean;
  children: ReactNode;
}) {
  return (
    <form
      className="flex flex-1 flex-col gap-5 [&>*]:min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="sticky bottom-0 -mx-4 mt-auto border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Saving…" : isNew ? "Add" : "Save"}
        </Button>
      </div>
    </form>
  );
}

/** Moving and deleting, which save at once. */
function LineTools({
  month,
  store,
  onClose,
  kind,
  line,
  count,
  confirm,
}: FormProps & {
  kind: LineKind;
  line: { id: number; name: string; position: number };
  count: number;
  confirm?: string;
}) {
  const move = (to: number) => {
    void store.run(new MoveCommand(month.period, kind, line as never, to));
    onClose();
  };
  const remove = () => {
    void store.run(new RemoveLineCommand(month.period, kind, line.id));
    onClose();
  };
  const deleteButton = (
    <Button
      type="button"
      variant="ghost"
      className="text-destructive"
      onClick={confirm ? undefined : remove}
    >
      <Trash2 /> Delete
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={line.position === 0}
        onClick={() => move(line.position - 1)}
      >
        <ArrowUp /> Move up
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={line.position >= count - 1}
        onClick={() => move(line.position + 1)}
      >
        <ArrowDown /> Move down
      </Button>
      <span className="ml-auto">
        {confirm ? (
          <Confirm title={`Delete ${line.name}?`} text={confirm} onConfirm={remove}>
            {deleteButton}
          </Confirm>
        ) : (
          deleteButton
        )}
      </span>
    </div>
  );
}

/** New expenses start in the currency most of the month's expenses use. */
function lastCurrency(month: MonthView): Currency {
  const expenses = month.categories.flatMap((c) => c.expenses);
  const pesos = expenses.filter((e) => e.currency === "MXN").length;
  return pesos * 2 > expenses.length ? "MXN" : "USD";
}
