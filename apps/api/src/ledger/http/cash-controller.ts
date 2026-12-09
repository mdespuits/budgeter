import {
  type CashQuery,
  cashQuerySchema,
  type CashReceived,
  cashReceivedSchema,
  type CashView,
  type CreateCashEntry,
  createCashEntrySchema,
  type UpdateCashEntry,
  updateCashEntrySchema,
} from "@budget/core";
import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { idPipe, ZodPipe } from "../../budget/http/zod-pipe.js";
import { CashService } from "../application/cash-service.js";

/** Every change returns the month's cash again, so the browser does no sums. */
@Controller("cash")
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Get()
  view(@Query(new ZodPipe(cashQuerySchema)) query: CashQuery): Promise<CashView> {
    return this.cash.view(query.period);
  }

  @Post("entries")
  add(@Body(new ZodPipe(createCashEntrySchema)) body: CreateCashEntry): Promise<CashView> {
    return this.cash.add(body);
  }

  @Patch("entries/:id")
  update(
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(updateCashEntrySchema)) body: UpdateCashEntry,
  ): Promise<CashView> {
    return this.cash.update(id, body);
  }

  @Delete("entries/:id")
  remove(@Param("id", idPipe) id: number): Promise<CashView> {
    return this.cash.remove(id);
  }

  @Patch("withdrawals/:id")
  receive(
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(cashReceivedSchema)) body: CashReceived,
  ): Promise<CashView> {
    return this.cash.receive(id, body);
  }
}
