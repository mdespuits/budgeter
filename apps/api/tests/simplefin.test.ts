import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedRefusedError } from "../src/ledger/domain/bank-feed.js";
import { SyncClock } from "../src/ledger/domain/sync-clock.js";
import { TransactionMatcher } from "../src/ledger/domain/transaction-matcher.js";
import { SimplefinBridge } from "../src/ledger/infrastructure/simplefin-bridge.js";

describe("TransactionMatcher", () => {
  const t = (date: string, amount = 450, account = "a") => ({ account, date, amount });

  it("pairs repeats one to one, closest date first", () => {
    const matcher = new TransactionMatcher([t("2026-12-05"), t("2026-12-05"), t("2026-12-08")]);
    expect(matcher.claim(t("2026-12-08"))).toEqual(t("2026-12-08"));
    expect(matcher.claim(t("2026-12-06"))).toEqual(t("2026-12-05"));
    expect(matcher.claim(t("2026-12-06"))).toEqual(t("2026-12-05"));
    expect(matcher.claim(t("2026-12-06"))).toBeNull();
  });

  it("matches up to three days apart, across a month end", () => {
    const matcher = new TransactionMatcher([t("2026-11-29"), t("2026-12-30")]);
    expect(matcher.claim(t("2026-12-03"))).toBeNull();
    expect(matcher.claim(t("2026-12-02"))).toEqual(t("2026-11-29"));
    expect(matcher.claim(t("2027-01-02"))).toEqual(t("2026-12-30"));
  });

  it("never matches another account or amount", () => {
    const matcher = new TransactionMatcher([t("2026-12-05", 450, "a")]);
    expect(matcher.claim(t("2026-12-05", 450, "b"))).toBeNull();
    expect(matcher.claim(t("2026-12-05", 451, "a"))).toBeNull();
    expect(matcher.claim(t("2026-12-05", -450, "a"))).toBeNull();
  });
});

describe("SimplefinBridge", () => {
  const bridge = new SimplefinBridge(new SyncClock("America/Mexico_City"));
  const access = "https://user:p%40ss@bridge.example/simplefin";
  afterEach(() => vi.unstubAllGlobals());

  function answer(status: number, body: unknown) {
    const fetch = vi.fn(async () =>
      typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status }),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it.each([
    ["12.34", 1234],
    ["-12.3", -1230],
    ["+0.05", 5],
    ["7", 700],
    ["1.500", 150],
    ["1.005", null],
    ["1e3", null],
    ["", null],
    ["12,34", null],
  ])("reads %j as %j cents, exactly", (text, cents) => {
    expect(SimplefinBridge.cents(text)).toBe(cents);
  });

  it("claims a setup code with an empty POST, over https only", async () => {
    const fetch = answer(200, access);
    const code = Buffer.from("https://bridge.example/simplefin/claim/abc").toString("base64");
    expect(await bridge.claim(code)).toBe(access);
    expect(fetch).toHaveBeenCalledWith(
      new URL("https://bridge.example/simplefin/claim/abc"),
      expect.objectContaining({ method: "POST", redirect: "manual" }),
    );
    await expect(
      bridge.claim(Buffer.from("http://bridge.example/x").toString("base64")),
    ).rejects.toThrow("not a SimpleFIN setup code");
    answer(403, "");
    await expect(bridge.claim(code)).rejects.toThrow("someone else may have it");
  });

  it("sends the key as a header, never in the address, and reads posted dollar transactions", async () => {
    const fetch = answer(200, {
      errlist: [{ code: "con.auth", msg: "Log in again", conn_id: "CON-1" }],
      connections: [{ conn_id: "CON-1", name: "My Bank", org_name: "My Bank" }],
      accounts: [
        {
          id: "ACT-1",
          name: "Checking 2222",
          conn_id: "CON-1",
          currency: "USD",
          balance: "100.00",
          transactions: [
            // 2026-12-01 03:00 UTC is still Nov 30 in Mexico City.
            { id: "T1", posted: 1796094000, amount: "-4.50", description: "COFFEE" },
            {
              id: "T2",
              posted: 1796180400,
              transacted_at: 1796094000,
              amount: "1000.00",
              description: "PAYROLL",
              extra: { payee: "Employer", category: "Income" },
            },
            { id: "T3", posted: 0, amount: "-1.00", description: "PENDING", pending: true },
            { id: "T4", posted: 1796180400, amount: "-1.00", description: "LATER", pending: true },
            { id: "T5", posted: 1796180400, amount: "-1.001", description: "ODD" },
          ],
        },
        { id: "ACT-2", name: "Cuenta", conn_id: "CON-1", currency: "MXN", transactions: [{}] },
      ],
    });
    const result = await bridge.fetch(access, "2026-11-20");
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe(
      "https://bridge.example/simplefin/accounts?version=2&start-date=1795046400",
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("user:p@ss").toString("base64")}`,
    );
    expect(result.problems).toEqual([
      { code: "con.auth", message: "Log in again", connId: "CON-1", accountId: null },
    ]);
    expect(result.accounts).toEqual([
      {
        connId: "CON-1",
        externalId: "ACT-1",
        name: "Checking 2222",
        institution: "My Bank",
        currency: "USD",
        skipped: 3,
        transactions: [
          {
            externalId: "T1",
            date: "2026-11-30",
            amount: 450,
            description: "COFFEE",
            payee: "COFFEE",
            category: "",
          },
          {
            externalId: "T2",
            date: "2026-11-30",
            amount: -100000,
            description: "PAYROLL",
            payee: "Employer",
            category: "Income",
          },
        ],
      },
      expect.objectContaining({
        externalId: "ACT-2",
        currency: "MXN",
        transactions: [],
        skipped: 1,
      }),
    ]);
  });

  it.each([
    [402, "unpaid"],
    [403, "revoked"],
  ] as const)("turns %i into %s", async (status, reason) => {
    answer(status, "");
    const error = await bridge.fetch(access, null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FeedRefusedError);
    expect((error as FeedRefusedError).reason).toBe(reason);
  });

  it("keeps the key out of errors, and won't follow a redirect elsewhere", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error(`connect failed to ${access}`);
    });
    const failed = await bridge.fetch(access, null).catch((e: Error) => e.message);
    expect(failed).toBe("Can't reach SimpleFIN right now. Try again later.");

    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }),
    );
    await expect(bridge.fetch(access, null)).rejects.toThrow("redirected somewhere unexpected");
  });
});
