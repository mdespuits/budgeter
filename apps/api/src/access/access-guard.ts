import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AccessPolicy } from "./access-policy.js";

const PUBLIC = "access:public";

/** Reachable without signing in. Everything else needs it. */
export const Public = () => SetMetadata(PUBLIC, true);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly access: AccessPolicy,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<Request>();
    if (!this.access.trusts(headers)) return false;
    const open = this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (open || this.access.isSignedIn(headers.cookie)) return true;
    throw new UnauthorizedException("Sign in to continue.");
  }
}
