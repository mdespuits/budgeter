import {
  type CashAmounts,
  type CashEntryView,
  type CashKind,
  type CashView,
  CURRENCIES,
  type Currency,
  Money,
  Period,
  type WithdrawalView,
} from "@budget/core";
import { Banknote, HandCoins, Landmark, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CardHeading } from "@/components/card-heading";
import { Confirm } from "@/components/confirm";
import { CurrencySelect } from "@/components/currency-select";
import { EditableText } from "@/components/editable-text";
import { ErrorBanner } from "@/components/error-banner";
import { Amount, MoneyField } from "@/components/fields";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp, useObservable } from "@/lib/app-context";
import type { CashStore } from "@/state/cash-store";

export function CashPage() {
  const [search] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()));
  const asked = search.get("period");
  const period = asked && Period.PATTERN.test(asked) ? Period.parse(asked) : today;
  const { stores } = useApp();
  const store = stores.cash(period.toString());
  const { status, view, saving, error } = useObservable(store);
  useEffect(() => void store.load(), [store]);

  return (
    <>
      <PageHeader eyebrow="Cash" title={period.label()}>
        <MonthNav period={period} to={(p) => `/cash?period=${p}`} />
      </PageHeader>
      {error && <ErrorBanner text={error} onDismiss={() => store.dismissError()} />}
      {status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      {status === "failed" && (
        <Button className="justify-self-start" onClick={() => store.load()}>
          Try again
        </Button>
      )}
      {view && (
        <>
          <Tiles view={view} />
          <LogCash view={view} store={store} />
          <Entries view={view} store={store} />
          <Withdrawals view={view} store={store} />
        </>
      )}
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {saving ? "Saving…" : status === "ready" && !error ? "All changes saved" : ""}
      </p>
    </>
  );
}

function Tiles({ view }: { view: CashView }) {
  const month = Period.parse(view.period).label("short");
  const tiles = [
    { label: "On hand now", amounts: view.onHand, dot: "bg-tone-green" },
    { label: `Withdrawn in ${month}`, amounts: view.withdrawn, dot: "bg-tone-blue" },
    { label: `Spent in ${month}`, amounts: view.spent, dot: "bg-tone-orange" },
    { label: `Added in ${month}`, amounts: view.added, dot: "bg-tone-yellow" },
  ];
  return (
    <section
      aria-label="Cash totals"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border xl:grid-cols-4"
    >
      {tiles.map((tile) => (
        <div key={tile.label} className="grid content-start gap-1 bg-card px-5 py-4">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={`size-2 rounded-full ${tile.dot}`} aria-hidden />
            {tile.label}
          </span>
          {held(tile.amounts).map(([currency, minor], index) => (
            <span
              key={currency}
              className={
                index === 0
                  ? "font-display text-2xl leading-none font-semibold tracking-tight sm:text-3xl"
                  : "font-display text-lg leading-tight font-semibold"
              }
            >
              <Amount minor={minor} currency={currency} />
            </span>
          ))}
        </div>
      ))}
    </section>
  );
}

/** Each currency that has any cash, pesos first. Pesos alone when there is none. */
function held(amounts: CashAmounts): [Currency, number][] {
  const shown = CURRENCIES.toSorted((a) => (a === "MXN" ? -1 : 1))
    .map((currency): [Currency, number] => [currency, amounts[currency]])
    .filter(([, minor]) => minor !== 0);
  return shown.length > 0 ? shown : [["MXN", 0]];
}

const KINDS = ["Spent", "Added cash"] as const;

