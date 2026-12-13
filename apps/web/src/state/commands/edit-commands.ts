import type {
  CategoryView,
  Currency,
  ExpenseView,
  IncomeView,
  MonthView,
  UpdateExpense,
  UpdateIncome,
} from "@budget/core";
import type { ApiClient, LineKind } from "@/api/api-client";
import { ReversibleCommand } from "./command";

type Patch = UpdateExpense & UpdateIncome;

/** Sets fields on one line, remembering what they were. */
export abstract class LineCommand extends ReversibleCommand {
  protected constructor(
    private readonly period: string,
    private readonly kind: LineKind,
    private readonly id: number,
    private readonly before: Patch,
    private readonly after: Patch,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.update(this.period, this.kind, this.id, this.after);
  }

  undo(api: ApiClient): Promise<MonthView> {
    return api.update(this.period, this.kind, this.id, this.before);
  }

  override preview(month: MonthView): MonthView {
    return this.patch(month, this.after);
  }

  previewUndo(month: MonthView): MonthView {
    return this.patch(month, this.before);
  }

  private patch(month: MonthView, change: Patch): MonthView {
    const edit = <T extends { id: number }>(lines: T[]): T[] =>
      lines.map((line) => (line.id === this.id ? { ...line, ...change } : line));
    switch (this.kind) {
      case "incomes":
        return { ...month, incomes: edit(month.incomes) };
      case "categories":
        return { ...month, categories: edit(month.categories) };
      case "expenses":
        return {
          ...month,
          categories: month.categories.map((c) => ({ ...c, expenses: edit(c.expenses) })),
        };
    }
  }
}

export class AssignAmountCommand extends LineCommand {
  constructor(period: string, expense: ExpenseView, assigned: number) {
    super(period, "expenses", expense.id, { assigned: expense.assigned }, { assigned });
  }
}

export class RecordActualCommand extends LineCommand {
  constructor(period: string, expense: ExpenseView, actual: number) {
    super(period, "expenses", expense.id, { actual: expense.actual }, { actual });
  }
}

export class ChangeCurrencyCommand extends LineCommand {
  constructor(period: string, expense: ExpenseView, currency: Currency) {
    super(period, "expenses", expense.id, { currency: expense.currency }, { currency });
  }
}

export class ExpectIncomeCommand extends LineCommand {
  constructor(period: string, income: IncomeView, expected: number) {
    super(period, "incomes", income.id, { expected: income.expected }, { expected });
  }
}

type AnyLine = IncomeView | CategoryView | ExpenseView;

export class RenameCommand extends LineCommand {
  constructor(period: string, kind: LineKind, line: AnyLine, name: string) {
    super(period, kind, line.id, { name: line.name }, { name });
  }
}

export class MoveCommand extends LineCommand {
  constructor(period: string, kind: LineKind, line: AnyLine, position: number) {
    super(period, kind, line.id, { position: line.position }, { position });
  }

  // The server renumbers the other lines, so wait for its answer.
  override preview(month: MonthView): MonthView {
    return month;
  }

  override previewUndo(month: MonthView): MonthView {
    return month;
  }
}

export class ChangeRateCommand extends ReversibleCommand {
  constructor(
    private readonly period: string,
    private readonly before: number,
    private readonly after: number,
  ) {
    super();
  }

  execute(api: ApiClient): Promise<MonthView> {
    return api.changeRate(this.period, this.after);
  }

  undo(api: ApiClient): Promise<MonthView> {
    return api.changeRate(this.period, this.before);
  }

  override preview(month: MonthView): MonthView {
    return { ...month, rate: this.after };
  }

  previewUndo(month: MonthView): MonthView {
    return { ...month, rate: this.before };
  }
}

/** Several fields of one line in one request, and one step of undo. */
export class EditLineCommand extends LineCommand {
  constructor(period: string, kind: LineKind, line: AnyLine, after: Patch) {
    const fields = Object.keys(after) as (keyof Patch)[];
    const before = Object.fromEntries(
      fields.map((field) => [field, (line as unknown as Patch)[field]]),
    ) as Patch;
    super(period, kind, line.id, before, after);
  }
}
