import {
  type AccountView,
  type StatementSummary,
  type StatementUpload,
  statementSchema,
  type TransactionsQuery,
  transactionsQuerySchema,
  type TransactionsView,
  type UpdateTransaction,
  updateTransactionSchema,
} from "@budget/core";
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { idPipe, ZodPipe } from "../../budget/http/zod-pipe.js";
import { LedgerService } from "../application/ledger-service.js";

/** Every change returns the month's transactions again, so the browser does no matching. */
@Controller()
export class LedgerController {
  constructor(private readonly ledger: LedgerService) {}

  @Get("accounts")
  accounts(): Promise<AccountView[]> {
    return this.ledger.accounts();
  }

  @Post("statements/preview")
  @HttpCode(200)
  preview(@Body(new ZodPipe(statementSchema)) body: StatementUpload): Promise<StatementSummary> {
    return this.ledger.previewStatement(body);
  }

  @Post("statements")
  import(@Body(new ZodPipe(statementSchema)) body: StatementUpload): Promise<StatementSummary> {
    return this.ledger.importStatement(body);
  }

  @Get("transactions")
  transactions(
    @Query(new ZodPipe(transactionsQuerySchema)) query: TransactionsQuery,
  ): Promise<TransactionsView> {
    return this.ledger.transactions(query.period);
  }

  @Patch("transactions/:id")
  link(
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(updateTransactionSchema)) body: UpdateTransaction,
  ): Promise<TransactionsView> {
    return this.ledger.link(id, body.link);
  }

  @Post("transactions/accept")
  @HttpCode(200)
  accept(
    @Body(new ZodPipe(transactionsQuerySchema)) body: TransactionsQuery,
  ): Promise<TransactionsView> {
    return this.ledger.acceptSuggestions(body.period);
  }

  @Delete("transactions/:id")
  remove(@Param("id", idPipe) id: number): Promise<TransactionsView> {
    return this.ledger.remove(id);
  }
}
