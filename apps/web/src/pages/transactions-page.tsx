import {
  type LinkInput,
  type LineChoices,
  Money,
  Period,
  type TransactionView,
  type TransactionsView,
} from "@budget/core";
import { Check, Landmark, ReceiptText, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CardHeading } from "@/components/card-heading";
import { Confirm } from "@/components/confirm";
import { ErrorBanner } from "@/components/error-banner";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useApp, useObservable } from "@/lib/app-context";
import type { TransactionsStore } from "@/state/transactions-store";

const SHOWS = ["All", "Needs a line", "Linked", "Cash", "Not budgeted"] as const;
type Show = (typeof SHOWS)[number];

export function TransactionsPage() {
  const [search, setSearch] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()));
  const asked = search.get("period");
  const period = asked && Period.PATTERN.test(asked) ? Period.parse(asked) : today;
  const { stores } = useApp();
  const store = stores.transactions(period.toString());
  const { status, view, saving, error } = useObservable(store);
  const accounts = useObservable(stores.accounts);

  useEffect(() => void store.load(), [store]);
  useEffect(() => void stores.accounts.load(), [stores]);
  const { sync } = useApp();
  // A sync that adds transactions drops the stores, so this reads the month again.
  useObservable(sync);
  useEffect(() => void sync.visit(), [sync]);

  const show = (SHOWS as readonly string[]).includes(search.get("show") ?? "")
    ? (search.get("show") as Show)
    : "All";
  const account = search.get("account") ?? "";
  const line = search.get("line") ?? "";
  const filter = (key: string, value: string) =>
    setSearch((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });

  return (
    <>
      <PageHeader eyebrow="Transactions" title={period.label()}>
        <MonthNav period={period} to={(p) => `/transactions?period=${p}`} />
      </PageHeader>
      <SyncLine />
      {error && <ErrorBanner text={error} onDismiss={() => store.dismissError()} />}
      {status === "loading" && <p className="text-muted-foreground">Loading…</p>}
      {status === "failed" && (
        <Button className="justify-self-start" onClick={() => store.load()}>
          Try again
        </Button>
      )}
      {view && (
        <Ledger
          view={view}
          store={store}
          show={show}
          account={account}
          line={line}
          accounts={accounts.accounts.map((a) => ({ id: a.id, label: `${a.name} ••${a.number}` }))}
          filter={filter}
        />
      )}
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {saving ? "Saving…" : status === "ready" && !error ? "All changes saved" : ""}
      </p>
      <Accounts />
    </>
  );
}

