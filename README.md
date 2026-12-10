# Budget

A monthly budget in dollars and pesos. Each month stands alone, with its own exchange rate, income, categories and expenses. Nothing carries over.

- Expected income is in USD. Each expense is in USD or MXN, with an assigned and an actual amount.
- Switch the totals between USD and MXN at any time.
- Copy a month into the next one: everything comes along except actuals.
- Mark ATM withdrawals as cash, log what you spend in cash against budget lines, and see the cash you have on hand.
- The dashboard shows the month's totals, categories, overspending and a 12-month trend.

On your machine it has no login, so don't expose it to a network. Hosted, it needs a password.

## Run it with Docker

```bash
docker compose up --build -d
```

Open http://localhost:3001. Data is in the `budget_data` volume. `docker compose down` keeps it, and `docker compose down -v` deletes it.

## Host it on Vercel with Turso

Vercel builds the `Dockerfile`. Set these in the project's environment variables, for **Production** only, marked sensitive:

| Variable             | Value                                                      |
| -------------------- | ---------------------------------------------------------- |
| `TURSO_DATABASE_URL` | From Turso, `libsql://…`                                   |
| `TURSO_AUTH_TOKEN`   | From Turso                                                 |
| `BUDGET_PASSWORD`    | 16+ characters, from a password manager, used nowhere else |

The app won't start without all three. Changing the password signs everyone out. Tables are created on the first start. Move data in with **Data → Export** on one copy and **Import** on the other.

## Develop

Needs Node 24 and pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

Open http://localhost:5180. Data is in `data/budget.db`, separate from the Docker data. To develop in Docker instead:

```bash
docker compose -f docker-compose.dev.yml up --build
```

| Command      | Does                   |
| ------------ | ---------------------- |
| `pnpm check` | Format, lint and types |
| `pnpm test`  | All tests              |
| `pnpm build` | Production build       |
| `pnpm fmt`   | Fix formatting         |

## Export and import

**Data** in the top menu saves every month to one JSON file, and loads one back. Importing shows what it will do first. Months you already have are kept unless you choose to replace them, and months not in the file are never touched.

The file is not encrypted and holds your real figures. `.gitignore` skips `budget-export*.json`, but keep it outside this folder.

## Bank sync

**Data → Bank sync** brings in bank transactions every day through [SimpleFIN Bridge](https://bridge.simplefin.org/simplefin/create) ($15 a year), so you don't have to export from Rocket Money each time.

1. Connect your banks at SimpleFIN Bridge, then create a setup code for this app.
2. Paste the code in **Bank sync** and choose **Connect**. A code works once.
3. For each bank account, choose the account it already is here (the one from Rocket Money), **New account**, or **Don't sync**. Nothing is synced for an account until you choose. Only dollar accounts can be synced.

After that it syncs when you open **Transactions**, at most every 6 hours, or when you choose **Sync now**. It only ever adds: a transaction already here from Rocket Money is left exactly as it is, and a Rocket Money export imported later skips what the sync brought in ("already synced"). A synced transaction you delete is not added back. Pending transactions wait until they post.

SimpleFIN gives 90 days at a time. If the app hasn't synced for longer, import a Rocket Money export for the gap. If SimpleFIN says to reconnect or that payment is due, fix it there and paste a new setup code. The app on your computer and the hosted one each need their own setup code. Bank dates are read in `BUDGET_TIME_ZONE` (default `America/Mexico_City`).

**Disconnect** forgets the key here; also delete the app in SimpleFIN Bridge.

**Remove synced transactions** takes out what bank sync added, for one bank account or all of them, after showing what goes: how many transactions, which months' budget lines change, and any cash withdrawals. Transactions from Rocket Money stay as they are. It also drops linking suggestions learned only from the removed transactions, and accounts left empty. Removing everything disconnects SimpleFIN. Afterwards a Rocket Money import, or a new bank sync, brings those transactions back without doubling anything. The key is never shown, exported or logged, but it is stored in the database, so the database is as sensitive as the bank data in it.

## Cash

On **Transactions**, choose **Cash withdrawal** for an ATM withdrawal. It counts in no budget line. On **Cash**, enter the cash the ATM actually gave, then log each cash purchase and the line it counts in. Cash on hand is kept in pesos and dollars separately, across months. Use **Added cash** for cash you already had. Bank fees and exchange-rate differences between the dollars charged and the cash received are not budgeted anywhere.

## Back up

Don't copy the database file while the app is running: recent changes may still be in its `-wal` file. This writes a complete copy to `budget-backup.db` in the current folder (remove an old one first):

```bash
docker compose exec budget rm -f /tmp/backup.db
```

```bash
docker compose exec -w /app/apps/api budget node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; new DatabaseSync('/data/budget.db').exec(\"vacuum into '/tmp/backup.db'\")"
```

```bash
docker compose cp budget:/tmp/backup.db ./budget-backup.db
```
