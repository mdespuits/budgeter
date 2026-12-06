import { Migration } from "@mikro-orm/migrations";

/** Bank accounts, their transactions, the rules learned from linking, and income keys. */
export class Migration20261204Transactions extends Migration {
  override up(): void {
    // SQLite cannot add a NOT NULL column without a default, so the table is
    // rebuilt. Nothing references it yet. Every row gets a random version 4
    // UUID, the same shape randomUUID() makes.
    this.addSql(
      "create table `income__new` (`id` integer not null primary key autoincrement, `month_id` integer not null, `key` text not null, `name` text not null, `expected` integer not null, `position` integer not null, constraint `income_month_id_foreign` foreign key (`month_id`) references `month` (`id`) on delete cascade);",
    );
    this.addSql(
      "insert into `income__new` select `id`, `month_id`, lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))), `name`, `expected`, `position` from `income`;",
    );
    this.addSql("drop table `income`;");
    this.addSql("alter table `income__new` rename to `income`;");
    this.addSql("create index `income_month_id_index` on `income` (`month_id`);");
    this.addSql(
      "create table `account` (`id` integer not null primary key autoincrement, `institution` text not null, `number` text not null, `name` text not null, `type` text not null);",
    );
    this.addSql(
      "create unique index `account_institution_number_unique` on `account` (`institution`, `number`);",
    );
    this.addSql(
      "create table `link_rule` (`id` integer not null primary key autoincrement, `kind` text not null, `value` text not null, `line` text not null, `key` text not null);",
    );
    this.addSql(
      "create unique index `link_rule_kind_value_unique` on `link_rule` (`kind`, `value`);",
    );
    this.addSql(
      "create table `bank_transaction` (`id` integer not null primary key autoincrement, `account_id` integer not null, `date` text not null, `payee` text not null, `description` text not null, `amount` integer not null, `category` text not null, `fingerprint` text not null, `occurrence` integer not null, `expense_id` integer null, `income_id` integer null, `excluded` integer not null, constraint `bank_transaction_account_id_foreign` foreign key (`account_id`) references `account` (`id`) on delete cascade, constraint `bank_transaction_expense_id_foreign` foreign key (`expense_id`) references `expense` (`id`) on delete set null, constraint `bank_transaction_income_id_foreign` foreign key (`income_id`) references `income` (`id`) on delete set null);",
    );
    this.addSql(
      "create index `bank_transaction_account_id_index` on `bank_transaction` (`account_id`);",
    );
    this.addSql(
      "create index `bank_transaction_expense_id_index` on `bank_transaction` (`expense_id`);",
    );
    this.addSql(
      "create index `bank_transaction_income_id_index` on `bank_transaction` (`income_id`);",
    );
    this.addSql("create index `bank_transaction_date_index` on `bank_transaction` (`date`);");
    this.addSql(
      "create unique index `bank_transaction_fingerprint_occurrence_unique` on `bank_transaction` (`fingerprint`, `occurrence`);",
    );
  }

  override down(): void {
    // Income keys stay: older code ignores them.
    for (const table of ["bank_transaction", "link_rule", "account"]) {
      this.addSql(`drop table \`${table}\`;`);
    }
  }
}
