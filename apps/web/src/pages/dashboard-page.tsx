import { type Currency, ExchangeRate, type MonthView, Period } from "@budget/core";
import { TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CategoryChart, TrendChart } from "@/components/charts";
import { ErrorBanner } from "@/components/error-banner";
import { Amount } from "@/components/fields";
import { MonthNav } from "@/components/month-nav";
import { MonthTiles } from "@/components/month-tiles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useApp, useObservable } from "@/lib/app-context";

export function DashboardPage() {
  const { stores, preferences } = useApp();
  const [search] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()));
  const asked = search.get("period");
  const period = asked && Period.PATTERN.test(asked) ? Period.parse(asked) : today;
  const text = period.toString();

  const store = stores.budget(text);
  const { status, month, error } = useObservable(store);
  const trend = useObservable(stores.dashboard);
  const { currency } = useObservable(preferences);

  useEffect(() => {
    // After the month, so edits still being saved are in the totals.
    void store.load().then(() => stores.dashboard.load(text));
  }, [store, stores, text]);

  return (
    <>
      <MonthNav period={period} to={(p) => `/?period=${p}`} />
      {error && <ErrorBanner text={error} onDismiss={() => store.dismissError()} />}
      {status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      {status === "missing" && (
        <Card className="items-start gap-3 px-4 py-4 shadow-none">
          <p>{period.label()} has no budget yet.</p>
          <Button asChild>
            <Link to={`/budget/${text}`}>Set up {period.label()}</Link>
          </Button>
        </Card>
      )}
      {status === "ready" && month && <MonthOverview month={month} currency={currency} />}
      <Section title="Month by month">
        {trend.error && <p className="text-sm text-destructive">{trend.error}</p>}
        {trend.months.length === 0 && !trend.error && (
          <p className="text-sm text-muted-foreground">No months to show yet.</p>
        )}
        {trend.months.length > 0 && (
          <>
            <TrendChart months={trend.months} currency={currency} />
            <p className="text-xs text-muted-foreground">
              Up to 12 months in {currency}, each converted at its own exchange rate.
            </p>
          </>
        )}
      </Section>
    </>
  );
}

function MonthOverview({ month, currency }: { month: MonthView; currency: Currency }) {
  const overspent = month.categories.flatMap((category) =>
    category.expenses
      .filter((expense) => expense.available < 0)
      .map((expense) => ({ ...expense, category: category.name })),
  );
  return (
    <>
      <p className="text-sm text-muted-foreground">
        1 USD = {ExchangeRate.ofScaled(month.rate).format()} MXN
      </p>
      <MonthTiles totals={month.totals} currency={currency} />
      <Section title={`Assigned and actual by category (${currency})`}>
        {month.categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">No categories yet.</p>
        ) : (
          <CategoryChart categories={month.categories} currency={currency} />
        )}
      </Section>
      <Section title="Overspent">
        {overspent.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing is overspent.</p>
        )}
        <ul className="grid gap-2 text-sm">
          {overspent.map((expense) => (
            <li key={expense.id} className="flex items-center gap-2">
              <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {expense.name} <span className="text-muted-foreground">{expense.category}</span>
              </span>
              <Amount minor={expense.available} currency={expense.currency} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="px-4">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid min-w-0 grid-cols-1 gap-2 px-4">{children}</CardContent>
    </Card>
  );
}
