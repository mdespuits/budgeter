import type { LinkInput, TransactionsView } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";

export interface TransactionsState {
  status: "loading" | "ready" | "failed";
  view: TransactionsView | null;
  saving: boolean;
  error: string | null;
}

interface Change {
  /** How the list looks while the change is on its way. */
  preview(view: TransactionsView): TransactionsView;
  run(): Promise<TransactionsView>;
}

/**
 * One month's transactions. Changes run one at a time, in order. What is shown
 * is the server's last answer plus the changes still waiting, so a refused
 * change disappears by itself.
 */
export class TransactionsStore extends Observable<TransactionsState> {
  private server: TransactionsView | null = null;
  private waiting: Change[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly period: string,
    private readonly api: ApiClient,
  ) {
    super({ status: "loading", view: null, saving: false, error: null });
  }

  load(): Promise<void> {
    return this.enqueue(async () => {
      try {
        this.server = await this.api.transactions(this.period);
        this.show({ status: "ready" });
      } catch (error) {
        this.show({ status: this.server ? "ready" : "failed", error: this.message(error) });
      }
    });
  }

  link(id: number, link: LinkInput | null): Promise<boolean> {
    return this.submit({
      preview: (view) => ({
        ...view,
        transactions: view.transactions.map((t) =>
          t.id === id
            ? {
                ...t,
                link,
                suggestion: link ? null : t.suggestion,
                cash: link?.kind === "cash" ? t.cash : null,
              }
            : t,
        ),
      }),
      run: () => this.api.linkTransaction(id, link),
    });
  }

  acceptSuggestions(): Promise<boolean> {
    return this.submit({
      preview: (view) => ({
        ...view,
        transactions: view.transactions.map((t) =>
          !t.link && t.suggestion ? { ...t, link: t.suggestion, suggestion: null } : t,
        ),
      }),
      run: () => this.api.acceptSuggestions(this.period),
    });
  }

  remove(id: number): Promise<boolean> {
    return this.submit({
      preview: (view) => ({
        ...view,
        transactions: view.transactions.filter((t) => t.id !== id),
      }),
      run: () => this.api.removeTransaction(id),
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
        this.server = await change.run();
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

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result;
    return result;
  }

  private show(change: Partial<TransactionsState>): void {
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
