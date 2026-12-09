import { type CashAmounts, CURRENCIES, type Currency, Money, type Period } from "@budget/core";
import type { BankTransaction } from "./bank-transaction.js";
import type { CashEntry } from "./cash-entry.js";

/**
 * The cash on hand, worked out from every withdrawal and cash entry. Pesos and
 * dollars are kept apart: they are separate bills, so nothing is converted.
 */
export class Wallet {
  constructor(
    private readonly withdrawals: readonly BankTransaction[],
    private readonly entries: readonly CashEntry[],
  ) {}

  onHand(): CashAmounts {
    return this.sum([
      ...this.withdrawals.map((w) => w.cashChange!),
      ...this.entries.map((e) => e.change),
    ]);
  }

  /** Cash taken out at ATMs in `period`, less any paid back in. */
  withdrawnIn(period: Period): CashAmounts {
    return this.sum(
      this.withdrawals.filter((w) => w.period.equals(period)).map((w) => w.cashChange!),
    );
  }

  spentIn(period: Period): CashAmounts {
    return this.sum(this.of("spent", period).map((e) => e.amount));
  }

  addedIn(period: Period): CashAmounts {
    return this.sum(this.of("added", period).map((e) => e.amount));
  }

  private of(kind: CashEntry["kind"], period: Period): CashEntry[] {
    return this.entries.filter((e) => e.kind === kind && e.period.equals(period));
  }

  private sum(amounts: readonly Money[]): CashAmounts {
    const total = (currency: Currency) =>
      amounts
        .filter((money) => money.currency === currency)
        .reduce((sum, money) => sum.plus(money), Money.zero(currency)).minor;
    return Object.fromEntries(CURRENCIES.map((c) => [c, total(c)])) as CashAmounts;
  }
}
