import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SyncRunResult, SyncView, TransactionsView } from "@budget/core";
import { MikroORM } from "@mikro-orm/libsql";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpenAccess } from "../src/access/access-policy.js";
import { AppModule } from "../src/app.module.js";
import { ConflictError } from "../src/budget/domain/errors.js";
import {
  BankFeed,
  type FeedAccount,
  type FeedProblem,
  FeedRefusedError,
  type FeedResult,
  type FeedTransaction,
} from "../src/ledger/domain/bank-feed.js";
import { SyncClock } from "../src/ledger/domain/sync-clock.js";

const SECRET = "s3cret-pass";
const ACCESS = `https://user:${SECRET}@bridge.example/simplefin`;

/** Stands in for SimpleFIN: whatever the test puts in it, and a record of what was asked. */
class FakeFeed extends BankFeed {
  accounts: FeedAccount[] = [];
  problems: FeedProblem[] = [];
  refusal: Error | null = null;
  readonly asked: (string | null)[] = [];

  async claim(setupCode: string): Promise<string> {
    if (setupCode === "used") throw new ConflictError("That setup code was already used.");
    return ACCESS;
  }

  async fetch(access: string, since: string | null): Promise<FeedResult> {
    expect(access).toBe(ACCESS);
    this.asked.push(since);
    if (this.refusal) throw this.refusal;
    return {
      accounts: this.accounts.map((a) => ({
        ...a,
        transactions: since ? a.transactions.filter((t) => t.date >= since) : [],
      })),
      problems: this.problems,
    };
  }
}

let feed: FakeFeed;
let now: Date;
let dir: string;
let apps: NestExpressApplication[] = [];
let app: NestExpressApplication;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "budget-sync-"));
  feed = new FakeFeed();
  now = new Date("2026-12-20T18:07:00Z");
  app = await start("test.db");
});

afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  rmSync(dir, { recursive: true });
});

const logs: string[] = [];
async function start(file: string): Promise<NestExpressApplication> {
  const clock = new SyncClock("America/Mexico_City", () => now);
  const module = await Test.createTestingModule({
    imports: [
      AppModule.create({
        database: { path: join(dir, file) },
        access: new OpenAccess(),
        feed,
        clock,
      }),
    ],
  }).compile();
  const created = module.createNestApplication<NestExpressApplication>({
    logger: {
      log: (m: unknown) => logs.push(String(m)),
      error: (m: unknown) => logs.push(String(m)),
      warn: (m: unknown) => logs.push(String(m)),
      debug: () => {},
      verbose: () => {},
    },
  });
  AppModule.configure(created);
  await created.init();
  apps.push(created);
  return created;
}

const responses: string[] = [];
type Method = "get" | "post" | "patch" | "delete";
async function call(method: Method, path: string, body?: object, status?: number, on = app) {
  const req = request(on.getHttpServer())[method](`/api${path}`).set("Host", "localhost");
  const res = await (body ? req.send(body) : req);
  responses.push(res.text);
  expect([res.status, res.body]).toEqual([
    status ?? (method === "post" ? 201 : 200),
    expect.anything(),
  ]);
  return res.body;
}

const HEADER =
  "Date,Original Date,Account Type,Account Name,Account Number,Institution Name,Name,Custom Name,Amount,Description,Category,Note,Ignored From,Tax Deductible,Transaction Tags";
const row = (date: string, payee: string, amount: string, text: string) =>
  `${date},${date},Credit Card,Test Card,1111,Test Bank,${payee},,${amount},${text},Shopping,,,,`;
const checking = (date: string, payee: string, amount: string) =>
  `${date},${date},Cash,Test Checking,2222,Test Bank,${payee},,${amount},${payee},Bills,,,,`;
