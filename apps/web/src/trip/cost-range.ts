import { InvalidValueError } from "@budget/core";

/** a × b ÷ c in whole cents, rounding half up. All three are whole and not negative. */
export function mulDiv(a: number, b: number, c: number): number {
  return Math.floor((2 * a * b + c) / (2 * c));
}

/** An immutable Low / Expected / High amount, in whole US cents. */
export class CostRange {
  static readonly ZERO = new CostRange(0, 0, 0);

  private constructor(
    readonly low: number,
    readonly expected: number,
    readonly high: number,
  ) {}

  static of(low: number, expected: number, high: number): CostRange {
    if (![low, expected, high].every((n) => Number.isSafeInteger(n) && n >= 0)) {
      throw new InvalidValueError("Costs are whole cents, and not negative.");
    }
    if (low > expected || expected > high) {
      throw new InvalidValueError("Low can't be above Expected, nor Expected above High.");
    }
    return new CostRange(low, expected, high);
  }

  /** A cost that is already known. */
  static fixed(amount: number): CostRange {
    return CostRange.of(amount, amount, amount);
  }

  /** Low and High as percentages of the expected amount. */
  static around(expected: number, lowPercent: number, highPercent: number): CostRange {
    return CostRange.of(
      mulDiv(expected, lowPercent, 100),
      expected,
      mulDiv(expected, highPercent, 100),
    );
  }

  plus(other: CostRange): CostRange {
    return CostRange.of(
      this.low + other.low,
      this.expected + other.expected,
      this.high + other.high,
    );
  }

  /** Each column times `percent` ÷ 100, rounded half up. */
  percent(percent: number): CostRange {
    return CostRange.of(
      mulDiv(this.low, percent, 100),
      mulDiv(this.expected, percent, 100),
      mulDiv(this.high, percent, 100),
    );
  }

  isFixed(): boolean {
    return this.low === this.high;
  }
}
