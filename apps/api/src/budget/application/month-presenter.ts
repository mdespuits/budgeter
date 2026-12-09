import type {
  CategoryView,
  Currency,
  ExpenseView,
  InBoth,
  Money,
  MonthSummaryView,
  MonthTotalsView,
  MonthView,
  TotalsView,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import type { BudgetNode } from "../domain/budget-node.js";
import type { Category } from "../domain/category.js";
import type { Expense } from "../domain/expense.js";
import type { Month } from "../domain/month.js";

/** Turns domain objects into what the API sends. */
@Injectable()
export class MonthPresenter {
  month(month: Month): MonthView {
    return {
      period: month.period.toString(),
      rate: month.rate.scaled,
      incomes: month.incomes().map((income) => ({
        id: income.id,
        name: income.name,
        expected: income.expected.minor,
        received: income.receivedIn("USD", month.converters).minor,
        linked: income.linked().length,
        position: income.position,
      })),
      categories: month.children().map((category) => this.category(category, month)),
      totals: this.monthTotals(month),
    };
  }

  summary(month: Month): MonthSummaryView {
    return { period: month.period.toString(), totals: this.monthTotals(month) };
  }

  private category(category: Category, month: Month): CategoryView {
    return {
      id: category.id,
      key: category.key,
      name: category.name,
      position: category.position,
      expenses: category.children().map((expense) => this.expense(expense, month)),
      totals: this.totals(category, month),
    };
  }

  private expense(expense: Expense, month: Month): ExpenseView {
    return {
      id: expense.id,
      key: expense.key,
      name: expense.name,
      currency: expense.currency,
      assigned: expense.assigned.minor,
      actual: expense.actual.minor,
      available: expense.available.minor,
      linked: expense.linked().length,
      cash: expense.cash().length,
      position: expense.position,
      totals: this.totals(expense, month),
    };
  }

  private monthTotals(month: Month): MonthTotalsView {
    return {
      ...this.totals(month, month),
      income: this.both((currency) => month.incomeIn(currency)),
      received: this.both((currency) => month.receivedIn(currency)),
      leftToAssign: this.both((currency) => month.leftToAssignIn(currency)),
    };
  }

  private totals(node: BudgetNode, month: Month): TotalsView {
    const converters = month.converters;
    return {
      assigned: this.both((currency) => node.assignedIn(currency, converters)),
      actual: this.both((currency) => node.actualIn(currency, converters)),
      available: this.both((currency) => node.availableIn(currency, converters)),
    };
  }

  private both(amount: (currency: Currency) => Money): InBoth {
    return { USD: amount("USD").minor, MXN: amount("MXN").minor };
  }
}