function LogCash({ view, store }: { view: CashView; store: CashStore }) {
  const period = Period.parse(view.period);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Spent");
  const [date, setDate] = useState(() => defaultDay(period));
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>("MXN");
  const [line, setLine] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const spent = kind === "Spent";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let minor: number;
    try {
      minor = Money.parse(amount, currency).minor;
      if (minor === 0) throw new Error("Enter an amount above zero.");
    } catch (error) {
      return setProblem(error instanceof Error ? error.message : "Not valid.");
    }
    setProblem(null);
    const saved = await store.add({
      kind: (spent ? "spent" : "added") satisfies CashKind,
      date,
      description,
      amount: minor,
      currency,
      expenseId: spent && line ? Number(line) : null,
    });
    // The date and currency stay, ready for the next purchase.
    if (saved) {
      setDescription("");
      setAmount("");
      setLine("");
    }
  };

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={HandCoins} tone="orange" title="Log cash">
          <Segmented label="Kind of entry" value={kind} options={KINDS} onChange={setKind} />
        </CardHeading>
      </CardHeader>
      <CardContent className="px-5">
        <form
          onSubmit={submit}
          className="grid grid-cols-2 items-end gap-3 md:grid-cols-4 xl:grid-cols-[9.5rem_minmax(0,1fr)_8rem_6rem_minmax(0,14rem)_auto]"
        >
          <Field id="cash-date" label="Date" className="col-span-2 md:col-span-1">
            <Input
              id="cash-date"
              type="date"
              required
              min={`${view.period}-01`}
              max={`${view.period}-${String(lastDay(period)).padStart(2, "0")}`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field
            id="cash-what"
            label={spent ? "What for" : "Where from"}
            className="col-span-2 md:col-span-3 xl:col-span-1"
          >
            <Input
              id="cash-what"
              required
              maxLength={200}
              autoComplete="off"
              placeholder={spent ? "Tacos, taxi, market…" : "Already in my wallet"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field id="cash-amount" label="Amount">
            <Input
              id="cash-amount"
              required
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <div className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">Currency</span>
            <CurrencySelect label="Currency of the cash" value={currency} onChange={setCurrency} />
          </div>
          {spent ? (
            <Field id="cash-line" label="Counts in" className="col-span-2 md:col-span-1">
              <LineSelect
                id="cash-line"
                view={view}
                value={line}
                onChange={setLine}
                label="Budget line"
              />
            </Field>
          ) : (
            <p className="col-span-2 self-center text-xs text-muted-foreground md:col-span-1">
              Counts in no budget line.
            </p>
          )}
          <Button type="submit" className="col-span-2 md:col-span-1">
            Add
          </Button>
        </form>
        {problem && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {problem}
          </p>
        )}
        {spent && !view.expenses && (
          <p className="mt-3 text-sm text-muted-foreground">
            {period.label()} has no budget, so cash can't count in a line yet.{" "}
            <Link className="font-medium underline" to={`/budget/${view.period}`}>
              Set up {period.label()}
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Entries({ view, store }: { view: CashView; store: CashStore }) {
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={Banknote} tone="green" title="Cash entries">
          <span className="text-sm text-muted-foreground">
            {view.entries.filter((e) => e.kind === "spent" && !e.expense).length} need a line
          </span>
        </CardHeading>
      </CardHeader>
      <CardContent className="px-0">
        {view.entries.length === 0 && (
          <p className="px-5 text-sm text-muted-foreground">No cash logged in this month yet.</p>
        )}
        <ul className="divide-y">
          {view.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} view={view} store={store} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function EntryRow({
  entry,
  view,
  store,
}: {
  entry: CashEntryView;
  view: CashView;
  store: CashStore;
}) {
  const label = `${entry.description}, ${entry.date}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-5 py-3 xl:grid-cols-[4.5rem_minmax(0,1fr)_9rem_5.5rem_14rem_auto]">
      <span className="text-xs text-muted-foreground tabular-nums xl:text-sm">
        {shortDay(entry.date)}
        {entry.kind === "added" && <span className="ml-2 xl:ml-0 xl:block">Added</span>}
      </span>
      <EditableText
        label={`What ${label} was for`}
        text={entry.description}
        parse={readDescription}
        onSave={(description) => store.update(entry.id, { description })}
        className="col-span-2 xl:col-span-1"
      />
      <MoneyField
        label={`Amount of ${label}`}
        minor={entry.amount}
        currency={entry.currency}
        onSave={(amount) => amount > 0 && store.update(entry.id, { amount })}
      />
      <CurrencySelect
        label={`Currency of ${label} (the amount is not converted)`}
        value={entry.currency}
        onChange={(currency) => store.update(entry.id, { currency })}
      />
      {entry.kind === "spent" ? (
        <LineSelect
          view={view}
          label={`Line for ${label}`}
          value={entry.expense ? String(entry.expense.id) : ""}
          onChange={(value) => store.update(entry.id, { expenseId: value ? Number(value) : null })}
          className="col-span-2 xl:col-span-1"
        />
      ) : (
        <span className="col-span-2 text-xs text-muted-foreground xl:col-span-1">
          Adds to cash on hand
        </span>
      )}
      <Confirm
        title="Delete this cash entry?"
        text={`${label}. Its amount goes back to cash on hand.`}
        onConfirm={() => store.remove(entry.id)}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete ${label}`}
          className="col-start-2 row-start-1 justify-self-end xl:col-start-auto xl:row-start-auto"
        >
          <Trash2 />
        </Button>
      </Confirm>
    </li>
  );
}

function Withdrawals({ view, store }: { view: CashView; store: CashStore }) {
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={Landmark} tone="blue" title="ATM withdrawals" />
      </CardHeader>
      <CardContent className="grid gap-3 px-0">
        <p className="px-5 text-sm text-muted-foreground">
          Choose <span className="font-medium text-foreground">Cash withdrawal</span> for a
          transaction on the{" "}
          <Link className="underline" to={`/transactions?period=${view.period}`}>
            Transactions
          </Link>{" "}
          page. It counts in no budget line. Enter the cash you got, which the bank's dollar amount
          doesn't show.
        </p>
        <ul className="divide-y">
          {view.withdrawals.map((w) => (
            <WithdrawalRow key={w.id} withdrawal={w} store={store} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function WithdrawalRow({ withdrawal: w, store }: { withdrawal: WithdrawalView; store: CashStore }) {
  const charged = Money.of(Math.abs(w.charged), "USD").format();
  const label = `${w.payee}, ${w.date}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-5 py-3 md:grid-cols-[4.5rem_minmax(0,1fr)_7rem_9rem_5.5rem]">
      <span className="text-xs text-muted-foreground tabular-nums md:text-sm">
        {shortDay(w.date)}
      </span>
      <span className="col-start-1 row-start-2 min-w-0 md:col-start-auto md:row-start-auto">
        <span className="block truncate font-medium">{w.payee}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {w.account} · {w.charged < 0 ? "paid in" : "charged"} {charged}
        </span>
      </span>
      <span className="col-start-2 row-start-1 text-right text-xs text-muted-foreground md:col-start-auto md:row-start-auto">
        {w.charged < 0 ? "Cash paid in" : "Cash received"}
      </span>
      <MoneyField
        label={`Cash received for ${label}`}
        minor={w.received}
        currency={w.currency}
        onSave={(received) =>
          received > 0 && store.receive(w.id, { received, currency: w.currency })
        }
      />
      <CurrencySelect
        label={`Currency received for ${label}`}
        value={w.currency}
        onChange={(currency) => store.receive(w.id, { received: w.received, currency })}
      />
    </li>
  );
}

function LineSelect({
  id,
  view,
  label,
  value,
  onChange,
  className = "",
}: {
  id?: string;
  view: CashView;
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const groups = new Map<string, NonNullable<CashView["expenses"]>>();
  for (const expense of view.expenses ?? []) {
    groups.set(expense.category, [...(groups.get(expense.category) ?? []), expense]);
  }
  return (
    <select
      id={id}
      aria-label={id ? undefined : label}
      disabled={!view.expenses}
      className={`h-9 w-full min-w-0 rounded-lg border bg-card px-2 text-sm ${value ? "" : "border-tone-orange"} ${className}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Needs a line</option>
      {[...groups].map(([category, expenses]) => (
        <optgroup key={category} label={category}>
          {expenses.map((expense) => (
            <option key={expense.id} value={expense.id}>
              {expense.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Field({
  id,
  label,
  className = "",
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`grid min-w-0 gap-1.5 ${className}`}>
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function readDescription(typed: string): string {
  const text = typed.trim();
  if (!text) throw new Error("Say what it was for.");
  if (text.length > 200) throw new Error("Use 200 characters or fewer.");
  return text;
}

/** Today when it is in the month shown, otherwise the month's first day. */
function defaultDay(period: Period): string {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return today.startsWith(period.toString()) ? today : `${period.toString()}-01`;
}

function lastDay(period: Period): number {
  return new Date(period.year, period.month, 0).getDate();
}

function shortDay(date: string): string {
  return `${Period.parse(date.slice(0, 7)).label("short").split(" ")[0]} ${Number(date.slice(8))}`;
}
