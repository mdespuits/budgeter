import { randomUUID } from "node:crypto";
import { type ConverterFactory, type Currency, type ExpenseSnapshot, Money } from "@budget/core";
import { Collection, type Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { BankTransaction } from "../../ledger/domain/bank-transaction.js";
import { BudgetNode } from "./budget-node.js";
import { Category } from "./category.js";
import { ConflictError } from "./errors.js";
import type { Positioned } from "./line-order.js";

/** Composite leaf: one line of the budget, in its own currency. */
@Entity({ tableName: "expense" })
export class Expense extends BudgetNode implements Positioned {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => Category, deleteRule: "cascade" })
  readonly category: Rel<Category>;

  /** Identifies the same expense across separate months. Kept when copied. */
  @Property({ type: "text" })
  readonly key: string;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "text", fieldName: "currency" })
  private currentCurrency: Currency;

  @Property({ type: "integer", fieldName: "assigned" })
  private assignedMinor: number;

  @Property({ type: "integer", fieldName: "actual" })
  private actualMinor = 0;

  @Property({ type: "integer", fieldName: "position" })
  private currentPosition: number;

  // The owning field is private to BankTransaction, so its name is not in the type.
  @OneToMany({ entity: () => BankTransaction, mappedBy: "expenseLink" as never })
  private readonly transactions = new Collection<BankTransaction>(this);

  constructor(
    category: Rel<Category>,
    name: string,
    assigned: Money,
    position: number,
    key: string = randomUUID(),
  ) {
    super();
    this.category = category;
    this.key = key;
    this.currentName = name;
    this.currentCurrency = assigned.currency;
    this.assignedMinor = assigned.minor;
    this.currentPosition = position;
  }

  get name(): string {
    return this.currentName;
  }

  get currency(): Currency {
    return this.currentCurrency;
  }

  get assigned(): Money {
    return Money.of(this.assignedMinor, this.currency);
  }

  /** The total of linked transactions, or the amount typed when there are none. */
  get actual(): Money {
    return this.actualIn(this.currency, this.category.month.converters);
  }

  /** Transactions counted in the actual. */
  linked(): BankTransaction[] {
    return this.transactions.getItems(false);
  }

  get available(): Money {
    return this.assigned.minus(this.actual);
  }

  get position(): number {
    return this.currentPosition;
  }

  rename(name: string): void {
    this.currentName = name;
  }

  /** Relabels the amounts. It does not convert them. */
  changeCurrency(currency: Currency): void {
    this.currentCurrency = currency;
  }

  assign(minor: number): void {
    this.assignedMinor = Money.of(minor, this.currency).minor;
  }

  recordActual(minor: number): void {
    if (this.linked().length > 0) {
      throw new ConflictError(
        `${this.name}'s actual comes from its transactions. Unlink them to type one.`,
      );
    }
    this.actualMinor = Money.of(minor, this.currency).minor;
  }

  placeAt(position: number): void {
    this.currentPosition = position;
  }

  assignedIn(currency: Currency, converters: ConverterFactory): Money {
    return converters.convert(this.assigned, currency);
  }

  /** Each transaction is converted, then they are added, like every other total. */
  actualIn(currency: Currency, converters: ConverterFactory): Money {
    const linked = this.linked();
    if (linked.length === 0) {
      return converters.convert(Money.of(this.actualMinor, this.currency), currency);
    }
    return linked.reduce(
      (total, transaction) => total.plus(converters.convert(transaction.spent, currency)),
      Money.zero(currency),
    );
  }

  /** Called by the transaction, which owns the link. */
  attach(transaction: BankTransaction): void {
    this.transactions.add(transaction);
  }

  detach(transaction: BankTransaction): void {
    this.transactions.remove(transaction);
  }

  /** Before the expense is deleted: its transactions are kept, unlinked. */
  release(): void {
    // linked() is a copy, so unlinking while looping is safe.
    for (const transaction of this.linked()) transaction.unlink();
  }

  /** Memento: everything entered for this expense. */
  snapshot(): ExpenseSnapshot {
    return {
      key: this.key,
      name: this.name,
      currency: this.currency,
      assigned: this.assigned.minor,
      // What was typed. Linked totals come back with the transactions.
      actual: this.actualMinor,
    };
  }

  /** Prototype: keeps the key and assigned amount. The actual starts at zero. */
  copy(category: Category): Expense {
    return new Expense(category, this.name, this.assigned, this.position, this.key);
  }
}
