import {
  type CreateMonth,
  createMonthSchema,
  type MonthListItem,
  type MonthView,
  type UpdateMonth,
  updateMonthSchema,
} from "@budget/core";
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { BudgetService } from "../application/budget-service.js";
import { ZodPipe } from "./zod-pipe.js";

@Controller("months")
export class MonthsController {
  constructor(private readonly budget: BudgetService) {}

  @Get()
  list(): Promise<MonthListItem[]> {
    return this.budget.list();
  }

  @Post()
  create(@Body(new ZodPipe(createMonthSchema)) body: CreateMonth): Promise<MonthView> {
    return this.budget.create(body);
  }

  @Get(":period")
  get(@Param("period") period: string): Promise<MonthView> {
    return this.budget.get(period);
  }

  @Patch(":period")
  update(
    @Param("period") period: string,
    @Body(new ZodPipe(updateMonthSchema)) body: UpdateMonth,
  ): Promise<MonthView> {
    return this.budget.changeRate(period, body);
  }

  @Delete(":period")
  @HttpCode(204)
  remove(@Param("period") period: string): Promise<void> {
    return this.budget.remove(period);
  }

  @Post(":period/copy")
  copy(@Param("period") period: string): Promise<MonthView> {
    return this.budget.copyToNext(period);
  }
}
