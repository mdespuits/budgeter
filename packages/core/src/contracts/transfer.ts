import { z } from "zod";
import { amount, currency, name, periodSchema, rate } from "./requests.js";

export const EXPORT_FORMAT = "budget-export";
export const EXPORT_VERSION = 1;

const key = z.uuid();
const incomeSnapshot = z.strictObject({ name, expected: amount });
const expenseSnapshot = z.strictObject({ key, name, currency, assigned: amount, actual: amount });
const categorySnapshot = z.strictObject({ key, name, expenses: z.array(expenseSnapshot) });

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/** Everything entered for one month. Order is the order on screen. */
export const monthSnapshotSchema = z
  .strictObject({
    period: periodSchema,
    rate,
    incomes: z.array(incomeSnapshot),
    categories: z.array(categorySnapshot),
  })
  .refine((m) => unique(m.categories.map((c) => c.key)), "A category appears twice.")
  .refine(
    (m) => unique(m.categories.flatMap((c) => c.expenses.map((e) => e.key))),
    "An expense appears twice.",
  );

export const exportFileSchema = z.strictObject(
  {
    format: z.literal(EXPORT_FORMAT, "This is not a budget export."),
    version: z.literal(EXPORT_VERSION, "This export's version is not supported."),
    exportedAt: z.iso.datetime(),
    months: z
      .array(monthSnapshotSchema)
      .refine((months) => unique(months.map((m) => m.period)), "A month appears twice."),
  },
  "This is not a budget export.",
);

/** `replace` lists the existing months the person agreed to overwrite. */
export const importRequestSchema = z.strictObject({
  file: exportFileSchema,
  replace: z.array(periodSchema),
});

export type MonthSnapshot = z.infer<typeof monthSnapshotSchema>;
export type IncomeSnapshot = z.infer<typeof incomeSnapshot>;
export type CategorySnapshot = z.infer<typeof categorySnapshot>;
export type ExpenseSnapshot = z.infer<typeof expenseSnapshot>;
export type ExportFile = z.infer<typeof exportFileSchema>;
export type ImportRequest = z.infer<typeof importRequestSchema>;

/** What importing a file would do. */
export interface ImportPreview {
  added: string[];
  /** Already have a budget here. Kept unless the person chooses to replace them. */
  existing: string[];
}

export interface ImportResult {
  added: string[];
  replaced: string[];
  kept: string[];
}