const upload = (rows: string[]) => ({
  format: "rocket-money",
  text: `${[HEADER, ...rows].join("\r\n")}\r\n`,
});
const CSV = [
  row("2026-12-05", "Coffee Shop", "4.50", "COFFEE SHOP 123"),
  row("2026-12-05", "Coffee Shop", "4.50", "COFFEE SHOP 123"),
  row("2026-12-05", "Coffee Shop", "4.50", "COFFEE SHOP 123"),
  row("2026-12-10", "Market", "20.00", "MARKET 9"),
  checking("2026-12-01", "Rent", "400"),
];

let next = 1;
const tx = (date: string, amount: number, description: string): FeedTransaction => ({
  externalId: `TRN-${next++}`,
  date,
  amount,
  description,
  payee: description,
  category: "",
});
function card(transactions: FeedTransaction[]): FeedAccount {
  return {
    connId: "CON-1",
    externalId: "ACT-card",
    name: "Bank Card 1111",
    institution: "Test Bank",
    currency: "USD",
    transactions,
    skipped: 0,
  };
}
const pesos: FeedAccount = {
  connId: "CON-1",
  externalId: "ACT-mxn",
  name: "Cuenta 9999",
  institution: "Banco",
  currency: "MXN",
  transactions: [],
  skipped: 2,
};

async function rows(): Promise<Record<string, unknown>[]> {
  return app
    .get(MikroORM)
    .em.fork()
    .getConnection()
    .execute("select * from bank_transaction order by id");
}
async function transactions(period = "2026-12"): Promise<TransactionsView> {
  return call("get", `/transactions?period=${period}`);
}
const connect = (): Promise<SyncRunResult> =>
  call("post", "/sync/connect", { setupCode: "code" }, 200);
const sync = (
  trigger: "manual" | "visit" = "manual",
  status = 200,
): Promise<SyncRunResult & { message?: string }> => call("post", "/sync", { trigger }, status);
const accountId = (view: SyncView, external = "Bank Card 1111") =>
  view.accounts.find((a) => a.name === external)!.id;
const later = (minutes: number) => (now = new Date(now.getTime() + minutes * 60_000));

describe("connecting", () => {
  it("lists the bank's accounts and stores nothing until one is matched", async () => {
    await call("post", "/statements", upload(CSV));
    feed.accounts = [card([tx("2026-12-15", 999, "NEW SHOP")]), pesos];
    const { view } = await connect();
    expect(feed.asked).toEqual([null]);
    expect(view.status).toBe("connected");
    expect([view.summary, view.lastAttemptAt]).toEqual([null, null]);
    const cardAccount = (await call("get", "/accounts")).find(
      (a: { number: string }) => a.number === "1111",
    );
    expect(view.accounts).toEqual([
      expect.objectContaining({
        name: "Cuenta 9999",
        usable: false,
        state: "unmatched",
        suggestion: null,
      }),
      expect.objectContaining({
        name: "Bank Card 1111",
        usable: true,
        state: "unmatched",
        suggestion: cardAccount.id,
        locked: false,
      }),
    ]);

    later(10);
    expect((await sync()).view.summary).toMatchObject({ added: 0, matched: 0 });
    expect(await rows()).toHaveLength(5);
    await call(
      "patch",
      `/sync/accounts/${accountId(view, "Cuenta 9999")}`,
      { match: cardAccount.id },
      409,
    );
  });

  it("says so when a setup code was already used", async () => {
    const res = await call("post", "/sync/connect", { setupCode: "used" }, 409);
    expect(res.message).toContain("already used");
    expect((await call("get", "/sync")).status).toBeNull();
  });
});

