import type { IncomingHttpHeaders } from "node:http";

/** Strategy: who may use the API. Also the injection token for the one in use. */
export abstract class AccessPolicy {
  /** Whether a person has to sign in first. */
  abstract readonly needsSignIn: boolean;
  /** Whether the request comes from a page this app served. */
  abstract trusts(headers: IncomingHttpHeaders): boolean;
  abstract isSignedIn(cookies: string | undefined): boolean;
  /** The session cookie for the right password, otherwise null. */
  abstract signIn(password: string, client: string): Promise<string | null>;
  abstract signOutCookie(): string;
}

/**
 * No login: only this machine may use the API. Checking Host stops DNS
 * rebinding. Checking Origin stops other sites posting.
 */
export class OpenAccess extends AccessPolicy {
  readonly needsSignIn = false;

  constructor(
    private readonly allowed: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]),
  ) {
    super();
  }

  static fromEnv(env: Record<string, string | undefined>): OpenAccess {
    const hosts = env.ALLOWED_HOSTS?.split(",").map((host) => host.trim());
    return hosts ? new OpenAccess(new Set(hosts)) : new OpenAccess();
  }

  trusts({ host, origin }: IncomingHttpHeaders): boolean {
    return this.permits(`http://${host ?? ""}`) && (origin === undefined || this.permits(origin));
  }

  isSignedIn(): boolean {
    return true;
  }

  signIn(): Promise<string | null> {
    return Promise.resolve(null);
  }

  signOutCookie(): string {
    return "";
  }

  private permits(url: string): boolean {
    return URL.canParse(url) && this.allowed.has(new URL(url).hostname);
  }
}
