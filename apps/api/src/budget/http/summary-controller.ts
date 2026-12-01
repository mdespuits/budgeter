import { type MonthSummaryView, type SummaryQuery, summaryQuerySchema } from "@budget/core";
import { Controller, Get, Query } from "@nestjs/common";
import { DashboardService } from "../application/dashboard-service.js";
import { ZodPipe } from "./zod-pipe.js";

@Controller("summary")
export class SummaryController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  summary(
    @Query(new ZodPipe(summaryQuerySchema)) query: SummaryQuery,
  ): Promise<MonthSummaryView[]> {
    return this.dashboard.summary(query);
  }
}