function Ledger({
  view,
  store,
  show,
  account,
  line,
  accounts,
  filter,
}: {
  view: TransactionsView;
  store: TransactionsStore;
  show: Show;
  account: string;
  line: string;
  accounts: { id: number; label: string }[];
  filter: (key: string, value: string) => void;
}) {
  const shown = view.transactions.filter(
    (t) =>
      (!account || String(t.account.id) === account) &&
      (!line || (t.link && linkValue(t.link) === line)) &&
      (show === "All" ||
        (show === "Needs a line" && !t.link) ||
        (show === "Linked" && (t.link?.kind === "expense" || t.link?.kind === "income")) ||
        (show === "Cash" && t.link?.kind === "cash") ||
        (show === "Not budgeted" && t.link?.kind === "excluded")),
  );
  const open = view.transactions.filter((t) => !t.link).length;
  const suggested = view.transactions.filter((t) => !t.link && t.suggestion).length;
  const lineName = line && view.choices ? lineLabel(view.choices, line) : null;

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="grid gap-4 px-5">
        <CardHeading
          icon={ReceiptText}
          tone="blue"
          title={`${view.transactions.length} transactions`}
        >
          <span className="text-sm text-muted-foreground">{open} need a line</span>
        </CardHeading>
        {!view.choices && view.transactions.length > 0 && (
          <p className="text-sm">
            {Period.parse(view.period).label()} has no budget yet, so these can only be marked not
            budgeted.{" "}
            <Link className="font-medium underline" to={`/budget/${view.period}`}>
              Set up {Period.parse(view.period).label()}
            </Link>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Show"
            value={show}
            options={SHOWS}
            onChange={(v) => filter("show", v === "All" ? "" : v)}
          />
          <select
            aria-label="Account"
            className="h-8 rounded-full border bg-card px-3 text-xs"
            value={account}
            onChange={(event) => filter("account", event.target.value)}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          {lineName && (
            <Button variant="outline" size="sm" onClick={() => filter("line", "")}>
              {lineName} <X />
            </Button>
          )}
          {suggested > 0 && (
            <Button size="sm" className="ml-auto" onClick={() => store.acceptSuggestions()}>
              <Sparkles /> Accept {suggested} {suggested === 1 ? "suggestion" : "suggestions"}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {view.transactions.length === 0 && (
          <p className="px-5 text-sm text-muted-foreground">
            No transactions in this month. Import a Rocket Money export on the{" "}
            <Link className="underline" to="/data">
              Data
            </Link>{" "}
            page.
          </p>
        )}
        {view.transactions.length > 0 && shown.length === 0 && (
          <p className="px-5 text-sm text-muted-foreground">Nothing matches these filters.</p>
        )}
        <ul className="divide-y">
          {shown.map((transaction) => (
            <Row
              key={transaction.id}
              transaction={transaction}
              choices={view.choices}
              store={store}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Row({
  transaction: t,
  choices,
  store,
}: {
  transaction: TransactionView;
  choices: LineChoices | null;
  store: TransactionsStore;
}) {
  const money = Money.of(Math.abs(t.amount), "USD").format();
  const label = `${t.payee}, ${t.date}, ${t.amount < 0 ? "in" : "out"} ${money}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 md:grid-cols-[5.5rem_minmax(0,1fr)_7rem_16rem_auto]">
      <span className="text-xs text-muted-foreground tabular-nums md:text-sm">
        {Period.parse(t.date.slice(0, 7)).label("short").split(" ")[0]} {Number(t.date.slice(8))}
      </span>
      <span className="col-start-1 row-start-2 min-w-0 md:col-start-auto md:row-start-auto">
        <span className="block truncate font-medium">{t.payee || t.description}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {t.account.name} ••{t.account.number} · {t.category}
        </span>
      </span>
      <span
        className={`col-start-2 row-start-1 text-right tabular-nums md:col-start-auto md:row-start-auto ${
          t.amount < 0 ? "font-medium text-tone-green" : ""
        }`}
      >
        {t.amount < 0 ? `+${money}` : money}
      </span>
      <div className="col-span-2 grid gap-1 md:col-span-1">
        <select
          aria-label={`Line for ${label}`}
          className={`h-9 w-full rounded-lg border bg-card px-2 text-sm ${t.link ? "" : "border-tone-orange"}`}
          value={t.link ? linkValue(t.link) : ""}
          onChange={(event) => store.link(t.id, parseLink(event.target.value))}
        >
          <option value="">Needs a line</option>
          {choices && choices.incomes.length > 0 && (
            <optgroup label="Income">
              {choices.incomes.map((income) => (
                <option key={income.id} value={`income-${income.id}`}>
                  {income.name}
                </option>
              ))}
            </optgroup>
          )}
          {choices &&
            groupByCategory(choices).map(([category, expenses]) => (
              <optgroup key={category} label={category}>
                {expenses.map((expense) => (
                  <option key={expense.id} value={`expense-${expense.id}`}>
                    {expense.name}
                  </option>
                ))}
              </optgroup>
            ))}
          <option value="cash">{t.amount < 0 ? "Cash paid in" : "Cash withdrawal"}</option>
          <option value="excluded">Not budgeted (transfer)</option>
        </select>
        {t.cash && (
          <Link
            className="text-xs text-muted-foreground underline"
            to={`/cash?period=${t.date.slice(0, 7)}`}
          >
            {t.amount < 0 ? "Paid in" : "Received"}{" "}
            {Money.of(t.cash.received, t.cash.currency).format()} in cash
          </Link>
        )}
        {t.suggestion && choices !== undefined && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start text-tone-blue"
            onClick={() => store.link(t.id, t.suggestion)}
          >
            <Check /> {suggestionText(t.suggestion, choices)}
          </Button>
        )}
      </div>
      <Confirm
        title="Delete this transaction?"
        text={`${label}. Delete it only if it is a duplicate: importing the same file again brings back what is missing.`}
        onConfirm={() => store.remove(t.id)}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete ${label}`}
          className="hidden md:inline-flex"
        >
          <Trash2 />
        </Button>
      </Confirm>
    </li>
  );
}

/** When the bank sync last ran, and a way to run it, if SimpleFIN is connected. */
function SyncLine() {
  const { sync } = useApp();
  const { view, busy, error } = useObservable(sync);
  if (!view?.status) return null;
  if (
    view.status !== "connected" ||
    view.accounts.some((a) => a.state === "unmatched" && a.usable)
  ) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-2 rounded-lg border border-tone-orange/60 bg-card px-3 py-2 text-sm"
      >
        <span className="flex-1">
          {view.status === "connected"
            ? "Bank sync found accounts to match before they sync."
            : "Bank sync needs attention: SimpleFIN stopped accepting the connection."}
        </span>
        <Link className="underline" to="/data">
          Open Data
        </Link>
      </div>
    );
  }
  const at = view.lastSyncedAt ? new Date(view.lastSyncedAt) : null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <RefreshCw className="size-3.5" aria-hidden />
      <span>{at ? `Bank sync ${ago(at)}` : "Not synced yet"}</span>
      {view.problems.length > 0 && (
        <span className="text-destructive">
          · {view.problems.length === 1 ? "a problem" : `${view.problems.length} problems`}, see
          Data
        </span>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2"
        disabled={busy}
        onClick={() => sync.syncNow()}
      >
        {busy ? "Syncing…" : "Sync now"}
      </Button>
      {error && <ErrorBanner text={error} onDismiss={() => sync.dismissError()} />}
    </div>
  );
}

function ago(at: Date): string {
  const minutes = Math.round((Date.now() - at.getTime()) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 90) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours} h ago`;
  return `on ${at.toLocaleDateString()}`;
}

function Accounts() {
  const { stores } = useApp();
  const { accounts, error } = useObservable(stores.accounts);
  if (accounts.length === 0 && !error) return null;
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={Landmark} tone="teal" title="Accounts" />
      </CardHeader>
      <CardContent className="px-5">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {accounts.map((a) => (
            <li key={a.id} className="grid gap-0.5 rounded-xl border px-4 py-3">
              <span className="font-medium">
                {a.name} <span className="text-muted-foreground">••{a.number}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {a.institution} · {a.type || "Account"} · {a.transactions} transactions
                {a.lastDate ? `, latest ${a.lastDate}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function linkValue(link: LinkInput): string {
  return link.kind === "excluded" || link.kind === "cash" ? link.kind : `${link.kind}-${link.id}`;
}

function parseLink(value: string): LinkInput | null {
  if (value === "excluded" || value === "cash") return { kind: value };
  const match = /^(expense|income)-(\d+)$/.exec(value);
  return match ? { kind: match[1] as "expense" | "income", id: Number(match[2]) } : null;
}

function lineLabel(choices: LineChoices, value: string): string | null {
  const link = parseLink(value);
  if (!link || link.kind === "excluded" || link.kind === "cash") return null;
  const list = link.kind === "expense" ? choices.expenses : choices.incomes;
  return list.find((line) => line.id === link.id)?.name ?? null;
}

function suggestionText(link: LinkInput, choices: LineChoices | null): string {
  if (link.kind === "excluded") return "Not budgeted";
  if (link.kind === "cash") return "Cash withdrawal";
  return `Use ${choices ? (lineLabel(choices, linkValue(link)) ?? "suggestion") : "suggestion"}`;
}

function groupByCategory(choices: LineChoices): [string, LineChoices["expenses"]][] {
  const groups = new Map<string, LineChoices["expenses"]>();
  for (const expense of choices.expenses) {
    groups.set(expense.category, [...(groups.get(expense.category) ?? []), expense]);
  }
  return [...groups];
}
