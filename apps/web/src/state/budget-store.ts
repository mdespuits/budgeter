import type { MonthView } from "@budget/core";
import { type ApiClient, ApiError } from "@/api/api-client";
import { type Command, ReversibleCommand } from "./commands/command";
import { Observable } from "./observable";

export interface BudgetState {
  status: "loading" | "ready" | "missing" | "failed";
  month: MonthView | null;
  saving: boolean;
  canUndo: boolean;
  error: string | null;
}

interface Step {
  preview(month: MonthView): MonthView;
  run(): Promise<MonthView>;
  done(): void;
}

/**
 * One month as the browser knows it. Changes run one at a time, in order. What
 * is shown is the server's last answer plus a preview of changes still waiting,
 * so a failed change disappears by itself and later ones survive.
 */
export class BudgetStore extends Observable<BudgetState> {
  private server: MonthView | null = null;
  private waiting: Step[] = [];
  private history: ReversibleCommand[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly period: string,
    private readonly api: ApiClient,
  ) {
    super({ status: "loading", month: null, saving: false, canUndo: false, error: null });
  }

  load(): Promise<void> {
    return this.enqueue(async () => {
      try {
        this.server = await this.api.month(this.period);
        this.show({ status: "ready" });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          this.server = null;
          this.show({ status: "missing" });
        } else {
          this.show({ status: this.server ? "ready" : "failed", error: this.message(error) });
        }
      }
    });
  }

  /** Resolves to whether the change was saved. Never rejects. */
  run(command: Command): Promise<boolean> {
    return this.submit({
      preview: (month) => command.preview(month),
      run: () => command.execute(this.api),
      done: () => {
        // Adding or removing lines can make earlier edits impossible to take back.
        if (command instanceof ReversibleCommand) this.history.push(command);
        else this.history = [];
      },
    });
  }

  async undo(): Promise<boolean> {
    // Let waiting changes finish, so the newest one is what gets undone.
    await this.queue;
    const command = this.history.pop();
    if (!command) return false;
    const undone = await this.submit({
      preview: (month) => command.previewUndo(month),
      run: () => command.undo(this.api),
      done: () => {},
    });
    if (!undone) this.history.push(command);
    this.show({});
    return undone;
  }

  remove(): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        await this.api.deleteMonth(this.period);
        this.server = null;
        this.history = [];
        this.show({ status: "missing", error: null });
        return true;
      } catch (error) {
        this.show({ error: this.message(error) });
        return false;
      }
    });
  }

  /** Resolves once every change so far has been saved or refused. */
  async settled(): Promise<void> {
    await this.queue;
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  private submit(step: Step): Promise<boolean> {
    this.waiting.push(step);
    this.show({ error: null });
    return this.enqueue(async () => {
      try {
        this.server = await step.run();
        step.done();
        this.waiting = this.waiting.filter((other) => other !== step);
        this.show({ status: "ready" });
        return true;
      } catch (error) {
        this.waiting = this.waiting.filter((other) => other !== step);
        this.show({ error: this.message(error) });
        return false;
      }
    });
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result;
    return result;
  }

  private show(change: Partial<BudgetState>): void {
    this.publish({
      ...change,
      month: this.server && this.waiting.reduce((month, step) => step.preview(month), this.server),
      saving: this.waiting.length > 0,
      canUndo: this.history.length > 0,
    });
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : "Something went wrong.";
  }
}
