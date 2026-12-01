import { InvalidValueError } from "../errors/domain-error.js";

/** How many pesos one dollar buys, held exactly to four decimals. */
export class ExchangeRate {
  static readonly SCALE = 10_000;
  static readonly MAX_SCALED = 100_000_000;

  private constructor(readonly scaled: number) {}

  static ofScaled(scaled: number): ExchangeRate {
    if (!Number.isSafeInteger(scaled) || scaled <= 0 || scaled > ExchangeRate.MAX_SCALED) {
      throw new InvalidValueError("The exchange rate must be above 0 and at most 10,000.");
    }
    return new ExchangeRate(scaled);
  }

  static parse(text: string): ExchangeRate {
    const match = /^(\d{1,5})?(?:\.(\d{0,4}))?$/.exec(text.trim());
    if (!match || (!match[1] && !match[2])) {
      throw new InvalidValueError("Enter a rate with up to 4 decimals.");
    }
    const fraction = Number((match[2] ?? "").padEnd(4, "0"));
    return ExchangeRate.ofScaled(Number(match[1] ?? 0) * ExchangeRate.SCALE + fraction);
  }

  equals(other: ExchangeRate): boolean {
    return this.scaled === other.scaled;
  }

  format(): string {
    return (this.scaled / ExchangeRate.SCALE).toFixed(4).replace(/0{1,2}$/, "");
  }
}
