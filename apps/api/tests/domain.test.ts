import { type Currency, ExchangeRate, Money, Period } from "@budget/core";
import { MikroORM } from "@mikro-orm/libsql";
import { beforeAll, describe, expect, it } from "vitest";
import { ConflictError } from "../src/budget/domain/errors.js";
import { Month } from "../src/budget/domain/month.js";
import { OrmConfig } from "../src/budget/infrastructure/orm.config.js";

// Entities need their mapping loaded. Nothing here opens a database.
beforeAll(() => {
  new MikroORM(OrmConfig.create({ path: ":memory:" }));
});

const usd = (minor: number) => Money.of(minor, "USD");
const mxn = (minor: number) => Money.of(minor, "MXN");

function sample(): Month {
  const month = Month.start(Period.parse("2026-12"), ExchangeRate.parse("18.37"));
  month.addIncome("Pay", usd(100_000));
  const home = month.addCategory("Home");
  home.addExpense("Rent", usd(40_000)).recordActual(40_000);
  home.addExpense("Water", mxn(33_333)).recordActual(50_001);
  month.addCategory("Food").addExpense("Market", mxn(77_777)).recordActual(11_111);
  return month;
}

describe("Composite totals", () => {
  it.each<Currency>(["USD", "MXN"])("add up at every level in %s", (currency) => {
    const month = sample();
    const c = month.converters;
    for (const method of ["assignedIn", "actualIn", "availableIn"] as const) {
      let total = Money.zero(currency);
      for (const category of month.children()) {
        let subtotal = Money.zero(currency);
        for (const expense of category.children()) {
          subtotal = subtotal.plus(expense[method](currency, c));
        }
        expect(category[method](currency, c).minor).toBe(subtotal.minor);
        total = total.plus(subtotal);
      }
      expect(month[method](currency, c).minor).toBe(total.minor);
    }
  });

  it("gives hand-checked mixed-currency amounts", () => {
    const month = sample();
    // 333.33 / 18.37 = 18.145…, 777.77 / 18.37 = 42.339…
    expect(month.assignedIn("USD", month.converters).minor).toBe(40_000 + 1_815 + 4_234);
    expect(month.leftToAssignIn("USD").minor).toBe(100_000 - 46_049);
  });

  it("shows overspent and over-assigned as negative", () => {
    const month = sample();
    const water = month.children()[0]!.children()[1]!;
    expect(water.available.minor).toBe(33_333 - 50_001);
    water.assign(10_000_000);
    expect(month.leftToAssignIn("USD").isNegative()).toBe(true);
    expect(month.leftToAssignIn("MXN").isNegative()).toBe(true);
  });
});

describe("Prototype copy", () => {
  it("keeps the plan and zeroes actuals", () => {
    const source = sample();
    const copy = source.copyTo(source.period.next());
    expect(copy.period.toString()).toBe("2027-01");
    expect(copy.rate.equals(source.rate)).toBe(true);
    expect(copy.incomes().map((i) => [i.name, i.expected.minor])).toEqual([["Pay", 100_000]]);
    source.children().forEach((category, i) => {
      const twin = copy.children()[i]!;
      expect([twin.name, twin.key, twin.position]).toEqual([
        category.name,
        category.key,
        category.position,
      ]);
      category.children().forEach((expense, j) => {
        const other = twin.children()[j]!;
        expect(other.key).toBe(expense.key);
        expect(other.assigned.equals(expense.assigned)).toBe(true);
        expect(other.actual.minor).toBe(0);
        expect(other).not.toBe(expense);
      });
    });
  });

  it("leaves the source alone when the copy changes", () => {
    const source = sample();
    const copy = source.copyTo(source.period.next());
    copy.changeRate(ExchangeRate.parse("25"));
    copy.incomes()[0]!.expect(1);
    copy.children()[0]!.rename("Changed");
    copy.children()[0]!.children()[0]!.assign(1);
    copy.removeCategory(copy.children()[1]!);
    expect(source.rate.format()).toBe("18.37");
    expect(source.incomeIn("USD").minor).toBe(100_000);
    expect(source.children().map((c) => c.name)).toEqual(["Home", "Food"]);
    expect(source.children()[0]!.children()[0]!.assigned.minor).toBe(40_000);
  });

  it("fills an empty month but refuses one in use", () => {
    const source = sample();
    const target = Month.start(source.period.next(), ExchangeRate.parse("20"));
    source.copyInto(target);
    expect(target.children()).toHaveLength(2);
    expect(() => source.copyInto(target)).toThrow(ConflictError);
    expect(target.children()).toHaveLength(2);
  });
});

describe("ordering", () => {
  it("moves, clamps and closes gaps", () => {
    const month = Month.start(Period.parse("2026-12"), ExchangeRate.parse("20"));
    const [a, , c] = ["A", "B", "C"].map((name) => month.addCategory(name));
    month.moveCategory(c!, 0);
    expect(month.children().map((x) => x.name)).toEqual(["C", "A", "B"]);
    month.moveCategory(c!, 99);
    expect(month.children().map((x) => x.name)).toEqual(["A", "B", "C"]);
    month.removeCategory(a!);
    expect(month.children().map((x) => x.position)).toEqual([0, 1]);
  });
});
