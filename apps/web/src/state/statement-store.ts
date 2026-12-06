import type { StatementSummary } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";
import type { StoreRegistry } from "./store-registry";

export interface StatementState {
  busy: boolean;
  error: string | null;
  /** What the chosen file would add. Nothing is saved yet. */
  preview: StatementSummary | null;
  result: StatementSummary | null;
}

const IDLE = { error: null, preview: null, result: null };

/** Bringing in a Rocket Money export: check it, show what it adds, then save. */
export class StatementStore extends Observable<StatementState> {
  private text: string | null = null;

  constructor(
    private readonly api: ApiClient,
    private readonly stores: StoreRegistry,
  ) {
    super({ busy: false, ...IDLE });
  }

  choose(file: Blob): Promise<void> {
    return this.work(async () => {
      this.reset();
      const text = await file.text();
      const preview = await this.api.previewStatement({ format: "rocket-money", text });
      this.text = text;
      this.publish({ preview });
    });
  }

  import(): Promise<void> {
    return this.work(async () => {
      if (!this.text) return;
      const result = await this.api.importStatement({ format: "rocket-money", text: this.text });
      this.stores.forget();
      this.reset();
      this.publish({ result });
    });
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  reset(): void {
    this.text = null;
    this.publish(IDLE);
  }

  private async work(task: () => Promise<void>): Promise<void> {
    if (this.snapshot().busy) return;
    this.publish({ busy: true, error: null });
    try {
      await task();
    } catch (error) {
      this.publish({ error: error instanceof Error ? error.message : "Something went wrong." });
    } finally {
      this.publish({ busy: false });
    }
  }
}
