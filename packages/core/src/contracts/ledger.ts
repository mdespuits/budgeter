import { z } from "zod";
import type { Currency } from "../money/currency.js";
import { periodSchema } from "./requests.js";

export const STATEMENT_FORMATS = ["rocket-money"] as const;
export type StatementFormatName = (typeof STATEMENT_FORMATS)[number];

export const statementSchema = z.strictObject({
  format: z.enum(STATEMENT_FORMATS, "Choose a supported file type."),
  text: z.string().min(1, "The file is empty.").max(8_000_000, "The file is too large."),
});
export type StatementUpload = z.infer<typeof statementSchema>;

/**
 * Where a transaction counts. `excluded` means it counts nowhere, such as a
 * transfer. `cash` is an ATM withdrawal: it counts nowhere, and adds to cash on hand.
 */
export const linkSchema = z.discriminatedUnion(
  "kind",
  [
    z.strictObject({ kind: z.literal("expense"), id: z.number().int().positive() }),
    z.strictObject({ kind: z.literal("income"), id: z.number().int().positive() }),
    z.strictObject({ kind: z.literal("excluded") }),
    z.strictObject({ kind: z.literal("cash") }),
  ],
  "Choose an expense, an income line, a cash withdrawal or not budgeted.",
);
export type LinkInput = z.infer<typeof linkSchema>;

export const updateTransactionSchema = z.strictObject({ link: linkSchema.nullable() });
export type UpdateTransaction = z.infer<typeof updateTransactionSchema>;
export const transactionsQuerySchema = z.strictObject({ period: periodSchema });
export type TransactionsQuery = z.infer<typeof transactionsQuerySchema>;

export interface AccountView {
  id: number;
  institution: string;
  /** Last digits, or the account's name when the bank gives none. */
  number: string;
  name: string;
  type: string;
  transactions: number;
  lastDate: string | null;
}

export interface TransactionView {
  id: number;
  date: string;
  payee: string;
  description: string;
  /** USD cents. Positive is money out, negative is money in. */
  amount: number;
  category: string;
  account: { id: number; name: string; number: string; institution: string };
  link: LinkInput | null;
  /** For a cash withdrawal: the cash that changed hands. */
  cash: { received: number; currency: Currency } | null;
  /** Offered when there is no link yet. */
  suggestion: LinkInput | null;
}

export interface LineChoices {
  expenses: { id: number; name: string; category: string; currency: string }[];
  incomes: { id: number; name: string }[];
}

export interface TransactionsView {
  period: string;
  /** Null when the month has no budget, so nothing can be linked yet. */
  choices: LineChoices | null;
  transactions: TransactionView[];
}

export interface StatementAccountSummary {
  institution: string;
  number: string;
  name: string;
  isNew: boolean;
  rows: number;
  added: number;
}

/** What a statement file holds, and what importing it adds (or added). */
export interface StatementSummary {
  rows: number;
  added: number;
  /** Already stored, so skipped. */
  known: number;
  /** Already here from a bank sync, so skipped. */
  alreadySynced: number;
  from: string | null;
  to: string | null;
  accounts: StatementAccountSummary[];
}
