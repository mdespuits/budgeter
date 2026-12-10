import type { MatchSyncedAccount, SyncRemovalPreview, SyncRunResult, SyncView } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";
import type { StoreRegistry } from "./store-registry";

export interface SyncState {
  view: SyncView | null;
  busy: boolean;
  error: string | null;
  /** True once the server was asked, so a page knows whether status is known. */
  loaded: boolean;
  /** What removing would take, for the bank account chosen (null: all). Nothing is removed yet. */
  removal: { account: number | null; preview: SyncRemovalPreview } | null;
  /** What the last removal took. */
  removed: SyncRemovalPreview | null;
}

/** Bank sync through SimpleFIN: connecting, matching accounts and syncing. */
export class SyncStore extends Observable<SyncState> {
  private visited = false;

  constructor(
    private readonly api: ApiClient,
    private readonly stores: StoreRegistry,
  ) {
    super({ view: null, busy: false, error: null, loaded: false, removal: null, removed: null });
  }

  load(): Promise<boolean> {
    return this.work(async () => this.show(await this.api.syncStatus()));
  }

  connect(setupCode: string): Promise<boolean> {
    return this.work(async () => this.ran(await this.api.connectSync(setupCode)));
  }

  disconnect(): Promise<boolean> {
    return this.work(async () => this.show(await this.api.disconnectSync()));
  }

  match(id: number, body: MatchSyncedAccount): Promise<boolean> {
    return this.work(async () => {
      this.show(await this.api.matchSyncedAccount(id, body));
      void this.stores.accounts.load();
    });
  }

  syncNow(): Promise<boolean> {
    return this.work(async () => this.ran(await this.api.sync("manual")));
  }

  /**
   * Once per app visit, when Transactions opens. The server skips it if the
   * last sync was recent, so this never spends SimpleFIN's daily allowance.
   */
  async visit(): Promise<void> {
    if (this.visited) return;
    this.visited = true;
    try {
      this.ran(await this.api.sync("visit"));
    } catch {
      // Quiet: problems are shown from the status the next time it loads.
      void this.load();
    }
  }

  /** Shows what removing synced transactions would take. */
  previewRemoval(account: number | null): Promise<boolean> {
    return this.work(async () => {
      const preview = await this.api.previewSyncRemoval(account);
      this.publish({ removal: { account, preview }, removed: null });
    });
  }

  /** Removes what was previewed. Every month shown is read again. */
  removeSynced(): Promise<boolean> {
    return this.work(async () => {
      const chosen = this.snapshot().removal;
      if (!chosen) return;
      const result = await this.api.removeSynced(chosen.account);
      this.show(result.view);
      this.publish({ removal: null, removed: result.removed });
      this.stores.forget();
      void this.stores.accounts.load();
    });
  }

  cancelRemoval(): void {
    this.publish({ removal: null });
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  private ran(result: SyncRunResult): void {
    const before = this.snapshot().view?.summary?.at;
    this.show(result.view);
    const summary = result.view.summary;
    // New transactions: every month shown is read again.
    if (result.ran && summary && summary.at !== before && summary.added > 0) {
      this.stores.forget();
    }
  }

  private show(view: SyncView): void {
    this.publish({ view, loaded: true });
  }

  private async work(task: () => Promise<void>): Promise<boolean> {
    if (this.snapshot().busy) return false;
    this.publish({ busy: true, error: null });
    try {
      await task();
      return true;
    } catch (error) {
      this.publish({ error: error instanceof Error ? error.message : "Something went wrong." });
      return false;
    } finally {
      this.publish({ busy: false });
    }
  }
}
