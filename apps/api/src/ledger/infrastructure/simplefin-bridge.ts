import { InvalidValueError, Money, Period } from "@budget/core";
import { z } from "zod";
import { ConflictError } from "../../budget/domain/errors.js";
import {
  BankFeed,
  type FeedAccount,
  FeedRefusedError,
  type FeedResult,
  type FeedTransaction,
  FeedUnavailableError,
  plainText,
} from "../domain/bank-feed.js";
import type { SyncClock } from "../domain/sync-clock.js";

const transactionSchema = z.object({
  id: z.string().min(1).max(200),
  posted: z.number().int(),
  amount: z.string(),
  description: z.string().nullish(),
  transacted_at: z.number().int().nullish(),
  pending: z.boolean().nullish(),
  extra: z.record(z.string(), z.unknown()).nullish(),
});
const accountSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().nullish(),
  conn_id: z.string().nullish(),
  currency: z.string(),
  org: z.object({ id: z.string().nullish(), name: z.string().nullish() }).nullish(),
  transactions: z.array(z.unknown()).nullish(),
});
const accountSetSchema = z.object({
  errlist: z
    .array(
      z.object({
        code: z.string(),
        msg: z.string(),
        conn_id: z.string().nullish(),
        account_id: z.string().nullish(),
      }),
    )
    .nullish(),
  errors: z.array(z.string()).nullish(),
  connections: z
    .array(
      z.object({ conn_id: z.string(), name: z.string().nullish(), org_name: z.string().nullish() }),
    )
    .nullish(),
  accounts: z.array(accountSchema),
});

/**
 * Adapter for SimpleFIN Bridge (simplefin.org/protocol.html). Read-only, HTTPS
 * only, certificates verified by Node. The access key is never put in an
 * error message, so it can't reach a log.
 */
export class SimplefinBridge extends BankFeed {
  private static readonly TIMEOUT_MS = 60_000;

  constructor(private readonly clock: SyncClock) {
    super();
  }

  async claim(setupCode: string): Promise<string> {
    const decoded = Buffer.from(setupCode.trim(), "base64").toString("utf8").trim();
    if (!URL.canParse(decoded) || new URL(decoded).protocol !== "https:") {
      throw new InvalidValueError(
        "That is not a SimpleFIN setup code. Copy it again from SimpleFIN Bridge.",
      );
    }
    const response = await this.send(new URL(decoded), "POST", null);
    if (response.status === 403) {
      throw new ConflictError(
        "That setup code was already used or doesn't exist. If you didn't use it yourself, disable it in SimpleFIN Bridge: someone else may have it.",
      );
    }
    if (!response.ok) {
      throw new FeedUnavailableError(
        `SimpleFIN didn't accept the setup code (error ${response.status}).`,
      );
    }
    const access = (await response.text()).trim();
    if (!URL.canParse(access))
      throw new FeedUnavailableError("SimpleFIN's answer wasn't an access key.");
    const url = new URL(access);
    if (url.protocol !== "https:" || !url.username || !url.password) {
      throw new FeedUnavailableError("SimpleFIN's answer wasn't an access key.");
    }
    return access;
  }