describe("syncing next to Rocket Money imports", () => {
  it("adds only what isn't here, and leaves every existing row exactly as it was", async () => {
    await call("post", "/statements", upload(CSV));
    const before = await rows();
    // The same coffees, a day later in SimpleFIN, plus a fourth and two new ones.
    feed.accounts = [
      card([
        tx("2026-12-06", 450, "SQ *COFFEE SHOP"),
        tx("2026-12-06", 450, "SQ *COFFEE SHOP"),
        tx("2026-12-06", 450, "SQ *COFFEE SHOP"),
        tx("2026-12-07", 450, "SQ *COFFEE SHOP"),
        tx("2026-12-12", 2000, "MARKET 9 SAN MIGUEL"),
        tx("2026-12-16", -2500, "REFUND"),
        // Before the start date, so never taken.
        tx("2026-11-01", 7700, "OLD"),
      ]),
    ];
    let { view } = await connect();
    const cardAccount = view.accounts[0]!.suggestion!;
    view = await call("patch", `/sync/accounts/${accountId(view)}`, { match: cardAccount });
    // Ten days before the latest transaction already here.
    expect(view.accounts[0]).toMatchObject({ state: "matched", from: "2026-11-30" });

    later(10);
    const { view: after } = await sync();
    expect(feed.asked.at(-1)).toBe("2026-11-30");
    expect(after.summary).toMatchObject({ added: 2, matched: 4, known: 0 });
    expect(after.accounts[0]).toMatchObject({ syncedThrough: "2026-12-20", locked: true });

    const stored = await rows();
    expect(stored.slice(0, before.length)).toEqual(before);
    expect(stored.slice(before.length).map((r) => [r.date, r.amount, r.description])).toEqual([
      ["2026-12-07", 450, "SQ *COFFEE SHOP"],
      ["2026-12-16", -2500, "REFUND"],
    ]);

    // The same feed again a day later: what falls in the overlap is known, nothing changes.
    later(24 * 60);
    expect((await sync()).view.summary).toMatchObject({ added: 0, matched: 0, known: 1 });
    expect(await rows()).toEqual(stored);
    // Five days of overlap before the last sync.
    expect(feed.asked.at(-1)).toBe("2026-12-15");

    // A Rocket Money export taken afterwards: the coffee and refund the sync added are not doubled.
    const csv = await call(
      "post",
      "/statements",
      upload([
        ...CSV,
        row("2026-12-07", "Coffee Shop", "4.50", "COFFEE SHOP 123"),
        row("2026-12-15", "Shop", "-25.00", "REFUND"),
      ]),
    );
    expect(csv).toMatchObject({ added: 0, known: 5, alreadySynced: 2 });
    expect(await rows()).toEqual(stored);
  });

  it("brings a sync's transactions into a new account that a later Rocket Money import shares", async () => {
    feed.accounts = [card([tx("2026-12-05", 450, "COFFEE"), tx("2026-12-10", 2000, "MARKET")])];
    const { view } = await connect();
    const matched: SyncView = await call("patch", `/sync/accounts/${accountId(view)}`, {
      match: "new",
    });
    expect(matched.accounts[0]).toMatchObject({ account: { label: "Bank Card 1111 ••1111" } });
    later(10);
    expect((await sync()).view.summary).toMatchObject({ added: 2 });
    const synced = await rows();

    const csv = await call("post", "/statements", upload(CSV));
    expect(csv).toMatchObject({ added: 3, alreadySynced: 2 });
    expect((await rows()).slice(0, 2)).toEqual(synced);
    const view2 = await transactions();
    expect(view2.transactions.filter((t) => t.amount === 450)).toHaveLength(3);
    // Once something was synced into it, it can't move to another account.
    const other = (await call("get", "/accounts")).find(
      (a: { number: string }) => a.number === "2222",
    );
    await call("patch", `/sync/accounts/${accountId(view)}`, { match: other.id }, 409);
  });

  it("never adds back a synced transaction that was deleted", async () => {
    feed.accounts = [card([tx("2026-12-18", 450, "COFFEE")])];
    const { view } = await connect();
    await call("patch", `/sync/accounts/${accountId(view)}`, { match: "new" });
    later(10);
    await sync();
    const [only] = (await transactions()).transactions;
    await call("delete", `/transactions/${only!.id}`);
    later(7 * 60);
    expect((await sync("visit")).view.summary).toMatchObject({ added: 0, known: 1 });
    expect(await rows()).toHaveLength(0);
  });

  it("syncs straight after connecting and matching", async () => {
    feed.accounts = [
      { ...card([tx("2026-12-18", 450, "COFFEE")]), name: "Checking", externalId: "ACT-98765" },
    ];
    const { view } = await connect();
    const matched: SyncView = await call("patch", `/sync/accounts/${accountId(view, "Checking")}`, {
      match: "new",
    });
    expect(matched.accounts[0]!.account!.label).toBe("Checking ••8765");
    expect((await sync()).view.summary).toMatchObject({ added: 1 });
  });

  it("stores nothing for an account switched off", async () => {
    feed.accounts = [card([tx("2026-12-05", 450, "COFFEE")])];
    const { view } = await connect();
    const off: SyncView = await call("patch", `/sync/accounts/${accountId(view)}`, {
      match: "ignore",
    });
    expect(off.accounts[0]!.state).toBe("ignored");
    later(10);
    const { view: after } = await sync();
    expect(after.summary).toMatchObject({ added: 0 });
    expect(feed.asked.at(-1)).toBeNull();
    expect(await rows()).toHaveLength(0);
  });

  it("restores into an empty database and syncs without doubling anything", async () => {
    feed.accounts = [card([tx("2026-12-05", 450, "COFFEE"), tx("2026-12-10", 2000, "MARKET")])];
    const { view } = await connect();
    await call("patch", `/sync/accounts/${accountId(view)}`, { match: "new" });
    later(10);
    await sync();
    const file = await call("get", "/export");
    expect(JSON.stringify(file)).not.toContain(SECRET);
    expect(JSON.stringify(file)).not.toContain("ACT-card");

    app = await start("restored.db");
    await call("post", "/import", { file, replace: [] }, 200);
    const restored = await connect();
    const id = restored.view.accounts[0]!.suggestion!;
    expect(id).toBeTruthy();
    await call("patch", `/sync/accounts/${accountId(restored.view)}`, { match: id });
    later(10);
    expect((await sync()).view.summary).toMatchObject({ added: 0, matched: 2 });
    expect(await rows()).toHaveLength(2);
  });
});

