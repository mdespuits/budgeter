import { randomUUID } from "node:crypto";
import { type CategorySnapshot, Money } from "@budget/core";
import { Collection, type Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { BudgetGroup } from "./budget-node.js";
import { Expense } from "./expense.js";
import { LineOrder, type Positioned } from "./line-order.js";
import { Month } from "./month.js";

/** Composite group: a named set of expenses within one month. */
@Entity({ tableName: "category" })
export class Category extends BudgetGroup implements Positioned {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => Month, deleteRule: "cascade" })
  readonly month: Rel<Month>;

  /** Identifies the same category across separate months. Kept when copied. */
  @Property({ type: "text" })
  readonly key: string;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "integer", fieldName: "position" })
  private currentPosition: number;

  @OneToMany({ entity: () => Expense, mappedBy: "category", orphanRemoval: true })
  private readonly lines = new Collection<Expense>(this);

  constructor(month: Rel<Month>, name: string, position: number, key: string = randomUUID()) {
    super();
    this.month = month;
    this.key = key;
    this.currentName = name;
    this.currentPosition = position;
  }

  get name(): string {
    return this.currentName;
  }

  get position(): number {
    return this.currentPosition;
  }

  rename(name: string): void {
    this.currentName = name;
  }

  placeAt(position: number): void {
    this.currentPosition = position;
  }

  children(): Expense[] {
    return this.order().sorted();
  }

  addExpense(name: string, assigned: Money, key?: string): Expense {
    const expense = new Expense(this, name, assigned, this.order().next(), key);
    this.lines.add(expense);
    return expense;
  }

  findExpense(id: number): Expense | undefined {
    return this.children().find((expense) => expense.id === id);
  }

  moveExpense(expense: Expense, position: number): void {
    this.order().move(expense, position);
  }

  removeExpense(expense: Expense): void {
    expense.release();
    this.lines.remove(expense);
    this.order().close();
  }

  findExpenseByKey(key: string): Expense | undefined {
    return this.children().find((expense) => expense.key === key);
  }

  release(): void {
    for (const expense of this.children()) expense.release();
  }

  /** Memento: everything entered in this category. */
  snapshot(): CategorySnapshot {
    return {
      key: this.key,
      name: this.name,
      expenses: this.children().map((expense) => expense.snapshot()),
    };
  }

  restore(snapshot: CategorySnapshot): void {
    for (const { key, name, currency, assigned, actual } of snapshot.expenses) {
      this.addExpense(name, Money.of(assigned, currency), key).recordActual(actual);
    }
  }

  /** Prototype: the same category and expenses, in another month. */
  copy(month: Month): Category {
    const copy = new Category(month, this.name, this.position, this.key);
    for (const expense of this.children()) copy.lines.add(expense.copy(copy));
    return copy;
  }

  private order(): LineOrder<Expense> {
    return new LineOrder(this.lines.getItems(false));
  }
}
