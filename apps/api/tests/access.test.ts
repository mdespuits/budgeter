import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PasswordAccess } from "../src/access/password-access.js";
import { AppModule } from "../src/app.module.js";
import { Settings } from "../src/settings.js";

const password = "a made-up test password";
let app: NestExpressApplication;
let dir: string;
let now: number;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "budget-access-"));
  now = Date.now();
  const access = await PasswordAccess.withPassword(password, () => now);
  const database = { path: join(dir, "test.db") };
  const module = await Test.createTestingModule({
    imports: [AppModule.create({ database, access })],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>({ logger: false });
  AppModule.configure(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

const http = () => request(app.getHttpServer());
const signIn = (text = password) => http().post("/api/session").send({ password: text });
async function cookie(): Promise<string> {
  const res = await signIn();
  expect(res.status).toBe(204);
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

describe("with a password", () => {
  it.each([
    ["get", "/months"],
    ["post", "/months"],
    ["get", "/months/2026-12"],
    ["patch", "/months/2026-12"],
    ["delete", "/months/2026-12"],
    ["post", "/months/2026-12/copy"],
    ["post", "/months/2026-12/incomes"],
    ["patch", "/months/2026-12/incomes/1"],
    ["delete", "/months/2026-12/expenses/1"],
    ["get", "/summary?from=2026-01&to=2026-12"],
    ["get", "/export"],
    ["post", "/import"],
    ["post", "/import/preview"],
    ["get", "/accounts"],
    ["post", "/statements/preview"],
    ["post", "/statements"],
    ["get", "/transactions?period=2026-12"],
    ["patch", "/transactions/1"],
    ["post", "/transactions/accept"],
    ["delete", "/transactions/1"],
    ["get", "/cash?period=2026-12"],
    ["post", "/cash/entries"],
    ["patch", "/cash/entries/1"],
    ["delete", "/cash/entries/1"],
    ["patch", "/cash/withdrawals/1"],
    ["get", "/sync"],
    ["post", "/sync"],
    ["post", "/sync/connect"],
    ["delete", "/sync/connect"],
    ["patch", "/sync/accounts/1"],
    ["post", "/sync/removal/preview"],
    ["post", "/sync/removal"],
  ] as const)("refuses %s %s when signed out", async (method, path) => {
    expect((await http()[method](`/api${path}`)).status).toBe(401);
  });

  it("opens only the session and health routes", async () => {
    expect((await http().get("/api/health")).body).toEqual({ status: "ok" });
    expect((await http().get("/api/session")).body).toEqual({ needsSignIn: true, signedIn: false });
  });

  it("signs in with the right password, on any host name", async () => {
    const res = await signIn();
    expect(res.headers["set-cookie"]![0]).toMatch(
      /^__Host-budget=.+; Path=\/; Secure; HttpOnly; SameSite=Strict$/,
    );
    const months = await http()
      .get("/api/months")
      .set("Host", "budget.example")
      .set("Cookie", await cookie());
    expect([months.status, months.body]).toEqual([200, []]);
    expect(months.headers["cache-control"]).toBe("private, no-store");
  });

  it("refuses a wrong password, and any later one after ten tries until time passes", async () => {
    for (let i = 0; i < 10; i++) expect((await signIn("wrong")).status).toBe(401);
    expect((await signIn()).status).toBe(429);
    now += 15 * 60_000;
    expect((await signIn()).status).toBe(204);
  });

  it("limits guesses made at the same time", async () => {
    const results = await Promise.all(Array.from({ length: 15 }, () => signIn("wrong")));
    expect(results.filter((res) => res.status === 401)).toHaveLength(10);
  });

  it("refuses forged and expired sessions", async () => {
    const good = await cookie();
    const months = async (value: string) =>
      (await http().get("/api/months").set("Cookie", value)).status;
    expect(await months(good)).toBe(200);
    const later = good.replace(/=(\d{13})/, (_, time) => `=${Number(time) + 1}`);
    expect(await months(later)).toBe(401);
    expect(await months(`${good}x`)).toBe(401);
    expect(await months("__Host-budget=")).toBe(401);
    now += 31 * 86_400_000;
    expect(await months(good)).toBe(401);
  });

  it("ends sessions when the password changes", async () => {
    const good = await cookie();
    const same = await PasswordAccess.withPassword(password);
    const other = await PasswordAccess.withPassword("another made-up password");
    expect([same.isSignedIn(good), other.isSignedIn(good)]).toEqual([true, false]);
  });

  it.each([
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
    { Origin: "https://example.com" },
  ])("refuses requests from other sites: %o", async (headers) => {
    const res = await http()
      .get("/api/export")
      .set("Cookie", await cookie())
      .set(headers);
    expect(res.status).toBe(403);
  });
});

describe("settings", () => {
  const turso = { TURSO_DATABASE_URL: "libsql://x.example", TURSO_AUTH_TOKEN: "t" };

  it.each([
    ["Turso without a password", turso, "BUDGET_PASSWORD"],
    ["a short password", { ...turso, BUDGET_PASSWORD: "short" }, "16 characters"],
    ["a token without a URL", { TURSO_AUTH_TOKEN: "t" }, "both"],
    ["a URL without a token", { TURSO_DATABASE_URL: "libsql://x" }, "both"],
    ["Vercel without Turso", { VERCEL: "1", BUDGET_PASSWORD: password }, "lost"],
  ])("refuses to start with %s", async (_, env, message) => {
    await expect(Settings.fromEnv(env)).rejects.toThrow(message);
  });

  it("needs no password on this machine", async () => {
    const settings = await Settings.fromEnv({ DB_PATH: "/tmp/x.db" });
    expect(settings.database).toEqual({ path: "/tmp/x.db" });
    expect([settings.access.needsSignIn, settings.host]).toEqual([false, "127.0.0.1"]);
  });

  it("uses Turso when given both values and a password", async () => {
    const settings = await Settings.fromEnv({ ...turso, BUDGET_PASSWORD: password });
    expect(settings.database).toEqual({ url: "libsql://x.example", token: "t" });
    expect(settings.access.needsSignIn).toBe(true);
  });
});
