import { defineConfig } from "@mikro-orm/libsql";
import { Migrator } from "@mikro-orm/migrations";
import type { DatabaseSettings } from "../../settings.js";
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
      entities: [Month, Income, Category, Expense],
      extensions: [Migrator],
      migrations: { migrationsList: migrations, snapshot: false },
    });
  }
}
