import {
  type CreateCategory,
  type CreateExpense,
  type CreateIncome,
  type CreateMonth,
  ExchangeRate,
  Money,
  type MonthListItem,
  type MonthView,
  Period,
  type UpdateCategory,
  type UpdateExpense,
  type UpdateIncome,
  type UpdateMonth,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError } from "../domain/errors.js";
import { Month } from "../domain/month.js";
import { MonthRepository } from "../domain/month-repository.js";
import { MonthPresenter } from "./month-presenter.js";

/** Facade: everything a person can do to a month's budget. */
@Injectable()
export class BudgetService {
  constructor(
    private readonly months: MonthRepository,
    private readonly presenter: MonthPresenter,
  ) {}

  list(): Promise<MonthListItem[]> {
    return this.months.transaction(async (months) =>
      (await months.periods()).map((period) => ({ period: period.toString() })),
    );
  }

  get(period: string): Promise<MonthView> {
    return this.edit(period, () => {});
  }

  create(input: CreateMonth): Promise<MonthView> {
    return this.months.transaction(async (months) => {
      const period = Period.parse(input.period);
      if (await months.find(period)) {
        throw new ConflictError(`${period.label()} already exists.`);
      }
      const month = Month.start(period, ExchangeRate.ofScaled(input.rate));
      months.add(month);
      await months.flush();
      return this.presenter.month(month);
    });
  }

  remove(period: string): Promise<void> {
    return this.months.transaction(async (months) => {
      const month = await this.load(months, period);
      month.release();
      months.remove(month);
    });
  }

  copyToNext(period: string): Promise<MonthView> {
    return this.months.transaction(async (months) => {
      const source = await this.load(months, period);
      const existing = await months.find(source.period.next());
      const target = existing ?? source.copyTo(source.period.next());
      if (existing) source.copyInto(existing);
      else months.add(target);
      await months.flush();
      return this.presenter.month(target);
    });
  }

  changeRate(period: string, input: UpdateMonth): Promise<MonthView> {
    return this.edit(period, (month) => month.changeRate(ExchangeRate.ofScaled(input.rate)));
  }

  addIncome(period: string, input: CreateIncome): Promise<MonthView> {
    return this.edit(period, (month) => {
      month.addIncome(input.name, Money.of(input.expected, "USD"));
    });
  }

  updateIncome(period: string, id: number, input: UpdateIncome): Promise<MonthView> {
    return this.edit(period, (month) => {
      const income = month.income(id);
      if (input.name !== undefined) income.rename(input.name);
      if (input.expected !== undefined) income.expect(input.expected);
      if (input.position !== undefined) month.moveIncome(income, input.position);
    });
  }

  removeIncome(period: string, id: number): Promise<MonthView> {
    return this.edit(period, (month) => month.removeIncome(month.income(id)));
  }

  addCategory(period: string, input: CreateCategory): Promise<MonthView> {
    return this.edit(period, (month) => {
      month.addCategory(input.name);
    });
  }

  updateCategory(period: string, id: number, input: UpdateCategory): Promise<MonthView> {
    return this.edit(period, (month) => {
      const category = month.category(id);
      if (input.name !== undefined) category.rename(input.name);
      if (input.position !== undefined) month.moveCategory(category, input.position);
    });
  }

  removeCategory(period: string, id: number): Promise<MonthView> {
    return this.edit(period, (month) => month.removeCategory(month.category(id)));
  }

  addExpense(period: string, categoryId: number, input: CreateExpense): Promise<MonthView> {
    return this.edit(period, (month) => {
      month.category(categoryId).addExpense(input.name, Money.of(input.assigned, input.currency));
    });
  }

  updateExpense(period: string, id: number, input: UpdateExpense): Promise<MonthView> {
    return this.edit(period, (month) => {
      const expense = month.expense(id);
      if (input.name !== undefined) expense.rename(input.name);
      if (input.currency !== undefined) expense.changeCurrency(input.currency);
      if (input.assigned !== undefined) expense.assign(input.assigned);
      if (input.actual !== undefined) expense.recordActual(input.actual);
      if (input.position !== undefined) expense.category.moveExpense(expense, input.position);
    });
  }

  removeExpense(period: string, id: number): Promise<MonthView> {
    return this.edit(period, (month) => {
      const expense = month.expense(id);
      expense.category.removeExpense(expense);
    });
  }

  private edit(period: string, change: (month: Month) => void): Promise<MonthView> {
    return this.months.transaction(async (months) => {
      const month = await this.load(months, period);
      change(month);
      await months.flush();
      return this.presenter.month(month);
    });
  }

  private async load(months: MonthRepository, text: string): Promise<Month> {
    const period = Period.parse(text);
    const month = await months.find(period);
    if (!month) throw new NotFoundError(`${period.label()} has no budget yet.`);
    return month;
  }
}
