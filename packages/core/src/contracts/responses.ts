import type { Currency } from "../money/currency.js";

/** The same total in each currency, in minor units. */
export type InBoth = Record<Currency, number>;

export interface TotalsView {
  assigned: InBoth;
  actual: InBoth;
  available: InBoth;
}

export interface IncomeView {
  id: number;
  name: string;
  /** USD cents. */
  expected: number;
  /** USD cents linked to this line. */
  received: number;
  /** How many transactions are linked. */
  linked: number;
  position: number;
}

export interface ExpenseView {
  id: number;
  key: string;
  name: string;
  currency: Currency;
  /** Minor units of the expense's own currency. */
  assigned: number;
  actual: number;
  available: number;
  /** How many bank transactions are linked. With any linked or `cash`, `actual` is their total. */
  linked: number;
  /** How many cash purchases count here. */
  cash: number;
  position: number;
  totals: TotalsView;
}

export interface CategoryView {
  id: number;
  key: string;
  name: string;
  position: number;
  expenses: ExpenseView[];
  totals: TotalsView;
}

export interface MonthTotalsView extends TotalsView {
  income: InBoth;
  /** Money in from linked transactions. */
  received: InBoth;
  leftToAssign: InBoth;
}

export interface MonthView {
  period: string;
  /** Pesos per dollar × 10,000. */
  rate: number;
  incomes: IncomeView[];
  categories: CategoryView[];
  totals: MonthTotalsView;
}

export interface MonthListItem {
  period: string;
}

export interface MonthSummaryView {
  period: string;
  totals: MonthTotalsView;
}
