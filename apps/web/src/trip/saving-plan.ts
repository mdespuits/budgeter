import { Money } from "@budget/core";
import type { PaySchedule } from "./trip-plan";

export const PAY_SCHEDULE_LABELS: Record<PaySchedule, { label: string; perYear: number }> = {
  week: { label: "Every week", perYear: 52 },
  "two-weeks": { label: "Every two weeks", perYear: 26 },
  "half-month": { label: "Twice a month", perYear: 24 },
  month: { label: "Every month", perYear: 12 },
};

export type SavingAdvice =
  | { kind: "departed" }
  | { kind: "covered" }
  | { kind: "save"; paydays: number; each: number; remaining: number; formula: string };

/** How much to set aside each payday to have `goal` by the start date. */
export function adviseSaving(
  goal: number,
  saved: number,
  payEvery: PaySchedule,
  startDate: string,
  today: Date,
): SavingAdvice {
  const start = Date.UTC(
    Number(startDate.slice(0, 4)),
    Number(startDate.slice(5, 7)) - 1,
    Number(startDate.slice(8, 10)),
  );
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((start - now) / 86_400_000);
  if (days <= 0) return { kind: "departed" };
  const remaining = goal - saved;
  if (remaining <= 0) return { kind: "covered" };
  const { perYear, label } = PAY_SCHEDULE_LABELS[payEvery];
  // Whole paydays left before the trip; with none, it's all needed now.
  const paydays = Math.max(1, Math.floor((days * perYear) / 365));
  const each = Math.ceil(remaining / paydays);
  const usd = (minor: number) => Money.of(minor, "USD").format();
  return {
    kind: "save",
    paydays,
    each,
    remaining,
    formula:
      `(${usd(goal)} expected − ${usd(saved)} saved) ÷ ${paydays} ${paydays === 1 ? "payday" : "paydays"}, rounded up to the cent. ` +
      `${label} is ${perYear} paydays a year, and the trip is ${days} ${days === 1 ? "day" : "days"} away.`,
  };
}
