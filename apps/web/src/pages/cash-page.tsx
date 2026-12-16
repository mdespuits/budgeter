import {
  type CashAmounts,
  type CashEntryView,
  type CashView,
  CURRENCIES,
  type Currency,
  Money,
  Period,
  type WithdrawalView,
} from "@budget/core";
import { ChevronRight, Plus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CashSheet } from "@/components/cash-sheet";
import { ErrorBanner } from "@/components/error-banner";
import { Amount } from "@/components/fields";
import { MonthNav } from "@/components/month-nav";
import { Headline } from "@/components/headline";
import { PageHeader } from "@/components/page-header";
import { useOpenQuickCash } from "@/components/quick-cash";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { AmountInput, Sheet, SheetField } from "@/components/ui/sheet";
import { useApp, useObservable } from "@/lib/app-context";
import type { CashStore } from "@/state/cash-store";
import { CashDraft } from "@/state/drafts/cash-draft";

export function CashPage() {
  const [search] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()));
  const asked = search.get("period");
  const period = asked && Period.PATTERN.test(asked) ? Period.parse(asked) : today;
  const { stores } = useApp();
  const store = stores.cash(period.toString());
  const { status, view, saving, error } = useObservable(store);
  useEffect(() => void store.load(), [store]);
  const openQuickCash = useOpenQuickCash();

  return (
    <>
      <PageHeader title={period.label()}>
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
          <Button size="lg" className="justify-self-start" onClick={openQuickCash}>
            <Plus /> Add cash
          </Button>
          <Entries view={view} />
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
  const amounts = (cash: CashAmounts) => (
    <span className="flex flex-wrap gap-x-3">
      {held(cash).map(([currency, minor]) => (
        <Amount key={currency} minor={minor} currency={currency} />
      ))}
    </span>
  );
  return (
    <Headline
      lead={{ label: "On hand now", value: amounts(view.onHand) }}
      rest={[
        { label: `Withdrawn in ${month}`, value: amounts(view.withdrawn) },
        { label: `Spent in ${month}`, value: amounts(view.spent) },
        { label: `Added in ${month}`, value: amounts(view.added) },
      ]}
    />
  );
}

/** Each currency that has any cash, pesos first. Pesos alone when there is none. */
function held(amounts: CashAmounts): [Currency, number][] {
  const shown = CURRENCIES.toSorted((a) => (a === "MXN" ? -1 : 1))
    .map((currency): [Currency, number] => [currency, amounts[currency]])
    .filter(([, minor]) => minor !== 0);
  return shown.length > 0 ? shown : [["MXN", 0]];
}

