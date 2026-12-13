import { CURRENCIES, type CashEntryView, Money } from "@budget/core";
import { Check, Search, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountInput, Sheet, SheetField } from "@/components/ui/sheet";
import { useApp, useObservable } from "@/lib/app-context";
import { type LineChoice, LineChoices } from "@/lib/line-choices";
import { CashDraft, type CashDraftKind, dayOf } from "@/state/drafts/cash-draft";
import { Confirm } from "./confirm";
import { Segmented } from "./segmented";

const KINDS = ["spent", "added"] as const satisfies readonly CashDraftKind[];

/**
 * Logging cash with a thumb: amount first, then what it was for and which
 * line it counts in. `entry` edits one already logged; without it, adds.
 */
export function CashSheet({
  open,
  entry,
  onClose,
}: {
  open: boolean;
  entry?: CashEntryView;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={entry ? "Cash entry" : "Add cash"}
      onOpenAutoFocus={(event) => {
        // Straight to the amount, so the number pad comes up.
        event.preventDefault();
        document.getElementById("cash-amount")?.focus();
      }}
    >
      {open && <CashForm key={entry?.id ?? "new"} entry={entry} onClose={onClose} />}
    </Sheet>
  );
}

function CashForm({ entry, onClose }: { entry?: CashEntryView; onClose: () => void }) {
  const { stores, preferences } = useApp();
  const { cashCurrency } = useObservable(preferences);
  const [today] = useState(() => new Date());
  const [draft, setDraft] = useState(() =>
    entry ? CashDraft.of(entry) : CashDraft.blank(today, cashCurrency),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const { fields } = draft;
  const spent = fields.kind === "spent";

  // The lines to choose from belong to the month of the date chosen.
  const store = stores.cash(draft.period);
  const { view, status } = useObservable(store);
  useEffect(() => void store.load(), [store]);
  const choices = view && view.period === draft.period ? LineChoices.of(view) : null;
  const change = (next: Partial<typeof fields>) => {
    setDraft(draft.with(next));
    setProblem(null);
    setSaved(null);
  };

  const save = async (another: boolean) => {
    let request;
    try {
      request = draft.isNew ? draft.create() : draft.changes();
    } catch (error) {
      return setProblem(error instanceof Error ? error.message : "Not valid.");
    }
    setBusy(true);
    const ok = draft.isNew
      ? await store.add(draft.create())
      : Object.keys(request).length === 0 ||
        // The month it was in answers for it, even when a new date moves it.
        (await stores.cash(entry!.date.slice(0, 7)).update(entry!.id, draft.changes()));
    setBusy(false);
    if (!ok) {
      const owner = draft.isNew ? store : stores.cash(entry!.date.slice(0, 7));
      return setProblem(owner.snapshot().error ?? "It wasn't saved. Try again.");
    }
    preferences.payCashIn(fields.currency);
    if (!another) return onClose();
    setSaved(
      `Saved ${Money.of(Money.parse(fields.amount, fields.currency).minor, fields.currency).format()} for ${fields.description.trim()}.`,
    );
    setDraft(draft.next());
    amountRef.current?.focus();
  };

  return (
    <form
      className="flex flex-1 flex-col gap-5 [&>*]:min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <Segmented
        size="lg"
        label="Kind of entry"
        value={fields.kind}
        options={KINDS}
        labels={{ spent: "Spent", added: "Added to wallet" }}
        onChange={(kind) => change({ kind })}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <SheetField label="Amount" htmlFor="cash-amount">
          <AmountInput
            id="cash-amount"
            inputRef={amountRef}
            currency={fields.currency}
            value={fields.amount}
            onChange={(amount) => change({ amount })}
          />
        </SheetField>
        <div className="grid h-16 items-center">
          <Segmented
            label="Currency of the cash"
            value={fields.currency}
            options={CURRENCIES}
            onChange={(currency) => change({ currency })}
          />
        </div>
      </div>
      <SheetField label={spent ? "What for" : "Where from"} htmlFor="cash-what">
        <Input
          id="cash-what"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={200}
          className="h-12 text-base"
          placeholder={spent ? "Tacos, taxi, market…" : "Already in my wallet"}
          value={fields.description}
          onChange={(e) => change({ description: e.target.value })}
        />
      </SheetField>
      <SheetField label="When">
        <DayPicker date={fields.date} today={today} onChange={(date) => change({ date })} />
      </SheetField>
      {spent && (
        <SheetField label="Counts in">
          {status === "loading" && !choices && (
            <p className="text-sm text-muted-foreground">Loading lines…</p>
          )}
          {choices && view?.expenses === null && (
            <p className="text-sm text-muted-foreground">
              This month has no budget yet, so it counts in no line for now.{" "}
              <Link
                className="font-medium underline"
                to={`/budget/${draft.period}`}
                onClick={onClose}
              >
                Set up the month
              </Link>
            </p>
          )}
          {choices && choices.count > 0 && (
            <LinePicker
              choices={choices}
              value={fields.expenseId}
              onChange={(expenseId) => change({ expenseId })}
            />
          )}
        </SheetField>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <p role="status" className="text-sm text-good empty:hidden">
        {saved && (
          <>
            <Check className="mr-1 inline size-4" aria-hidden />
            {saved}
          </>
        )}
      </p>
      <div className="sticky bottom-0 -mx-4 mt-auto grid gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
          {draft.isNew ? (
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={busy}
              onClick={() => void save(true)}
            >
              Save & add another
            </Button>
          ) : (
            <DeleteEntry entry={entry!} onDeleted={onClose} />
          )}
        </div>
      </div>
    </form>
  );
}

function DeleteEntry({ entry, onDeleted }: { entry: CashEntryView; onDeleted: () => void }) {
  const { stores } = useApp();
  return (
    <Confirm
      title="Delete this cash entry?"
      text={`${entry.description}, ${entry.date}. Cash on hand changes to match. This can't be undone.`}
      onConfirm={() => {
        void stores.cash(entry.date.slice(0, 7)).remove(entry.id);
        onDeleted();
      }}
    >
      <Button type="button" size="lg" variant="outline" className="text-destructive">
        <Trash2 /> Delete
      </Button>
    </Confirm>
  );
}

/** Today and yesterday as one tap. Any other day from the calendar. */
function DayPicker({
  date,
  today,
  onChange,
}: {
  date: string;
  today: Date;
  onChange: (date: string) => void;
}) {
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const quick = [
    ["Today", dayOf(today)],
    ["Yesterday", dayOf(yesterday)],
  ] as const;
  const other = !quick.some(([, day]) => day === date);
  return (
    <div className="flex flex-wrap gap-2">
      {quick.map(([label, day]) => (
        <Chip key={label} pressed={date === day} onClick={() => onChange(day)}>
          {label}
        </Chip>
      ))}
      <label
        className={`relative inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium ${other ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
      >
        {other ? CashDraft.dayLabel(date, today) : "Other day"}
        <input
          type="date"
          aria-label="Pick a day"
          required
          className="absolute inset-0 opacity-0"
          value={date}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

/** Lines used most this month first, then all of them, searchable when there are many. */
function LinePicker({
  choices,
  value,
  onChange,
}: {
  choices: LineChoices;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(choices.recent.length === 0);
  const chip = (line: LineChoice) => (
    <Chip key={line.id} pressed={value === line.id} onClick={() => onChange(line.id)}>
      {line.name}
    </Chip>
  );
  const groups = choices.matching(query);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Chip pressed={value === null} onClick={() => onChange(null)}>
          Not sure yet
        </Chip>
        {choices.recent.map(chip)}
        {/* A chosen line stays visible even when it is not a recent one. */}
        {value !== null &&
          !showAll &&
          !choices.recent.some((line) => line.id === value) &&
          choices.byCategory
            .flatMap(([, lines]) => lines)
            .filter((l) => l.id === value)
            .map(chip)}
      </div>
      {!showAll ? (
        <Button
          type="button"
          variant="link"
          className="justify-self-start px-0"
          onClick={() => setShowAll(true)}
        >
          All {choices.count} lines
        </Button>
      ) : (
        <>
          {choices.count > 8 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
              <Input
                aria-label="Find a line"
                placeholder="Find a line"
                autoComplete="off"
                className="h-10 pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          {groups.map(([category, lines]) => (
            <div key={category} className="grid gap-2">
              <span className="text-xs text-muted-foreground">{category}</span>
              <div className="flex flex-wrap gap-2">{lines.map(chip)}</div>
            </div>
          ))}
          {groups.length === 0 && (
            <p className="text-sm text-muted-foreground">No line matches “{query}”.</p>
          )}
        </>
      )}
    </div>
  );
}

function Chip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex h-10 max-w-full items-center gap-1.5 truncate rounded-full border px-4 text-sm font-medium ${pressed ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}
    >
      {pressed && <Check className="size-4 shrink-0" aria-hidden />}
      <span className="truncate">{children}</span>
    </button>
  );
}
