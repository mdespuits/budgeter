import {
  type CreateCategory,
  createCategorySchema,
  type CreateExpense,
  createExpenseSchema,
  type CreateIncome,
  createIncomeSchema,
  type MonthView,
  type UpdateCategory,
  updateCategorySchema,
  type UpdateExpense,
  updateExpenseSchema,
  type UpdateIncome,
  updateIncomeSchema,
} from "@budget/core";
import { Body, Controller, Delete, Param, Patch, Post } from "@nestjs/common";
import { BudgetService } from "../application/budget-service.js";
import { idPipe, ZodPipe } from "./zod-pipe.js";

/** Every change returns the whole updated month, so the browser does no budget math. */
@Controller("months/:period")
export class LinesController {
  constructor(private readonly budget: BudgetService) {}

  @Post("incomes")
  addIncome(
    @Param("period") period: string,
    @Body(new ZodPipe(createIncomeSchema)) body: CreateIncome,
  ): Promise<MonthView> {
    return this.budget.addIncome(period, body);
  }

  @Patch("incomes/:id")
  updateIncome(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(updateIncomeSchema)) body: UpdateIncome,
  ): Promise<MonthView> {
    return this.budget.updateIncome(period, id, body);
  }

  @Delete("incomes/:id")
  removeIncome(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
  ): Promise<MonthView> {
    return this.budget.removeIncome(period, id);
  }

  @Post("categories")
  addCategory(
    @Param("period") period: string,
    @Body(new ZodPipe(createCategorySchema)) body: CreateCategory,
  ): Promise<MonthView> {
    return this.budget.addCategory(period, body);
  }

  @Patch("categories/:id")
  updateCategory(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(updateCategorySchema)) body: UpdateCategory,
  ): Promise<MonthView> {
    return this.budget.updateCategory(period, id, body);
  }

  @Delete("categories/:id")
  removeCategory(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
  ): Promise<MonthView> {
    return this.budget.removeCategory(period, id);
  }

  @Post("categories/:id/expenses")
  addExpense(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(createExpenseSchema)) body: CreateExpense,
  ): Promise<MonthView> {
    return this.budget.addExpense(period, id, body);
  }

  @Patch("expenses/:id")
  updateExpense(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
    @Body(new ZodPipe(updateExpenseSchema)) body: UpdateExpense,
  ): Promise<MonthView> {
    return this.budget.updateExpense(period, id, body);
  }

  @Delete("expenses/:id")
  removeExpense(
    @Param("period") period: string,
    @Param("id", idPipe) id: number,
  ): Promise<MonthView> {
    return this.budget.removeExpense(period, id);
  }
}
