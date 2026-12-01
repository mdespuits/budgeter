import type { ExportFile, ImportPreview, ImportResult } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";
import type { StoreRegistry } from "./store-registry";

export interface TransferState {
  busy: boolean;
  error: string | null;
  preview: ImportPreview | null;
  /** Existing months chosen to be overwritten. */
  replace: string[];
  result: ImportResult | null;
}

const IDLE = { error: null, preview: null, replace: [], result: null };

/** Taking the data out as a file, and putting one back. */
export class TransferStore extends Observable<TransferState> {
  private file: ExportFile | null = null;

  constructor(
    private readonly api: ApiClient,
    private readonly stores: StoreRegistry,
    private readonly save: (name: string, text: string) => void = TransferStore.download,
  ) {
    super({ busy: false, ...IDLE });
  }

  export(): Promise<void> {
    return this.work(async () => {
      await this.stores.settled();
      const file = await this.api.exportAll();
      this.save(
        `budget-export-${file.exportedAt.slice(0, 19).replaceAll(":", "")}.json`,
        JSON.stringify(file, null, 2),
      );
    });
  }

  /** Checks a file and shows what it would do. Changes nothing. */
  choose(file: Blob): Promise<void> {
    return this.work(async () => {
      this.reset();
      let content: ExportFile;
      try {
        content = JSON.parse(await file.text());
      } catch {
        throw new Error("This is not a budget export.");
      }
      const preview = await this.api.previewImport(content);
      this.file = content;
      this.publish({ preview });
    });
  }

  setReplace(period: string, replace: boolean): void {
    const others = this.snapshot().replace.filter((other) => other !== period);
    this.publish({ replace: replace ? [...others, period] : others });
  }

  import(): Promise<void> {
    return this.work(async () => {
      if (!this.file) return;
      await this.stores.settled();
      const result = await this.api.importFile({
        file: this.file,
        replace: this.snapshot().replace,
      });
      // Replaced lines have new ids, so nothing remembered about them still holds.
      this.stores.forget();
      this.reset();
      this.publish({ result });
    });
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  reset(): void {
    this.file = null;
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

  private static download(name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
