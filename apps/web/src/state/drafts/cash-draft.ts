import {
  type CashEntryView,
  type CreateCashEntry,
  type Currency,
  Money,
  Period,
  type UpdateCashEntry,
} from "@budget/core";
import { DraftError } from "./line-draft";

export type CashDraftKind = "spent" | "added";

export interface CashFields {
  kind: CashDraftKind;
  amount: string;
  currency: Currency;
  description: string;
  date: string;
  /** Null for "not sure yet". */
  expenseId: number | null;
}

/** A local calendar day, written 2026-12-31. */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** What the cash form holds, ready for the next purchase. */
export class CashDraft {
  private constructor(
    readonly fields: CashFields,
    private readonly original: CashEntryView | null,
  ) {}

  static blank(today: Date, currency: Currency = "MXN"): CashDraft {
    return new CashDraft(
      { kind: "spent", amount: "", currency, description: "", date: dayOf(today), expenseId: null },
      null,
    );
  }

  static of(entry: CashEntryView): CashDraft {
    return new CashDraft(
      {
        kind: entry.kind,
        amount: Money.of(entry.amount, entry.currency).formatPlain(),
        currency: entry.currency,
        description: entry.description,
        date: entry.date,
        expenseId: entry.expense?.id ?? null,
      },
      entry,
    );
  }

  get isNew(): boolean {
    return this.original === null;
  }

  /** The month whose budget lines can be chosen. */
  get period(): string {
    return this.fields.date.slice(0, 7);
  }

  with(change: Partial<CashFields>): CashDraft {
    const fields = { ...this.fields, ...change };
    // Lines belong to one month, and only spending counts in one.
    if (fields.date.slice(0, 7) !== this.period || fields.kind === "added") fields.expenseId = null;
    return new CashDraft(fields, this.original);
  }

  /** Keeps the date, currency and kind for the next entry, clears the rest. */
  next(): CashDraft {
    return new CashDraft({ ...this.fields, amount: "", description: "", expenseId: null }, null);
  }

  create(): CreateCashEntry {
    const { kind, currency, date, expenseId } = this.fields;
    return {
      kind,
      date,
      currency,
      amount: this.amount(),
      description: this.description(),
      expenseId: kind === "spent" ? expenseId : null,
    };
  }

  changes(): UpdateCashEntry {
    const was = this.original;
    if (!was) throw new Error("A new entry has no changes; use create().");
    const read = this.create();
    return {
      ...(read.date !== was.date && { date: read.date }),
      ...(read.description !== was.description && { description: read.description }),
      ...(read.amount !== was.amount && { amount: read.amount }),
      ...(read.currency !== was.currency && { currency: read.currency }),
      // A new date moves it to another month, where the server finds the same line by key.
      ...(read.expenseId !== (was.expense?.id ?? null) &&
        (read.date === was.date || read.expenseId !== null) && { expenseId: read.expenseId }),
    };
  }

  private amount(): number {
    const minor = Money.parse(this.fields.amount, this.fields.currency).minor;
    if (minor === 0) throw new DraftError("Enter an amount above zero.");
    return minor;
  }

  private description(): string {
    const text = this.fields.description.trim();
    // A line is enough to say what it was for.
    if (!text) throw new DraftError("Say what it was for.");
    if (text.length > 200) throw new DraftError("Use 200 characters or fewer.");
    return text;
  }

  /** "Today", "Yesterday" or "Dec 3", from the viewer's today. */
  static dayLabel(date: string, today: Date): string {
    if (date === dayOf(today)) return "Today";
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (date === dayOf(yesterday)) return "Yesterday";
    return `${Period.parse(date.slice(0, 7)).label("short").split(" ")[0]} ${Number(date.slice(8))}`;
  }
}
