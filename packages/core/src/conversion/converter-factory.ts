import type { Currency } from "../money/currency.js";
import type { ExchangeRate } from "../money/exchange-rate.js";
import type { Money } from "../money/money.js";
import {
  type CurrencyConverter,
  IdentityConverter,
  MxnToUsdConverter,
  UsdToMxnConverter,
} from "./currency-converter.js";

/** Picks the conversion strategy for a pair of currencies at one rate. */
export class ConverterFactory {
  constructor(private readonly rate: ExchangeRate) {}

  create(from: Currency, to: Currency): CurrencyConverter {
    if (from === to) return new IdentityConverter(from);
    return from === "USD" ? new UsdToMxnConverter(this.rate) : new MxnToUsdConverter(this.rate);
  }

  convert(money: Money, to: Currency): Money {
    return this.create(money.currency, to).convert(money);
  }
}
