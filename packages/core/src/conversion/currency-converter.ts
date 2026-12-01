import { CurrencyMismatchError } from "../errors/domain-error.js";
import type { Currency } from "../money/currency.js";
import { ExchangeRate } from "../money/exchange-rate.js";
import { Money } from "../money/money.js";

/** Strategy: one way of turning money of one currency into another. */
export abstract class CurrencyConverter {
  protected constructor(
    readonly from: Currency,
    readonly to: Currency,
  ) {}

  convert(money: Money): Money {
    if (money.currency !== this.from) {
      throw new CurrencyMismatchError(`This converter takes ${this.from}, not ${money.currency}.`);
    }
    return Money.of(this.convertMinor(money.minor), this.to);
  }

  protected abstract convertMinor(minor: number): number;

  /** Exact integer division, rounding halves away from zero. */
  protected divide(numerator: bigint, denominator: bigint): number {
    const size = numerator < 0n ? -numerator : numerator;
    const rounded = (size * 2n + denominator) / (denominator * 2n);
    return Number(numerator < 0n ? -rounded : rounded);
  }
}

export class IdentityConverter extends CurrencyConverter {
  constructor(currency: Currency) {
    super(currency, currency);
  }

  protected convertMinor(minor: number): number {
    return minor;
  }
}

export class UsdToMxnConverter extends CurrencyConverter {
  constructor(private readonly rate: ExchangeRate) {
    super("USD", "MXN");
  }

  protected convertMinor(minor: number): number {
    return this.divide(BigInt(minor) * BigInt(this.rate.scaled), BigInt(ExchangeRate.SCALE));
  }
}

export class MxnToUsdConverter extends CurrencyConverter {
  constructor(private readonly rate: ExchangeRate) {
    super("MXN", "USD");
  }

  protected convertMinor(minor: number): number {
    return this.divide(BigInt(minor) * BigInt(ExchangeRate.SCALE), BigInt(this.rate.scaled));
  }
}
