import type { CashView, ExpenseView } from "@budget/core";
import { describe, expect, it } from "vitest";
import { LineChoices } from "@/lib/line-choices";
import { CashDraft, dayOf } from "@/state/drafts/cash-draft";
import { DraftError, ExpenseDraft, IncomeDraft } from "@/state/drafts/line-draft";

const both = { USD: 0, MXN: 0 };
const totals = { assigned: both, actual: both, available: both };
const rent: ExpenseView = {
  id: 3,
  key: "e",
  name: "Rent",
  currency: "USD",
  assigned: 120_000,
  actual: 5_000,
  available: 115_000,
  linked: 0,
  cash: 0,
  position: 0,
  totals,
};

describe("ExpenseDraft", () => {
  it("sends only what changed", () => {
    const draft = ExpenseDraft.of(rent);
    expect(draft.fields).toEqual({
      name: "Rent",
      currency: "USD",
      assigned: "1,200.00",
      actual: "50.00",
    });
    expect(draft.changes()).toEqual({});
    expect(draft.with({ name: " Lodging ", assigned: "1,250" }).changes()).toEqual({
      name: "Lodging",
      assigned: 125_000,
    });
  });

  it("relabels the amounts when the currency changes, without converting them", () => {
    expect(ExpenseDraft.of(rent).with({ currency: "MXN" }).changes()).toEqual({ currency: "MXN" });
  });

  it("leaves the actual alone when transactions or cash make it", () => {
    const linked = ExpenseDraft.of({ ...rent, cash: 2 });
    expect(linked.fields.actual).toBeUndefined();
    expect(linked.with({ assigned: "1" }).changes()).toEqual({ assigned: 100 });
  });

  it("reads an empty amount as zero, and refuses a missing name or a bad amount", () => {
    expect(ExpenseDraft.blank("MXN").with({ name: "Market" }).create()).toEqual({
      name: "Market",
      currency: "MXN",
      assigned: 0,
    });
    expect(() => ExpenseDraft.blank().create()).toThrow(DraftError);
    expect(() => ExpenseDraft.blank().with({ name: "x", assigned: "1.234" }).create()).toThrow(
      "1,234.50",
    );
  });
});

describe("IncomeDraft", () => {
  it("is always in dollars", () => {
    const pay = { id: 1, name: "Pay", expected: 100_000, received: 0, linked: 0, position: 0 };
    expect(IncomeDraft.of(pay).with({ expected: "2,000" }).changes()).toEqual({
      expected: 200_000,
    });
    expect(IncomeDraft.blank().with({ name: "Bonus", expected: "5" }).create()).toEqual({
      name: "Bonus",
      expected: 500,
    });
  });
});

describe("CashDraft", () => {
  const today = new Date(2026, 11, 13, 9, 30);

  it("starts today, in the currency last used, counting in no line", () => {
    const draft = CashDraft.blank(today, "USD");
    expect(draft.fields).toMatchObject({ date: "2026-12-13", currency: "USD", expenseId: null });
    expect(draft.period).toBe("2026-12");
  });

  it("makes a request, then keeps the day and currency for the next purchase", () => {
    const draft = CashDraft.blank(today).with({
      amount: "150",
      description: " Tacos ",
      expenseId: 3,
    });
    expect(draft.create()).toEqual({
      kind: "spent",
      date: "2026-12-13",
      currency: "MXN",
      amount: 15_000,
      description: "Tacos",
      expenseId: 3,
    });
    expect(draft.next().fields).toEqual({
      kind: "spent",
      date: "2026-12-13",
      currency: "MXN",
      amount: "",
      description: "",
      expenseId: null,
    });
  });

  it("drops the line when the day moves to another month, or the cash was added", () => {
    const chosen = CashDraft.blank(today).with({ expenseId: 3 });
    expect(chosen.with({ date: "2026-12-01" }).fields.expenseId).toBe(3);
    expect(chosen.with({ date: "2026-11-30" }).fields.expenseId).toBeNull();
    expect(chosen.with({ kind: "added" }).fields.expenseId).toBeNull();
  });

  it("refuses a zero amount and a missing description", () => {
    const draft = CashDraft.blank(today);
    expect(() => draft.with({ amount: "0", description: "x" }).create()).toThrow("above zero");
    expect(() => draft.with({ amount: "5" }).create()).toThrow("what it was for");
  });

  it("edits only what changed, and lets the server keep the line when only the month moves", () => {
    const entry = {
      id: 9,
      kind: "spent" as const,
      date: "2026-12-05",
      description: "Taxi",
      amount: 8_000,
      currency: "MXN" as const,
      expense: { id: 3, name: "Rides" },
    };
    const draft = CashDraft.of(entry);
    expect(draft.changes()).toEqual({});
    expect(draft.with({ amount: "90" }).changes()).toEqual({ amount: 9_000 });
    expect(draft.with({ expenseId: null }).changes()).toEqual({ expenseId: null });
    expect(draft.with({ date: "2027-01-02" }).changes()).toEqual({ date: "2027-01-02" });
  });

  it("names days the way a person says them", () => {
    expect(CashDraft.dayLabel("2026-12-13", today)).toBe("Today");
    expect(CashDraft.dayLabel("2026-12-12", today)).toBe("Yesterday");
    expect(CashDraft.dayLabel("2026-12-01", today)).toBe("Dec 1");
    expect(CashDraft.dayLabel("2026-12-31", new Date(2027, 0, 1))).toBe("Yesterday");
    expect(dayOf(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("LineChoices", () => {
  const line = (id: number, name: string, category: string) => ({
    id,
    name,
    category,
    currency: "MXN" as const,
  });
  const spent = (id: number, expense: number) => ({
    id,
    kind: "spent" as const,
    date: "2026-12-01",
    description: "x",
    amount: 1,
    currency: "MXN" as const,
    expense: { id: expense, name: "" },
  });
  const view = {
    expenses: [
      line(1, "Groceries", "Food"),
      line(2, "Restaurants", "Food"),
      line(3, "Taxi", "Transportación"),
      line(4, "Rent", "Home"),
    ],
    entries: [spent(1, 3), spent(2, 2), spent(3, 3), { ...spent(4, 1), expense: null }],
  } as unknown as CashView;

  it("puts the lines used most this month first", () => {
    const choices = LineChoices.of(view);
    expect(choices.recent.map((l) => l.name)).toEqual(["Taxi", "Restaurants"]);
    expect(choices.count).toBe(4);
    expect(choices.byCategory.map(([c]) => c)).toEqual(["Food", "Transportación", "Home"]);
  });

  it("finds lines by name or category, ignoring case and accents", () => {
    const choices = LineChoices.of(view);
    const names = (text: string) =>
      choices.matching(text).flatMap(([, lines]) => lines.map((l) => l.name));
    expect(names("rest")).toEqual(["Restaurants"]);
    expect(names("TRANSPORTACION")).toEqual(["Taxi"]);
    expect(names("food")).toEqual(["Groceries", "Restaurants"]);
    expect(names("  ")).toHaveLength(4);
  });

  it("offers nothing when the month has no budget", () => {
    expect(LineChoices.of({ ...view, expenses: null }).count).toBe(0);
  });
});