describe("limits and problems", () => {
  async function ready() {
    feed.accounts = [card([tx("2026-12-05", 450, "COFFEE")])];
    const { view } = await connect();
    await call("patch", `/sync/accounts/${accountId(view)}`, { match: "new" });
    later(10);
  }

  it("asks SimpleFIN at most once per window, whichever app instance asks", async () => {
    await ready();
    await sync();
    const asked = feed.asked.length;
    const other = await start("test.db");
    expect((await call("post", "/sync", { trigger: "manual" }, 409, other)).message).toContain(
      "moments ago",
    );
    expect(await call("post", "/sync", { trigger: "visit" }, 200, other)).toMatchObject({
      ran: false,
    });
    later(3 * 60);
    expect(await call("post", "/sync", { trigger: "visit" }, 200, other)).toMatchObject({
      ran: false,
    });
    later(6 * 60);
    expect(await call("post", "/sync", { trigger: "visit" }, 200, other)).toMatchObject({
      ran: true,
    });
    expect(feed.asked.length).toBe(asked + 1);
  });

  it("stops for the day well under SimpleFIN's limit", async () => {
    await ready();
    now = new Date("2026-12-21T06:30:00Z");
    for (let i = 0; i < 16; i++) {
      await sync();
      later(3);
    }
    expect((await sync("manual", 409)).message).toContain("enough syncing for today");
    now = new Date("2026-12-22T06:30:00Z");
    await sync();
  });

  it("does not move an account's day forward when SimpleFIN reports a problem with it", async () => {
    await ready();
    feed.problems = [
      {
        code: "act.failed",
        message: "Couldn't reach\u0007 the bank",
        connId: "CON-1",
        accountId: "ACT-card",
      },
    ];
    const { view } = await sync();
    expect(view.problems).toEqual([
      { code: "act.failed", message: "Couldn't reach the bank", account: "Bank Card 1111" },
    ]);
    expect(view.accounts[0]!.syncedThrough).toBeNull();
    expect(view.summary).toMatchObject({ added: 1 });
  });

  it.each([["unpaid"], ["revoked"]] as const)(
    "marks the connection %s and stops asking",
    async (reason) => {
      await ready();
      feed.refusal = new FeedRefusedError(reason, "SimpleFIN refused.");
      const { view } = await sync();
      expect(view.status).toBe(reason);
      expect(view.problems[0]!.message).toBe("SimpleFIN refused.");
      later(7 * 60);
      expect(await sync("visit")).toMatchObject({ ran: false });
      expect((await sync("manual", 409)).message).toContain("needs attention");

      feed.refusal = null;
      const { view: back } = await connect();
      expect(back.status).toBe("connected");
    },
  );

  it("gives up 90 days at a time and says what is missing", async () => {
    await ready();
    now = new Date("2027-05-01T18:00:00Z");
    const { view } = await sync();
    expect(feed.asked.at(-1)).toBe("2027-02-02");
    expect(view.summary!.gapBefore).toBe("2027-02-02");
  });

  it("forgets the key on disconnect and keeps what was synced", async () => {
    await ready();
    await sync();
    const view: SyncView = await call("delete", "/sync/connect");
    expect(view.status).toBeNull();
    expect(await rows()).toHaveLength(1);
    expect((await sync("manual", 409)).message).toContain("Connect SimpleFIN");
  });

  it("never shows the access key in an answer or a log", async () => {
    await ready();
    await sync();
    await call("get", "/sync");
    await call("get", "/export");
    expect(responses.join("\n")).not.toContain(SECRET);
    expect(responses.join("\n")).not.toContain("bridge.example");
    expect(logs.join("\n")).not.toContain(SECRET);
  });
});

