import { ExchangeRate, type MonthView, Period } from "@budget/core";
import { CopyPlus, Plus, Trash2, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { CategorySection, type EditTarget, IncomeSection } from "@/components/budget-rows";
import { Confirm } from "@/components/confirm";
import { EditableText } from "@/components/editable-text";
import { ErrorBanner } from "@/components/error-banner";
import { LineEditor } from "@/components/line-editor";
import { MonthNav } from "@/components/month-nav";
import { MonthTiles } from "@/components/month-tiles";
import { PageHeader } from "@/components/page-header";
import { StartMonth } from "@/components/start-month";
import { Button } from "@/components/ui/button";
import { useApp, useObservable } from "@/lib/app-context";
import type { BudgetStore } from "@/state/budget-store";
import { ChangeRateCommand } from "@/state/commands/edit-commands";
import { CopyFromCommand } from "@/state/commands/structure-commands";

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
      <PageHeader eyebrow="Budget" title={period.label()}>
        <MonthNav period={period} to={(p) => `/budget/${p}`} />
      </PageHeader>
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
  const [editing, setEditing] = useState<EditTarget | null>(null);

  const copyToNext = async () => {
    const target = stores.budget(next.toString());
    await target.run(new CopyFromCommand(month.period));
    // Go there either way: it shows the copy, or why it was refused.
    void navigate(`/budget/${next}`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-3 text-sm">
          <span className="text-muted-foreground">$1 =</span>
          <EditableText
            numeric
            label="Exchange rate, pesos per dollar"
            className="w-20 [&_input]:h-8 [&_input]:rounded-full"
            text={ExchangeRate.ofScaled(month.rate).format()}
            parse={(typed) => ExchangeRate.parse(typed).scaled}
            onSave={(rate) => store.run(new ChangeRateCommand(month.period, month.rate, rate))}
          />
          <span className="text-muted-foreground">MXN</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label="Undo edit"
          disabled={!canUndo}
          onClick={() => store.undo()}
        >
          <Undo2 /> <span className="hidden sm:inline">Undo</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Copy to ${next.label()}`}
          onClick={copyToNext}
        >
          <CopyPlus /> <span className="hidden sm:inline">Copy to {next.label("short")}</span>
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
      <IncomeSection month={month} onEdit={setEditing} />
      {month.categories.map((category) => (
        <CategorySection
          key={category.id}
          category={category}
          currency={currency}
          onEdit={setEditing}
        />
      ))}
      <Button
        variant="outline"
        className="justify-self-start"
        onClick={() => setEditing({ kind: "new-category" })}
      >
        <Plus /> Add category
      </Button>
      <LineEditor target={editing} month={month} store={store} onClose={() => setEditing(null)} />
    </>
  );
}
