import { Migration } from "@mikro-orm/migrations";

export class Migration20261201Initial extends Migration {
  override up(): void {
    this.addSql(
      "create table `month` (`id` integer not null primary key autoincrement, `period` text not null, `rate` integer not null);",
    );
    this.addSql("create unique index `month_period_unique` on `month` (`period`);");
    this.addSql(
      "create table `income` (`id` integer not null primary key autoincrement, `month_id` integer not null, `name` text not null, `expected` integer not null, `position` integer not null, constraint `income_month_id_foreign` foreign key (`month_id`) references `month` (`id`) on delete cascade);",
    );
    this.addSql("create index `income_month_id_index` on `income` (`month_id`);");
    this.addSql(
      "create table `category` (`id` integer not null primary key autoincrement, `month_id` integer not null, `key` text not null, `name` text not null, `position` integer not null, constraint `category_month_id_foreign` foreign key (`month_id`) references `month` (`id`) on delete cascade);",
    );
    this.addSql("create index `category_month_id_index` on `category` (`month_id`);");
    this.addSql(
      "create table `expense` (`id` integer not null primary key autoincrement, `category_id` integer not null, `key` text not null, `name` text not null, `currency` text not null, `assigned` integer not null, `actual` integer not null, `position` integer not null, constraint `expense_category_id_foreign` foreign key (`category_id`) references `category` (`id`) on delete cascade);",
    );
    this.addSql("create index `expense_category_id_index` on `expense` (`category_id`);");
  }

  override down(): void {
    for (const table of ["expense", "category", "income", "month"]) {
      this.addSql(`drop table \`${table}\`;`);
    }
  }
}
