import type { CashReceived, CashView, CreateCashEntry, UpdateCashEntry } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";

export interface CashState {
  status: "loading" | "ready" | "failed";
  view: CashView | null;
  saving: boolean;
  error: string | null;
}

interface Change {
  /** How the page looks while the change is on its way. Totals wait for the server. */
  preview(view: CashView): CashView;
  run(): Promise<CashView>;
}

/**
 * One month of cash, and what is on hand. Changes run one at a time, in order.
 * What is shown is the server's last answer plus the changes still waiting, so
 * a refused change disappears by itself.
 */
export class CashStore extends Observable<CashState> {
  private server: CashView | null = null;
  private waiting: Change[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * `saved` hears the months a saved change touched: cash spent in a line
   * changes that month's budget too.
   */
  constructor(
    readonly period: string,
    private readonly api: ApiClient,
    private readonly saved: (periods: string[]) => void = () => {},
  ) {
    super({ status: "loading", view: null, saving: false, error: null });
  }

  load(): Promise<void> {
    return this.enqueue(async () => {
      try {
        this.server = await this.api.cash(this.period);
        this.show({ status: "ready" });
      } catch (error) {
        this.show({ status: this.server ? "ready" : "failed", error: this.message(error) });
      }
    });
  }

  /** Resolves to whether it was saved, so the form knows to clear. */
  add(entry: CreateCashEntry): Promise<boolean> {
    return this.submit({ preview: (view) => view, run: () => this.api.addCash(entry) });
  }

  update(id: number, change: UpdateCashEntry): Promise<boolean> {
    return this.submit({
      preview: (view) => ({
        ...view,
        entries: view.entries.map((e) =>
          e.id === id
            ? {
                ...e,
                ...(change.description !== undefined && { description: change.description }),
                ...(change.amount !== undefined && { amount: change.amount }),
                ...(change.currency !== undefined && { currency: change.currency }),
                ...(change.expenseId !== undefined && {
                  expense:
                    change.expenseId === null
                      ? null
                      : { id: change.expenseId, name: this.lineName(view, change.expenseId) },
                }),
              }
            : e,
        ),
      }),
      run: () => this.api.updateCash(id, change),
    });
  }

  remove(id: number): Promise<boolean> {
    return this.submit({
      preview: (view) => ({ ...view, entries: view.entries.filter((e) => e.id !== id) }),
      run: () => this.api.removeCash(id),
    });
  }

  receive(transactionId: number, received: CashReceived): Promise<boolean> {
    return this.submit({
      preview: (view) => ({
        ...view,
        withdrawals: view.withdrawals.map((w) =>
          w.id === transactionId ? { ...w, ...received } : w,
        ),
      }),
      run: () => this.api.receiveCash(transactionId, received),
    });
  }

  /** Resolves once every change so far has been saved or refused. */
  async settled(): Promise<void> {
    await this.queue;
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  private submit(change: Change): Promise<boolean> {
    this.waiting.push(change);
    this.show({ error: null });
    return this.enqueue(async () => {
      try {
        const answer = await change.run();
        // An entry moved to another month answers with that month; this page stays put.
        this.server = answer.period === this.period ? answer : await this.api.cash(this.period);
        this.saved([...new Set([this.period, answer.period])]);
        return true;
      } catch (error) {
        this.publish({ error: this.message(error) });
        return false;
      } finally {
        this.waiting = this.waiting.filter((other) => other !== change);
        this.show({});
      }
    });
  }

  private lineName(view: CashView, id: number): string {
    return view.expenses?.find((e) => e.id === id)?.name ?? "";
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result;
    return result;
  }

  private show(change: Partial<CashState>): void {
    this.publish({
      ...change,
      view: this.server && this.waiting.reduce((view, c) => c.preview(view), this.server),
      saving: this.waiting.length > 0,
    });
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : "Something went wrong.";
  }
}
