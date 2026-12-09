import { randomUUID } from "node:crypto";
import { type CashKind, type Currency, Money, Period } from "@budget/core";
import type { Rel } from "@mikro-orm/core";
import { Entity, Index, ManyToOne, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { ConflictError } from "../../budget/domain/errors.js";
import { Expense } from "../../budget/domain/expense.js";

export interface CashFacts {
  date: string;
  description: string;
  amount: Money;
}

/**
 * Cash that moved without a bank: spent on something, or added to what is on
 * hand. Spending can count toward one expense, in the month of its date.
 */
@Entity({ tableName: "cash_entry" })
@Index({ properties: ["currentDate"] as never })
export class CashEntry {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  /** Identifies the entry in exports, so importing twice adds it once. */
  @Property({ type: "text", unique: true })
  readonly key: string;

  @Property({ type: "text" })
  readonly kind: CashKind;

  @Property({ type: "text", fieldName: "date" })
  private currentDate: string;

  @Property({ type: "text", fieldName: "description" })
  private currentDescription: string;

  @Property({ type: "integer", fieldName: "amount" })
  private amountMinor: number;

  @Property({ type: "text", fieldName: "currency" })
  private currentCurrency: Currency;

  @ManyToOne({
    entity: () => Expense,
    fieldName: "expense_id",
    nullable: true,
    deleteRule: "set null",
  })
  private expenseLink: Rel<Expense> | null = null;

  constructor(kind: CashKind, facts: CashFacts, key: string = randomUUID()) {
    this.kind = kind;
    this.key = key;
    this.currentDate = facts.date;
    this.currentDescription = facts.description;
    this.currentCurrency = facts.amount.currency;
    this.amountMinor = CashEntry.positive(facts.amount).minor;
  }

  get date(): string {
    return this.currentDate;
  }

  get description(): string {
    return this.currentDescription;
  }

  /** Above zero. `change` gives the direction. */
  get amount(): Money {
    return Money.of(this.amountMinor, this.currentCurrency);
  }

  /** What this does to the cash on hand. */
  get change(): Money {
    return this.kind === "added"
      ? this.amount
      : Money.zero(this.amount.currency).minus(this.amount);
  }

  get period(): Period {
    return Period.parse(this.date.slice(0, 7));
  }

  get expense(): Expense | null {
    return this.expenseLink;
  }

  describe(description: string): void {
    this.currentDescription = description;
  }

  /** Moving to another month drops the line: lines belong to one month. */
  redate(date: string): void {
    const moved = date.slice(0, 7) !== this.date.slice(0, 7);
    if (moved) this.unlink();
    this.currentDate = date;
  }

  /** Changing the currency relabels the amount. It does not convert it. */
  record(amount: Money): void {
    this.amountMinor = CashEntry.positive(amount).minor;
    this.currentCurrency = amount.currency;
  }

  countIn(expense: Expense): void {
    if (this.kind !== "spent") {
      throw new ConflictError("Only cash that was spent can count in a budget line.");
    }
    if (!expense.category.month.period.equals(this.period)) {
      throw new ConflictError(
        `Cash spent in ${this.period.label()} can only count in ${this.period.label()}.`,
      );
    }
    this.unlink();
    this.expenseLink = expense;
    expense.attachCash(this);
  }

  unlink(): void {
    this.expenseLink?.detachCash(this);
    this.expenseLink = null;
  }

  private static positive(amount: Money): Money {
    if (amount.minor <= 0) throw new ConflictError("Enter an amount above zero.");
    return amount;
  }
}
