import type { MonthView } from "@budget/core";
import type { ApiClient } from "@/api/api-client";

/** Command: one change to a month, as an object that can wait its turn. */
export abstract class Command {
  abstract execute(api: ApiClient): Promise<MonthView>;

  /** How the month looks while the change is on its way. */
  preview(month: MonthView): MonthView {
    return month;
  }
}

/** A command that knows how to take itself back. */
export abstract class ReversibleCommand extends Command {
  abstract undo(api: ApiClient): Promise<MonthView>;
  abstract previewUndo(month: MonthView): MonthView;
}
