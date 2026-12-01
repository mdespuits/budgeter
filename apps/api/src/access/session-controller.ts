import { type SessionView, type SignIn, signInSchema } from "@budget/core";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { ZodPipe } from "../budget/http/zod-pipe.js";
import { Public } from "./access-guard.js";
import { AccessPolicy } from "./access-policy.js";

@Public()
@Controller("session")
export class SessionController {
  constructor(private readonly access: AccessPolicy) {}

  @Get()
  current(@Req() request: Request): SessionView {
    return {
      needsSignIn: this.access.needsSignIn,
      signedIn: this.access.isSignedIn(request.headers.cookie),
    };
  }

  @Post()
  @HttpCode(204)
  async signIn(
    @Body(new ZodPipe(signInSchema)) body: SignIn,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    // Vercel sets this header itself. Elsewhere the connection's address is used.
    const forwarded = process.env.VERCEL ? request.headers["x-vercel-forwarded-for"] : undefined;
    const client = String(forwarded ?? request.socket.remoteAddress);
    const cookie = await this.access.signIn(body.password, client);
    if (!cookie) throw new UnauthorizedException("That password is not right.");
    response.setHeader("Set-Cookie", cookie);
  }

  @Delete()
  @HttpCode(204)
  signOut(@Res({ passthrough: true }) response: Response): void {
    const cookie = this.access.signOutCookie();
    if (cookie) response.setHeader("Set-Cookie", cookie);
  }
}
