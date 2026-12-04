import { type Currency, ExchangeRate, Money, type MonthView, Period } from "@budget/core";
import {
  ArrowRight,
  BarChart3,
  CalendarPlus,
  Check,
  ListChecks,
  PiggyBank,
  Sparkles,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CardHeading, TONES } from "@/components/card-heading";
import { SpendingChart } from "@/components/charts";
import { ErrorBanner } from "@/components/error-banner";
import { Amount } from "@/components/fields";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { ProgressRing, StatusPill } from "@/components/progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
      <PageHeader eyebrow="Overview" title={period.label()}>
        <MonthNav period={period} to={(p) => `/?period=${p}`} />
      </PageHeader>
      {error && <ErrorBanner text={error} onDismiss={() => store.dismissError()} />}
      {status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {status === "missing" && (
          <Card className="items-start gap-4 p-5 lg:col-span-12">
            <CardHeading
              icon={CalendarPlus}
              tone="yellow"
              title={`${period.label()} has no budget yet`}
            />
            <Button asChild>
              <Link to={`/budget/${text}`}>
                Set up {period.label()} <ArrowRight />
              </Link>
            </Button>
          </Card>
        )}
        {ready && <PlanCard month={month} currency={currency} />}
        <Card className={`min-w-0 gap-4 p-5 ${ready ? "lg:col-span-7" : "lg:col-span-12"}`}>
          <CardHeading icon={BarChart3} tone="blue" title="Spending overview">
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
        {ready && (
          <>
            <CategoriesCard month={month} currency={currency} />
            <div className="grid content-start gap-4 lg:col-span-5">
              <NextStep month={month} currency={currency} />
              <OverspentCard month={month} />
            </div>
          </>
        )}
      </div>
    </>
  );
}

function PlanCard({ month, currency }: { month: MonthView; currency: Currency }) {
  const { totals } = month;
  const progress = SpendProgress.of(totals, currency);
  const left = totals.leftToAssign[currency];
  const available = totals.available[currency];
  const { percent } = progress;
  return (
    <Card className="gap-6 border-transparent bg-primary p-5 text-primary-foreground lg:col-span-5">
      <CardHeading icon={Wallet} tone="orange" title="Monthly plan">
        <span className="text-xs whitespace-nowrap">
          1 USD = {ExchangeRate.ofScaled(month.rate).format()} MXN
        </span>
      </CardHeading>
      <div className="grid gap-2">
        <p className="font-display text-5xl leading-none font-semibold tracking-tight sm:text-6xl">
          {Money.of(totals.assigned[currency], currency).format()}
        </p>
        <p className="text-sm">
          You've spent{" "}
          <span className="font-semibold">
            <Amount minor={totals.actual[currency]} currency={currency} />
          </span>{" "}
          this month
          {percent !== null && `, ${percent}% of the plan`}.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SubTile
          label={available < 0 ? "Overspent" : "Available"}
          minor={available}
          currency={currency}
          note={percent !== null && percent <= 100 ? `${100 - percent}% left` : null}
        />
        <SubTile
          label={left < 0 ? "Over-assigned" : "Left to assign"}
          minor={left}
          currency={currency}
          note={
            <>
              of <Amount minor={totals.income[currency]} currency={currency} /> income
            </>
          }
        />
      </div>
    </Card>
  );
}

function SubTile({
  label,
  minor,
  currency,
  note,
}: {
  label: string;
  minor: number;
  currency: Currency;
  note: ReactNode;
}) {
  return (
    <div className="grid content-start gap-1 rounded-xl bg-card p-3 text-card-foreground">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold">
        <Amount minor={minor} currency={currency} />
      </span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  );
}

function CategoriesCard({ month, currency }: { month: MonthView; currency: Currency }) {
  const format = (minor: number) => Money.of(minor, currency).format();
  return (
    <Card className="min-w-0 gap-4 p-5 lg:col-span-7">
      <CardHeading icon={ListChecks} tone="green" title="Spending by category">
        <Button variant="ghost" size="sm" asChild>
          <Link to={`/budget/${month.period}`}>
            Edit <ArrowRight />
          </Link>
        </Button>
      </CardHeading>
      {month.categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      ) : (
        <ul className="divide-y">
          {month.categories.map((category) => {
            const progress = SpendProgress.of(category.totals, currency);
            return (
              <li key={category.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <ProgressRing progress={progress} />
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate font-medium">{category.name}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {format(category.totals.actual[currency])} of{" "}
                    {format(category.totals.assigned[currency])}
                  </span>
                </div>
                <StatusPill status={progress.status} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** One pastel card that says what to do next with the month's money. */
function NextStep({ month, currency }: { month: MonthView; currency: Currency }) {
  const { totals, period } = month;
  const left = totals.leftToAssign[currency];
  const money = <Amount minor={Math.abs(left)} currency={currency} />;
  const step =
    totals.income[currency] === 0
      ? {
          tint: "bg-tint-blue",
          tile: TONES.blue,
          icon: PiggyBank,
          title: "Add your expected income",
          text: "Then give every dollar a job.",
          action: "Add income",
        }
      : left > 0
        ? {
            tint: "bg-tint-yellow",
            tile: TONES.yellow,
            icon: Sparkles,
            title: <>You have {money} left to assign</>,
            text: "Give it a job before the month runs away.",
            action: "Assign it",
          }
        : left < 0
          ? {
              tint: "bg-tint-orange",
              tile: TONES.orange,
              icon: TriangleAlert,
              title: <>Over-assigned by {money}</>,
              text: "You've planned more than you expect to earn.",
              action: "Review the plan",
            }
          : {
              tint: "bg-tint-green",
              tile: TONES.green,
              icon: Check,
              title: "Every dollar has a job",
              text: "Income and plan match exactly.",
              action: null,
            };
  const Icon = step.icon;
  return (
    <section
      aria-label="Next step"
      className={`grid justify-items-start gap-3 rounded-2xl p-5 ${step.tint}`}
    >
      <span className={`grid size-9 place-items-center rounded-xl ${step.tile}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="grid gap-1">
        <p className="font-display text-lg font-semibold">{step.title}</p>
        <p className="text-sm text-muted-foreground">{step.text}</p>
      </div>
      {step.action && (
        <Button size="sm" asChild>
          <Link to={`/budget/${period}`}>
            {step.action} <ArrowRight />
          </Link>
        </Button>
      )}
    </section>
  );
}

function OverspentCard({ month }: { month: MonthView }) {
  const overspent = month.categories.flatMap((category) =>
    category.expenses
      .filter((expense) => expense.available < 0)
      .map((expense) => ({ ...expense, category: category.name })),
  );
  return (
    <Card className="gap-4 p-5">
      <CardHeading icon={TriangleAlert} tone="red" title="Needs attention" />
      {overspent.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Check className="size-4 text-good" aria-hidden /> Nothing is overspent.
        </p>
      ) : (
        <ul className="divide-y">
          {overspent.map((expense) => (
            <li key={expense.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive">
                <TriangleAlert className="size-4" aria-hidden />
              </span>
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">{expense.name}</span>
                <span className="truncate text-xs text-muted-foreground">{expense.category}</span>
              </span>
              <span className="text-sm">
                <Amount minor={expense.available} currency={expense.currency} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
