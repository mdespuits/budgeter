import { ExchangeRate, Period } from "@budget/core";
import { Type } from "@mikro-orm/core";

/** Stores an ExchangeRate as a whole number (rate × 10,000). */
export class ExchangeRateType extends Type<ExchangeRate, number> {
  override convertToDatabaseValue(value: ExchangeRate): number {
    return value.scaled;
  }

  override convertToJSValue(value: number): ExchangeRate {
    return ExchangeRate.ofScaled(value);
  }

  override getColumnType(): string {
    return "integer";
  }

  override compareAsType(): string {
    return "number";
  }
}

/** Stores a Period as "2026-12", which also sorts correctly. */
export class PeriodType extends Type<Period, string> {
  override convertToDatabaseValue(value: Period): string {
    return value.toString();
  }

  override convertToJSValue(value: string): Period {
    return Period.parse(value);
  }

  override getColumnType(): string {
    return "text";
  }

  override compareAsType(): string {
    return "string";
  }
}
