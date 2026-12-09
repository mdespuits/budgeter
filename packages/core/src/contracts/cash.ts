import { z } from "zod";
import type { Currency } from "../money/currency.js";
import { Money } from "../money/money.js";
import { currency, periodSchema } from "./requests.js";

/** A real calendar day, written 2026-12-31. */
export const daySchema = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "A date looks like 2026-12-31.")
  .refine((text) => new Date(`${text}T00:00:00Z`).toISOString().startsWith(text), {
    message: "That day is not in the calendar.",
  });

const cashAmount = z
  .number()
  .int()
  .min(1, "Enter an amount above zero.")
  .max(Money.MAX_INPUT_MINOR, "That amount is too large.");
const description = z
  .string()
  .trim()
  .min(1, "Say what it was for.")
  .max(200, "Use 200 characters or fewer.");
const expenseId = z.number().int().positive().nullable();

export const CASH_KINDS = ["spent", "added"] as const;
export type CashKind = (typeof CASH_KINDS)[number];

/** `added` is cash that did not come from a withdrawal, such as what was already on hand. */
export const createCashEntrySchema = z
  .strictObject({
    kind: z.enum(CASH_KINDS),
    date: daySchema,
    description,
    amount: cashAmount,
    currency,
    expenseId,
  })
  .refine((e) => e.kind === "spent" || e.expenseId === null, "Only spending counts in a line.");
export const updateCashEntrySchema = z
  .strictObject({ date: daySchema, description, amount: cashAmount, currency, expenseId })
  .partial();
export const cashReceivedSchema = z.strictObject({ received: cashAmount, currency });
export const cashQuerySchema = z.strictObject({ period: periodSchema });

export type CreateCashEntry = z.infer<typeof createCashEntrySchema>;
export type UpdateCashEntry = z.infer<typeof updateCashEntrySchema>;
export type CashReceived = z.infer<typeof cashReceivedSchema>;
export type CashQuery = z.infer<typeof cashQuerySchema>;

/** Cash held in each currency, in minor units. Never converted: they are separate bills. */
export type CashAmounts = Record<Currency, number>;

export interface CashEntryView {
  id: number;
  kind: CashKind;
  date: string;
  description: string;
  /** Always above zero. `kind` says which way it moved. */
  amount: number;
  currency: Currency;
  expense: { id: number; name: string } | null;
}

export interface WithdrawalView {
  /** The bank transaction's id. */
  id: number;
  date: string;
  payee: string;
  account: string;
  /** USD cents the bank took. Negative when cash was paid in. */
  charged: number;
  /** Cash that changed hands, above zero. */
  received: number;
  currency: Currency;
}

export interface CashView {
  period: string;
  /** Everything up to now, across every month. */
  onHand: CashAmounts;
  /** This month only. */
  withdrawn: CashAmounts;
  spent: CashAmounts;
  added: CashAmounts;
  withdrawals: WithdrawalView[];
  entries: CashEntryView[];
  /** Spending lines in this month. Null when it has no budget. */
  expenses: { id: number; name: string; category: string; currency: Currency }[] | null;
}
