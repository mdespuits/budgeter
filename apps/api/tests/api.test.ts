import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CashView,
  exportFileSchema,
  type MonthView,
  type TransactionsView,
} from "@budget/core";
import { LockWaitTimeoutException } from "@mikro-orm/core";
import { MikroORM } from "@mikro-orm/libsql";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpenAccess } from "../src/access/access-policy.js";
import { AppModule } from "../src/app.module.js";
import { MikroOrmMonthRepository } from "../src/budget/infrastructure/mikro-orm-month-repository.js";

let app: NestExpressApplication;
let dir: string;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "budget-test-"));
  await start();
});

afterEach(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

async function start() {
  const module = await Test.createTestingModule({
    imports: [
      AppModule.create({ database: { path: join(dir, "test.db") }, access: new OpenAccess() }),
    ],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>({
    logger: process.env.LOG ? ["error"] : false,
  });
  AppModule.configure(app);
  await app.init();
}

type Method = "get" | "post" | "patch" | "delete";
async function call(method: Method, path: string, body?: object, status?: number) {
  const req = request(app.getHttpServer())[method](`/api${path}`).set("Host", "localhost");
  const res = await (body ? req.send(body) : req);
  expect([res.status, res.body]).toEqual([
    status ?? (method === "post" ? 201 : 200),
    expect.anything(),
  ]);
  return res.body;
}

const D = "/months/2026-12";

/** Dec 2026 at 20 pesos: $1,000 income, $400 rent, MX$2,000 market. */
async function seed(): Promise<MonthView> {
  await call("post", "/months", { period: "2026-12", rate: 200_000 });
  await call("post", `${D}/incomes`, { name: "Pay", expected: 100_000 });
  let m: MonthView = await call("post", `${D}/categories`, { name: "Home" });
  const id = m.categories[0]!.id;
  await call("post", `${D}/categories/${id}/expenses`, {
    name: "Rent",
    currency: "USD",
    assigned: 40_000,
  });
  m = await call("post", `${D}/categories/${id}/expenses`, {
    name: "Market",
    currency: "MXN",
    assigned: 200_000,
  });
  return call("patch", `${D}/expenses/${m.categories[0]!.expenses[1]!.id}`, { actual: 250_000 });
}

async function count(table: string): Promise<number> {
  const rows = await app
    .get(MikroORM)
    .em.getConnection()
    .execute(`select count(*) c from ${table}`);
  return rows[0].c;
}

describe("database", () => {
  it("migrates from empty to exactly what the entities describe", async () => {
    expect(await app.get(MikroORM).schema.getUpdateSchemaSQL()).toBe("");
  });

  it("enforces foreign keys", async () => {
    const rows = await app.get(MikroORM).em.getConnection().execute("pragma foreign_keys");
    expect(rows[0].foreign_keys).toBe(1);
  });

  it("keeps data across restarts", async () => {
    const before = await seed();
    await app.close();
    await start();
    expect(await call("get", D)).toEqual(before);
  });
});

describe("months", () => {
  it("totals a mixed-currency month in both currencies", async () => {
    const { totals, categories } = await seed();
    expect(totals.income).toEqual({ USD: 100_000, MXN: 2_000_000 });
    expect(totals.assigned).toEqual({ USD: 50_000, MXN: 1_000_000 });
    expect(totals.leftToAssign).toEqual({ USD: 50_000, MXN: 1_000_000 });
    expect(totals.actual).toEqual({ USD: 12_500, MXN: 250_000 });
    expect(categories[0]!.expenses[1]!.available).toBe(-50_000);
  });

  it("lists, refuses duplicates and deletes with everything inside", async () => {
    await seed();
    expect(await call("get", "/months")).toEqual([{ period: "2026-12" }]);
    await call("post", "/months", { period: "2026-12", rate: 1 }, 409);
    await call("delete", D, undefined, 204);
    await call("get", D, undefined, 404);
    for (const table of ["month", "income", "category", "expense"]) {
      expect(await count(table)).toBe(0);
    }
  });

  it("rejects bad input", async () => {
    await call("post", "/months", { period: "2026-13", rate: 200_000 }, 400);
    await call("post", "/months", { period: "2026-12", rate: 0 }, 400);
    await call("post", "/months", { period: "2026-12" }, 400);
    await call("get", "/months/nope", undefined, 400);
    const m = await seed();
    const path = `${D}/expenses/${m.categories[0]!.expenses[0]!.id}`;
    await call("patch", path, { assigned: -1 }, 400);
    await call("patch", path, { name: "  " }, 400);
    await call("patch", `${D}/expenses/abc`, { assigned: 1 }, 400);
  });
});

describe("lines", () => {
  it("edits and reorders incomes, categories and expenses", async () => {
    let m = await seed();
    m = await call("post", `${D}/incomes`, { name: "Side", expected: 1 });
    m = await call("patch", `${D}/incomes/${m.incomes[1]!.id}`, {
      name: "Extra",
      expected: 5,
      position: 0,
    });
    expect(m.incomes.map((i) => [i.name, i.expected])).toEqual([
      ["Extra", 5],
      ["Pay", 100_000],
    ]);
    m = await call("post", `${D}/categories`, { name: "Fun" });
    m = await call("patch", `${D}/categories/${m.categories[1]!.id}`, { name: "Joy", position: 0 });
    expect(m.categories.map((c) => c.name)).toEqual(["Joy", "Home"]);
    const [rent, market] = m.categories[1]!.expenses;
    m = await call("patch", `${D}/expenses/${market!.id}`, { position: 0 });
    expect(m.categories[1]!.expenses.map((e) => e.name)).toEqual(["Market", "Rent"]);
    m = await call("patch", `${D}/expenses/${rent!.id}`, {
      name: "House",
      currency: "MXN",
      assigned: 7,
      actual: 3,
    });
    expect(m.categories[1]!.expenses[1]).toMatchObject({
      name: "House",
      currency: "MXN",
      assigned: 7,
      actual: 3,
      available: 4,
    });
  });

  it("removes lines and what they contain", async () => {
    let m = await seed();
    m = await call("delete", `${D}/incomes/${m.incomes[0]!.id}`);
    expect(m.totals.income.USD).toBe(0);
    m = await call("delete", `${D}/expenses/${m.categories[0]!.expenses[0]!.id}`);
    expect(m.categories[0]!.expenses.map((e) => [e.name, e.position])).toEqual([["Market", 0]]);
    expect(await count("expense")).toBe(1);
    await call("delete", `${D}/categories/${m.categories[0]!.id}`);
    expect([await count("category"), await count("expense")]).toEqual([0, 0]);
  });

  it("keeps every one of several simultaneous edits", async () => {
    const m = await seed();
    const path = `${D}/categories/${m.categories[0]!.id}/expenses`;
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        call("post", path, { name: `E${i}`, currency: "USD", assigned: i }),
      ),
    );
    const after: MonthView = await call("get", D);
    expect(after.categories[0]!.expenses.map((e) => e.position)).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
  });
});

describe("copying", () => {
  it("copies the plan and zeroes actuals", async () => {
    const source = await seed();
    const copy: MonthView = await call("post", `${D}/copy`);
    expect(copy.period).toBe("2027-01");
    expect(copy.rate).toBe(source.rate);
    expect(copy.totals.assigned).toEqual(source.totals.assigned);
    expect(copy.totals.income).toEqual(source.totals.income);
    expect(copy.totals.actual).toEqual({ USD: 0, MXN: 0 });
    expect(copy.categories[0]!.key).toBe(source.categories[0]!.key);
    expect(copy.categories[0]!.expenses.map((e) => e.key)).toEqual(
      source.categories[0]!.expenses.map((e) => e.key),
    );
    expect(await call("get", "/months/2027-01")).toEqual(copy);
  });

  it("leaves the source unchanged when the copy is edited or deleted", async () => {
    const source = await seed();
    const copy: MonthView = await call("post", `${D}/copy`);
    const J = "/months/2027-01";
    await call("patch", J, { rate: 100_000 });
    await call("patch", `${J}/expenses/${copy.categories[0]!.expenses[0]!.id}`, { assigned: 1 });
    await call("patch", `${J}/incomes/${copy.incomes[0]!.id}`, { expected: 1 });
    expect(await call("get", D)).toEqual(source);
    await call("delete", J, undefined, 204);
    expect(await call("get", D)).toEqual(source);
  });

  it("fills an empty month, but refuses one in use and changes nothing", async () => {
    await seed();
    await call("post", "/months", { period: "2027-01", rate: 1 });
    const copy = await call("post", `${D}/copy`);
    expect(copy.rate).toBe(200_000);
    await call("post", `${D}/copy`, undefined, 409);
    expect(await call("get", "/months/2027-01")).toEqual(copy);
    await call("post", "/months/2030-01/copy", undefined, 404);
  });

  it("does not let one month edit another month's lines", async () => {
    const source = await seed();
    await call("post", `${D}/copy`);
    const J = "/months/2027-01";
    const category = source.categories[0]!;
    await call("patch", `${J}/expenses/${category.expenses[0]!.id}`, { assigned: 1 }, 404);
    await call("delete", `${J}/incomes/${source.incomes[0]!.id}`, undefined, 404);
    await call("delete", `${J}/categories/${category.id}`, undefined, 404);
    expect(await call("get", D)).toEqual(source);
  });
});

describe("summary and health", () => {
  it("returns totals for the months in range", async () => {
    const source = await seed();
    await call("post", `${D}/copy`);
    const all = await call("get", "/summary?from=2026-01&to=2027-12");
    expect(all.map((s: { period: string }) => s.period)).toEqual(["2026-12", "2027-01"]);
    expect(all[0].totals).toEqual(source.totals);
    expect(await call("get", "/summary?from=2027-01&to=2027-01")).toHaveLength(1);
    await call("get", "/summary?from=2027-02&to=2027-01", undefined, 400);
  });

  it("is healthy", async () => {
    expect(await call("get", "/health")).toEqual({ status: "ok" });
  });
});

describe("HostGuard", () => {
  const get = () => request(app.getHttpServer()).get("/api/months");

  it("allows this machine", async () => {
    expect((await get().set("Host", "127.0.0.1:3001")).status).toBe(200);
    expect(
      (await get().set("Host", "localhost:5180").set("Origin", "http://localhost:5180")).status,
    ).toBe(200);
  });

  it("refuses a foreign Host or Origin", async () => {
    expect((await get().set("Host", "evil.example")).status).toBe(403);
    for (const origin of ["https://evil.example", "null"]) {
      const res = await request(app.getHttpServer())
        .post("/api/months/2026-12/copy")
        .set("Host", "localhost")
        .set("Origin", origin);
      expect(res.status).toBe(403);
    }
  });
});

describe("export and import", () => {
  const lines = async () =>
    (await Promise.all(["month", "income", "category", "expense"].map(count))).join();

  it("exports a file its own import accepts, and restores it into an empty database", async () => {
    await seed();
    await call("post", `${D}/copy`);
    const file = await call("get", "/export");
    expect(exportFileSchema.parse(file)).toEqual(file);
    const december = await call("get", D);

    await call("delete", D, undefined, 204);
    await call("delete", "/months/2027-01", undefined, 204);
    expect(await lines()).toBe("0,0,0,0");
    expect(await call("post", "/import/preview", file, 200)).toEqual({
      added: ["2026-12", "2027-01"],
      existing: [],
      newTransactions: 0,
      newCash: 0,
    });
    expect(await lines()).toBe("0,0,0,0");

    await call("post", "/import", { file, replace: [] }, 200);
    expect((await call("get", "/export")).months).toEqual(file.months);
    const restored: MonthView = await call("get", D);
    expect(restored.totals).toEqual(december.totals);
  });

  it("keeps order after lines were moved", async () => {
    const month = await seed();
    const [, market] = month.categories[0]!.expenses;
    await call("patch", `${D}/expenses/${market!.id}`, { position: 0 });
    const file = await call("get", "/export");
    await call("post", "/import", { file, replace: ["2026-12"] }, 200);
    const names = (await call("get", D)).categories[0].expenses.map(
      (e: { name: string }) => e.name,
    );
    expect(names).toEqual(["Market", "Rent"]);
  });

  it("keeps an existing month unless told to replace it, and leaves others alone", async () => {
    await seed();
    const file = await call("get", "/export");
    await call("post", `${D}/copy`);
    await call("patch", D, { rate: 170_000 });
    const january = await call("get", "/months/2027-01");
    const before = await lines();

    expect(await call("post", "/import", { file, replace: [] }, 200)).toEqual({
      added: [],
      replaced: [],
      kept: ["2026-12"],
      transactions: 0,
      cash: 0,
    });
    expect((await call("get", D)).rate).toBe(170_000);

    expect(await call("post", "/import", { file, replace: ["2026-12"] }, 200)).toEqual({
      added: [],
      replaced: ["2026-12"],
      kept: [],
      transactions: 0,
      cash: 0,
    });
    expect((await call("get", D)).rate).toBe(200_000);
    expect(await call("get", "/months/2027-01")).toEqual(january);
    expect(await lines()).toBe(before);
  });

  it("rolls back every month when one cannot be saved", async () => {
    await seed();
    const file = await call("get", "/export");
    const before = await call("get", D);
    file.months.push({ ...file.months[0], period: "2027-01" });
    await app
      .get(MikroORM)
      .em.getConnection()
      .execute(
        "create trigger refuse before insert on month when new.period = '2027-01' begin select raise(abort, 'no'); end",
      );
    await call("post", "/import", { file, replace: ["2026-12"] }, 500);
    expect(await call("get", D)).toEqual(before);
  });

  it.each([
    ["another format", (f: any) => (f.format = "other"), "not a budget export"],
    ["a newer version", (f: any) => (f.version = 4), "version is not supported"],
    ["a month twice", (f: any) => f.months.push(f.months[0]), "month appears twice"],
    ["a negative amount", (f: any) => (f.months[0].incomes[0].expected = -1), "months.0.incomes.0"],
    ["a fraction", (f: any) => (f.months[0].incomes[0].expected = 1.5), "months.0.incomes.0"],
    ["an impossible month", (f: any) => (f.months[0].period = "2026-13"), "2026-12"],
    ["an unknown field", (f: any) => (f.months[0].extra = 1), "extra"],
    [
      "a category twice",
      (f: any) => f.months[0].categories.push(f.months[0].categories[0]),
      "category appears twice",
    ],
  ])("refuses a file with %s and changes nothing", async (_, spoil, message) => {
    await seed();
    const file = await call("get", "/export");
    const before = await call("get", D);
    spoil(file);
    const body = { file, replace: ["2026-12"] };
    expect((await call("post", "/import", body, 400)).message).toContain(message);
    expect((await call("post", "/import/preview", file, 400)).message).toContain(message);
    expect(await call("get", D)).toEqual(before);
  });

  it("accepts files far larger than the default body limit", async () => {
    await seed();
    const file = await call("get", "/export");
    file.months[0].incomes = Array.from({ length: 10_000 }, () => ({
      name: "A fairly long income name",
      expected: 1,
    }));
    expect(JSON.stringify(file).length).toBeGreaterThan(400_000);
    await call("post", "/import/preview", file, 200);
  });

  it("will not export to another site", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/export")
      .set("Host", "localhost")
      .set("Origin", "https://example.com");
    expect(res.status).toBe(403);
  });
});

