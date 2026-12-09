import type { Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";
import { BankTransaction } from "./bank-transaction.js";
import { SyncedAccount } from "./synced-account.js";

export type SyncOutcome = "added" | "matched";

/**
 * A SimpleFIN transaction that was seen once, so it is never taken again.
 * `added` stored a new transaction. `matched` found it already here, from a
 * Rocket Money import, and left that one exactly as it was. When the
 * transaction is deleted, this stays, so it isn't added back.
 */
@Entity({ tableName: "synced_transaction" })
@Unique({ properties: ["syncedAccount", "externalId"] })
export class SyncedTransaction {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => SyncedAccount, fieldName: "synced_account_id", deleteRule: "cascade" })
  readonly syncedAccount: Rel<SyncedAccount>;

  @Property({ type: "text", fieldName: "external_id" })
  readonly externalId: string;

  @ManyToOne({
    entity: () => BankTransaction,
    fieldName: "transaction_id",
    nullable: true,
    deleteRule: "set null",
  })
  readonly transaction: Rel<BankTransaction> | null;

  @Property({ type: "text" })
  readonly outcome: SyncOutcome;

  constructor(
    syncedAccount: Rel<SyncedAccount>,
    externalId: string,
    transaction: Rel<BankTransaction>,
    outcome: SyncOutcome,
  ) {
    this.syncedAccount = syncedAccount;
    this.externalId = externalId;
    this.transaction = transaction;
    this.outcome = outcome;
  }
}
