import { z } from "zod";
import { Money } from "../money/money.js";
import { amount, currency, name, periodSchema, rate } from "./requests.js";

export const EXPORT_FORMAT = "budget-export";
export const EXPORT_VERSION = 2;

const key = z.uuid();
// Version 1 files have no income keys.
const incomeSnapshot = z.strictObject({ key: key.optional(), name, expected: amount });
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

const text = (max: number) => z.string().max(max);
const day = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "A date looks like 2026-12-31.");
const accountSnapshot = z.strictObject({
  institution: text(100).min(1),
  number: text(100).min(1),
  name: text(200),
  type: text(100),
});
const linkSnapshot = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("expense"), key }),
  z.strictObject({ kind: z.literal("income"), key }),
  z.strictObject({ kind: z.literal("excluded") }),
]);
const transactionSnapshot = z.strictObject({
  institution: text(100).min(1),
  number: text(100).min(1),
  date: day,
  payee: text(500),
  description: text(1000),
  amount: z.number().int().min(-Money.MAX_INPUT_MINOR).max(Money.MAX_INPUT_MINOR),
  category: text(200),
  occurrence: z.number().int().min(0).max(100_000),
  link: linkSnapshot.nullable(),
});
const ruleSnapshot = z.strictObject({
  kind: z.enum(["payee", "category"]),
  value: text(1000).min(1),
  line: z.enum(["expense", "income", "excluded"]),
  key: z.union([key, z.literal("")]),
});

const months = z
  .array(monthSnapshotSchema)
  .refine((list) => unique(list.map((m) => m.period)), "A month appears twice.");
const versionOne = z.strictObject({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  months,
});
const versionTwo = z.strictObject({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(2),
  exportedAt: z.iso.datetime(),
  months,
  accounts: z
    .array(accountSnapshot)
    .refine(
      (list) => unique(list.map((a) => `${a.institution}\u0000${a.number}`)),
      "An account appears twice.",
    ),
  transactions: z.array(transactionSnapshot),
  rules: z.array(ruleSnapshot),
});

/** Reads every version there has been, and gives back the current one. */
export const exportFileSchema = z
  .looseObject(
    {
      format: z.literal(EXPORT_FORMAT, "This is not a budget export."),
      version: z.literal([1, 2], "This export's version is not supported."),
    },
    "This is not a budget export.",
  )
  .pipe(z.discriminatedUnion("version", [versionOne, versionTwo]))
  .transform((file) =>
    file.version === 2
      ? file
      : { ...file, version: 2 as const, accounts: [], transactions: [], rules: [] },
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
export type ExportFile = z.output<typeof exportFileSchema>;
export type AccountSnapshot = z.infer<typeof accountSnapshot>;
export type TransactionSnapshot = z.infer<typeof transactionSnapshot>;
export type LinkSnapshot = z.infer<typeof linkSnapshot>;
export type RuleSnapshot = z.infer<typeof ruleSnapshot>;
export type ImportRequest = z.infer<typeof importRequestSchema>;

/** What importing a file would do. */
export interface ImportPreview {
  added: string[];
  /** Already have a budget here. Kept unless the person chooses to replace them. */
  existing: string[];
  /** Transactions in the file that are not stored yet. */
  newTransactions: number;
}

export interface ImportResult {
  added: string[];
  replaced: string[];
  kept: string[];
  transactions: number;
}