describe("saving at the same time as another instance", () => {
  const locked = () => new LockWaitTimeoutException(new Error("database is locked"));
  function repository(failures: Error[]) {
    let runs = 0;
    const fork = () => ({
      transactional: async (work: (em: unknown) => Promise<string>) => {
        runs++;
        const failure = failures.shift();
        if (failure) throw failure;
        return work({});
      },
    });
    const months = new MikroOrmMonthRepository({ fork } as never);
    return { run: () => months.transaction(async () => "saved"), runs: () => runs };
  }

  it("starts over when the database is locked", async () => {
    const { run, runs } = repository([locked(), locked()]);
    expect([await run(), runs()]).toEqual(["saved", 3]);
  });

  it("gives up in the end, and at once for anything else", async () => {
    await expect(repository(Array.from({ length: 8 }, locked)).run()).rejects.toThrow("locked");
    const other = repository([new Error("broken")]);
    await expect(other.run()).rejects.toThrow("broken");
    expect(other.runs()).toBe(1);
  });
});

/** Made-up rows in Rocket Money's columns. Newest first, as Rocket Money writes them. */
const HEADER =
  "Date,Original Date,Account Type,Account Name,Account Number,Institution Name,Name,Custom Name,Amount,Description,Category,Note,Ignored From,Tax Deductible,Transaction Tags";
