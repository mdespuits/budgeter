import { randomUUID } from "node:crypto";
import { type ConverterFactory, type Currency, type IncomeSnapshot, Money } from "@budget/core";
import { Collection, type Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { BankTransaction } from "../../ledger/domain/bank-transaction.js";
import type { Positioned } from "./line-order.js";
import { Month } from "./month.js";

/** Money expected to come in during one month. Always in dollars. */
@Entity({ tableName: "income" })
export class Income implements Positioned {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => Month, deleteRule: "cascade" })
  readonly month: Rel<Month>;

  /** Identifies the same income across separate months. Kept when copied. */
  @Property({ type: "text" })
  readonly key: string;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "integer", fieldName: "expected" })
  private expectedMinor: number;

  @Property({ type: "integer", fieldName: "position" })
  private currentPosition: number;

  // The owning field is private to BankTransaction, so its name is not in the type.
  @OneToMany({ entity: () => BankTransaction, mappedBy: "incomeLink" as never })
  private readonly transactions = new Collection<BankTransaction>(this);

  constructor(
    month: Rel<Month>,
    name: string,
    expected: Money,
    position: number,
    key: string = randomUUID(),
  ) {
    this.month = month;
    this.key = key;
    this.currentName = name;
    this.expectedMinor = expected.minor;
    this.currentPosition = position;
  }

  get name(): string {
    return this.currentName;
  }

  get expected(): Money {
    return Money.of(this.expectedMinor, "USD");
  }

  linked(): BankTransaction[] {
    return this.transactions.getItems(false);
  }

  /** Money in from linked transactions, each converted, then added. */
  receivedIn(currency: Currency, converters: ConverterFactory): Money {
    return this.linked().reduce(
      (total, transaction) => total.plus(converters.convert(transaction.received, currency)),
      Money.zero(currency),
    );
  }

  attach(transaction: BankTransaction): void {
    this.transactions.add(transaction);
  }

  detach(transaction: BankTransaction): void {
    this.transactions.remove(transaction);
  }

  /** Before the line is deleted: its transactions are kept, unlinked. */
  release(): void {
    // linked() is a copy, so unlinking while looping is safe.
    for (const transaction of this.linked()) transaction.unlink();
  }

  get position(): number {
    return this.currentPosition;
  }

  rename(name: string): void {
    this.currentName = name;
  }

  expect(minor: number): void {
    this.expectedMinor = Money.of(minor, "USD").minor;
  }

  placeAt(position: number): void {
    this.currentPosition = position;
  }

  /** Memento: everything entered for this income. */
  snapshot(): IncomeSnapshot {
    return { key: this.key, name: this.name, expected: this.expected.minor };
  }

  /** Prototype: the same expected income, in another month. */
  copy(month: Month): Income {
    return new Income(month, this.name, this.expected, this.position, this.key);
  }
}
