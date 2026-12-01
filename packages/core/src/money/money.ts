import { CurrencyMismatchError, InvalidValueError } from "../errors/domain-error.js";
import type { Currency } from "./currency.js";

/** An immutable amount of one currency, held in whole cents or centavos. */
export class Money {
  /** Largest amount a person can enter. Keeps conversions and sums exact. */
  static readonly MAX_INPUT_MINOR = 100_000_000_000;

  private constructor(
    readonly minor: number,
    readonly currency: Currency,
  ) {}

  static of(minor: number, currency: Currency): Money {
    if (!Number.isSafeInteger(minor)) {
      throw new InvalidValueError("Amounts must be whole cents or centavos.");
    }
    return new Money(minor === 0 ? 0 : minor, currency);
  }

  static zero(currency: Currency): Money {
    return Money.of(0, currency);
  }

  /** Reads what a person typed, e.g. "1,234.50". Never guesses at bad input. */
  static parse(text: string, currency: Currency): Money {
    const clean = text.trim().replace(/^\$\s*/, "");
    const match = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{0,2}))?$/.exec(clean);
    if (!match || (!match[1] && !match[2])) {
      throw new InvalidValueError("Enter an amount like 1,234.50.");
    }
    const whole = Number((match[1] ?? "0").replaceAll(",", ""));
    const minor = whole * 100 + Number((match[2] ?? "").padEnd(2, "0"));
    if (minor > Money.MAX_INPUT_MINOR) throw new InvalidValueError("That amount is too large.");
    return Money.of(minor, currency);
  }

  plus(other: Money): Money {
    this.requireSameCurrency(other);
    return Money.of(this.minor + other.minor, this.currency);
  }

  minus(other: Money): Money {
    this.requireSameCurrency(other);
    return Money.of(this.minor - other.minor, this.currency);
  }

  isNegative(): boolean {
    return this.minor < 0;
  }

  equals(other: Money): boolean {
    return this.minor === other.minor && this.currency === other.currency;
  }

  /** "$1,234.50" or "MX$1,234.50", with a true minus sign. */
  format(): string {
    const symbol = this.currency === "USD" ? "$" : "MX$";
    return (this.isNegative() ? "−" : "") + symbol + this.formatPlain().replace("−", "");
  }

  /** "1,234.50": no symbol, for input boxes. */
  formatPlain(): string {
    const digits = (Math.abs(this.minor) / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return (this.isNegative() ? "−" : "") + digits;
  }

  private requireSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new CurrencyMismatchError(`Cannot combine ${this.currency} with ${other.currency}.`);
    }
  }
}