const row = (
  date: string,
  account: string,
  payee: string,
  amount: string,
  text: string,
  category: string,
) => {
  const [type, name, number] =
    account === "card" ? ["Credit Card", "Test Card", "1111"] : ["Cash", "Test Checking", "2222"];
  return `${date},${date},${type},${name},${number},Test Bank,${payee},,${amount},${text},${category},,,,`;
};
const COFFEE = row(
  "2026-12-05",
  "card",
  "Coffee Shop",
  "4.5",
  "COFFEE SHOP 123",
  "Dining & Drinks",
);
const DECEMBER = [
  COFFEE,
  COFFEE,
  COFFEE,
  row("2026-12-03", "bank", "Employer", "-1000", "PAYROLL", "Income"),
  row("2026-12-02", "bank", '"Landlord, Inc"', "400.00", '"RENT ""DEC"""', "Bills & Utilities"),
  row("2026-12-01", "bank", "Card Payment", "50", "PAYMENT TO CARD", "Credit Card Payment"),
  row("2026-11-30", "card", "Market", "20", "MARKET 9", "Groceries"),
];
const csv = (rows: string[]) => `﻿${[HEADER, ...rows].join("\r\n")}\r\n`;
const upload = (rows: string[]) => ({ format: "rocket-money", text: csv(rows) });

