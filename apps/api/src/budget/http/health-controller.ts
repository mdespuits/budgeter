import { Controller, Get } from "@nestjs/common";
import { Public } from "../../access/access-guard.js";
import { BudgetService } from "../application/budget-service.js";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly budget: BudgetService) {}

  /** Reads the database, so "ok" means it is usable. */
  @Get()
  async check(): Promise<{ status: "ok" }> {
    await this.budget.list();
    return { status: "ok" };
  }
}
