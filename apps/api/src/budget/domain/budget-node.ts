import { type ConverterFactory, type Currency, Money } from "@budget/core";

/**
 * Composite: a month, a category and an expense all answer the same questions.
 * Amounts are converted line by line and then added, so the lines shown always
 * add up to their total.
 */
export abstract class BudgetNode {
  abstract assignedIn(currency: Currency, converters: ConverterFactory): Money;
  abstract actualIn(currency: Currency, converters: ConverterFactory): Money;

  availableIn(currency: Currency, converters: ConverterFactory): Money {
    return this.assignedIn(currency, converters).minus(this.actualIn(currency, converters));
  }
}

/** A node whose amounts are the sum of its children's. */
export abstract class BudgetGroup extends BudgetNode {
  abstract children(): readonly BudgetNode[];

  assignedIn(currency: Currency, converters: ConverterFactory): Money {
    return this.children().reduce(
      (total, child) => total.plus(child.assignedIn(currency, converters)),
      Money.zero(currency),
    );
  }

  actualIn(currency: Currency, converters: ConverterFactory): Money {
    return this.children().reduce(
      (total, child) => total.plus(child.actualIn(currency, converters)),
      Money.zero(currency),
    );
  }
}
