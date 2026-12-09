import { resolve } from "node:path";
import { AccessPolicy, OpenAccess } from "./access/access-policy.js";
import { PasswordAccess } from "./access/password-access.js";

export type DatabaseSettings = { path: string } | { url: string; token: string };

type Env = Record<string, string | undefined>;

/** What the environment asks for. Refuses combinations that would expose the data. */
export class Settings {
  private constructor(
    readonly database: DatabaseSettings,
    readonly access: AccessPolicy,
    readonly webDist: string | undefined,
    readonly host: string,
    readonly port: number,
    readonly timeZone: string,
  ) {}

  static async fromEnv(env: Env): Promise<Settings> {
    const database = Settings.database(env);
    const password = env.BUDGET_PASSWORD;
    if (!password && ("url" in database || env.VERCEL)) {
      throw new Error("Set BUDGET_PASSWORD. Without it a hosted budget would be open to anyone.");
    }
    return new Settings(
      database,
      password ? await PasswordAccess.withPassword(password) : OpenAccess.fromEnv(env),
      env.WEB_DIST ? resolve(env.WEB_DIST) : undefined,
      env.HOST ?? "127.0.0.1",
      Number(env.PORT ?? 3001),
      Settings.timeZone(env.BUDGET_TIME_ZONE),
    );
  }

  /** Bank dates are read in this zone. A zone that doesn't exist stops the start. */
  private static timeZone(zone = "America/Mexico_City"): string {
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    } catch {
      throw new Error(`BUDGET_TIME_ZONE "${zone}" is not a time zone, like America/Mexico_City.`);
    }
    return zone;
  }

  private static database(env: Env): DatabaseSettings {
    const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token } = env;
    if (url && token) return { url, token };
    if (url || token) throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
    if (env.VERCEL) {
      throw new Error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Files on Vercel are lost.");
    }
    return { path: resolve(env.DB_PATH ?? "../../data/budget.db") };
  }
}
