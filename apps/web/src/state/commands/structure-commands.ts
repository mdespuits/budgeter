import type { CreateExpense, CreateIncome, MonthView } from "@budget/core";
import type { ApiClient, LineKind } from "@/api/api-client";
import { Command } from "./command";

export class AddIncomeCommand extends Command {
  constructor(
    private readonly period: string,
    private readonly input: CreateIncome,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.addIncome(this.period, this.input);
  }
}

export class AddCategoryCommand extends Command {
  constructor(
    private readonly period: string,
    private readonly name: string,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.addCategory(this.period, { name: this.name });
  }
}

export class AddExpenseCommand extends Command {
  constructor(
    private readonly period: string,
    private readonly categoryId: number,
    private readonly input: CreateExpense,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.addExpense(this.period, this.categoryId, this.input);
  }
}

export class RemoveLineCommand extends Command {
  constructor(
    private readonly period: string,
    private readonly kind: LineKind,
    private readonly id: number,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.remove(this.period, this.kind, this.id);
  }
}

export class CreateMonthCommand extends Command {
  constructor(
    private readonly period: string,
    private readonly rate: number,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.createMonth({ period: this.period, rate: this.rate });
  }
}

/** Run on the store of the month being filled, not the one copied from. */
export class CopyFromCommand extends Command {
  constructor(private readonly source: string) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.copyToNext(this.source);
  }
}
