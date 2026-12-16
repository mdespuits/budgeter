import { type Currency, ExchangeRate, type MonthView, Period } from "@budget/core";
import { ArrowRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AvailablePill } from "@/components/available-pill";
import { CardHeading } from "@/components/card-heading";
import { SpendingChart } from "@/components/charts";
import { ErrorBanner } from "@/components/error-banner";
import { Amount, shortAmount } from "@/components/fields";
import { MonthNav } from "@/components/month-nav";
import { MonthSummary } from "@/components/month-summary";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useApp, useObservable } from "@/lib/app-context";
import { SpendProgress } from "@/lib/spend-progress";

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

  const ready = status === "ready" && month !== null;
  return (
    <>
      <PageHeader title={period.label()}>
        <MonthNav period={period} to={(p) => `/?period=${p}`} />
      </PageHeader>
      {error && <ErrorBanner text={error} onDismiss={() => store.dismissError()} />}
      {status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      {status === "missing" && (
        <div className="grid justify-items-start gap-3">
          <p className="text-muted-foreground">{period.label()} has no budget yet.</p>
          <Button asChild>
            <Link to={`/budget/${text}`}>
              Set up {period.label()} <ArrowRight />
            </Link>
          </Button>
        </div>
      )}
      {ready && <Lead month={month} currency={currency} />}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {ready && <CategoriesCard month={month} currency={currency} />}
        <Card className={`min-w-0 gap-4 p-5 ${ready ? "lg:col-span-5" : "lg:col-span-12"}`}>
          <CardHeading title="Month by month">
            <span className="text-xs text-muted-foreground">12 months · {currency}</span>
          </CardHeading>
          {trend.error && <p className="text-sm text-destructive">{trend.error}</p>}
          {trend.months.length === 0 && !trend.error && (
            <p className="text-sm text-muted-foreground">No months to show yet.</p>
          )}
          {trend.months.length > 0 && (
            <SpendingChart months={trend.months} currency={currency} current={text} />
          )}
        </Card>
      </div>
    </>
  );
}

/** The month's one number, and what to do about it. */
function Lead({ month, currency }: { month: MonthView; currency: Currency }) {
  const { totals, period } = month;
  const left = totals.leftToAssign[currency];
  const step =
    totals.income[currency] === 0
      ? { text: "Add your expected income, then give every dollar a job.", action: "Add income" }
      : left > 0
        ? { text: "Give it a job before the month runs away.", action: "Assign it" }
        : left < 0
          ? { text: "You've planned more than you expect to earn.", action: "Review the plan" }
          : { text: "Every dollar has a job.", action: null };
  return (
    <div className="grid gap-4">
      <MonthSummary totals={totals} currency={currency} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          {step.action === null && <Check className="size-4 text-good" aria-hidden />}
          {step.text}
        </span>
        {step.action && (
          <Button size="sm" asChild>
            <Link to={`/budget/${period}`}>
              {step.action} <ArrowRight />
            </Link>
          </Button>
        )}
        <span className="text-muted-foreground sm:ml-auto">
          1 USD = {ExchangeRate.ofScaled(month.rate).format()} MXN
        </span>
      </div>
    </div>
  );
}

function CategoriesCard({ month, currency }: { month: MonthView; currency: Currency }) {
  const money = (minor: number) => shortAmount(minor, currency);
  const overspent = month.categories.flatMap((category) =>
    category.expenses
      .filter((expense) => expense.available < 0)
      .map((expense) => ({ ...expense, category: category.name })),
  );
  return (
    <Card className="min-w-0 gap-3 p-5 lg:col-span-7">
      <CardHeading title="Categories">
        <Button variant="ghost" size="sm" asChild>
          <Link to={`/budget/${month.period}`}>
            Edit budget <ArrowRight />
          </Link>
        </Button>
      </CardHeading>
      {month.categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-0 text-muted-foreground">Category</TableHead>
              <TableHead className="hidden text-right text-muted-foreground sm:table-cell">
                Assigned
              </TableHead>
              <TableHead className="hidden text-right text-muted-foreground sm:table-cell">
                Spent
              </TableHead>
              <TableHead className="pr-0 text-right text-muted-foreground">Available</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {month.categories.map((category) => {
              const { totals } = category;
              return (
                <TableRow key={category.id} className="hover:bg-transparent">
                  <TableCell className="max-w-40 py-3 pl-0">
                    <span className="block truncate font-medium">{category.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">
                      {money(totals.actual[currency])} of {money(totals.assigned[currency])}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {money(totals.assigned[currency])}
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                    {money(totals.actual[currency])}
                  </TableCell>
                  <TableCell className="pr-0 text-right">
                    <AvailablePill
                      minor={totals.available[currency]}
                      currency={currency}
                      status={SpendProgress.of(totals, currency).status}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {overspent.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Check className="size-4 text-good" aria-hidden /> Nothing is overspent.
        </p>
      ) : (
        <section aria-label="Overspent lines" className="grid gap-1 border-t pt-3">
          <h3 className="text-sm font-medium">Overspent</h3>
          <ul className="grid gap-1 text-sm">
            {overspent.map((expense) => (
              <li key={expense.id} className="flex items-baseline gap-2">
                <span className="truncate">{expense.name}</span>
                <span className="truncate text-muted-foreground">{expense.category}</span>
                <span className="ml-auto">
                  <Amount minor={expense.available} currency={expense.currency} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}
