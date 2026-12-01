import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportFileSchema, type MonthView } from "@budget/core";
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
  app = module.createNestApplication<NestExpressApplication>({ logger: false });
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
    });
    expect((await call("get", D)).rate).toBe(170_000);

    expect(await call("post", "/import", { file, replace: ["2026-12"] }, 200)).toEqual({
      added: [],
      replaced: ["2026-12"],
      kept: [],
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
    ["a newer version", (f: any) => (f.version = 2), "version is not supported"],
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
