import { defineConfig } from "@mikro-orm/sqlite";
import { Migrator } from "@mikro-orm/migrations";
import { Category } from "../domain/category.js";
import { Expense } from "../domain/expense.js";
import { Income } from "../domain/income.js";
import { Month } from "../domain/month.js";
import { migrations } from "./migrations/index.js";

export class OrmConfig {
  static create(dbName: string) {
    return defineConfig({
      dbName,
      entities: [Month, Income, Category, Expense],
      extensions: [Migrator],
      migrations: { migrationsList: migrations, snapshot: false },
    });
  }
}
