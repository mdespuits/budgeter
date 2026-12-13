import type { ApiClient } from "@/api/api-client";
import { BudgetStore } from "./budget-store";
import { CashStore } from "./cash-store";
import { AccountsStore } from "./accounts-store";
import { DashboardStore } from "./dashboard-store";
import { TransactionsStore } from "./transactions-store";

/** One store per month, so edits still in flight survive moving to another page. */
export class StoreRegistry {
  readonly dashboard: DashboardStore;
  readonly accounts: AccountsStore;
  private readonly ledgers = new Map<string, TransactionsStore>();
  private readonly budgets = new Map<string, BudgetStore>();
  private readonly wallets = new Map<string, CashStore>();

  constructor(private readonly api: ApiClient) {
    this.dashboard = new DashboardStore(api);
    this.accounts = new AccountsStore(api);
  }

  budget(period: string): BudgetStore {
    let store = this.budgets.get(period);
    if (!store) {
      store = new BudgetStore(period, this.api);
      this.budgets.set(period, store);
    }
    return store;
  }

  transactions(period: string): TransactionsStore {
    let store = this.ledgers.get(period);
    if (!store) {
      store = new TransactionsStore(period, this.api);
      this.ledgers.set(period, store);
    }
    return store;
  }

  cash(period: string): CashStore {
    let store = this.wallets.get(period);
    if (!store) {
      store = new CashStore(period, this.api, (periods) => this.cashSaved(period, periods));
      this.wallets.set(period, store);
    }
    return store;
  }

  /** Rereads the months a cash change touched, wherever they are on screen. */
  private cashSaved(from: string, periods: string[]): void {
    for (const period of periods) {
      void this.budgets.get(period)?.load();
      if (period !== from) void this.wallets.get(period)?.load();
    }
    void this.dashboard.reload();
  }

  async settled(): Promise<void> {
    await Promise.all(
      [...this.budgets.values(), ...this.ledgers.values(), ...this.wallets.values()].map((store) =>
        store.settled(),
      ),
    );
  }

  /** Drops every month held here, so each is read again when next shown. */
  forget(): void {
    this.budgets.clear();
    this.ledgers.clear();
    this.wallets.clear();
  }

  async hasMonth(period: string): Promise<boolean> {
    return (await this.api.months()).some((month) => month.period === period);
  }
}
