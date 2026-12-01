import { describe, expect, it } from "vitest";
import {
  ConverterFactory,
  CurrencyMismatchError,
  ExchangeRate,
  IdentityConverter,
  InvalidValueError,
  Money,
  MxnToUsdConverter,
  Period,
  summaryQuerySchema,
  updateExpenseSchema,
  UsdToMxnConverter,
} from "../src/index.js";

describe("Money", () => {
  it.each([
    ["1,234.50", 123450],
    ["1234.5", 123450],
    ["$12", 1200],
    [".05", 5],
    ["19.99", 1999],
    ["0", 0],
  ])("parses %s", (text, minor) => {
    expect(Money.parse(text, "USD").minor).toBe(minor);
  });

  it.each(["", ".", "abc", "-5", "1.234", "1,23", "12,34.00", "1e5", "99999999999"])(
    "rejects %j",
    (text) => {
      expect(() => Money.parse(text, "MXN")).toThrow(InvalidValueError);
    },
  );

  it("rejects fractions of a cent and unsafe numbers", () => {
    for (const bad of [0.5, NaN, Infinity, 2 ** 53]) {
      expect(() => Money.of(bad, "USD")).toThrow(InvalidValueError);
    }
  });

  it("adds, subtracts and formats", () => {
    const result = Money.of(1000, "USD").minus(Money.of(250050, "USD"));
    expect(result.isNegative()).toBe(true);
    expect(result.format()).toBe("−$2,490.50");
    expect(Money.of(100, "MXN").plus(Money.of(5, "MXN")).format()).toBe("MX$1.05");
  });

  it("refuses to mix currencies", () => {
    expect(() => Money.of(1, "USD").plus(Money.of(1, "MXN"))).toThrow(CurrencyMismatchError);
  });
});

describe("ExchangeRate", () => {
  it("keeps four decimals exactly", () => {
    expect(ExchangeRate.parse("18.1234").scaled).toBe(181234);
    expect(ExchangeRate.parse("18.1234").format()).toBe("18.1234");
    expect(ExchangeRate.parse("20").format()).toBe("20.00");
  });

  it.each(["", "0", "-1", "18.12345", "10001", "x"])("rejects %j", (text) => {
    expect(() => ExchangeRate.parse(text)).toThrow(InvalidValueError);
  });
});

describe("converters", () => {
  const rate = ExchangeRate.parse("20");
  const converters = new ConverterFactory(rate);

  it("picks a strategy for each direction", () => {
    expect(converters.create("USD", "USD")).toBeInstanceOf(IdentityConverter);
    expect(converters.create("USD", "MXN")).toBeInstanceOf(UsdToMxnConverter);
    expect(converters.create("MXN", "USD")).toBeInstanceOf(MxnToUsdConverter);
  });

  it("converts both ways, rounding halves up", () => {
    expect(converters.convert(Money.of(100, "USD"), "MXN").minor).toBe(2000);
    expect(converters.convert(Money.of(2000, "MXN"), "USD").minor).toBe(100);
    expect(converters.convert(Money.of(9, "MXN"), "USD").minor).toBe(0);
    expect(converters.convert(Money.of(10, "MXN"), "USD").minor).toBe(1);
  });

  it("refuses money in the wrong currency", () => {
    expect(() => new UsdToMxnConverter(rate).convert(Money.of(1, "MXN"))).toThrow(
      CurrencyMismatchError,
    );
  });

  it("stays exact at the limits", () => {
    const top = new ConverterFactory(ExchangeRate.ofScaled(ExchangeRate.MAX_SCALED));
    const most = Money.of(Money.MAX_INPUT_MINOR, "USD");
    expect(top.convert(top.convert(most, "MXN"), "USD").equals(most)).toBe(true);
  });
});

describe("Period", () => {
  it("rolls over years", () => {
    expect(Period.parse("2026-12").next().toString()).toBe("2027-01");
    expect(Period.parse("2027-01").previous().toString()).toBe("2026-12");
    expect(Period.parse("2026-12").label()).toBe("December 2026");
  });

  it.each(["2026-13", "2026-00", "2026-1", "26-12", "2026-12-01"])("rejects %s", (text) => {
    expect(() => Period.parse(text)).toThrow(InvalidValueError);
  });
});

describe("request schemas", () => {
  it("reject bad amounts and unknown fields", () => {
    expect(updateExpenseSchema.safeParse({ assigned: -1 }).success).toBe(false);
    expect(updateExpenseSchema.safeParse({ assigned: 1.5 }).success).toBe(false);
    expect(updateExpenseSchema.safeParse({ currency: "EUR" }).success).toBe(false);
    expect(updateExpenseSchema.safeParse({ key: "x" }).success).toBe(false);
    expect(updateExpenseSchema.safeParse({ actual: 5 }).success).toBe(true);
  });

  it("reject a backwards range", () => {
    expect(summaryQuerySchema.safeParse({ from: "2027-01", to: "2026-12" }).success).toBe(false);
  });
});
