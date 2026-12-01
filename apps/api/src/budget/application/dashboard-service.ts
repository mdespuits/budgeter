import { type MonthSummaryView, Period, type SummaryQuery } from "@budget/core";
import { Injectable } from "@nestjs/common";
import { MonthRepository } from "../domain/month-repository.js";
import { MonthPresenter } from "./month-presenter.js";

/** Facade: read-only figures across months. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly months: MonthRepository,
    private readonly presenter: MonthPresenter,
  ) {}

  summary(query: SummaryQuery): Promise<MonthSummaryView[]> {
    return this.months.transaction(async (months) => {
      const found = await months.range(Period.parse(query.from), Period.parse(query.to));
      return found.map((month) => this.presenter.summary(month));
    });
  }
}
