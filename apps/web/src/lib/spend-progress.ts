import type { Currency, TotalsView } from "@budget/core";

export type SpendStatus = "unplanned" | "on-track" | "nearly-spent" | "over";

/**
 * How much of a plan has been spent, for drawing. It only compares totals the
 * server already worked out, and never produces an amount of money.
 */
export class SpendProgress {
  /** From this share of the plan on, a line is nearly spent. */
  static readonly NEARLY = 0.9;

  private constructor(
    private readonly assigned: number,
    private readonly actual: number,
    private readonly available: number,
  ) {}

  static of(totals: TotalsView, currency: Currency): SpendProgress {
    return new SpendProgress(
      totals.assigned[currency],
      totals.actual[currency],
      totals.available[currency],
    );
  }

  /** From 0 to 1, for filling a ring. Full once the plan is used up. */
  get share(): number {
    if (this.assigned <= 0) return this.actual > 0 ? 1 : 0;
    return Math.min(this.actual / this.assigned, 1);
  }

  /** Whole percent spent, or null without a plan. May pass 100. */
  get percent(): number | null {
    return this.assigned > 0 ? Math.round((this.actual / this.assigned) * 100) : null;
  }

  get status(): SpendStatus {
    if (this.available < 0) return "over";
    if (this.assigned <= 0) return "unplanned";
    return this.actual >= this.assigned * SpendProgress.NEARLY ? "nearly-spent" : "on-track";
  }
}