async function transactions(period = "2026-12"): Promise<TransactionsView> {
  return call("get", `/transactions?period=${period}`);
}
const find = (view: TransactionsView, payee: string) =>
  view.transactions.find((t) => t.payee === payee)!;

describe("Rocket Money import", () => {
  it("previews without saving, then adds each transaction once, keeping real repeats", async () => {
    const preview = await call("post", "/statements/preview", upload(DECEMBER), 200);
    expect(preview).toMatchObject({
      rows: 7,
      added: 7,
      known: 0,
      from: "2026-11-30",
      to: "2026-12-05",
    });
    expect(preview.accounts).toEqual([
      {
        institution: "Test Bank",
        number: "1111",
        name: "Test Card",
        isNew: true,
        rows: 4,
        added: 4,
      },
      {
        institution: "Test Bank",
        number: "2222",
        name: "Test Checking",
        isNew: true,
        rows: 3,
        added: 3,
      },
    ]);
    expect(await count("bank_transaction")).toBe(0);

    expect(await call("post", "/statements", upload(DECEMBER))).toMatchObject({ added: 7 });
    expect(await call("post", "/statements", upload(DECEMBER))).toMatchObject({
      added: 0,
      known: 7,
    });
    const coffees = (await transactions()).transactions.filter((t) => t.payee === "Coffee Shop");
    expect(coffees.map((t) => t.amount)).toEqual([450, 450, 450]);

    // A later export with a fourth identical coffee and a new month adds just those.
    const later = [
      row("2027-01-02", "card", "Coffee Shop", "4.50", "COFFEE SHOP 123", "Dining & Drinks"),
      ...DECEMBER.slice(0, 3),
      COFFEE,
      ...DECEMBER.slice(3),
    ];
    const result = await call("post", "/statements", upload(later));
    expect(result).toMatchObject({ added: 2, known: 7 });
    expect(result.accounts[0]).toMatchObject({ isNew: false, added: 2 });
    expect(await count("bank_transaction")).toBe(9);
    expect(await call("get", "/accounts")).toMatchObject([
      {
        number: "1111",
        name: "Test Card",
        type: "Credit Card",
        transactions: 6,
        lastDate: "2027-01-02",
      },
      { number: "2222", transactions: 3, lastDate: "2026-12-03" },
    ]);
  });

  it("reads quoted commas and quotes, and signs: positive is money out", async () => {
    await call("post", "/statements", upload(DECEMBER));
    const view = await transactions();
    expect(find(view, "Landlord, Inc")).toMatchObject({
      amount: 40_000,
      description: 'RENT "DEC"',
    });
    expect(find(view, "Employer").amount).toBe(-100_000);
    const dates = view.transactions.map((t) => t.date);
    expect(dates).toEqual(dates.toSorted().reverse());
    expect(view.choices).toBeNull();
  });

  it("keeps the account's newest name, and the payee renamed in Rocket Money is not a new transaction", async () => {
    await call("post", "/statements", upload(DECEMBER));
    const renamed = DECEMBER.map((r) =>
      r.replace("Test Card", "Travel Card").replace("Coffee Shop", "Cafe"),
    );
    expect(await call("post", "/statements", upload(renamed))).toMatchObject({ added: 0 });
    expect((await call("get", "/accounts"))[0].name).toBe("Travel Card");
  });

  it.each([
    ["missing columns", "Date,Amount\n2026-12-01,5", "Missing: Account Type"],
    ["a bad amount", csv([row("2026-12-01", "card", "X", "4.555", "X", "X")]), 'Line 2: "4.555"'],
    ["a bad date", csv([row("2026-02-30", "card", "X", "1", "X", "X")]), 'Line 2: "2026-02-30"'],
    ["an unclosed quote", csv(['2026-12-01,"oops']), "quoted value"],
  ])("refuses a file with %s and saves nothing", async (_, text, message) => {
    const body = { format: "rocket-money", text };
    expect((await call("post", "/statements", body, 400)).message).toContain(message);
    expect(await count("bank_transaction")).toBe(0);
  });
});

