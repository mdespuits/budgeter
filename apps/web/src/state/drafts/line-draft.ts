import { type Currency, type ExpenseView, type IncomeView, Money } from "@budget/core";

/** Thrown for what a person typed. The message is shown beside the form. */
export class DraftError extends Error {}

export function readName(typed: string): string {
  const name = typed.trim();
  if (!name) throw new DraftError("Enter a name.");
  if (name.length > 80) throw new DraftError("Use 80 characters or fewer.");
  return name;
}

/** An empty box means zero. */
export function readAmount(typed: string, currency: Currency): number {
  return Money.parse(typed.trim() || "0", currency).minor;
}

export function amountText(minor: number, currency: Currency): string {
  return minor === 0 ? "" : Money.of(minor, currency).formatPlain();
}

export interface ExpenseFields {
  name: string;
  currency: Currency;
  assigned: string;
  /** Left out when the actual comes from transactions or cash. */
  actual?: string;
}

/** What the expense form holds. Reads into only the fields that changed. */
export class ExpenseDraft {
  private constructor(
    readonly fields: ExpenseFields,
    private readonly original: ExpenseView | null,
  ) {}

  static blank(currency: Currency = "USD"): ExpenseDraft {
    return new ExpenseDraft({ name: "", currency, assigned: "" }, null);
  }

  static of(expense: ExpenseView): ExpenseDraft {
    const locked = expense.linked + expense.cash > 0;
    return new ExpenseDraft(
      {
        name: expense.name,
        currency: expense.currency,
        assigned: amountText(expense.assigned, expense.currency),
        ...(!locked && { actual: amountText(expense.actual, expense.currency) }),
      },
      expense,
    );
  }

  with(change: Partial<ExpenseFields>): ExpenseDraft {
    return new ExpenseDraft({ ...this.fields, ...change }, this.original);
  }

  /** The values for a new expense. Throws `DraftError` for anything unreadable. */
  create(): { name: string; currency: Currency; assigned: number } {
    const { name, currency, assigned } = this.read();
    return { name, currency, assigned };
  }

  /** Only what differs from the expense as it was. Empty when nothing did. */
  changes(): Partial<{ name: string; currency: Currency; assigned: number; actual: number }> {
    const read = this.read();
    const was = this.original;
    if (!was) throw new Error("A new expense has no changes; use create().");
    return {
      ...(read.name !== was.name && { name: read.name }),
      ...(read.currency !== was.currency && { currency: read.currency }),
      ...(read.assigned !== was.assigned && { assigned: read.assigned }),
      ...(read.actual !== undefined && read.actual !== was.actual && { actual: read.actual }),
    };
  }

  private read() {
    const { name, currency, assigned, actual } = this.fields;
    return {
      name: readName(name),
      currency,
      assigned: readAmount(assigned, currency),
      actual: actual === undefined ? undefined : readAmount(actual, currency),
    };
  }
}

/** What the income form holds. Income is always in dollars. */
export class IncomeDraft {
  private constructor(
    readonly name: string,
    readonly expected: string,
    private readonly original: IncomeView | null,
  ) {}

  static blank(): IncomeDraft {
    return new IncomeDraft("", "", null);
  }

  static of(income: IncomeView): IncomeDraft {
    return new IncomeDraft(income.name, amountText(income.expected, "USD"), income);
  }

  with(change: Partial<{ name: string; expected: string }>): IncomeDraft {
    return new IncomeDraft(
      change.name ?? this.name,
      change.expected ?? this.expected,
      this.original,
    );
  }

  create(): { name: string; expected: number } {
    return { name: readName(this.name), expected: readAmount(this.expected, "USD") };
  }

  changes(): Partial<{ name: string; expected: number }> {
    const read = this.create();
    const was = this.original;
    if (!was) throw new Error("A new income has no changes; use create().");
    return {
      ...(read.name !== was.name && { name: read.name }),
      ...(read.expected !== was.expected && { expected: read.expected }),
    };
  }
}
