import { z } from "zod";
import { CURRENCIES } from "../money/currency.js";
import { ExchangeRate } from "../money/exchange-rate.js";
import { Money } from "../money/money.js";
import { Period } from "../period/period.js";

export const name = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(80, "Use 80 characters or fewer.");
export const amount = z.number().int().min(0).max(Money.MAX_INPUT_MINOR);
const position = z.number().int().min(0).max(10_000);
export const rate = z.number().int().min(1).max(ExchangeRate.MAX_SCALED);
export const currency = z.enum(CURRENCIES);

export const periodSchema = z.string().regex(Period.PATTERN, "A month looks like 2026-12.");
export const createMonthSchema = z.strictObject({ period: periodSchema, rate });
export const updateMonthSchema = z.strictObject({ rate });
export const createIncomeSchema = z.strictObject({ name, expected: amount });
export const updateIncomeSchema = z.strictObject({ name, expected: amount, position }).partial();
export const createCategorySchema = z.strictObject({ name });
export const updateCategorySchema = z.strictObject({ name, position }).partial();
export const createExpenseSchema = z.strictObject({ name, currency, assigned: amount });
export const updateExpenseSchema = z
  .strictObject({ name, currency, assigned: amount, actual: amount, position })
  .partial();
export const summaryQuerySchema = z
  .strictObject({ from: periodSchema, to: periodSchema })
  .refine((q) => q.from <= q.to, "The first month must not be after the last.");

export type CreateMonth = z.infer<typeof createMonthSchema>;
export type UpdateMonth = z.infer<typeof updateMonthSchema>;
export type CreateIncome = z.infer<typeof createIncomeSchema>;
export type UpdateIncome = z.infer<typeof updateIncomeSchema>;
export type CreateCategory = z.infer<typeof createCategorySchema>;
export type UpdateCategory = z.infer<typeof updateCategorySchema>;
export type CreateExpense = z.infer<typeof createExpenseSchema>;
export type UpdateExpense = z.infer<typeof updateExpenseSchema>;
export type SummaryQuery = z.infer<typeof summaryQuerySchema>;
