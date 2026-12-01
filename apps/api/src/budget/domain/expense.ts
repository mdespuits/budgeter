import { randomUUID } from "node:crypto";
import { type ConverterFactory, type Currency, type ExpenseSnapshot, Money } from "@budget/core";
import type { Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { BudgetNode } from "./budget-node.js";
import { Category } from "./category.js";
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

  get actual(): Money {
    return Money.of(this.actualMinor, this.currency);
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
    this.actualMinor = Money.of(minor, this.currency).minor;
  }

  placeAt(position: number): void {
    this.currentPosition = position;
  }

  assignedIn(currency: Currency, converters: ConverterFactory): Money {
    return converters.convert(this.assigned, currency);
  }

  actualIn(currency: Currency, converters: ConverterFactory): Money {
    return converters.convert(this.actual, currency);
  }

  /** Memento: everything entered for this expense. */
  snapshot(): ExpenseSnapshot {
    return {
      key: this.key,
      name: this.name,
      currency: this.currency,
      assigned: this.assigned.minor,
      actual: this.actual.minor,
    };
  }

  /** Prototype: keeps the key and assigned amount. The actual starts at zero. */
  copy(category: Category): Expense {
    return new Expense(category, this.name, this.assigned, this.position, this.key);
  }
}