describe("removing synced transactions", () => {
  async function count(table: string): Promise<number> {
    const rows = await app
      .get(MikroORM)
      .em.fork()
      .getConnection()
      .execute(`select count(*) c from ${table}`);
    return Number(rows[0].c);
  }

  /** Dec 2026 with one dollar expense, the Rocket Money rows, and a sync on top. */
  async function ready() {
    await call("post", "/months", { period: "2026-12", rate: 200_000 });
    const withCategory = await call("post", "/months/2026-12/categories", { name: "Food" });
    const month = await call(
      "post",
      `/months/2026-12/categories/${withCategory.categories[0].id}/expenses`,
      {
        name: "Eating out",
        currency: "USD",
        assigned: 50_000,
      },
    );
    const expense = month.categories[0].expenses[0].id;
    await call("post", "/statements", upload(CSV));
    const csvRows = await rows();

    const checkingFeed: FeedAccount = {
      ...card([tx("2026-12-17", -100_000, "Credit")]),
      externalId: "ACT-checking",
      name: "Bank Checking 2222",
    };
    feed.accounts = [
      card([
        tx("2026-12-06", 450, "COFFEE"),
        tx("2026-12-06", 450, "COFFEE"),
        tx("2026-12-06", 450, "COFFEE"),
        tx("2026-12-14", 5000, "Pago"),
        tx("2026-12-15", 2000, "ATM"),
        tx("2026-12-16", -2500, "Credit"),
      ]),
      checkingFeed,
    ];
    const { view } = await connect();
    for (const synced of view.accounts) {
      await call("patch", `/sync/accounts/${synced.id}`, { match: synced.suggestion });
    }
    later(10);
    expect((await sync()).view.summary).toMatchObject({ added: 4, matched: 3 });

    // A Rocket Money row and two synced ones counted somewhere, teaching rules.
    const list = (await transactions()).transactions;
    const id = (payee: string) => list.find((t) => t.payee === payee)!.id;
    await call("patch", `/transactions/${id("Market")}`, {
      link: { kind: "expense", id: expense },
    });
    await call("patch", `/transactions/${id("Pago")}`, { link: { kind: "expense", id: expense } });
    await call("patch", `/transactions/${id("ATM")}`, { link: { kind: "cash" } });
    return { expense, csvRows };
  }

  const actual = async () => (await call("get", "/months/2026-12")).categories[0].expenses[0];

  it("takes out only what the sync added, and what it taught, and keeps every Rocket Money row", async () => {
    const { csvRows } = await ready();
    expect(await actual()).toMatchObject({ actual: 7000, linked: 2 });

    const preview = await call("post", "/sync/removal/preview", { account: null }, 200);
    expect(preview).toEqual({
      transactions: 4,
      linked: 1,
      withdrawals: 1,
      months: ["2026-12"],
      rules: 2,
      accounts: [],
      disconnects: true,
    });
    // A preview changes nothing.
    expect(await rows()).toHaveLength(csvRows.length + 4);

    const result = await call("post", "/sync/removal", { account: null }, 200);
    expect(result.removed).toEqual(preview);
    expect(result.view).toMatchObject({ status: null, accounts: [] });

    const after = await rows();
    // Linking a Rocket Money row changed it, so compare everything but its links.
    const plain = (r: Record<string, unknown>) => ({ ...r, expense_id: null });
    expect(after.map(plain)).toEqual(csvRows.map(plain));
    expect(await actual()).toMatchObject({ actual: 2000, linked: 1 });
    for (const table of ["sync_connection", "synced_account", "synced_transaction"]) {
      expect(await count(table)).toBe(0);
    }
    const file = await call("get", "/export");
    expect(file.rules.map((r: { value: string }) => r.value).sort()).toEqual([
      "market",
      "shopping",
    ]);

    // Connecting again starts afresh: the Rocket Money rows match again, nothing doubles.
    const { view } = await connect();
    for (const synced of view.accounts) {
      await call("patch", `/sync/accounts/${synced.id}`, { match: synced.suggestion });
    }
    later(10);
    expect((await sync()).view.summary).toMatchObject({ added: 4, matched: 3 });
    expect(await rows()).toHaveLength(csvRows.length + 4);
  });

  it("removes one bank account's transactions while disconnected, and the account if left empty", async () => {
    feed.accounts = [
      card([tx("2026-12-05", 450, "COFFEE"), tx("2026-12-10", 2000, "MARKET")]),
      {
        ...card([tx("2026-12-01", 40_000, "Rent")]),
        externalId: "ACT-checking",
        name: "Bank Checking 2222",
      },
    ];
    const { view } = await connect();
    for (const synced of view.accounts) {
      await call("patch", `/sync/accounts/${synced.id}`, { match: "new" });
    }
    later(10);
    await sync();
    await call("delete", "/sync/connect");

    const cardId = accountId((await call("get", "/sync")) as SyncView);
    const preview = await call("post", "/sync/removal/preview", { account: cardId }, 200);
    expect(preview).toMatchObject({
      transactions: 2,
      accounts: ["Bank Card 1111 ••1111"],
      disconnects: false,
    });
    const result = await call("post", "/sync/removal", { account: cardId }, 200);
    expect(result.view.accounts.map((a: { name: string }) => a.name)).toEqual([
      "Bank Checking 2222",
    ]);
    expect((await call("get", "/accounts")).map((a: { number: string }) => a.number)).toEqual([
      "2222",
    ]);
    expect((await rows()).map((r) => r.description)).toEqual(["Rent"]);

    // A Rocket Money export now fills the gap instead of skipping it as already synced.
    const csv = await call("post", "/statements", upload(CSV.slice(0, 4)));
    expect(csv).toMatchObject({ added: 4, alreadySynced: 0 });
  });

  it("says so for a bank account that isn't listed", async () => {
    await call("post", "/sync/removal/preview", { account: 999 }, 404);
    await call("post", "/sync/removal", { account: 999 }, 404);
  });
});