function Entries({ view }: { view: CashView }) {
  const [open, setOpen] = useState<CashEntryView | null>(null);
  const [today] = useState(() => new Date());
  const needLine = view.entries.filter((e) => e.kind === "spent" && !e.expense).length;
  return (
    <section aria-label="Cash entries" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-baseline gap-3 border-b bg-muted/40 px-4 py-3">
        <h2 className="mr-auto font-semibold">Cash entries</h2>
        {needLine > 0 && (
          <span className="text-sm text-muted-foreground">{needLine} need a line</span>
        )}
      </div>
      {view.entries.length === 0 && (
        <p className="px-4 py-3 text-sm text-muted-foreground">No cash logged in this month yet.</p>
      )}
      <ul className="divide-y">
        {view.entries.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              onClick={() => setOpen(entry)}
              title={`Edit ${entry.description}`}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3 text-left hover:bg-accent/60"
            >
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate font-medium">{entry.description}</span>
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  {CashDraft.dayLabel(entry.date, today)} ·
                  {entry.kind === "added" ? (
                    " Added to wallet"
                  ) : entry.expense ? (
                    <span className="truncate">{entry.expense.name}</span>
                  ) : (
                    <span className="rounded-md bg-warning/15 px-1.5 font-medium text-warning">
                      Needs a line
                    </span>
                  )}
                </span>
              </span>
              <span className="font-medium">
                {entry.kind === "added" && "+"}
                <Amount short minor={entry.amount} currency={entry.currency} />
              </span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <CashSheet open={open !== null} entry={open ?? undefined} onClose={() => setOpen(null)} />
    </section>
  );
}

function Withdrawals({ view, store }: { view: CashView; store: CashStore }) {
  return (
    <section aria-label="ATM withdrawals" className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b bg-muted/40 px-4 py-3">
        <h2 className="font-semibold">ATM withdrawals</h2>
      </div>
      <p className="px-4 py-3 text-sm text-muted-foreground">
        Choose <span className="font-medium text-foreground">Cash withdrawal</span> for a
        transaction on the{" "}
        <Link className="underline" to={`/transactions?period=${view.period}`}>
          Transactions
        </Link>{" "}
        page. Tap one to enter the cash you got, which the bank's dollar amount doesn't show.
      </p>
      <ul className="divide-y border-t empty:hidden">
        {view.withdrawals.map((w) => (
          <WithdrawalRow key={w.id} withdrawal={w} store={store} />
        ))}
      </ul>
    </section>
  );
}

function WithdrawalRow({ withdrawal: w, store }: { withdrawal: WithdrawalView; store: CashStore }) {
  const [open, setOpen] = useState(false);
  const [today] = useState(() => new Date());
  const charged = Money.of(Math.abs(w.charged), "USD").format();
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Edit cash received for ${w.payee}`}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3 text-left hover:bg-accent/60"
      >
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate font-medium">{w.payee}</span>
          <span className="truncate text-xs text-muted-foreground">
            {CashDraft.dayLabel(w.date, today)} · {w.account} ·{" "}
            {w.charged < 0 ? "paid in" : "charged"} {charged}
          </span>
        </span>
        <span className="grid justify-items-end text-right">
          <span className="font-medium">
            <Amount short minor={w.received} currency={w.currency} />
          </span>
          <span className="text-xs text-muted-foreground">
            {w.charged < 0 ? "paid in" : "received"}
          </span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </button>
      {/* Mounted on opening, so it starts from what was last saved. */}
      {open && <ReceivedSheet open withdrawal={w} store={store} onClose={() => setOpen(false)} />}
    </li>
  );
}

/** The cash that changed hands, which the bank's dollar amount doesn't show. */
function ReceivedSheet({
  open,
  withdrawal: w,
  store,
  onClose,
}: {
  open: boolean;
  withdrawal: WithdrawalView;
  store: CashStore;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(() => Money.of(w.received, w.currency).formatPlain());
  const [currency, setCurrency] = useState<Currency>(w.currency);
  const [problem, setProblem] = useState<string | null>(null);
  const save = (event: FormEvent) => {
    event.preventDefault();
    let received: number;
    try {
      received = Money.parse(amount, currency).minor;
      if (received === 0) throw new Error("Enter an amount above zero.");
    } catch (error) {
      return setProblem(error instanceof Error ? error.message : "Not valid.");
    }
    if (received !== w.received || currency !== w.currency) {
      void store.receive(w.id, { received, currency });
    }
    onClose();
  };
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title={w.payee}>
      <form onSubmit={save} className="grid grid-cols-1 gap-5 pb-5">
        <p className="text-sm text-muted-foreground">
          {w.account} {w.charged < 0 ? "took in" : "charged"}{" "}
          {Money.of(Math.abs(w.charged), "USD").format()} on {w.date}. Enter the cash that changed
          hands.
        </p>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <SheetField label={w.charged < 0 ? "Cash paid in" : "Cash received"} htmlFor="received">
            <AmountInput id="received" currency={currency} value={amount} onChange={setAmount} />
          </SheetField>
          <div className="grid h-16 items-center">
            <Segmented
              label="Currency"
              value={currency}
              options={CURRENCIES}
              onChange={setCurrency}
            />
          </div>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <Button type="submit" size="lg">
          Save
        </Button>
      </form>
    </Sheet>
  );
}