  async fetch(access: string, since: string | null): Promise<FeedResult> {
    const url = new URL(access);
    const credentials = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
    url.username = "";
    url.password = "";
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/accounts`;
    url.searchParams.set("version", "2");
    if (since) {
      // A day early: bank dates are read in the person's zone, SimpleFIN filters in UTC.
      url.searchParams.set("start-date", String(Date.parse(`${since}T00:00:00Z`) / 1000 - 86_400));
    } else {
      url.searchParams.set("balances-only", "1");
    }
    const response = await this.send(
      url,
      "GET",
      `Basic ${Buffer.from(credentials).toString("base64")}`,
    );
    if (response.status === 402) {
      throw new FeedRefusedError(
        "unpaid",
        "SimpleFIN says payment is due. Renew at SimpleFIN Bridge, then sync again.",
      );
    }
    if (response.status === 403) {
      throw new FeedRefusedError(
        "revoked",
        "SimpleFIN no longer accepts this connection; it may have been disabled. Get a new setup code and connect again.",
      );
    }
    if (!response.ok) {
      throw new FeedUnavailableError(
        `SimpleFIN answered with error ${response.status}. Try again later.`,
      );
    }
    const parsed = accountSetSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new FeedUnavailableError("SimpleFIN's answer couldn't be read.");
    return this.read(parsed.data);
  }

  private read(set: z.infer<typeof accountSetSchema>): FeedResult {
    const connections = new Map((set.connections ?? []).map((c) => [c.conn_id, c]));
    const problems = [
      ...(set.errlist ?? []).map((e) => ({
        code: e.code,
        message: e.msg,
        connId: e.conn_id ?? null,
        accountId: e.account_id ?? null,
      })),
      // Version 1 servers send plain messages instead.
      ...(set.errlist ? [] : (set.errors ?? [])).map((message) => ({
        code: "gen.",
        message,
        connId: null,
        accountId: null,
      })),
    ];
    const accounts = set.accounts.map((account): FeedAccount => {
      const connId = account.conn_id ?? account.org?.id ?? "simplefin";
      const connection = connections.get(connId);
      const institution =
        connection?.org_name || connection?.name || account.org?.name || "SimpleFIN";
      const raw = account.transactions ?? [];
      const transactions = account.currency === "USD" ? this.transactions(raw) : [];
      return {
        connId,
        externalId: account.id,
        name: plainText(account.name || account.id, 200),
        institution: plainText(institution, 100),
        currency: plainText(account.currency, 100),
        transactions,
        skipped: raw.length - transactions.length,
      };
    });
    return { accounts, problems };
  }

  /** Posted transactions only: a pending one can still change, and stored ones never do. */
  private transactions(raw: readonly unknown[]): FeedTransaction[] {
    const read: FeedTransaction[] = [];
    for (const item of raw) {
      const parsed = transactionSchema.safeParse(item);
      if (!parsed.success) continue;
      const t = parsed.data;
      if (t.pending || t.posted <= 0) continue;
      const cents = SimplefinBridge.cents(t.amount);
      const date = this.clock.day(new Date((t.transacted_at || t.posted) * 1000));
      if (cents === null || !Period.PATTERN.test(date.slice(0, 7))) continue;
      const description = plainText(t.description ?? "", 1000);
      const payee = typeof t.extra?.payee === "string" ? t.extra.payee : description;
      const category = typeof t.extra?.category === "string" ? t.extra.category : "";
      read.push({
        externalId: t.id,
        date,
        // SimpleFIN: positive is money in. Here: positive is money out.
        amount: cents === 0 ? 0 : -cents,
        description,
        payee: plainText(payee, 500),
        category: plainText(category, 200),
      });
    }
    return read;
  }

  /** "-1234.5" → -123450, exactly. Null for anything that isn't whole cents. */
  static cents(text: string): number | null {
    const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(text.trim());
    if (!match) return null;
    const fraction = match[3] ?? "";
    if (/[^0]/.test(fraction.slice(2))) return null;
    const cents = Number(match[2]) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0"));
    if (!Number.isSafeInteger(cents) || cents > Money.MAX_INPUT_MINOR) return null;
    return match[1] === "-" ? -cents : cents;
  }

  /**
   * Follows redirects by hand, so the key is only ever sent to SimpleFIN's own
   * servers. Network errors are replaced, as they can quote the address.
   */
  private async send(
    url: URL,
    method: "GET" | "POST",
    authorization: string | null,
  ): Promise<Response> {
    let target = url;
    for (let hop = 0; hop < 4; hop++) {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (authorization) headers.Authorization = authorization;
      if (method === "POST") headers["Content-Length"] = "0";
      let response: Response;
      try {
        response = await fetch(target, {
          method,
          headers,
          redirect: "manual",
          signal: AbortSignal.timeout(SimplefinBridge.TIMEOUT_MS),
        });
      } catch {
        throw new FeedUnavailableError("Can't reach SimpleFIN right now. Try again later.");
      }
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return response;
      const next = new URL(location, target);
      if (next.protocol !== "https:" || !SimplefinBridge.sameService(target, next)) {
        throw new FeedUnavailableError(
          "SimpleFIN redirected somewhere unexpected, so the sync stopped.",
        );
      }
      target = next;
    }
    throw new FeedUnavailableError("SimpleFIN redirected too many times.");
  }

  private static sameService(from: URL, to: URL): boolean {
    const simplefin = (host: string) => host === "simplefin.org" || host.endsWith(".simplefin.org");
    return from.host === to.host || (simplefin(from.hostname) && simplefin(to.hostname));
  }
}
