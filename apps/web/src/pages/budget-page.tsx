import { ExchangeRate, type MonthView, Period } from "@budget/core";
import { CopyPlus, Trash2, Undo2 } from "lucide-react";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { AddLine } from "@/components/add-line";
import { CategoryCard } from "@/components/category-card";
import { Confirm } from "@/components/confirm";
import { EditableText } from "@/components/editable-text";
import { ErrorBanner } from "@/components/error-banner";
import { IncomeCard } from "@/components/income-card";
import { MonthNav } from "@/components/month-nav";
import { MonthTiles } from "@/components/month-tiles";
import { StartMonth } from "@/components/start-month";
import { Button } from "@/components/ui/button";
import { useApp, useObservable } from "@/lib/app-context";
import type { BudgetStore } from "@/state/budget-store";
import { ChangeRateCommand } from "@/state/commands/edit-commands";
import { AddCategoryCommand, CopyFromCommand } from "@/state/commands/structure-commands";

export function BudgetPage() {
  const { period = "" } = useParams();
  if (!Period.PATTERN.test(period)) return <p>A month looks like 2026-12.</p>;
  return <MonthBudget key={period} period={Period.parse(period)} />;
}

function MonthBudget({ period }: { period: Period }) {
  const { stores } = useApp();
  const store = stores.budget(period.toString());
  const state = useObservable(store);

  useEffect(() => {
    void store.load();
  }, [store]);

  return (
    <>
      <MonthNav period={period} to={(p) => `/budget/${p}`} />
      {state.error && <ErrorBanner text={state.error} onDismiss={() => store.dismissError()} />}
      {state.status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      {state.status === "failed" && (
        <Button className="justify-self-start" onClick={() => store.load()}>
          Try again
        </Button>
      )}
      {state.status === "missing" && <StartMonth period={period} store={store} exists={false} />}
      {state.status === "ready" && state.month && (
        <Editor period={period} month={state.month} store={store} canUndo={state.canUndo} />
      )}
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {state.saving
          ? "Saving…"
          : state.status === "ready" && !state.error
            ? "All changes saved"
            : ""}
      </p>
    </>
  );
}

function Editor({
  period,
  month,
  store,
  canUndo,
}: {
  period: Period;
  month: MonthView;
  store: BudgetStore;
  canUndo: boolean;
}) {
  const { stores, preferences } = useApp();
  const { currency } = useObservable(preferences);
  const navigate = useNavigate();
  const next = period.next();
  const empty = month.incomes.length === 0 && month.categories.length === 0;

  const copyToNext = async () => {
    const target = stores.budget(next.toString());
    await target.run(new CopyFromCommand(month.period));
    // Go there either way: it shows the copy, or why it was refused.
    void navigate(`/budget/${next}`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">1 USD =</span>
        <EditableText
          numeric
          label="Exchange rate, pesos per dollar"
          className="w-28"
          text={ExchangeRate.ofScaled(month.rate).format()}
          parse={(typed) => ExchangeRate.parse(typed).scaled}
          onSave={(rate) => store.run(new ChangeRateCommand(month.period, month.rate, rate))}
        />
        <span className="mr-auto text-sm text-muted-foreground">MXN</span>
        <Button variant="outline" size="sm" disabled={!canUndo} onClick={() => store.undo()}>
          <Undo2 /> Undo edit
        </Button>
        <Button variant="outline" size="sm" onClick={copyToNext}>
          <CopyPlus /> Copy to {next.label("short")}
        </Button>
        <Confirm
          title={`Delete ${period.label()}?`}
          text="Everything in this month will be deleted. Other months are not affected. This cannot be undone."
          onConfirm={() => store.remove()}
        >
          <Button variant="ghost" size="icon-sm" aria-label="Delete this month">
            <Trash2 />
          </Button>
        </Confirm>
      </div>
      <MonthTiles totals={month.totals} currency={currency} />
      {empty && <StartMonth period={period} store={store} exists />}
      <IncomeCard month={month} store={store} />
      <p className="text-sm text-muted-foreground">
        Each expense is in its own currency. Changing it keeps the number as typed, without
        converting it.
      </p>
      {month.categories.map((category) => (
        <CategoryCard
          key={category.id}
          month={month}
          category={category}
          currency={currency}
          store={store}
        />
      ))}
      <AddLine
        what="category"
        onAdd={({ name }) => store.run(new AddCategoryCommand(month.period, name))}
      />
    </>
  );
}
