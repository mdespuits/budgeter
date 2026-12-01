import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";

/**
 * The API has no login, so only pages served from this machine may use it.
 * Checking Host stops DNS rebinding. Checking Origin stops other sites posting.
 */
@Injectable()
export class HostGuard implements CanActivate {
  private readonly allowed = new Set(
    (process.env.ALLOWED_HOSTS ?? "localhost,127.0.0.1,[::1]").split(",").map((h) => h.trim()),
  );

  canActivate(context: ExecutionContext): boolean {
    const { host, origin } = context.switchToHttp().getRequest<Request>().headers;
    if (!this.permits(`http://${host ?? ""}`)) return false;
    return origin === undefined || this.permits(origin);
  }

  private permits(url: string): boolean {
    return URL.canParse(url) && this.allowed.has(new URL(url).hostname);
  }
}
