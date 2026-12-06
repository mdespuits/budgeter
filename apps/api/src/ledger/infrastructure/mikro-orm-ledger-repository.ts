import type { Period } from "@budget/core";
import { EntityManager, raw } from "@mikro-orm/libsql";
import { Injectable } from "@nestjs/common";
import { MikroOrmMonthRepository } from "../../budget/infrastructure/mikro-orm-month-repository.js";
import { inTransaction } from "../../budget/infrastructure/unit-of-work.js";
import { Account } from "../domain/account.js";
import { BankTransaction } from "../domain/bank-transaction.js";
import { LedgerRepository, type StoredKey } from "../domain/ledger-repository.js";
import { LinkRule } from "../domain/link-rule.js";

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

  add(entity: Account | BankTransaction | LinkRule): void {
    this.em.persist(entity);
  }

  remove(transaction: BankTransaction): void {
    this.em.remove(transaction);
  }

  flush(): Promise<void> {
    return this.em.flush();
  }
}