describe("linking transactions", () => {
  async function ready() {
    const month = await seed();
    await call("post", "/statements", upload(DECEMBER));
    const [rent, market] = month.categories[0]!.expenses;
    return {
      month,
      rent: rent!,
      market: market!,
      income: month.incomes[0]!,
      view: await transactions(),
    };
  }
  const link = (id: number, body: object | null, status = 200) =>
    call("patch", `/transactions/${id}`, { link: body }, status);

  it("makes the linked total the actual, converting each transaction, and gives the typed one back when unlinked", async () => {
    const { rent, market, view } = await ready();
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: rent.id });
    for (const coffee of view.transactions.filter((t) => t.payee === "Coffee Shop")) {
      await link(coffee.id, { kind: "expense", id: market.id });
    }
    const month: MonthView = await call("get", D);
    const [r, m] = month.categories[0]!.expenses;
    expect([r!.actual, r!.linked]).toEqual([40_000, 1]);
    // Three $4.50 at 20 pesos: MX$90 each, then added. Typed MX$2,500 is ignored.
    expect([m!.actual, m!.linked, m!.available]).toEqual([27_000, 3, 200_000 - 27_000]);
    expect(month.totals.actual.USD).toBe(40_000 + 1_350);

    await call("patch", `${D}/expenses/${market.id}`, { actual: 1 }, 409);
    for (const coffee of view.transactions.filter((t) => t.payee === "Coffee Shop")) {
      await link(coffee.id, null);
    }
    expect((await call("get", D)).categories[0].expenses[1].actual).toBe(250_000);
  });

  it("counts income received, and not-budgeted transfers nowhere", async () => {
    const { income, view } = await ready();
    const before: MonthView = await call("get", D);
    await link(find(view, "Employer").id, { kind: "income", id: income.id });
    await link(find(view, "Card Payment").id, { kind: "excluded" });
    const month: MonthView = await call("get", D);
    expect([month.incomes[0]!.received, month.incomes[0]!.linked]).toEqual([100_000, 1]);
    expect(month.totals.received).toEqual({ USD: 100_000, MXN: 2_000_000 });
    expect(month.totals.actual).toEqual(before.totals.actual);
    expect(find(await transactions(), "Card Payment").link).toEqual({ kind: "excluded" });
  });

  it("only links within the transaction's own month, and never changes another month", async () => {
    const { rent, view } = await ready();
    await call("post", `${D}/copy`);
    const january: MonthView = await call("get", "/months/2027-01");
    const november = find(await transactions("2026-11"), "Market");
    expect((await link(november.id, { kind: "expense", id: rent.id }, 409)).message).toContain(
      "November 2026",
    );
    const janRent = january.categories[0]!.expenses[0]!;
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: janRent.id }, 404);
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: rent.id });
    expect(await call("get", "/months/2027-01")).toEqual(january);
  });

  it("suggests the same line in later months by key, and accepts all suggestions", async () => {
    const { rent, view } = await ready();
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: rent.id });
    await link(find(view, "Card Payment").id, { kind: "excluded" });
    await call("post", `${D}/copy`);
    await call(
      "post",
      "/statements",
      upload([
        row("2027-01-02", "bank", '"Landlord, Inc"', "400", "RENT JAN", "Bills & Utilities"),
        row("2027-01-01", "bank", "Card Payment", "70", "PAYMENT TO CARD", "Credit Card Payment"),
        row("2027-01-01", "bank", "Somewhere New", "1", "NEW", "Shopping"),
      ]),
    );
    const jan: TransactionsView = await transactions("2027-01");
    const janRent = jan.choices!.expenses.find((e) => e.name === "Rent")!;
    expect(find(jan, "Landlord, Inc").suggestion).toEqual({ kind: "expense", id: janRent.id });
    expect(find(jan, "Card Payment").suggestion).toEqual({ kind: "excluded" });
    expect(find(jan, "Somewhere New").suggestion).toBeNull();

    const accepted: TransactionsView = await call(
      "post",
      "/transactions/accept",
      { period: "2027-01" },
      200,
    );
    expect(find(accepted, "Landlord, Inc").link).toEqual({ kind: "expense", id: janRent.id });
    expect(find(accepted, "Somewhere New").link).toBeNull();
    expect((await call("get", "/months/2027-01")).categories[0].expenses[0].actual).toBe(40_000);
  });

  it("keeps transactions, unlinked, when their line or month is deleted", async () => {
    const { rent, income, view } = await ready();
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: rent.id });
    await link(find(view, "Employer").id, { kind: "income", id: income.id });
    await call("delete", `${D}/expenses/${rent.id}`);
    expect(find(await transactions(), "Landlord, Inc").link).toBeNull();
    await call("delete", D, undefined, 204);
    expect(await count("bank_transaction")).toBe(7);
    expect(find(await transactions(), "Employer").link).toBeNull();
  });

  it("deletes a transaction", async () => {
    const { rent, view } = await ready();
    const landlord = find(view, "Landlord, Inc");
    await link(landlord.id, { kind: "expense", id: rent.id });
    const after: TransactionsView = await call("delete", `/transactions/${landlord.id}`);
    expect(after.transactions).toHaveLength(5);
    expect((await call("get", D)).categories[0].expenses[0].actual).toBe(0);
  });

  it("exports transactions and links, and restores them into an empty database", async () => {
    const { rent, income, view } = await ready();
    await link(find(view, "Landlord, Inc").id, { kind: "expense", id: rent.id });
    await link(find(view, "Employer").id, { kind: "income", id: income.id });
    await link(find(view, "Card Payment").id, { kind: "excluded" });
    const file = await call("get", "/export");
    expect(file).toMatchObject({
      version: 3,
      accounts: { length: 2 },
      transactions: { length: 7 },
    });
    const month = await call("get", D);

    await app.close();
    rmSync(dir, { recursive: true });
    dir = mkdtempSync(join(tmpdir(), "budget-test-"));
    await start();
    expect(await call("post", "/import/preview", file, 200)).toMatchObject({ newTransactions: 7 });
    expect(await call("post", "/import", { file, replace: [] }, 200)).toMatchObject({
      transactions: 7,
    });
    expect(await call("post", "/import", { file, replace: [] }, 200)).toMatchObject({
      transactions: 0,
    });
    const restored: MonthView = await call("get", D);
    expect(restored.totals).toEqual(month.totals);
    expect(restored.categories[0]!.expenses[0]!.linked).toBe(1);
    expect(find(await transactions(), "Card Payment").link).toEqual({ kind: "excluded" });
    expect((await call("get", "/export")).transactions).toEqual(file.transactions);
    await call("post", "/statements", upload(DECEMBER));
    expect(await count("bank_transaction")).toBe(7);
  });

  it("still imports a version 1 file", async () => {
    const file = {
      format: "budget-export",
      version: 1,
      exportedAt: "2026-12-01T00:00:00.000Z",
      months: [
        {
          period: "2026-10",
          rate: 180_000,
          incomes: [{ name: "Pay", expected: 5 }],
          categories: [],
        },
      ],
    };
    expect(await call("post", "/import", { file, replace: [] }, 200)).toMatchObject({
      added: ["2026-10"],
    });
    expect((await call("get", "/months/2026-10")).incomes[0].name).toBe("Pay");
  });
});

