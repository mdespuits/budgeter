import type { ApiClient } from "@/api/api-client";
import { BudgetStore } from "./budget-store";
import { DashboardStore } from "./dashboard-store";

/** One store per month, so edits still in flight survive moving to another page. */
export class StoreRegistry {
  readonly dashboard: DashboardStore;
  private readonly budgets = new Map<string, BudgetStore>();

  constructor(private readonly api: ApiClient) {
    this.dashboard = new DashboardStore(api);
  }

  budget(period: string): BudgetStore {
    let store = this.budgets.get(period);
    if (!store) {
      store = new BudgetStore(period, this.api);
      this.budgets.set(period, store);
    }
    return store;
  }

  async settled(): Promise<void> {
    await Promise.all([...this.budgets.values()].map((store) => store.settled()));
  }

  /** Drops every month held here, so each is read again when next shown. */
  forget(): void {
    this.budgets.clear();
  }

  async hasMonth(period: string): Promise<boolean> {
    return (await this.api.months()).some((month) => month.period === period);
  }
}
