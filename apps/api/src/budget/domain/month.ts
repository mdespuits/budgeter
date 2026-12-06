import {
  ConverterFactory,
  type Currency,
  ExchangeRate,
  Money,
  type MonthSnapshot,
  Period,
} from "@budget/core";
import { Collection } from "@mikro-orm/core";
import { Entity, OneToMany, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import { ExchangeRateType, PeriodType } from "../infrastructure/types.js";
import { BudgetGroup } from "./budget-node.js";
import { Category } from "./category.js";
import { ConflictError, NotFoundError } from "./errors.js";
import type { Expense } from "./expense.js";
import { Income } from "./income.js";
import { LineOrder } from "./line-order.js";

/**
 * Root of one month's budget. Everything in it belongs to this month only, so
 * no change here can reach another month.
 */
@Entity({ tableName: "month" })
export class Month extends BudgetGroup {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @Property({ type: PeriodType, unique: true })
  readonly period: Period;

  @Property({ type: ExchangeRateType, fieldName: "rate" })
  private currentRate: ExchangeRate;

  @OneToMany({ entity: () => Income, mappedBy: "month", orphanRemoval: true })
  private readonly incomeLines = new Collection<Income>(this);

  @OneToMany({ entity: () => Category, mappedBy: "month", orphanRemoval: true })
  private readonly categoryLines = new Collection<Category>(this);

  private constructor(period: Period, rate: ExchangeRate) {
    super();
    this.period = period;
    this.currentRate = rate;
  }

  /** Factory method: an empty month. */
  static start(period: Period, rate: ExchangeRate): Month {
    return new Month(period, rate);
  }

  /** Memento: rebuilds a month exactly as `snapshot` described it. */
  static restore(snapshot: MonthSnapshot): Month {
    const month = Month.start(Period.parse(snapshot.period), ExchangeRate.ofScaled(snapshot.rate));
    for (const { key, name, expected } of snapshot.incomes) {
      month.addIncome(name, Money.of(expected, "USD"), key);
    }
    for (const category of snapshot.categories) {
      month.addCategory(category.name, category.key).restore(category);
    }
    return month;
  }

  get rate(): ExchangeRate {
    return this.currentRate;
  }

  get converters(): ConverterFactory {
    return new ConverterFactory(this.rate);
  }

  changeRate(rate: ExchangeRate): void {
    this.currentRate = rate;
  }

  children(): Category[] {
    return this.categoryOrder().sorted();
  }

  incomes(): Income[] {
    return this.incomeOrder().sorted();
  }

  isEmpty(): boolean {
    return this.incomes().length === 0 && this.children().length === 0;
  }

  incomeIn(currency: Currency): Money {
    return this.incomes().reduce(
      (total, income) => total.plus(this.converters.convert(income.expected, currency)),
      Money.zero(currency),
    );
  }

  /** Money in from transactions linked to income lines. */
  receivedIn(currency: Currency): Money {
    return this.incomes().reduce(
      (total, income) => total.plus(income.receivedIn(currency, this.converters)),
      Money.zero(currency),
    );
  }

  expenseByKey(key: string): Expense | undefined {
    return this.children()
      .map((category) => category.findExpenseByKey(key))
      .find((expense) => expense !== undefined);
  }

  incomeByKey(key: string): Income | undefined {
    return this.incomes().find((income) => income.key === key);
  }

  /** Before the month is deleted: its transactions are kept, unlinked. */
  release(): void {
    for (const income of this.incomes()) income.release();
    for (const category of this.children()) category.release();
  }

  /** Expected income not yet given a job. Negative when over-assigned. */
  leftToAssignIn(currency: Currency): Money {
    return this.incomeIn(currency).minus(this.assignedIn(currency, this.converters));
  }

  addIncome(name: string, expected: Money, key?: string): Income {
    const income = new Income(this, name, expected, this.incomeOrder().next(), key);
    this.incomeLines.add(income);
    return income;
  }

  addCategory(name: string, key?: string): Category {
    const category = new Category(this, name, this.categoryOrder().next(), key);
    this.categoryLines.add(category);
    return category;
  }

  income(id: number): Income {
    return this.require(
      this.incomes().find((income) => income.id === id),
      "income",
    );
  }

  category(id: number): Category {
    return this.require(
      this.children().find((category) => category.id === id),
      "category",
    );
  }

  expense(id: number): Expense {
    const found = this.children()
      .map((category) => category.findExpense(id))
      .find((expense) => expense !== undefined);
    return this.require(found, "expense");
  }

  moveIncome(income: Income, position: number): void {
    this.incomeOrder().move(income, position);
  }

  moveCategory(category: Category, position: number): void {
    this.categoryOrder().move(category, position);
  }

  removeIncome(income: Income): void {
    income.release();
    this.incomeLines.remove(income);
    this.incomeOrder().close();
  }

  removeCategory(category: Category): void {
    category.release();
    this.categoryLines.remove(category);
    this.categoryOrder().close();
  }

  /** Memento: everything a person entered, without ids or totals. */
  snapshot(): MonthSnapshot {
    return {
      period: this.period.toString(),
      rate: this.rate.scaled,
      incomes: this.incomes().map((income) => income.snapshot()),
      categories: this.children().map((category) => category.snapshot()),
    };
  }

  /** Prototype: a new month with this month's plan and no actuals. */
  copyTo(period: Period): Month {
    const copy = Month.start(period, this.rate);
    this.copyInto(copy);
    return copy;
  }

  /** Fills an existing month, which must have nothing in it. */
  copyInto(target: Month): void {
    if (!target.isEmpty()) {
      throw new ConflictError(`${target.period.label()} already has a budget.`);
    }
    target.changeRate(this.rate);
    for (const income of this.incomes()) target.incomeLines.add(income.copy(target));
    for (const category of this.children()) target.categoryLines.add(category.copy(target));
  }

  private incomeOrder(): LineOrder<Income> {
    return new LineOrder(this.incomeLines.getItems(false));
  }

  private categoryOrder(): LineOrder<Category> {
    return new LineOrder(this.categoryLines.getItems(false));
  }

  private require<T>(line: T | undefined, kind: string): T {
    if (!line) {
      throw new NotFoundError(`That ${kind} is not in ${this.period.label()}.`);
    }
    return line;
  }
}
