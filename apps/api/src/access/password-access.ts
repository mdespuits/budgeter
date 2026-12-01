import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { AccessPolicy } from "./access-policy.js";
import { AttemptLimit } from "./attempt-limit.js";

/**
 * One password for the whole app. Sessions are signed, not stored, so any
 * server instance can check them. The signing key comes from the password, so
 * changing the password ends every session.
 */
export class PasswordAccess extends AccessPolicy {
  static readonly MIN_LENGTH = 16;
  private static readonly COOKIE = "__Host-budget";
  private static readonly DAYS = 30;
  private static readonly ATTRIBUTES = "Path=/; Secure; HttpOnly; SameSite=Strict";

  readonly needsSignIn = true;

  private constructor(
    private readonly salt: Buffer,
    private readonly hash: Buffer,
    private readonly key: Buffer,
    private readonly now: () => number,
    private readonly limit: AttemptLimit,
  ) {
    super();
  }

  static async withPassword(password: string, now = () => Date.now()): Promise<PasswordAccess> {
    if (password.length < PasswordAccess.MIN_LENGTH) {
      throw new Error(`BUDGET_PASSWORD needs at least ${PasswordAccess.MIN_LENGTH} characters.`);
    }
    const salt = randomBytes(16);
    return new PasswordAccess(
      salt,
      await PasswordAccess.derive(password, salt),
      await PasswordAccess.derive(password, Buffer.from("budget-session-key-v1")),
      now,
      new AttemptLimit(10, 15 * 60_000, now),
    );
  }

  /** Session cookies are per-host, so only cross-site requests need refusing. */
  trusts(headers: IncomingHttpHeaders): boolean {
    const site = headers["sec-fetch-site"];
    if (site !== undefined) return site === "same-origin" || site === "none";
    const { origin, host } = headers;
    return origin === undefined || (URL.canParse(origin) && new URL(origin).host === host);
  }

  isSignedIn(cookies: string | undefined): boolean {
    const prefix = `${PasswordAccess.COOKIE}=`;
    const token = cookies
      ?.split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(prefix))
      ?.slice(prefix.length);
    const match = /^(\d{13})\.([\w-]{43})$/.exec(token ?? "");
    if (!match) return false;
    const [, expires, signature] = match as unknown as [string, string, string];
    return (
      timingSafeEqual(Buffer.from(signature), Buffer.from(this.sign(expires))) &&
      Number(expires) > this.now()
    );
  }

  async signIn(password: string, client: string): Promise<string | null> {
    // Counted before the slow check, so parallel guesses can't slip past.
    this.limit.take(client);
    const hash = await PasswordAccess.derive(password, this.salt);
    if (!timingSafeEqual(hash, this.hash)) return null;
    this.limit.clear(client);
    const seconds = PasswordAccess.DAYS * 86_400;
    const expires = String(this.now() + seconds * 1000);
    return `${PasswordAccess.COOKIE}=${expires}.${this.sign(expires)}; Max-Age=${seconds}; ${PasswordAccess.ATTRIBUTES}`;
  }

  signOutCookie(): string {
    return `${PasswordAccess.COOKIE}=; Max-Age=0; ${PasswordAccess.ATTRIBUTES}`;
  }

  private sign(expires: string): string {
    return createHmac("sha256", this.key).update(expires).digest("base64url");
  }

  private static derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((done, fail) =>
      scrypt(password, salt, 32, (error, key) => (error ? fail(error) : done(key))),
    );
  }
}
