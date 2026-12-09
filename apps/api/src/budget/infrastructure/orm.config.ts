import { defineConfig } from "@mikro-orm/libsql";
import { Migrator } from "@mikro-orm/migrations";
import type { DatabaseSettings } from "../../settings.js";
import { Account } from "../../ledger/domain/account.js";
import { BankTransaction } from "../../ledger/domain/bank-transaction.js";
import { CashEntry } from "../../ledger/domain/cash-entry.js";
import { LinkRule } from "../../ledger/domain/link-rule.js";
import { SyncConnection } from "../../ledger/domain/sync-connection.js";
import { SyncedAccount } from "../../ledger/domain/synced-account.js";
import { SyncedTransaction } from "../../ledger/domain/synced-transaction.js";
import { Category } from "../domain/category.js";
import { Expense } from "../domain/expense.js";
import { Income } from "../domain/income.js";
import { Month } from "../domain/month.js";
import { migrations } from "./migrations/index.js";

export class OrmConfig {
  static create(database: DatabaseSettings) {
    return defineConfig({
      ...("url" in database
        ? { dbName: database.url, password: database.token }
        : { dbName: database.path }),
      entities: [
        Month,
        Income,
        Category,
        Expense,
        Account,
        BankTransaction,
        LinkRule,
        CashEntry,
        SyncConnection,
        SyncedAccount,
        SyncedTransaction,
      ],
      extensions: [Migrator],
      migrations: { migrationsList: migrations, snapshot: false },
    });
  }
}
