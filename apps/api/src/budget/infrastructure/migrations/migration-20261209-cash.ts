import { Migration } from "@mikro-orm/migrations";

/** Cash spent or added without a bank, and the cash each ATM withdrawal gave. */
export class Migration20261209Cash extends Migration {
  override up(): void {
    this.addSql(
      "create table `cash_entry` (`id` integer not null primary key autoincrement, `key` text not null, `kind` text not null, `date` text not null, `description` text not null, `amount` integer not null, `currency` text not null, `expense_id` integer null, constraint `cash_entry_expense_id_foreign` foreign key (`expense_id`) references `expense` (`id`) on delete set null);",
    );
    this.addSql("create unique index `cash_entry_key_unique` on `cash_entry` (`key`);");
    this.addSql("create index `cash_entry_expense_id_index` on `cash_entry` (`expense_id`);");
    this.addSql("create index `cash_entry_date_index` on `cash_entry` (`date`);");
    this.addSql("alter table `bank_transaction` add column `cash_received` integer null;");
    this.addSql("alter table `bank_transaction` add column `cash_currency` text null;");
  }

  override down(): void {
    this.addSql("drop table `cash_entry`;");
    this.addSql("alter table `bank_transaction` drop column `cash_received`;");
    this.addSql("alter table `bank_transaction` drop column `cash_currency`;");
  }
}
