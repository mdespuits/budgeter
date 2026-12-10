import { z } from "zod";
import { daySchema } from "./cash.js";

export const connectSyncSchema = z.strictObject({
  setupCode: z
    .string()
    .trim()
    .min(1, "Paste the setup code from SimpleFIN Bridge.")
    .max(2000, "That is not a SimpleFIN setup code."),
});
export type ConnectSync = z.infer<typeof connectSyncSchema>;

/** How a bank feed account relates to an account here. */
export const matchSyncedAccountSchema = z.strictObject({
  match: z.union([z.number().int().positive(), z.literal("new"), z.literal("ignore")]),
  /** The first day to take transactions from. */
  from: daySchema.optional(),
});
export type MatchSyncedAccount = z.infer<typeof matchSyncedAccountSchema>;

export const SYNC_TRIGGERS = ["visit", "manual"] as const;
export type SyncTrigger = (typeof SYNC_TRIGGERS)[number];
export const runSyncSchema = z.strictObject({ trigger: z.enum(SYNC_TRIGGERS) });
export type RunSync = z.infer<typeof runSyncSchema>;

export type SyncStatus = "connected" | "revoked" | "unpaid";

export interface SyncProblem {
  code: string;
  /** From SimpleFIN or from this app. Plain text. */
  message: string;
  /** The bank feed account it is about, if any. */
  account: string | null;
}

export interface SyncedAccountView {
  id: number;
  name: string;
  institution: string;
  currency: string;
  /** Only dollar accounts can be synced: transactions here are in dollars. */
  usable: boolean;
  state: "unmatched" | "matched" | "ignored";
  account: { id: number; label: string } | null;
  /** The account here this one probably is, when it is not matched yet. */
  suggestion: number | null;
  from: string | null;
  syncedThrough: string | null;
  /** Once anything was stored for it, it can only be switched off, not rematched. */
  locked: boolean;
}

export interface SyncSummary {
  at: string;
  /** New transactions stored. */
  added: number;
  /** Already here from a Rocket Money import, so left as they were. */
  matched: number;
  /** Seen in an earlier sync. */
  known: number;
  /** Not taken: pending, in a currency other than dollars, or unreadable. */
  skipped: number;
  /** Transactions before this day were not fetched: SimpleFIN gives 90 days at a time. */
  gapBefore: string | null;
}

export interface SyncView {
  status: SyncStatus | null;
  lastAttemptAt: string | null;
  lastSyncedAt: string | null;
  problems: SyncProblem[];
  summary: SyncSummary | null;
  accounts: SyncedAccountView[];
}

export interface SyncRunResult {
  /** False when the last sync was too recent, so nothing was asked of SimpleFIN. */
  ran: boolean;
  view: SyncView;
}

/** Which synced transactions to remove: one bank account's, or (null) everything synced. */
export const removeSyncedSchema = z.strictObject({
  account: z.number().int().positive().nullable(),
});
export type RemoveSynced = z.infer<typeof removeSyncedSchema>;

/** What removing synced transactions takes away. Rows from Rocket Money are never part of it. */
export interface SyncRemovalPreview {
  /** Transactions the sync added. */
  transactions: number;
  /** Of those, counted in a budget line: these lines' actuals go down. */
  linked: number;
  /** Of those, cash withdrawals: cash on hand goes down. */
  withdrawals: number;
  /** Months whose budget lines change. */
  months: string[];
  /** Linking suggestions learned only from these transactions. */
  rules: number;
  /** Accounts left with no transactions, which are removed too. */
  accounts: string[];
  /** Everything synced goes, so the SimpleFIN key is forgotten too. */
  disconnects: boolean;
}

export interface SyncRemovalResult {
  removed: SyncRemovalPreview;
  view: SyncView;
}
