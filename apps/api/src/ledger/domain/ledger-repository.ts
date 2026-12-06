import type { Period } from "@budget/core";
import type { MonthRepository } from "../../budget/domain/month-repository.js";
import type { Account } from "./account.js";
import type { BankTransaction } from "./bank-transaction.js";
import type { LinkRule } from "./link-rule.js";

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
  abstract add(entity: Account | BankTransaction | LinkRule): void;
  abstract remove(transaction: BankTransaction): void;
  abstract flush(): Promise<void>;
}
