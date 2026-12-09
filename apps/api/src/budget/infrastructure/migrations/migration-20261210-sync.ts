import { Migration } from "@mikro-orm/migrations";

/** Bank sync through SimpleFIN: the connection, its accounts, and every transaction it has seen. */
export class Migration20261210Sync extends Migration {
  override up(): void {
    this.addSql(
      "create table `sync_connection` (`id` integer not null primary key autoincrement, `access_url` text not null, `status` text not null default 'connected', `last_started_at` text null, `last_finished_at` text null, `problems` text not null default '[]', `summary` text null, `quota_day` text not null default '', `quota_used` integer not null default 0);",
    );
    this.addSql(
      "create table `synced_account` (`id` integer not null primary key autoincrement, `conn_id` text not null, `external_id` text not null, `name` text not null, `institution` text not null, `currency` text not null, `account_id` integer null, `ignored` integer not null default false, `start_from` text null, `synced_through` text null, constraint `synced_account_account_id_foreign` foreign key (`account_id`) references `account` (`id`) on delete set null);",
    );
    this.addSql(
      "create index `synced_account_account_id_index` on `synced_account` (`account_id`);",
    );
    this.addSql(
      "create unique index `synced_account_conn_id_external_id_unique` on `synced_account` (`conn_id`, `external_id`);",
    );
    this.addSql(
      "create table `synced_transaction` (`id` integer not null primary key autoincrement, `synced_account_id` integer not null, `external_id` text not null, `transaction_id` integer null, `outcome` text not null, constraint `synced_transaction_synced_account_id_foreign` foreign key (`synced_account_id`) references `synced_account` (`id`) on delete cascade, constraint `synced_transaction_transaction_id_foreign` foreign key (`transaction_id`) references `bank_transaction` (`id`) on delete set null);",
    );
    this.addSql(
      "create index `synced_transaction_synced_account_id_index` on `synced_transaction` (`synced_account_id`);",
    );
    this.addSql(
      "create index `synced_transaction_transaction_id_index` on `synced_transaction` (`transaction_id`);",
    );
    this.addSql(
      "create unique index `synced_transaction_synced_account_id_external_id_unique` on `synced_transaction` (`synced_account_id`, `external_id`);",
    );
  }

  override down(): void {
    this.addSql("drop table `synced_transaction`;");
    this.addSql("drop table `synced_account`;");
    this.addSql("drop table `sync_connection`;");
  }
}
