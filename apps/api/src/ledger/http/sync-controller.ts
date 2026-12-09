import {
  type ConnectSync,
  connectSyncSchema,
  type MatchSyncedAccount,
  matchSyncedAccountSchema,
  type RunSync,
  runSyncSchema,
  type SyncRunResult,
  type SyncView,
} from "@budget/core";
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { idPipe, ZodPipe } from "../../budget/http/zod-pipe.js";
import { SyncService } from "../application/sync-service.js";

/** Bank sync through SimpleFIN. The access key is never part of any answer. */
@Controller("sync")
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Get()
  status(): Promise<SyncView> {
    return this.sync.status();
  }

  @Post()
  @HttpCode(200)
  run(@Body(new ZodPipe(runSyncSchema)) body: RunSync): Promise<SyncRunResult> {
    return this.sync.run(body.trigger);
  }

  @Post("connect")
  @HttpCode(200)
  connect(@Body(new ZodPipe(connectSyncSchema)) body: ConnectSync): Promise<SyncRunResult> {
    return this.sync.connect(body.setupCode);
  }

  @Delete("connect")
  forget(): Promise<SyncView> {
    return this.sync.forget();
  }

  @Patch("accounts/:id")
  match(
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(matchSyncedAccountSchema)) body: MatchSyncedAccount,
  ): Promise<SyncView> {
    return this.sync.match(id, body);
  }
}