describe("cash", () => {
  const ATM = row("2026-12-04", "bank", "ATM Centro", "51.25", "ATM WITHDRAWAL 0042", "Cash & ATM");
  async function ready() {
    const month = await seed();
    await call("post", "/statements", upload([ATM, ...DECEMBER]));
    const [rent, market] = month.categories[0]!.expenses;
    return { rent: rent!, market: market!, atm: find(await transactions(), "ATM Centro") };
  }
  const cash = (period = "2026-12"): Promise<CashView> => call("get", `/cash?period=${period}`);
  const spend = (body: object, status = 201) =>
    call(
      "post",
      "/cash/entries",
      { kind: "spent", currency: "MXN", expenseId: null, ...body },
      status,
    );
  const markCash = (id: number) => call("patch", `/transactions/${id}`, { link: { kind: "cash" } });

  it("counts a withdrawal in no line, and fills cash on hand with what the ATM gave", async () => {
    const { atm } = await ready();
    const before: MonthView = await call("get", D);
    const view: TransactionsView = await markCash(atm.id);
    // $51.25 at 20 pesos is guessed until corrected.
    expect(find(view, "ATM Centro")).toMatchObject({
      link: { kind: "cash" },
      cash: { received: 102_500, currency: "MXN" },
    });
    expect((await call("get", D)).totals).toEqual(before.totals);

    // The bank took fees, so the ATM gave MX$1,000.
    const after: CashView = await call("patch", `/cash/withdrawals/${atm.id}`, {
      received: 100_000,
      currency: "MXN",
    });
    expect(after).toMatchObject({
      onHand: { MXN: 100_000, USD: 0 },
      withdrawn: { MXN: 100_000, USD: 0 },
      withdrawals: [{ id: atm.id, charged: 5_125, received: 100_000, currency: "MXN" }],
    });
    // Choosing cash again keeps the corrected amount.
    await markCash(atm.id);
    expect((await cash()).onHand.MXN).toBe(100_000);
  });

  it("takes cash spent off what is on hand and counts it in its line, converted", async () => {
    const { atm, rent, market } = await ready();
    await markCash(atm.id);
    await call("patch", `/cash/withdrawals/${atm.id}`, { received: 100_000, currency: "MXN" });
    await spend({ date: "2026-12-05", description: "Tacos", amount: 15_000, expenseId: market.id });
    await spend({ date: "2026-12-06", description: "Taxi", amount: 8_000, expenseId: rent.id });
    const view = await spend({ date: "2026-12-07", description: "Tip", amount: 2_000 });
    expect(view).toMatchObject({
      onHand: { MXN: 75_000 },
      spent: { MXN: 25_000 },
      entries: [
        { description: "Tip", expense: null },
        { description: "Taxi", expense: { id: rent.id, name: "Rent" } },
        { description: "Tacos", expense: { id: market.id } },
      ],
    });

    const month: MonthView = await call("get", D);
    const [r, m] = month.categories[0]!.expenses;
    // Typed actuals give way to what was tracked: MX$80 is $4 at 20 pesos.
    expect([r!.actual, r!.cash, r!.linked]).toEqual([400, 1, 0]);
    expect([m!.actual, m!.cash]).toEqual([15_000, 1]);
    await call("patch", `${D}/expenses/${market.id}`, { actual: 1 }, 409);
  });

  it("adds cash already on hand, keeps dollars and pesos apart, and lets it go negative", async () => {
    await ready();
    await call("post", "/cash/entries", {
      kind: "added",
      date: "2026-12-01",
      description: "Already in my wallet",
      amount: 5_000,
      currency: "USD",
      expenseId: null,
    });
    const view = await spend({ date: "2026-12-02", description: "Market", amount: 30_000 });
    expect(view).toMatchObject({ onHand: { USD: 5_000, MXN: -30_000 }, added: { USD: 5_000 } });
  });

  it("keeps a line only in the entry's own month, moving it by key when the date changes", async () => {
    const { market } = await ready();
    await call("post", `${D}/copy`);
    const january: MonthView = await call("get", "/months/2027-01");
    const janMarket = january.categories[0]!.expenses[1]!;
    const tacos = (
      await spend({ date: "2026-12-05", description: "Tacos", amount: 1_000, expenseId: market.id })
    ).entries[0]!;
    await spend({ date: "2027-01-05", description: "X", amount: 1, expenseId: market.id }, 404);

    const moved: CashView = await call("patch", `/cash/entries/${tacos.id}`, {
      date: "2027-01-02",
    });
    expect(moved.period).toBe("2027-01");
    expect(moved.entries[0]!.expense).toEqual({ id: janMarket.id, name: "Market" });
    expect((await call("get", D)).categories[0].expenses[1].cash).toBe(0);

    const edited: CashView = await call("patch", `/cash/entries/${tacos.id}`, {
      amount: 2_000,
      currency: "USD",
      description: "Tacos and drinks",
      expenseId: null,
    });
    expect(edited.entries[0]).toMatchObject({
      amount: 2_000,
      currency: "USD",
      description: "Tacos and drinks",
      expense: null,
    });
    expect(edited.onHand.USD).toBe(-2_000);
  });

  it.each([
    ["no amount", { amount: 0 }, "above zero"],
    ["an impossible day", { date: "2026-02-30" }, "not in the calendar"],
    ["added cash in a line", { kind: "added", expenseId: 1 }, "Only spending"],
    ["a blank description", { description: "  " }, "what it was for"],
  ])("refuses %s", async (_, change, message) => {
    await ready();
    const body = { date: "2026-12-05", description: "X", amount: 1, ...change };
    expect((await spend(body, 400)).message).toContain(message);
    expect(await count("cash_entry")).toBe(0);
  });

  it("refuses to correct the cash of a transaction that is not a withdrawal", async () => {
    const { atm } = await ready();
    const body = { received: 1, currency: "MXN" };
    await call("patch", `/cash/withdrawals/${atm.id}`, body, 409);
  });

  it("suggests cash for the same ATM next month", async () => {
    const { atm } = await ready();
    await markCash(atm.id);
    await call(
      "post",
      "/statements",
      upload([row("2027-01-04", "bank", "ATM Centro", "40", "ATM WITHDRAWAL 0077", "Cash & ATM")]),
    );
    expect(find(await transactions("2027-01"), "ATM Centro").suggestion).toEqual({ kind: "cash" });
    await call("post", "/transactions/accept", { period: "2027-01" }, 200);
    // No budget for January, so the guess stays in dollars.
    expect((await cash("2027-01")).withdrawals[0]).toMatchObject({
      received: 4_000,
      currency: "USD",
    });
  });

  it("keeps cash entries, without a line, when their expense or month is deleted", async () => {
    const { market } = await ready();
    await spend({ date: "2026-12-05", description: "Tacos", amount: 1_000, expenseId: market.id });
    await call("delete", `${D}/expenses/${market.id}`);
    expect((await cash()).entries[0]!.expense).toBeNull();
    await call("delete", D, undefined, 204);
    expect(await count("cash_entry")).toBe(1);
  });

  it("deletes an entry, giving the cash back", async () => {
    await ready();
    const view = await spend({ date: "2026-12-05", description: "Tacos", amount: 1_000 });
    const after: CashView = await call("delete", `/cash/entries/${view.entries[0]!.id}`);
    expect([after.entries, after.onHand.MXN]).toEqual([[], 0]);
  });

  it("exports cash and withdrawals, and imports them once into an empty database", async () => {
    const { atm, market } = await ready();
    await markCash(atm.id);
    await call("patch", `/cash/withdrawals/${atm.id}`, { received: 100_000, currency: "MXN" });
    await spend({ date: "2026-12-05", description: "Tacos", amount: 15_000, expenseId: market.id });
    const file = await call("get", "/export");
    expect(file.version).toBe(3);
    const before = await cash();
    const month = await call("get", D);

    await app.close();
    rmSync(dir, { recursive: true });
    dir = mkdtempSync(join(tmpdir(), "budget-test-"));
    await start();
    expect(await call("post", "/import/preview", file, 200)).toMatchObject({ newCash: 1 });
    expect(await call("post", "/import", { file, replace: [] }, 200)).toMatchObject({ cash: 1 });
    expect(await call("post", "/import", { file, replace: [] }, 200)).toMatchObject({ cash: 0 });
    const strip = (v: CashView) => ({
      ...v,
      // Ids are new in the new database.
      withdrawals: v.withdrawals.map((w) => ({ ...w, id: 0 })),
      entries: v.entries.map((e) => ({ ...e, id: 0, expense: e.expense?.name ?? null })),
      expenses: null,
    });
    expect(strip(await cash())).toEqual(strip(before));
    expect((await call("get", D)).totals).toEqual(month.totals);
  });
});
