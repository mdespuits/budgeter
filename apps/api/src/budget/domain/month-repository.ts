import type { Period } from "@budget/core";
import type { Month } from "./month.js";

/** Where months are kept. Also the injection token for whichever adapter does it. */
export abstract class MonthRepository {
  /** Runs `work` in one transaction: all of it is saved, or none of it. */
  abstract transaction<T>(work: (months: MonthRepository) => Promise<T>): Promise<T>;
  abstract find(period: Period): Promise<Month | null>;
  abstract periods(): Promise<Period[]>;
  abstract all(): Promise<Month[]>;
  abstract range(from: Period, to: Period): Promise<Month[]>;
  abstract add(month: Month): void;
  abstract remove(month: Month): void;
  /** Writes pending changes, so new lines get their ids. */
  abstract flush(): Promise<void>;
}
