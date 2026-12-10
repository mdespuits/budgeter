import type { Period } from "@budget/core";
import type { MonthRepository } from "../../budget/domain/month-repository.js";
import type { Account } from "./account.js";
import type { BankTransaction } from "./bank-transaction.js";
import type { CashEntry } from "./cash-entry.js";
import type { LinkRule } from "./link-rule.js";
import type { SyncConnection } from "./sync-connection.js";
import type { SyncedAccount } from "./synced-account.js";
import type { SyncedTransaction } from "./synced-transaction.js";

export interface StoredKey {
  fingerprint: string;
  occurrence: number;
}

/** Where accounts and transactions are kept. Also the injection token. */
export abstract class LedgerRepository {
  /** The months, in the same transaction, for linking. */
  abstract readonly months: MonthRepository;
  abstract transaction<T>(work: (ledger: LedgerRepository) => Promise<T>): Promise<T>;
  abstract accounts(): Promise<Account[]>;
  abstract accountStats(): Promise<Map<number, { count: number; last: string }>>;
  abstract stored(): Promise<StoredKey[]>;
  abstract find(id: number): Promise<BankTransaction | null>;
  abstract inMonth(period: Period): Promise<BankTransaction[]>;
  abstract all(): Promise<BankTransaction[]>;
  abstract rules(): Promise<LinkRule[]>;
  /** Every transaction marked as a cash withdrawal, in every month. */
  abstract withdrawals(): Promise<BankTransaction[]>;
  abstract cashEntries(): Promise<CashEntry[]>;
  abstract findCash(id: number): Promise<CashEntry | null>;
  abstract syncConnection(): Promise<SyncConnection | null>;
  abstract syncedAccounts(): Promise<SyncedAccount[]>;
  /** SimpleFIN ids already seen for this account. */
  abstract seen(account: SyncedAccount): Promise<Set<string>>;
  abstract hasSynced(account: SyncedAccount): Promise<boolean>;
  /** Transactions a sync has claimed, as added or matched. Never matched again. */
  abstract claimed(): Promise<Set<number>>;
  /** Transactions a sync stored, which a statement import must not add again. */
  abstract syncAdded(): Promise<BankTransaction[]>;
  /** What syncs recorded for these synced accounts, with their transactions. */
  abstract syncRecords(accounts: SyncedAccount[]): Promise<SyncedTransaction[]>;
  /** One account's transactions between two days, inclusive. */
  abstract inAccount(account: Account, from: string, to: string): Promise<BankTransaction[]>;
  abstract add(
    entity:
      | Account
      | BankTransaction
      | LinkRule
      | CashEntry
      | SyncConnection
      | SyncedAccount
      | SyncedTransaction,
  ): void;
  abstract remove(
    entity:
      | Account
      | BankTransaction
      | CashEntry
      | LinkRule
      | SyncConnection
      | SyncedAccount
      | SyncedTransaction,
  ): void;
  abstract flush(): Promise<void>;
}
