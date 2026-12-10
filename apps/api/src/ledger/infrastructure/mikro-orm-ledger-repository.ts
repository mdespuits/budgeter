import type { Period } from "@budget/core";
import { EntityManager, raw } from "@mikro-orm/libsql";
import { Injectable } from "@nestjs/common";
import { MikroOrmMonthRepository } from "../../budget/infrastructure/mikro-orm-month-repository.js";
import { inTransaction } from "../../budget/infrastructure/unit-of-work.js";
import { Account } from "../domain/account.js";
import { BankTransaction } from "../domain/bank-transaction.js";
import { CashEntry } from "../domain/cash-entry.js";
import { LedgerRepository, type StoredKey } from "../domain/ledger-repository.js";
import { LinkRule } from "../domain/link-rule.js";
import { SyncConnection } from "../domain/sync-connection.js";
import { SyncedAccount } from "../domain/synced-account.js";
import { SyncedTransaction } from "../domain/synced-transaction.js";

/** Adapter: keeps accounts and transactions in SQLite or Turso through MikroORM. */
@Injectable()
export class MikroOrmLedgerRepository extends LedgerRepository {
  readonly months: MikroOrmMonthRepository;

  constructor(private readonly em: EntityManager) {
    super();
    this.months = new MikroOrmMonthRepository(em);
  }

  transaction<T>(work: (ledger: LedgerRepository) => Promise<T>): Promise<T> {
    return inTransaction(this.em, (em) => work(new MikroOrmLedgerRepository(em)));
  }

  accounts(): Promise<Account[]> {
    return this.em.findAll(Account, { orderBy: { institution: "asc", number: "asc" } });
  }

  // The query builder, not raw SQL: raw queries never return on the libSQL driver.
  async accountStats(): Promise<Map<number, { count: number; last: string }>> {
    const rows = (await this.em
      .createQueryBuilder(BankTransaction)
      .select(["account", raw("count(*) as count"), raw("max(date) as last")])
      .groupBy("account")
      .execute("all", false)) as unknown as {
      account_id: number;
      count: number;
      last: string;
    }[];
    return new Map(rows.map((row) => [row.account_id, { count: row.count, last: row.last }]));
  }

  async stored(): Promise<StoredKey[]> {
    return (await this.em
      .createQueryBuilder(BankTransaction)
      .select(["fingerprint", "occurrence"])
      .execute("all", false)) as unknown as StoredKey[];
  }

  find(id: number): Promise<BankTransaction | null> {
    return this.em.findOne(BankTransaction, { id }, { populate: ["account"] });
  }

  inMonth(period: Period): Promise<BankTransaction[]> {
    return this.em.find(
      BankTransaction,
      { date: { $like: `${period.toString()}-%` } },
      { populate: ["account"], orderBy: { date: "desc", id: "desc" } },
    );
  }

  all(): Promise<BankTransaction[]> {
    return this.em.findAll(BankTransaction, {
      populate: ["account"],
      orderBy: { date: "asc", id: "asc" },
    });
  }

  rules(): Promise<LinkRule[]> {
    return this.em.findAll(LinkRule);
  }

  withdrawals(): Promise<BankTransaction[]> {
    return this.em.find(BankTransaction, { cashMinor: { $ne: null } } as never, {
      populate: ["account"],
      orderBy: { date: "desc", id: "desc" },
    });
  }

  cashEntries(): Promise<CashEntry[]> {
    return this.em.findAll(CashEntry, {
      populate: ["expenseLink"] as never,
      orderBy: { currentDate: "desc", id: "desc" } as never,
    });
  }

  findCash(id: number): Promise<CashEntry | null> {
    return this.em.findOne(CashEntry, { id }, { populate: ["expenseLink"] as never });
  }

  syncConnection(): Promise<SyncConnection | null> {
    return this.em.findOne(SyncConnection, { id: { $gt: 0 } }, { orderBy: { id: "asc" } });
  }

  syncedAccounts(): Promise<SyncedAccount[]> {
    return this.em.findAll(SyncedAccount, {
      populate: ["accountLink"] as never,
      orderBy: { id: "asc" },
    });
  }

  async seen(account: SyncedAccount): Promise<Set<string>> {
    const rows = await this.em.find(SyncedTransaction, { syncedAccount: account });
    return new Set(rows.map((row) => row.externalId));
  }

  async hasSynced(account: SyncedAccount): Promise<boolean> {
    return (await this.em.count(SyncedTransaction, { syncedAccount: account })) > 0;
  }

  async claimed(): Promise<Set<number>> {
    const rows = await this.em.find(SyncedTransaction, { transaction: { $ne: null } });
    return new Set(rows.map((row) => row.transaction!.id));
  }

  async syncAdded(): Promise<BankTransaction[]> {
    const rows = await this.em.find(SyncedTransaction, {
      outcome: "added",
      transaction: { $ne: null },
    });
    if (rows.length === 0) return [];
    return this.em.find(
      BankTransaction,
      { id: { $in: rows.map((row) => row.transaction!.id) } },
      { populate: ["account"] },
    );
  }

  async syncRecords(accounts: SyncedAccount[]): Promise<SyncedTransaction[]> {
    if (accounts.length === 0) return [];
    return this.em.find(
      SyncedTransaction,
      { syncedAccount: { $in: accounts } },
      { populate: ["transaction", "transaction.account"] as never },
    );
  }

  inAccount(account: Account, from: string, to: string): Promise<BankTransaction[]> {
    return this.em.find(
      BankTransaction,
      { account, date: { $gte: from, $lte: to } },
      { orderBy: { date: "asc", id: "asc" } },
    );
  }

  add(
    entity:
      | Account
      | BankTransaction
      | LinkRule
      | CashEntry
      | SyncConnection
      | SyncedAccount
      | SyncedTransaction,
  ): void {
    this.em.persist(entity);
  }

  remove(
    entity:
      | Account
      | BankTransaction
      | CashEntry
      | LinkRule
      | SyncConnection
      | SyncedAccount
      | SyncedTransaction,
  ): void {
    this.em.remove(entity);
  }

  flush(): Promise<void> {
    return this.em.flush();
  }
}
