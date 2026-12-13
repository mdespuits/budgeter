import { type MonthSummaryView, Period } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";

interface DashboardState {
  months: MonthSummaryView[];
  error: string | null;
}

/** Totals for the twelve months ending with the one shown. */
export class DashboardStore extends Observable<DashboardState> {
  private latest = 0;
  private shown: string | null = null;

  constructor(private readonly api: ApiClient) {
    super({ months: [], error: null });
  }

  /** Reads the months shown last again, after a change elsewhere. */
  reload(): Promise<void> {
    return this.shown ? this.load(this.shown) : Promise.resolve();
  }

  async load(period: string): Promise<void> {
    this.shown = period;
    const request = ++this.latest;
    try {
      const from = Period.parse(period).shift(-11).toString();
      const months = await this.api.summary(from, period);
      if (request === this.latest) this.publish({ months, error: null });
    } catch (error) {
      if (request === this.latest) {
        this.publish({ months: [], error: error instanceof Error ? error.message : "Failed." });
      }
    }
  }
}
