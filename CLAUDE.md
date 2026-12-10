# Budget

A YNAB-style monthly budget in USD and MXN. NestJS + MikroORM + libSQL API (a local SQLite file, or Turso when hosted), React + shadcn/ui front end, pnpm workspace. Node 24, TypeScript 6.0 (required by the Nest CLI).

This holds personal financial data. Never commit a database, an export or real figures. Without `BUDGET_PASSWORD` the API has no login, so keep it bound to `127.0.0.1`. `Settings` refuses Turso or Vercel without a password: never weaken that. Every new route needs sign-in unless marked `@Public()`; add it to the list in `access.test.ts`.

## Commands

`pnpm dev` (web on 5180, API on 3001), `pnpm check`, `pnpm test`, `pnpm build`, `pnpm fmt`. Run check and test before calling a change done.

## Object-oriented rules

- Behavior lives with its data. Domain classes enforce their own rules, services coordinate, controllers only translate HTTP.
- No public setters. Methods say what they mean: `assign`, `recordActual`, `changeRate`.
- `Money`, `ExchangeRate` and `Period` are immutable, and invalid ones cannot be constructed.
- Services depend on abstract classes, which are also the Nest injection tokens.
- React components are functions that only render. State, API calls and edits are classes.
- Use a pattern only when it solves a problem the app has.

| Pattern                          | Where                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Prototype                        | `copy()` / `copyTo()` on the domain classes                                                                              |
| Factory Method (static creation) | `Month.start`, `Money.of`, `Period.parse`                                                                                |
| Composite                        | `BudgetNode`: `Month` → `Category` → `Expense`                                                                           |
| Facade                           | `BudgetService`, `DashboardService`, `TransferService`                                                                   |
| Adapter                          | `MikroOrmMonthRepository` behind `MonthRepository`, `SimplefinBridge` behind `BankFeed`, `StatementFormat` per file type |
| Strategy                         | `CurrencyConverter` (three), `AccessPolicy` (open, password)                                                             |
| Command                          | `apps/web/src/state/commands`                                                                                            |
| Observer                         | `Observable`, `BudgetStore`, `DashboardStore`, `Preferences`                                                             |
| Memento                          | `snapshot()` / `Month.restore`, the export format                                                                        |

Planned for transaction import: an Adapter per bank format, Template Method for the steps, Chain of Responsibility for categorization.

## Budget rules

- Every row belongs to one month. No change to a month may affect another. Nothing carries over.
- Left to assign = expected income − assigned. Available = assigned − actual. Either can be negative.
- Money is whole cents or centavos, and rates are pesos per dollar × 10,000. Never floats.
- Totals convert each line at the month's rate, round half up, then add, so lines add up to their total. Trend months each use their own rate.
- The browser does no budget math. Every edit returns the whole updated month.
- Changing an expense's currency relabels its amounts without converting.
- Copying keeps the rate, income, categories, expenses, assigned amounts and `key`s, and zeroes actuals. It refuses a month that has any lines.
- `key` identifies the same category or expense across months.

## Bank sync

- A sync only inserts. It never changes or removes a `bank_transaction` row, including ones from Rocket Money. `SyncedTransaction` records each SimpleFIN id as `added` or `matched`, so it is never taken twice, even after a delete.
- Nothing is stored for a SimpleFIN account until someone matches it to an `Account`. `TransactionMatcher` pairs one to one on account, amount and ±3 days, in both directions: sync against stored rows, and a CSV import against synced rows.
- SimpleFIN allows about 24 requests a day and 90 days per request. `SyncConnection.begin` is the lease and the daily cap; never fetch around it. Fetch outside a DB transaction (Turso's 5 s limit).
- Never request pending transactions: stored rows can't be updated later.
- Removing synced data (`SyncRemoval`) deletes only `added` rows, the sync's own records (including `matched` ones, which would otherwise keep claiming Rocket Money rows), rules learned only from removed rows, and accounts left empty. Never Rocket Money rows.
- The access URL is a credential. It never goes in a response, an export, a log or an error message. Sync tables are not exported.

## Cash

- Cash is not budgeted. An ATM withdrawal is a transaction linked as `cash`: it counts in no line and records the cash actually received, guessed in pesos at the month's rate until corrected.
- A cash entry is `spent` (optionally counted in an expense of its own month) or `added`. Spent cash adds to that expense's actual like a linked transaction, so its typed actual is locked.
- `Wallet` sums cash on hand per currency across all months and never converts. It can go negative.
- Moving an entry to another month keeps its line by `key` there, or drops the line.

## Export and import

- The file format is `packages/core/src/contracts/transfer.ts`. A new stored field must be added to the snapshots. If old files could no longer be read, raise `EXPORT_VERSION` and keep reading the old one.
- Import validates the whole file, then runs in one transaction. It replaces only the months listed in `replace`.

## Gotchas

- Relations in entities are typed `Rel<T>`, in constructors too. Otherwise decorator metadata makes circular ES module imports crash at startup.
- Migrations are hand-listed in `migrations/index.ts`. A test fails if they don't match the entities.
- Vercel builds the root `Dockerfile` and runs several instances: keep no state in memory or on disk. Request bodies over 4.5 MB fail there.
- Remote Turso rejects `pragma journal_mode`, and ends slow transactions after about 5 seconds.
- Chart colors were checked for color-blind separation. Recheck them if they change.
