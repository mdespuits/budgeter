import { createHash } from "node:crypto";
import { type LinkInput, Money, Period } from "@budget/core";
import type { Rel } from "@mikro-orm/core";
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from "@mikro-orm/decorators/legacy";
import { ConflictError } from "../../budget/domain/errors.js";
import { Expense } from "../../budget/domain/expense.js";
import { Income } from "../../budget/domain/income.js";
import { Account } from "./account.js";

export interface TransactionFacts {
  date: string;
  payee: string;
  description: string;
  /** USD cents. Positive is money out. */
  amount: number;
  category: string;
}

/**
 * One line of a bank statement, in dollars. It counts toward at most one
 * expense or income line, and only one in the month of its date.
 */
@Entity({ tableName: "bank_transaction" })
@Unique({ properties: ["fingerprint", "occurrence"] })
@Index({ properties: ["date"] })
export class BankTransaction {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => Account, deleteRule: "cascade" })
  readonly account: Rel<Account>;

  @Property({ type: "text" })
  readonly date: string;

  @Property({ type: "text" })
  readonly payee: string;

  @Property({ type: "text" })
  readonly description: string;

  @Property({ type: "integer" })
  readonly amount: number;

  @Property({ type: "text" })
  readonly category: string;

  /** The same for the same transaction in every export. See `fingerprintOf`. */
  @Property({ type: "text" })
  readonly fingerprint: string;

  /** 0 for the first identical transaction, 1 for the second… */
  @Property({ type: "integer" })
  readonly occurrence: number;

  @ManyToOne({
    entity: () => Expense,
    fieldName: "expense_id",
    nullable: true,
    deleteRule: "set null",
  })
  private expenseLink: Rel<Expense> | null = null;

  @ManyToOne({
    entity: () => Income,
    fieldName: "income_id",
    nullable: true,
    deleteRule: "set null",
  })
  private incomeLink: Rel<Income> | null = null;

  @Property({ type: "boolean" })
  private excluded = false;

  constructor(account: Rel<Account>, facts: TransactionFacts, occurrence: number) {
    this.account = account;
    this.date = facts.date;
    this.payee = facts.payee;
    this.description = facts.description;
    this.amount = Money.of(facts.amount, "USD").minor;
    this.category = facts.category;
    this.fingerprint = BankTransaction.fingerprintOf(account, facts);
    this.occurrence = occurrence;
  }

  /**
   * Payee and category are left out: Rocket Money renames them later. Identical
   * transactions share it, and `occurrence` tells them apart.
   */
  static fingerprintOf(
    account: { institution: string; number: string },
    facts: Pick<TransactionFacts, "date" | "amount" | "description">,
  ): string {
    return createHash("sha256")
      .update(
        JSON.stringify([
          account.institution,
          account.number,
          facts.date,
          facts.amount,
          facts.description,
        ]),
      )
      .digest("hex")
      .slice(0, 40);
  }

  get period(): Period {
    return Period.parse(this.date.slice(0, 7));
  }

  /** Money out, in dollars. A refund is negative. */
  get spent(): Money {
    return Money.of(this.amount, "USD");
  }

  /** Money in, in dollars. */
  get received(): Money {
    return Money.of(-this.amount, "USD");
  }

  get expense(): Expense | null {
    return this.expenseLink;
  }

  get income(): Income | null {
    return this.incomeLink;
  }

  get link(): LinkInput | null {
    if (this.expenseLink) return { kind: "expense", id: this.expenseLink.id };
    if (this.incomeLink) return { kind: "income", id: this.incomeLink.id };
    return this.excluded ? { kind: "excluded" } : null;
  }

  isUnassigned(): boolean {
    return this.link === null;
  }

  linkToExpense(expense: Expense): void {
    this.requireSameMonth(expense.category.month.period);
    this.unlink();
    this.expenseLink = expense;
    expense.attach(this);
  }

  linkToIncome(income: Income): void {
    this.requireSameMonth(income.month.period);
    this.unlink();
    this.incomeLink = income;
    income.attach(this);
  }

  /** Counts nowhere, such as a transfer between the person's own accounts. */
  exclude(): void {
    this.unlink();
    this.excluded = true;
  }

  unlink(): void {
    this.expenseLink?.detach(this);
    this.incomeLink?.detach(this);
    this.expenseLink = null;
    this.incomeLink = null;
    this.excluded = false;
  }

  private requireSameMonth(period: Period): void {
    if (!period.equals(this.period)) {
      throw new ConflictError(
        `A transaction from ${this.period.label()} can only count in ${this.period.label()}.`,
      );
    }
  }
}
